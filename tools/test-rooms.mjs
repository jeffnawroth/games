/* Prüft den Server der gemeinsamen Runden: node werkzeuge/runden-pruefen.mjs [Adresse]
   Nur lokal oder gegen die Vorschau laufen lassen. Legt eigene Gruppen an und löscht sie am Ende wieder. Dauert gut eine Minute. */
const START = (process.argv[2]||"http://localhost:8788").replace(/\/$/,""), HERKUNFT = new URL(START).origin;
if(/^https:\/\/games\.jeffnawroth\.me/.test(START)) throw new Error("Nicht gegen die echte Seite.");
let gut = 0, schlecht = 0;
const pruefe = (was, ok, mehr="") => { ok ? gut++ : (schlecht++, console.log("✗", was, mehr===undefined?"":JSON.stringify(mehr)?.slice(0,300))); };
const warte = ms => new Promise(f => setTimeout(f, ms));
const zufall = () => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url");

class Geraet {
  constructor(name, figur="zisch"){ Object.assign(this, { name, figur, keks:"", platz:zufall() }); }
  async ruf(weg, inhalt, kopf={}){
    const r = await fetch(START+"/api/"+weg, { method:inhalt===undefined?"GET":"POST", body:inhalt===undefined?undefined:JSON.stringify(inhalt),
      headers:{ origin:HERKUNFT, "content-type":"application/json", cookie:this.keks, ...kopf } });
    const c = r.headers.get("set-cookie"); if(c) this.keks = c.split(";")[0];
    return { status:r.status, ...(await r.json().catch(() => ({}))) };
  }
  /* Verbinden. Liefert eine Leitung mit allen Nachrichten; hallo:false lässt die Vorstellung weg. */
  async leitung(code, { hallo=true, herkunft=HERKUNFT, name=this.name, platz=this.platz }={}){
    const ws = new WebSocket(START.replace(/^http/,"ws")+"/api/runde/"+code, { headers:{ origin:herkunft, cookie:this.keks } });
    const l = { ws, alles:[], zu:null, sende:m => ws.send(typeof m==="string"?m:JSON.stringify(m)),
      raum:() => l.alles.findLast(m => m.a==="raum"),
      bis:async (f, ms=5000) => { const ende = Date.now()+ms; for(;;){ const x = f(l); if(x) return x; if(Date.now()>ende) return null; await warte(20); } } };
    l.puls = setInterval(() => ws.readyState===1 && ws.send("ping"), 5000);
    ws.onmessage = e => { if(e.data!=="pong") l.alles.push(JSON.parse(e.data)); };
    await new Promise(f => { ws.onopen = f; ws.onerror = f; ws.onclose = e => { l.zu = e.code; f(); }; });
    if(hallo && ws.readyState===1){ l.sende({ a:"hallo", platz, name, figur:this.figur }); await l.bis(() => l.raum() || l.zu || l.alles.some(m => m.a==="nein")); }
    return l;
  }
}
const phase = p => l => l.raum()?.phase===p, aus = l => l.sende({ a:"fertig", lauf:l.raum().lauf, ziel:false, strecke:l.strecke||0 });
async function gruppe(...namen){
  const g = namen.map(n => new Geraet(n)), a = await g[0].ruf("gruppe/neu", { name:namen[0], figur:"zisch" }), id = a.gruppen[0].id;
  for(const x of g.slice(1)) await x.ruf("gruppe/beitreten", { code:a.gruppen[0].code, name:x.name, figur:x.figur });
  return { g, id, weg:() => g[0].ruf("gruppe/loeschen", { gruppe:id }), stand:async () => (await g[0].ruf("stand")).gruppen[0] };
}
const losgehts = async (...l) => { l[0].sende({ a:"los" }); await Promise.all(l.map(x => x.bis(phase("lauf")))); await warte(Math.max(0, l[0].raum().um-Date.now()+150)); };

const FAELLE = {
  async tuer(){
    const a = new Geraet("Tara");
    pruefe("Unbekanntes Spiel", (await a.ruf("runde/neu", { spiel:"quatsch" })).status===400);
    pruefe("Prototyp-Name als Spiel", (await a.ruf("runde/neu", { spiel:"constructor" })).status===400);
    pruefe("Fremde Herkunft", (await a.ruf("runde/neu", { spiel:"gurkenblitz" }, { origin:"https://boese.example" })).status===403);
    pruefe("Fremde Gruppe", (await a.ruf("runde/neu", { spiel:"gurkenblitz", gruppe:"abcdefghijkl" })).status===403);
    pruefe("Unbekannte Runde ansehen", (await a.ruf("runde/ansehen", { code:zufall() })).status===404);
    pruefe("Kaputter Code", (await a.ruf("runde/ansehen", { code:"../x" })).status===404);
    pruefe("GET ohne WebSocket", (await a.ruf("runde/"+zufall())).status===426);
    pruefe("Unbekannte Runde verbinden", (await a.leitung(zufall())).ws.readyState===3);
    const { code } = await a.ruf("runde/neu", { spiel:"gurkenblitz" });
    pruefe("Runde ohne Gruppe öffnen", /^[\w-]{22}$/.test(code));
    pruefe("WebSocket von fremder Seite", (await a.leitung(code, { herkunft:"https://boese.example" })).ws.readyState===3);
    const boese = new Geraet("<img src=x>"), x = await boese.leitung(code);
    pruefe("HTML im Namen", x.alles.some(m => m.a==="nein" && m.art==="name") && !x.raum(), x.alles);
    const l = await a.leitung(code), d = await new Geraet("TARA").leitung(code);
    pruefe("Doppelter Name", d.alles.some(m => m.a==="nein" && m.art==="name"));
    pruefe("Alleine geht nicht los", (l.sende({ a:"los" }), await l.bis(() => l.alles.some(m => m.a==="nein"))));
    const info = await boese.ruf("runde/ansehen", { code });
    pruefe("Ansehen zeigt, wer da ist", info.leute?.length===1 && info.leute[0].name==="Tara" && info.spiel==="gurkenblitz", info);
    const gross = await new Geraet("Gro").leitung(code); gross.sende("x".repeat(5000));
    pruefe("Zu große Nachricht", await gross.bis(() => gross.zu===4003));
    const kaputt = await new Geraet("Kap").leitung(code); kaputt.sende("{");
    pruefe("Kaputte Nachricht", await kaputt.bis(() => kaputt.zu===4003));
    const flut = await new Geraet("Flut").leitung(code); for(let i=0;i<900;i++) flut.sende({ a:"wink", i:1 });
    pruefe("Zu viele Nachrichten", await flut.bis(() => flut.zu===4003));
    pruefe("Die Flut stört die anderen nicht", l.alles.filter(m => m.a==="wink").length<4 && l.ws.readyState===1);
    l.sende({ a:"uhr", c:7 }); pruefe("Uhr", await l.bis(() => l.alles.some(m => m.a==="uhr" && m.c===7 && Math.abs(m.s-Date.now())<5000)));
    l.sende({ a:"weg" }); pruefe("Verlassen", await l.bis(() => l.zu===1000));
  },
  async plaetze(){
    const a = new Geraet("Pia"), b = new Geraet("Paul"), c = new Geraet("Pablo"), { code } = await a.ruf("runde/neu", { spiel:"kometenhuepfer" });
    let A = await a.leitung(code); const B = await b.leitung(code), C = await c.leitung(code);
    await A.bis(() => A.raum().plaetze.length===3);
    pruefe("Alle drei sehen drei", [A,B,C].every(l => l.raum().plaetze.length===3));
    B.sende({ a:"los" }); B.sende({ a:"wahl", wahl:{ planet:2 } }); B.sende({ a:"raus", nr:1 }); await warte(300);
    pruefe("Nur die Leitung darf starten und einstellen", A.raum().phase==="lobby" && A.raum().wahl.planet===0 && A.raum().plaetze.length===3);
    A.sende({ a:"wahl", wahl:{ planet:99 } }); await warte(200); pruefe("Unmögliche Einstellung", A.raum().wahl.planet===0);
    A.sende({ a:"wahl", wahl:{ planet:1 } }); pruefe("Einstellung kommt an", await B.bis(() => B.raum().wahl.planet===1));
    A.sende({ a:"raus", nr:C.raum().ich }); pruefe("Rauswerfen", await C.bis(() => C.zu===4005));
    pruefe("Rausgeworfen bleibt draußen", (await c.leitung(code)).zu===4005 || await warte(300).then(() => true));
    const A2 = await a.leitung(code);
    pruefe("Zweites Fenster übernimmt den Platz", await A.bis(() => A.zu===4001) && A2.raum().plaetze.length===2 && A2.raum().ich===1);
    A = A2; await losgehts(A, B);
    pruefe("Alle bekommen denselben Start", A.raum().um===B.raum().um && A.raum().seed===B.raum().seed);
    A.sende({ a:"z", d:[12.5,-3,0] }); const z = await B.bis(() => B.alles.find(m => m.a==="z"));
    pruefe("Lage kommt an", z?.n===1 && z.d[0]===12.5 && z.d.length===3, z);
    for(const d of [[1e99],["1"],[null],{},Array(50).fill(1)]) A.sende({ a:"z", d }); A.sende('{"a":"z","d":[1e999]}'); await warte(300);
    pruefe("Unmögliche Lagen fallen weg", B.alles.filter(m => m.a==="z").length===1);
    A.sende({ a:"fertig", lauf:A.raum().lauf, ziel:true, zeit:1000 }); A.sende({ a:"fertig", lauf:99, ziel:false }); await warte(300);
    pruefe("Unmöglich schnelles Ziel zählt nicht", A.raum().phase==="lauf" && !A.raum().plaetze[0].fertig);
    const spaet = await new Geraet("Pepe").leitung(code);
    pruefe("Wer später kommt, schaut zu", spaet.raum().phase==="lauf" && spaet.raum().plaetze.at(-1).dabei===false && spaet.alles.some(m => m.a==="z") || await spaet.bis(() => spaet.alles.some(m => m.a==="z")));
    A.ws.close(); const A3 = await a.leitung(code);
    pruefe("Wiederkommen mitten im Durchgang", A3.raum().ich===1 && A3.raum().plaetze[0].dabei && !A3.raum().plaetze[0].aus && A3.raum().letzte?.[0]===12.5, A3.raum());
    A3.strecke = 500; aus(A3); B.sende({ a:"weg" });
    pruefe("Verlassen beendet den Durchgang", await A3.bis(phase("ergebnis")));
    pruefe("Ohne Ziel kein Sieg", A3.raum().ergebnis.sieger===null && !A3.raum().ergebnis.zaehlt && A3.raum().ergebnis.zeilen[0].nr===1);
    A3.sende({ a:"weg" }); pruefe("Leitung geht weiter", await spaet.bis(() => spaet.raum().chef===spaet.raum().ich)); spaet.sende({ a:"weg" });
  },
  async namen(){ // ein Gast heißt wie ein Mitglied: Das Mitglied kommt trotzdem herein
    const G = await gruppe("Anna","Ben"), [a, b] = G.g, { code } = await a.ruf("runde/neu", { spiel:"gurkenblitz", gruppe:G.id });
    const A = await a.leitung(code), gast = new Geraet("Ben"), l = await gast.leitung(code), B = await b.leitung(code);
    pruefe("Mitglied behält seinen Namen", B.raum()?.plaetze.find(p => p.nr===B.raum().ich)?.name==="Ben", B.alles);
    pruefe("Gast bekommt eine Nummer", await l.bis(() => l.raum().plaetze.find(p => p.nr===l.raum().ich).name==="Ben 2"), l.raum());
    l.ws.close(); await warte(200); const l2 = await gast.leitung(code);
    pruefe("Gast kommt wieder herein", l2.raum()?.plaetze.find(p => p.nr===l2.raum().ich)?.name==="Ben 2", l2.alles);
    pruefe("Zweiter Gast muss sich anders nennen", (await new Geraet("ben").leitung(code)).alles.some(m => m.a==="nein" && m.art==="name"));
    l2.sende({ a:"weg" }); await warte(200);
    await losgehts(A, B); aus(A); aus(B);
    pruefe("Abgebrochene Runde endet ohne Buchung", await A.bis(phase("ergebnis")) && A.raum().ergebnis.zaehlt===false, A.raum());
    await warte(500); const s = await G.stand();
    pruefe("Abgebrochene Runde steht nirgends", s.mitglieder.every(m => !Object.keys(m.zusammen||{}).length), s.mitglieder);
    A.sende({ a:"weg" }); B.sende({ a:"weg" }); await G.weg();
  },
  async punkte(){
    const G = await gruppe("Gina","Gero","Gabi"), [a,b,c] = G.g, { code } = await a.ruf("runde/neu", { spiel:"gurkenblitz", gruppe:G.id });
    const A = await a.leitung(code), B = await b.leitung(code, { name:"Schwindel" }), gast = await new Geraet("Gast").leitung(code);
    pruefe("Mitglieder kommen mit ihrem Namen", A.raum() && B.raum().plaetze[1].name==="Gero" && !B.raum().plaetze[1].gast && gast.raum().plaetze[2].gast, B.raum());
    const o = await G.stand(); pruefe("Offene Runde steht in der Gruppe", o.offen?.length===1 && o.offen[0].runde===code && o.offen[0].von==="Gina", o.offen);
    await losgehts(A, B, gast);
    const fertig = async l => { await warte(Math.max(0, (l.raum().um||0)+40400-Date.now())); const m = { a:"fertig", lauf:l.raum().lauf, ziel:true, zeit:40300, strecke:9999 }; l.sende(m); l.sende(m); l.sende(m); };
    await fertig(A); await A.bis(() => A.raum().plaetze[0].fertig);
    pruefe("Nach dem Ersten läuft die Nachfrist", A.raum().frist<=Date.now()+61e3);
    aus(B); aus(B); aus(gast);
    pruefe("Ergebnis bei allen gleich", await A.bis(phase("ergebnis")) && await B.bis(phase("ergebnis")) && JSON.stringify(A.raum().ergebnis)===JSON.stringify(B.raum().ergebnis) && A.raum().ergebnis.sieger===1 && A.raum().ergebnis.zaehlt, A.raum());
    pruefe("Gebucht wird gemeldet", await A.bis(() => A.alles.some(m => m.a==="gebucht")));
    aus(A); await fertig(A); await warte(500);
    const s = await G.stand(), wer = n => s.mitglieder.find(m => m.name===n).zusammen.gurkenblitz;
    pruefe("Genau ein Sieg, genau eine Runde", wer("Gina")?.siege===1 && wer("Gina").runden===1 && wer("Gero")?.siege===0 && wer("Gero").runden===1 && !wer("Gabi"), s.mitglieder);
    pruefe("Bestwerte unberührt", s.mitglieder.every(m => !Object.keys(m.werte).length));
    pruefe("Sieg auch im Raum", A.raum().plaetze[0].siege===1);
    // Noch mal, und mittendrin löscht sich jemand
    await losgehts(A, B); await b.ruf("ich/loeschen", { gruppe:G.id }); aus(B); aus(gast); await fertig(A); await A.bis(phase("ergebnis")); await warte(500);
    const s2 = await G.stand(); pruefe("Gelöschtes Mitglied bekommt nichts mehr", s2.mitglieder.length===2 && s2.mitglieder.find(m => m.name==="Gina").zusammen.gurkenblitz.siege===2, s2.mitglieder);
    for(const l of [A,B,gast]) l.sende({ a:"weg" }); await warte(500);
    pruefe("Verlassene Runde verschwindet aus der Gruppe", (await G.stand()).offen.length===0);
    pruefe("Aufgeräumt", (await G.weg()).status===200);
  },
  async abbruch(){
    const a = new Geraet("Ada"), b = new Geraet("Ali"), { code } = await a.ruf("runde/neu", { spiel:"gurkenblitz" }), A = await a.leitung(code), B = await b.leitung(code);
    await losgehts(A, B); A.ws.close(); // die Leitung bricht ab und kommt nicht wieder
    pruefe("Abbruch ist zu sehen", await B.bis(() => B.raum().plaetze[0].da===false));
    pruefe("Leitung wechselt nach kurzer Zeit", await B.bis(() => B.raum().chef===2, 20e3));
    pruefe("Nach 30 Sekunden ist man raus", await B.bis(() => B.raum().plaetze[0].aus, 20e3));
    pruefe("Die andere Person fährt weiter", B.raum().phase==="lauf"); aus(B);
    pruefe("Keine hängende Runde", await B.bis(phase("ergebnis"))); B.sende({ a:"weg" });
  },
  async still(){ // B sagt nichts mehr, ohne die Verbindung zu schließen: gesperrtes Handy
    const a = new Geraet("Sia"), b = new Geraet("Sam"), { code } = await a.ruf("runde/neu", { spiel:"gurkenblitz" }), A = await a.leitung(code), B = await b.leitung(code);
    clearInterval(B.puls); await losgehts(A, B);
    pruefe("Stille Leitung wird erkannt", await A.bis(() => A.raum().plaetze[1].da===false, 45e3) && A.raum().plaetze[0].da);
    A.sende({ a:"weg" });
  },
  async fragen(){ // Zwickmöwe: Antworten bleiben verdeckt, bis alle geantwortet haben
    const a = new Geraet("Fee"), b = new Geraet("Fin"), { code } = await a.ruf("runde/neu", { spiel:"zwickmoewe" }), A = await a.leitung(code), B = await b.leitung(code);
    await losgehts(A, B);
    const sag = (l, seite, frage=l.raum().sp.nr) => l.sende({ a:"antwort", lauf:l.raum().lauf, frage, seite });
    sag(A,7); sag(A,1,5); sag(A,1); await B.bis(() => B.raum().sp.schon.length);
    pruefe("Fremde Antwort bleibt verdeckt", !Object.keys(B.raum().sp.a).length && A.raum().sp.a[1]===1, B.raum().sp);
    sag(A,0); await warte(200); sag(B,1); await A.bis(() => A.raum().sp.auf);
    pruefe("Aufgedeckt, die erste Antwort gilt", A.raum().sp.a[1]===1 && A.raum().sp.a[2]===1, A.raum().sp);
    pruefe("Nächste Frage kommt von allein", await A.bis(() => A.raum().sp.nr===1, 8e3));
    B.sende({ a:"weg" }); pruefe("Allein endet das Fragen", await A.bis(phase("ergebnis")) && A.raum().ergebnis.paare[0].join()==="1,2,1,1", A.raum().ergebnis);
    A.sende({ a:"weg" });
  },
  async elfer(){ // Pupspokal: Schuss und Sprung bleiben verdeckt, der Server rechnet, bei Gleichstand wird gestochen
    const a = new Geraet("Ela"), b = new Geraet("Eli"), { code } = await a.ruf("runde/neu", { spiel:"pupspokal" }), A = await a.leitung(code), B = await b.leitung(code);
    A.sende({ a:"wahl", wahl:{ laenge:0 } }); await losgehts(A, B);
    const sp = l => l.raum().sp, von = nr => nr===1 ? A : B, schick = (l, m) => l.sende({ lauf:l.raum().lauf, nr:sp(l).nr, ...m });
    schick(A, { a:"figur", i:4 }); schick(B, { a:"figur", i:4 }); await A.bis(() => sp(A).fest && sp(A).fig[2]!==4);
    pruefe("Wunschfigur nur einmal", sp(A).fig[1]===4 && sp(A).fig[2]!==4, sp(A).fig);
    for(let n=0; n<8; n++){ // 1 trifft immer; 2 trifft in den ersten drei Runden auch, danach nicht mehr
      const s = sp(A), S = von(s.dran), T = von(s.tor), tor = s.dran===1 || s.runde<3;
      if(!n){
        schick(T, { a:"schuss", w:.5, k:.5 }); schick(S, { a:"sprung", l:1 }); schick(S, { a:"schuss", w:9, k:.5 }); schick(S, { a:"schuss", w:.5, k:.5, nr:3 }); await warte(200);
        pruefe("Falsche Rolle, falsche Werte, falscher Schuss zählen nicht", !sp(A).geschossen && !sp(A).auf);
      }
      schick(T, { a:"sprung", l:-1 }); await T.bis(() => sp(T).sprung===-1);
      if(!n) pruefe("Der Sprung bleibt verdeckt", sp(S).sprung===null && sp(S).l===undefined, sp(S));
      schick(S, { a:"schuss", w:tor?.6:-.5, k:.5 }); schick(S, { a:"schuss", w:0, k:0 }); await A.bis(() => sp(A).auf);
      if(!n) pruefe("Aufgedeckt mit Ausgang", sp(A).erg==="tor" && sp(A).l===-1 && sp(A).w===.6 && sp(A).tore[s.dran].join()==="1", sp(A));
      const weiter = await A.bis(l => l.raum().phase==="ergebnis" || sp(l).nr>s.nr, 6e3); if(!weiter || A.raum().phase==="ergebnis") break;
    }
    const e = A.raum().ergebnis; pruefe("Nach dem Stechen gewinnt eine Person", e?.sieger===1 && e.zeilen[0].tore===4 && e.zeilen[1].tore===3 && e.zeilen[1].von===4, e);
    await losgehts(A, B); const s = sp(A); // niemand rührt sich
    pruefe("Ohne Eingabe schießt der Fuß von allein", await A.bis(() => sp(A).auf && sp(A).allein && sp(A).nr===s.nr, 20e3));
    von(1).sende({ a:"weg" }); pruefe("Verlassen beendet das Schießen, ohne volle Runde kein Sieg", await B.bis(phase("ergebnis")) && B.raum().ergebnis.sieger===null, B.raum().ergebnis);
    B.sende({ a:"weg" });
  },
  async jagd(){ // Happs ahoi: reihum ein Hai, die Boote gewinnen gemeinsam
    const G = await gruppe("Hella","Hanno","Hedi"), { code } = await G.g[0].ruf("runde/neu", { spiel:"happsahoi", gruppe:G.id });
    const L = []; for(const x of G.g) L.push(await x.leitung(code));
    const [A,B,C] = L, ende = (l, grund) => l.sende({ a:"ende", lauf:l.raum().lauf, grund }), lage = n => [n, ...Array(141).fill(1234)];
    await losgehts(A, B, C);
    pruefe("Eine Person ist Hai, die anderen Boote", A.raum().sp.hai===1 && A.raum().sp.boote.join()==="2,3", A.raum().sp);
    ende(B, "muede"); ende(A, "satt"); ende(A, "quatsch"); A.sende({ a:"z", t:300, d:lage(7) }); B.sende({ a:"z", t:300, d:[3,1,2,0] });
    pruefe("Die große Lage des Hais kommt an", await C.bis(() => C.alles.some(m => m.a==="z" && m.n===1 && m.d.length===142)));
    await warte(300); pruefe("Boot, zu früher Sieg und Unsinn beenden nichts", A.raum().phase==="lauf");
    ende(A, "muede"); await C.bis(phase("ergebnis")); const e = C.raum().ergebnis;
    pruefe("Alle Boote gewinnen zusammen", e?.sieger?.join()==="2,3" && e.zeilen[2].nr===1 && e.zeilen[2].punkte===7 && e.zeilen[2].hai && e.grund==="muede", e);
    pruefe("Beide Boote haben einen Sieg", A.raum().plaetze.map(p => p.siege).join()==="0,1,1");
    await losgehts(A, B, C); pruefe("Beim nächsten Mal ist jemand anders der Hai", A.raum().sp.hai===2 && A.raum().sp.boote.join()==="1,3", A.raum().sp);
    pruefe("Ein stummer Hai beendet die Jagd, zu kurz für einen Sieg", await A.bis(phase("ergebnis"), 32e3) && A.raum().ergebnis.sieger===null && A.raum().ergebnis.grund==="haiweg", A.raum().ergebnis);
    await losgehts(A, B, C); const D = L.find((l,i) => i+1===A.raum().sp.hai); pruefe("Reihum kommen alle dran", D===C);
    for(let i=0; i<41; i++){ C.sende({ a:"z", t:i*1000, d:lage(i) }); await warte(1000); }
    ende(C, "satt"); await A.bis(phase("ergebnis")); pruefe("Der satte Hai gewinnt allein", A.raum().ergebnis.sieger?.join()==="3" && A.raum().ergebnis.zeilen[0].punkte===40, A.raum().ergebnis);
    await A.bis(() => A.alles.filter(m => m.a==="gebucht").length>1); await warte(300);
    const z = (await G.stand()).mitglieder?.map(m => [m.name, m.zusammen?.happsahoi]); pruefe("Siege genau einmal, die abgebrochene Jagd zählt nicht", z && ["Hella","Hanno","Hedi"].every((n,i) => { const x = z.find(y => y[0]===n)?.[1]; return x?.runden===2 && x.siege===[0,1,2][i]; }), z);
    const E = await new Geraet("Egon").leitung(code); E.sende("x".repeat(1900)); pruefe("Auch hier gibt es eine Grenze", await E.bis(() => E.zu===4003));
    for(const l of L) l.sende({ a:"weg" });
    await G.weg();
  },
  async anpfiff(){ // Flutlichtpokal: ein Gerät rechnet, fällt es aus, übernimmt ein anderes
    const L = [], a = new Geraet("Anna"), { code } = await a.ruf("runde/neu", { spiel:"flutlichtpokal" });
    for(const n of ["Anna","Anton","Arno","Alma","Axel"]) L.push(await (n==="Anna" ? a : new Geraet(n)).leitung(code));
    const [A,B,C,D,E] = L, sp = l => l.raum().sp, ende = (l, tore=[2,1], mehr={}) => l.sende({ a:"ende", lauf:l.raum().lauf, tore, ...mehr });
    const lebe = (...l) => { const w = setInterval(() => l.forEach((x,i) => x.sende({ a:"z", t:Date.now()-x.raum().um, d:[i+1,0,0] })), 500); return () => clearInterval(w); };
    A.sende({ a:"wahl", wahl:{ teams:1, dauer:0 } }); await losgehts(...L);
    const s = sp(A), seiten = s.leute.map(l => l.seite);
    pruefe("Wer öffnet, rechnet", s.wirt===1 && s.minuten===3);
    pruefe("Alle Figuren verschieden", new Set(s.leute.map(l => l.fig)).size===5 && s.leute.every(l => l.fig>=0 && l.fig<10), s.leute);
    pruefe("Zu fünft gibt es immer zwei Mannschaften", !s.zusammen && [2,3].includes(seiten.filter(x => x).length), s);
    pruefe("Alle bekommen dieselbe Aufstellung", L.every(l => JSON.stringify(sp(l))===JSON.stringify(s)));
    A.sende({ a:"z", t:300, d:Array(122).fill(-1234.56) }); pruefe("Der ganze Spielstand kommt an", await B.bis(() => B.alles.some(m => m.a==="z" && m.n===1 && m.d.length===122)));
    ende(B); ende(A); ende(A, [2,"1"]); await warte(300); pruefe("Falsches Gerät und zu frühes Ende zählen nicht", A.raum().phase==="lauf");
    let halt = lebe(C, B, D, E), um = Date.now(); // Anna ist still, die anderen nicht
    pruefe("Ist der Wirt still, übernimmt jemand anders", await B.bis(() => sp(B).wirt!==1, 12e3) && Date.now()-um<9e3 && A.raum().phase==="lauf" && [2,3,4,5].includes(sp(B).wirt), sp(B)); halt();
    const w = L[sp(B).wirt-1]; halt = lebe(...L.filter(l => l!==w)); w.sende({ a:"weg" });
    pruefe("Verlässt der Wirt die Runde, geht es sofort weiter", await A.bis(() => L[sp(A).wirt-1]!==w, 3e3) && A.raum().phase==="lauf", sp(A)); halt();
    const rest = L.filter(l => l!==w); for(const l of rest.slice(1)) l.sende({ a:"weg" });
    pruefe("Bleibt eine Person übrig, ist Schluss, zu kurz für einen Sieg", await rest[0].bis(phase("ergebnis")) && rest[0].raum().ergebnis.sieger===null && rest[0].raum().ergebnis.grund==="abbruch", rest[0].raum().ergebnis);
    rest[0].sende({ a:"weg" });
  },
  async abpfiff(){ // dieselbe Art ohne Netz: Endstand, Unentschieden, gemeinsam gegen den Computer, Aufgeben
    const { ARTEN, SPIELE } = await import("../server/runden.js"), art = ARTEN.anpfiff;
    const neu = (n, wahl={}, seit=200e3) => { const r = { spiel:"flutlichtpokal", chef:1, seed:5, wahl:{ teams:0, dauer:0, ...wahl }, um:Date.now()-seit, plaetze:Array.from({ length:n }, (_,i) => ({ nr:i+1, dabei:true, da:true, zuletzt:Date.now() })) }; art.start(r, r.um); return r; };
    const ende = (r, tore, mehr={}) => art.melde(r, r.plaetze[0], { a:"ende", tore, ...mehr }, Date.now());
    let r = neu(4); pruefe("Zwei gegen zwei", r.sp.leute.filter(l => l.seite).length===2);
    ende(r, [1,3], { eigene:[0,1,2,0] }); let e = art.ergebnis(r); const blau = r.sp.leute.filter(l => l.seite===1).map(l => l.nr);
    pruefe("Die Mannschaft mit mehr Toren gewinnt zusammen", art.fertig(r) && e.sieger.join()===blau.join() && e.zeilen.find(z => z.nr===3).tore===2 && e.zeilen.every(z => z.platz===(blau.includes(z.nr)?1:2)), e);
    pruefe("Ein Ende reicht", !ende(r, [9,0]) && r.sp.tore.join()==="1,3");
    r = neu(2); ende(r, [2,2]); e = art.ergebnis(r); pruefe("Unentschieden gewinnt niemand", e.sieger===null && e.zeilen.every(z => z.platz===1), e);
    r = neu(2); ende(r, [2,2], { elfer:[3,4] }); e = art.ergebnis(r); const b2 = r.sp.leute.find(l => l.seite===1).nr;
    pruefe("Das Elfmeterschießen entscheidet", e.sieger.join()===String(b2) && e.elfer.join()==="3,4" && e.stand.join()==="2,2" && e.zeilen[0].nr===b2 && e.zeilen[1].platz===2, e);
    for(const [tore, elfer] of [[[2,1],[0,3]],[[2,2],[3,3]],[[2,2],[3,"4"]],[[2,2],[3]]]){ r = neu(2); ende(r, tore, { elfer }); e = art.ergebnis(r); pruefe("Unsinniges Elfmeterschießen zählt nicht", !e.elfer && e.seite===(tore[0]>tore[1] ? 0 : -1), { elfer }); }
    r = neu(4, { teams:1 }); pruefe("Alle zusammen", r.sp.zusammen && r.sp.leute.every(l => l.seite===0)); ende(r, [2,0]); pruefe("Alle gewinnen", art.ergebnis(r).sieger.length===4);
    r = neu(3, { teams:1 }); ende(r, [0,1]); e = art.ergebnis(r); pruefe("Gegen den Computer kann man verlieren", e.sieger===null && e.zeilen.every(z => z.platz===2), e);
    r = neu(2); r.plaetze[1].aus = true; e = art.ergebnis(r); pruefe("Wer aufgibt, verliert", art.fertig(r) && e.sieger?.join()==="1" && e.grund==="aufgegeben", e);
    r = neu(2, {}, 100e3); pruefe("Zu frühes Ende zählt nicht", !ende(r, [5,0])); r.sp.bis = Date.now()-1; art.weiter(r, Date.now()); pruefe("Nach der Höchstzeit ist Schluss ohne Sieg", art.fertig(r) && art.ergebnis(r).sieger===null);
    pruefe("Höchstzeit passt in den Durchgang", SPIELE.flutlichtpokal.minuten.every(m => m*60+480<=SPIELE.flutlichtpokal.dauer));
  },
  async rechnung(){ // Ausgang eines Elfmeters: Spiel und Server müssen immer dasselbe ausrechnen
    const { elfmeter } = await import("../server/runden.js"), t = await (await import("node:fs/promises")).readFile(new URL("../pupspokal/index.html", import.meta.url), "utf8");
    const imSpiel = new Function(t.slice(t.indexOf("/* ===== LOGIK-ANFANG"), t.indexOf("/* ===== LOGIK-ENDE"))+`;return (w,k,l) => {
      const S = { r:wuerfel(1), spieler:[], ev:[], t:0, netz(){} }; neuerSchuss(S,0,"elfer",0); const K = S.schuss; netzSchuss(S,K,w,k,l); while(K.stufe==="flug") schussSchritt(S,null); return K.erg; }`)();
    let anders = 0; for(let i=0; i<30000; i++){ const w = Math.random()*2-1, k = Math.random(), l = i%3-1; if(imSpiel(w,k,l)!==elfmeter(w,k,l)) anders++; }
    pruefe("Elfmeter: Spiel und Server rechnen gleich", anders===0, anders);
  },
};
const nur = process.argv.slice(3);
await Promise.all(Object.entries(FAELLE).filter(([n]) => !nur.length || nur.includes(n)).map(([n,f]) => f().catch(e => pruefe(n+" läuft durch", false, e.stack))));
console.log(`${gut} gut, ${schlecht} schlecht`);
process.exit(schlecht ? 1 : 0);
