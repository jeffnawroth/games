/* Raum einer gemeinsamen Runde: ein Durable Object je Runde, die Spielenden hängen per WebSocket daran.
   Erreichbar nur über functions/api/runde, dort sind Herkunft und Anfragebremse schon geprüft.
   Gespeichert wird nur, was ein Neustart braucht: wer dabei ist, was gerade läuft, das Ergebnis. Lagen (wo jemand gerade ist)
   werden nur weitergereicht. Eine leere Runde löscht sich selbst. */
import { DurableObject } from "cloudflare:workers";
import { SPIELE, RAUM, ARTEN, vorschlag, pruefeWahl, pruefeLage } from "../server/runden.js";
import { Fehler, antwort, zufall, heute, jetzt as sekunde, pruefeName, pruefeFigur } from "../server/gemeinsam.js";

export const ZU = { vorbei:4000, woanders:4001, voll:4002, verstoss:4003, raus:4005 }; // Schlusszeichen, nach denen niemand neu verbindet

export class Runde extends DurableObject {
  constructor(ctx, env){
    super(ctx, env);
    this.r = ctx.storage.kv.get("r") || null;
    this.eimer = new WeakMap(); this.lagen = new Map(); this.gehoert = new WeakMap();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping","pong"));
  }

  /* ---------- Aufrufe von der Pages Function ---------- */
  async fetch(request){
    const weg = new URL(request.url).pathname, geheim = request.headers.get("x-geheim") || "";
    try {
      if(weg==="/neu"){
        if(this.r) throw new Fehler(409,"runde","Das hat nicht geklappt. Probier es noch mal.");
        const { code, spiel, gruppe } = await request.json();
        this.r = { id:zufall(9), code, spiel, gruppe, phase:"lobby", lauf:0, wahl:vorschlag(spiel), chef:0, naechste:1, plaetze:[], gesperrt:[], buchungen:[], leerSeit:Date.now() };
        await this.sichere();
        return antwort({ code });
      }
      if(!this.r) throw new Fehler(404,"runde","Diese Runde gibt es nicht mehr.");
      const mitglied = await this.mitglied(geheim);
      if(weg==="/info"){
        const da = this.r.plaetze.filter(p => p.da);
        return antwort({ spiel:this.r.spiel, phase:this.r.phase, gruppe:!!this.r.gruppe, ich:mitglied && { name:mitglied.name, figur:mitglied.figur },
          leute:da.map(p => ({ name:p.name, figur:p.figur, chef:p.nr===this.r.chef })), voll:this.r.plaetze.length>=SPIELE[this.r.spiel].max });
      }
      const [aussen, innen] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(innen);
      innen.serializeAttachment({ mitglied, nr:0, seit:Date.now() });
      return new Response(null, { status:101, webSocket:aussen });
    } catch(e){
      if(e instanceof Fehler) return antwort({ fehler:e.message, art:e.art }, e.status);
      console.error("Runde:", e?.message);
      return antwort({ fehler:"Das gemeinsame Spielen macht gerade Pause. Probier es später noch mal.", art:"server" }, 500);
    }
  }
  async mitglied(geheim){
    if(!geheim || !this.r.gruppe) return null;
    return await this.env.DB.prepare("SELECT id,name,figur FROM spieler WHERE geheim=? AND gruppe=?").bind(geheim, this.r.gruppe).first().catch(() => null);
  }

  /* ---------- Nachrichten ---------- */
  async webSocketMessage(ws, text){
    if(!this.r) return this.schliesse(ws, ZU.vorbei, "vorbei");
    const t = Date.now(), e = this.eimer.get(ws) || { voll:RAUM.stoss, t, zuviel:0 };
    this.eimer.set(ws, e);
    e.voll = Math.min(RAUM.stoss, e.voll+(t-e.t)/1000*RAUM.proSekunde); e.t = t;
    if(e.voll<1){ if(++e.zuviel>300) this.schliesse(ws, ZU.verstoss, "zu viel"); return; }
    e.voll--;
    if(typeof text!=="string" || text.length>(SPIELE[this.r.spiel].zeichen||RAUM.zeichen)) return this.schliesse(ws, ZU.verstoss, "zu gross");
    let m; try { m = JSON.parse(text); } catch { return this.schliesse(ws, ZU.verstoss, "kein JSON"); }
    if(!m || typeof m!=="object") return this.schliesse(ws, ZU.verstoss, "kein JSON");

    const a = ws.deserializeAttachment(), r = this.r;
    if(m.a==="uhr") return this.sende(ws, { a:"uhr", c:Number.isFinite(m.c)?m.c:0, s:t });
    if(!a.nr) return m.a==="hallo" ? this.hallo(ws, a, m) : undefined;
    const p = r.plaetze.find(x => x.nr===a.nr);
    if(!p) return this.schliesse(ws, ZU.raus, "raus");
    p.zuletzt = t;

    if(m.a==="z"){ // wo jemand gerade ist: prüfen und an die anderen weiterreichen
      if(r.phase!=="lauf" || !p.dabei || p.fertig || p.aus) return;
      const d = pruefeLage(r.spiel, m.d);
      if(!d) return;
      this.lagen.set(p.nr, d); if(d[0]>(p.strecke||0)) p.strecke = d[0];
      const echt = Math.max(0,t-r.um); // die eigene Uhr der Spielenden gibt gleichmäßigere Bewegung, darf aber nur wenig abweichen
      return this.anAlle({ a:"z", n:p.nr, t:Number.isFinite(m.t) && Math.abs(m.t-echt)<1000 ? Math.round(m.t) : echt, d }, ws);
    }
    if(m.a==="wink"){
      if(Number.isInteger(m.i) && m.i>=0 && m.i<6 && t-(p.wink||0)>700){ p.wink = t; this.anAlle({ a:"wink", n:p.nr, i:m.i }); }
      return;
    }
    if(m.a==="weg"){ this.verlaesst(p, t); this.schliesse(ws, 1000, "tschuess"); return this.neu(); }
    if(r.phase==="lauf"){
      if(p.dabei && m.lauf===r.lauf && t>=r.um-200 && ARTEN[SPIELE[r.spiel].art].melde(r, p, m, t)) return this.neu();
      return;
    }
    if(p.nr!==r.chef) return; // ab hier nur die Leitung
    if(m.a==="wahl") r.wahl = pruefeWahl(r.spiel, m.wahl);
    else if(m.a==="spiel"){
      if(!Object.hasOwn(SPIELE, m.spiel) || m.spiel===r.spiel || r.plaetze.length>SPIELE[m.spiel].max) return;
      Object.assign(r, { spiel:m.spiel, wahl:vorschlag(m.spiel), phase:"lobby", ergebnis:null }); this.melde();
    }
    else if(m.a==="raus"){
      const wer = r.plaetze.find(x => x.nr===m.nr && x.nr!==p.nr);
      if(!wer) return;
      r.gesperrt = [...r.gesperrt, wer.schluessel].slice(-20); r.plaetze = r.plaetze.filter(x => x!==wer);
      for(const w of this.von(wer.nr)) this.schliesse(w, ZU.raus, "raus");
    }
    else if(m.a==="los"){
      const da = r.plaetze.filter(x => x.da && this.lebt(x, t, 75e3));
      if(da.length<2) return this.sende(ws, { a:"nein", text:"Zum Loslegen müsst ihr mindestens zu zweit sein." });
      this.starte(da, t);
    }
    else return;
    return this.neu();
  }

  async hallo(ws, a, m){
    const r = this.r;
    if(typeof m.platz!=="string" || !/^[\w-]{22}$/.test(m.platz)) return this.schliesse(ws, ZU.verstoss, "platz");
    const schluessel = a.mitglied ? "m:"+a.mitglied.id : "g:"+m.platz;
    if(r.gesperrt.includes(schluessel)) return this.schliesse(ws, ZU.raus, "raus");
    let p = r.plaetze.find(x => x.schluessel===schluessel), name, figur;
    try {
      ({ name, figur } = a.mitglied || p || { name:pruefeName(m.name), figur:pruefeFigur(m.figur) });
      const doppelt = this.namens(name, p);
      if(doppelt && !a.mitglied) throw new Fehler(409,"name","Den Spitznamen gibt es in dieser Runde schon.");
      if(doppelt) for(let n=2; ; n++){ // in der Gruppe heißt man, wie man heißt: Der Gast mit demselben Namen bekommt eine Nummer
        const neu = [...name].slice(0,13).join("").trim()+" "+n;
        if(!this.namens(neu)){ doppelt.name = neu; break; }
      }
    } catch(e){ return this.sende(ws, { a:"nein", art:e.art||"name", text:e.message }); }
    if(!p){
      if(r.plaetze.length>=SPIELE[r.spiel].max){ // ein verlassener Platz macht Neuen Platz
        const frei = r.plaetze.find(x => !x.da && !(r.phase==="lauf" && x.dabei));
        if(!frei) return this.schliesse(ws, ZU.voll, "voll");
        r.plaetze = r.plaetze.filter(x => x!==frei);
      }
      p = { nr:r.naechste++, schluessel, mitglied:a.mitglied?.id || null, siege:0 };
      r.plaetze.push(p);
    }
    const alte = this.von(p.nr);
    Object.assign(p, { name, figur, da:true, zuletzt:Date.now(), wegSeit:null, geht:false });
    ws.serializeAttachment({ ...a, nr:p.nr });
    for(const w of alte) this.schliesse(w, ZU.woanders, "woanders"); // dasselbe Gerät in einem zweiten Fenster
    r.leerSeit = null;
    if(!r.plaetze.some(x => x.nr===r.chef)) r.chef = p.nr;
    this.melde();
    await this.neu();
    for(const [n,d] of this.lagen) if(n!==p.nr) this.sende(ws, { a:"z", n, t:Math.max(0,Date.now()-r.um), d });
  }

  namens(name, ausser){ return this.r.plaetze.find(x => x!==ausser && x.name.toLowerCase()===name.toLowerCase()); }

  /* ---------- Durchgang ---------- */
  starte(da, t){
    const r = this.r, { art, dauer } = SPIELE[r.spiel];
    r.plaetze = r.plaetze.filter(p => !p.geht);
    r.lauf++; r.phase = "lauf"; r.um = t+RAUM.vorlauf; r.frist = r.um+dauer*1000; r.seed = 1+Math.floor(Math.random()*2147483000); r.ergebnis = null;
    for(const p of r.plaetze) Object.assign(p, { dabei:da.includes(p), fertig:false, aus:false, zeit:0, strecke:0, erg:null });
    this.lagen.clear();
    ARTEN[art].start(r, t); this.melde();
  }
  beende(){
    const r = this.r, leute = r.plaetze.filter(p => p.dabei), { zeilen, sieger, abbruch, ...mehr } = ARTEN[SPIELE[r.spiel].art].ergebnis(r);
    for(const z of zeilen){ const p = leute.find(x => x.nr===z.nr); z.name = p.name; z.figur = p.figur; }
    const siegt = p => [sieger].flat().includes(p.nr);
    for(const p of leute) if(siegt(p)) p.siege++;
    // In der Gruppe zählt es nur, wenn mindestens zwei Mitglieder mitgespielt haben und die Runde zu Ende ging.
    const mit = leute.filter(p => p.mitglied), zaehlt = !abbruch && !!r.gruppe && mit.length>1 && zeilen.length>1;
    r.ergebnis = { lauf:r.lauf, zeilen, sieger, zaehlt, ...mehr };
    if(zaehlt) r.buchungen.push({ lauf:r.id+":"+r.lauf, spiel:r.spiel, leute:mit.map(p => [p.mitglied, siegt(p)?1:0]), versuch:0, um:0 });
    r.phase = "ergebnis"; r.sp = null; this.lagen.clear();
    r.plaetze = r.plaetze.filter(p => !p.geht);
    for(const p of r.plaetze) Object.assign(p, { dabei:false, fertig:false, aus:false, erg:null });
  }
  /* Siege verbuchen. Der Eintrag in "verbucht" und die Siege gehen zusammen durch oder gar nicht. */
  async buche(t){
    for(const b of [...this.r.buchungen]){
      if(b.um>t) continue;
      let gut = false;
      try {
        await this.env.DB.batch([
          this.env.DB.prepare("INSERT INTO verbucht (lauf,tag) VALUES (?,?)").bind(b.lauf, heute()),
          ...b.leute.map(([wer,sieg]) => this.env.DB.prepare(`INSERT INTO siege (spieler,spiel,runden,siege) SELECT id,?2,1,?3 FROM spieler WHERE id=?1 AND gruppe=?4
            ON CONFLICT(spieler,spiel) DO UPDATE SET runden=runden+1, siege=siege+excluded.siege`).bind(wer, b.spiel, sieg, this.r.gruppe)),
        ]);
        gut = true;
      } catch(e){
        gut = /UNIQUE constraint failed: verbucht/.test(e?.message); // war schon drin
        if(!gut) console.error("Buchen:", e?.message);
      }
      if(!this.r) return;
      if(gut || ++b.versuch>30) this.r.buchungen = this.r.buchungen.filter(x => x!==b);
      else b.um = t+Math.min(300e3, 5e3*2**b.versuch);
      if(gut) this.anAlle({ a:"gebucht", lauf:b.lauf.split(":")[1]|0 });
    }
  }
  /* Offene Runde in der Gruppe zeigen. Klappt das nicht, geht eben nur der Link. */
  melde(zu){
    const r = this.r; if(!r.gruppe) return;
    const da = r.plaetze.filter(p => p.da).length, von = r.plaetze.find(p => p.nr===r.chef)?.name || "";
    this.ctx.waitUntil((zu ? this.env.DB.prepare("DELETE FROM offen WHERE runde=?").bind(r.code)
      : this.env.DB.prepare(`INSERT INTO offen (runde,gruppe,spiel,von,anzahl,bis) SELECT ?1,id,?3,?4,?5,?6 FROM gruppen WHERE id=?2
          ON CONFLICT(runde) DO UPDATE SET spiel=excluded.spiel, von=excluded.von, anzahl=excluded.anzahl, bis=excluded.bis`)
        .bind(r.code, r.gruppe, r.spiel, von, da, sekunde()+7200)).run().catch(e => console.error("Offen:", e?.message)));
  }

  /* ---------- Kommen und Gehen ---------- */
  verlaesst(p, t){
    const r = this.r;
    Object.assign(p, { da:false, wegSeit:t, geht:true });
    if(r.phase==="lauf" && p.dabei){ if(!p.fertig) p.aus = true; } else r.plaetze = r.plaetze.filter(x => x!==p);
    this.leitung(true); this.leer(t); this.melde();
  }
  async webSocketClose(ws, code){
    try { ws.close(code===1005||code===1006 ? 1000 : code, ""); } catch {}
    await this.getrennt(ws);
  }
  async webSocketError(ws){ await this.getrennt(ws); }
  async getrennt(ws){
    const nr = ws.deserializeAttachment()?.nr, p = this.r?.plaetze.find(x => x.nr===nr);
    if(!p || !p.da || this.von(nr, ws).length) return;
    p.da = false; p.wegSeit = Date.now();
    this.leer(p.wegSeit); this.melde();
    await this.neu();
  }
  leer(t){ if(!this.r.plaetze.some(p => p.da)) this.r.leerSeit ??= t; }
  leitung(sofort){
    const r = this.r, chef = r.plaetze.find(p => p.nr===r.chef);
    if(chef && chef.da) return;
    if(chef && !sofort && Date.now()-chef.wegSeit<RAUM.leitung) return;
    const neu = r.plaetze.find(p => p.da); if(neu && neu.nr!==r.chef){ r.chef = neu.nr; this.melde(); }
  }
  lebt(p, t, still){
    return this.von(p.nr).some(w => t-Math.max(p.zuletzt||0, this.ctx.getWebSocketAutoResponseTimestamp(w)?.getTime()||0, w.deserializeAttachment().seit)<still);
  }

  /* ---------- Fristen: ein einziger Wecker für alles ---------- */
  async alarm(){
    if(!this.r) return;
    const t = Date.now(), r = this.r, spiel = SPIELE[r.spiel], art = ARTEN[spiel.art];
    if(r.leerSeit && t-r.leerSeit>=RAUM.leer && !r.buchungen.length) return this.vergiss();
    if(r.phase==="lauf"){
      for(const p of r.plaetze) if(p.da && p.dabei && !this.lebt(p, t, RAUM.still)){ // Handy gesperrt oder Netz weg, ohne sich abzumelden
        for(const w of this.von(p.nr)){ try { w.close(4010,"still"); } catch {} }
        p.da = false; p.wegSeit = t; this.leer(t);
      }
      for(const p of r.plaetze) if(p.dabei && !p.da && !p.fertig && !p.aus && t-p.wegSeit>=RAUM.gnade) p.aus = true;
      const f = art.frist(r);
      if(f && t>=f) art.weiter(r, t);
      if(t>=r.frist) for(const p of r.plaetze) if(p.dabei && !p.fertig) p.aus = true;
    } else {
      const vorher = r.plaetze.length;
      r.plaetze = r.plaetze.filter(p => p.da || t-p.wegSeit<RAUM.platz);
      if(vorher!==r.plaetze.length) this.melde();
    }
    this.leitung();
    await this.neu();
  }
  /* Nach jeder Änderung: Ende erkennen, sichern, allen den neuen Stand schicken, Wecker stellen, Siege verbuchen */
  async neu(){
    const r = this.r; if(!r) return;
    if(r.phase==="lauf" && ARTEN[SPIELE[r.spiel].art].fertig(r)) this.beende();
    await this.sichere();
    for(const ws of this.ctx.getWebSockets()){ const nr = ws.deserializeAttachment()?.nr; if(nr) this.sende(ws, this.stand(nr)); }
    if(r.buchungen.some(b => b.um<=Date.now())){ await this.buche(Date.now()); if(this.r) await this.sichere(); }
  }
  async sichere(){
    const r = this.r, t = Date.now();
    this.ctx.storage.kv.put("r", r);
    const f = [];
    if(r.leerSeit) f.push(r.leerSeit+RAUM.leer);
    for(const b of r.buchungen) f.push(b.um||t+60e3);
    const chef = r.plaetze.find(p => p.nr===r.chef);
    if(chef && !chef.da && r.plaetze.some(p => p.da)) f.push(chef.wegSeit+RAUM.leitung);
    if(r.phase==="lauf"){
      const s = ARTEN[SPIELE[r.spiel].art].frist(r);
      f.push(r.frist, t+8e3); if(s) f.push(s);
      for(const p of r.plaetze) if(p.dabei && !p.da && !p.fertig && !p.aus) f.push(p.wegSeit+RAUM.gnade);
    } else for(const p of r.plaetze) if(!p.da) f.push(p.wegSeit+RAUM.platz);
    if(f.length) await this.ctx.storage.setAlarm(Math.max(t+50, Math.min(...f))); else await this.ctx.storage.deleteAlarm();
  }
  async vergiss(){
    this.melde(true);
    for(const w of this.ctx.getWebSockets()) this.schliesse(w, ZU.vorbei, "vorbei");
    this.r = null; await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll();
  }

  /* ---------- Senden ---------- */
  stand(nr){
    const r = this.r, art = ARTEN[SPIELE[r.spiel].art];
    return { a:"raum", s:Date.now(), ich:nr, spiel:r.spiel, gruppe:!!r.gruppe, phase:r.phase, lauf:r.lauf, wahl:r.wahl, chef:r.chef,
      ...(r.phase==="lauf" ? { um:r.um, frist:r.frist, seed:r.seed, sp:art.zeige ? art.zeige(r, nr) : r.sp, letzte:this.lagen.get(nr)||null } : {}),
      ergebnis:r.ergebnis||null,
      plaetze:r.plaetze.map(p => ({ nr:p.nr, name:p.name, figur:p.figur, gast:!!r.gruppe && !p.mitglied, da:p.da, dabei:!!p.dabei, fertig:!!p.fertig, aus:!!p.aus, zeit:p.zeit||0, siege:p.siege })) };
  }
  von(nr, ausser){ return this.ctx.getWebSockets().filter(w => w!==ausser && w.readyState===1 && w.deserializeAttachment()?.nr===nr); }
  sende(ws, m){ try { ws.send(JSON.stringify(m)); } catch {} }
  anAlle(m, ausser){ const text = JSON.stringify(m); for(const w of this.ctx.getWebSockets()) if(w!==ausser && w.deserializeAttachment()?.nr) try { w.send(text); } catch {} }
  schliesse(ws, code, grund){ try { ws.serializeAttachment({ nr:0, seit:0 }); ws.close(code, grund); } catch {} }
}

export default { fetch: () => new Response("Hier ist nichts.", { status:404 }) };
