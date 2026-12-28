/* Server der Rangliste: Cloudflare Pages Function mit einer D1-Datenbank (Bindung DB).
   Wer man ist, steht in einem Cookie, den JavaScript nicht lesen kann. In der Datenbank liegt nur sein Hash. */
import { WERTUNGEN, FIGUREN, GRENZEN } from "../../server/regeln.js";

const TAG = 86400;
const jetzt = () => Math.floor(Date.now()/1000), heute = () => Math.floor(jetzt()/TAG);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2,"0")).join("");
const hash = async t => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
const zufall = n => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
const eins = liste => liste[crypto.getRandomValues(new Uint32Array(1))[0]%liste.length];

class Fehler extends Error { constructor(status, art, text, kopf={}){ super(text); Object.assign(this,{status,art,kopf}); } }
const antwort = (inhalt, status=200, kopf={}) => new Response(JSON.stringify(inhalt), { status,
  headers:{ "content-type":"application/json; charset=utf-8", "cache-control":"no-store", "x-content-type-options":"nosniff", ...kopf } });

const gruppenname = () => "Die "+eins(["Turbo","Blubber","Glitzer","Donner","Kometen","Pups","Zitter","Wackel","Raketen","Knatter","Schlummer","Konfetti"])
  +"-"+eins(["Gurken","Möwen","Haie","Farne","Krebse","Robben","Eintöpfe","Schneemänner","Drachen","Klötze","Pokale","Bananen"]);

/* ---------- Prüfen ---------- */
export function pruefeName(roh){
  if(typeof roh!=="string" || roh.length>200) throw new Fehler(400,"name","Der Spitzname passt so nicht.");
  const name = roh.normalize("NFC").trim().replace(/\s+/g," "), laenge = [...name].length;
  if(laenge<2) throw new Fehler(400,"name","Der Spitzname braucht mindestens 2 Zeichen.");
  if(laenge>16) throw new Fehler(400,"name","Der Spitzname darf höchstens 16 Zeichen haben.");
  if(!/^[\p{L}\p{N}][\p{L}\p{N} ._!'-]*$/u.test(name)) throw new Fehler(400,"name","Im Spitznamen gehen nur Buchstaben, Zahlen, Leerzeichen und . _ ! ' -");
  if((name.match(/\p{N}/gu)||[]).length>4) throw new Fehler(400,"name","Bitte höchstens 4 Ziffern, damit keine Telefonnummer im Namen landet.");
  return name;
}
const pruefeFigur = f => { if(!FIGUREN.includes(f)) throw new Fehler(400,"figur","Diese Figur gibt es nicht."); return f; };
const pruefeCode = c => { if(typeof c!=="string" || !/^[\w-]{22}$/.test(c)) throw new Fehler(404,"link","Dieser Link gilt nicht mehr. Lass dir einen neuen schicken."); return c; };
const pruefeId = i => { if(typeof i!=="string" || !/^[\w-]{12}$/.test(i)) throw new Fehler(400,"id","Das hat nicht geklappt."); return i; };

async function koerper(request){
  if(!/^application\/json\b/.test(request.headers.get("content-type")||"")) throw new Fehler(415,"format","Nur JSON.");
  const text = await request.text();
  if(text.length>4000) throw new Fehler(413,"format","Zu viel auf einmal.");
  let k; try { k = JSON.parse(text); } catch { throw new Fehler(400,"format","Das war kein JSON."); }
  if(!k || typeof k!=="object" || Array.isArray(k)) throw new Fehler(400,"format","Das hat nicht geklappt.");
  return k;
}

/* ---------- Bremse ---------- */
let salz = { tag:0, wert:"" };
async function tagessalz(db){
  const tag = heute();
  if(salz.tag===tag) return salz.wert;
  const neu = await db.prepare("INSERT OR IGNORE INTO salz (tag,wert) VALUES (?,?)").bind(tag, zufall(16)).run();
  const { wert } = await db.prepare("SELECT wert FROM salz WHERE tag=?").bind(tag).first();
  if(neu.meta.changes) await aufraeumen(db, tag); // die erste Anfrage des Tages räumt auf
  salz = { tag, wert };
  return wert;
}
async function aufraeumen(db, tag){
  const alt = "(SELECT id FROM gruppen WHERE aktiv<?1)", grenze = tag-GRENZEN.tageOhneBesuch;
  await db.batch([
    db.prepare("DELETE FROM salz WHERE tag<?").bind(tag),
    db.prepare("DELETE FROM bremse WHERE bis<?").bind(jetzt()),
    db.prepare(`DELETE FROM werte WHERE spieler IN (SELECT id FROM spieler WHERE gruppe IN ${alt})`).bind(grenze),
    db.prepare(`DELETE FROM spieler WHERE gruppe IN ${alt}`).bind(grenze),
    db.prepare("DELETE FROM gruppen WHERE aktiv<?").bind(grenze),
  ]);
}
function adresse(request){
  const ip = request.headers.get("cf-connecting-ip") || "lokal";
  return ip.includes(":") ? ip.split(":").slice(0,4).join(":") : ip; // bei IPv6 zählt der ganze Anschluss
}
/* grenzen: [Name, wer, wie oft, in wie vielen Sekunden] */
async function bremse(db, grenzen){
  const s = await tagessalz(db), t = jetzt();
  const zeilen = await Promise.all(grenzen.map(async ([art,wer,,dauer]) => {
    const fenster = Math.floor(t/dauer);
    return db.prepare("INSERT INTO bremse (schluessel,anzahl,bis) VALUES (?,1,?) ON CONFLICT(schluessel) DO UPDATE SET anzahl=anzahl+1 RETURNING anzahl")
      .bind((await hash(`${s}|${art}|${wer}|${fenster}`)).slice(0,32), (fenster+1)*dauer);
  }));
  const erg = await db.batch(zeilen);
  erg.forEach((e,i) => { const [,,hoechstens,dauer] = grenzen[i];
    if(e.results[0].anzahl>hoechstens) throw new Fehler(429,"zuviel","Das waren zu viele Versuche. Mach kurz Pause und probier es dann noch mal.",{ "retry-after":String(dauer-t%dauer) }); });
}

/* ---------- Wer bin ich ---------- */
const keksname = url => url.protocol==="https:" ? "__Host-rangliste" : "rangliste";
function leseSchluessel(request, url){
  const treffer = (request.headers.get("cookie")||"").split(/;\s*/).find(c => c.startsWith(keksname(url)+"="));
  const wert = treffer?.slice(keksname(url).length+1);
  return wert && /^[\w-]{43}$/.test(wert) ? wert : null;
}
const keks = (url, wert) => ({ "set-cookie":`${keksname(url)}=${wert||""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${wert?400*TAG:0}${url.protocol==="https:"?"; Secure":""}` });

/* ---------- Stand ---------- */
async function stand(db, geheim){
  if(!geheim) return { gruppen:[] };
  const meine = "(SELECT gruppe FROM spieler WHERE geheim=?1)", tag = heute();
  const [g,s,w] = await db.batch([
    db.prepare(`SELECT id,code,name,aktiv FROM gruppen WHERE id IN ${meine}`).bind(geheim),
    db.prepare(`SELECT id,gruppe,name,figur,chef,geheim=?1 AS ich FROM spieler WHERE gruppe IN ${meine} ORDER BY nr`).bind(geheim),
    db.prepare(`SELECT spieler,wertung,wert FROM werte WHERE spieler IN (SELECT id FROM spieler WHERE gruppe IN ${meine})`).bind(geheim),
  ]);
  if(g.results.some(x => x.aktiv<tag)) await db.prepare(`UPDATE gruppen SET aktiv=?2 WHERE id IN ${meine} AND aktiv<?2`).bind(geheim,tag).run();
  const werte = {};
  for(const { spieler,wertung,wert } of w.results) (werte[spieler] ||= {})[wertung] = wert;
  const nr = id => s.results.findIndex(x => x.gruppe===id && x.ich);
  return { wertungen:WERTUNGEN, gruppen: g.results.sort((a,b) => nr(a.id)-nr(b.id)).map(({ id,code,name }) => {
    const leute = s.results.filter(x => x.gruppe===id);
    return { id, code, name, ich:leute.find(x => x.ich).id,
      mitglieder: leute.map(x => ({ id:x.id, name:x.name, figur:x.figur, chef:!!x.chef, werte:werte[x.id]||{} })) };
  }) };
}
async function ichIn(db, geheim, gruppe){
  const ich = geheim && await db.prepare("SELECT id,gruppe,chef FROM spieler WHERE geheim=? AND gruppe=?").bind(geheim, pruefeId(gruppe)).first();
  if(!ich) throw new Fehler(403,"fremd","In dieser Gruppe bist du nicht.");
  return ich;
}
async function nurChef(db, geheim, gruppe){
  const ich = await ichIn(db, geheim, gruppe);
  if(!ich.chef) throw new Fehler(403,"chef","Das darf nur, wer die Gruppe leitet.");
  return ich;
}
const nameVergeben = e => /UNIQUE constraint failed: spieler\.gruppe, spieler\.name_klein/.test(e?.message) ? new Fehler(409,"name","Den Spitznamen gibt es in der Gruppe schon.") : e;

/* ---------- Was man tun kann ---------- */
const AKTIONEN = {
  async "gruppe/neu"({ db, k, geheim, wer }){
    const name = pruefeName(k.name), figur = pruefeFigur(k.figur), { n } = await db.prepare("SELECT count(*) AS n FROM spieler WHERE geheim=?").bind(geheim).first();
    if(n>=GRENZEN.gruppen) throw new Fehler(409,"voll",`Mehr als ${GRENZEN.gruppen} Gruppen gehen nicht.`);
    await bremse(db, [["neu",wer,20,3600]]); // erst jetzt, damit Tippfehler im Namen nicht mitzählen
    const id = zufall(9);
    await db.batch([
      db.prepare("INSERT INTO gruppen (id,code,name,aktiv) VALUES (?,?,?,?)").bind(id, zufall(16), gruppenname(), heute()),
      db.prepare("INSERT INTO spieler (id,gruppe,geheim,name,name_klein,figur,chef) VALUES (?,?,?,?,?,?,1)").bind(zufall(9), id, geheim, name, name.toLowerCase(), figur),
    ]);
    return { gruppe:id };
  },
  /* Vorschau hinter dem Einladungslink: nur Name und Größe der Gruppe, bei einer Herausforderung dazu, wer einen herausfordert */
  async "gruppe/ansehen"({ db, k, geheim }){
    const g = await db.prepare("SELECT id,name,(SELECT count(*) FROM spieler WHERE gruppe=gruppen.id) AS anzahl FROM gruppen WHERE code=?").bind(pruefeCode(k.code)).first();
    if(!g) pruefeCode(null);
    const dabei = !!(geheim && await db.prepare("SELECT 1 FROM spieler WHERE gruppe=? AND geheim=?").bind(g.id, geheim).first());
    const wertung = WERTUNGEN.find(w => w.id===k.wertung);
    const von = wertung && typeof k.von==="string" ? await db.prepare("SELECT s.id,s.name,s.figur,w.wert FROM spieler s JOIN werte w ON w.spieler=s.id AND w.wertung=? WHERE s.id=? AND s.gruppe=?").bind(wertung.id, k.von, g.id).first() : null;
    return { gruppe:{ id:g.id, name:g.name, anzahl:g.anzahl, voll:g.anzahl>=GRENZEN.mitglieder, dabei }, duell: von ? { wertung, von } : null, ohneStand:true };
  },
  async "gruppe/beitreten"({ db, k, geheim }){
    const code = pruefeCode(k.code), g = await db.prepare("SELECT id FROM gruppen WHERE code=?").bind(code).first();
    if(!g) pruefeCode(null);
    if(await db.prepare("SELECT 1 FROM spieler WHERE gruppe=? AND geheim=?").bind(g.id, geheim).first()) return { gruppe:g.id };
    const name = pruefeName(k.name), figur = pruefeFigur(k.figur), { n } = await db.prepare("SELECT count(*) AS n FROM spieler WHERE geheim=?").bind(geheim).first();
    if(n>=GRENZEN.gruppen) throw new Fehler(409,"voll",`Mehr als ${GRENZEN.gruppen} Gruppen gehen nicht.`);
    let erg;
    try {
      erg = await db.prepare(`INSERT INTO spieler (id,gruppe,geheim,name,name_klein,figur) SELECT ?1,?2,?3,?4,?5,?6
        WHERE (SELECT count(*) FROM spieler WHERE gruppe=?2)<?7 AND EXISTS (SELECT 1 FROM gruppen WHERE id=?2 AND code=?8)`)
        .bind(zufall(9), g.id, geheim, name, name.toLowerCase(), figur, GRENZEN.mitglieder, code).run();
    } catch(e){
      if(/spieler\.gruppe, spieler\.geheim/.test(e?.message)) return { gruppe:g.id }; // zweimal schnell getippt
      throw nameVergeben(e);
    }
    if(!erg.meta.changes) throw new Fehler(409,"voll",`Die Gruppe ist voll. Mehr als ${GRENZEN.mitglieder} gehen nicht.`);
    return { gruppe:g.id };
  },
  async "ich/aendern"({ db, k, geheim }){
    const ich = await ichIn(db, geheim, k.gruppe), name = pruefeName(k.name), figur = pruefeFigur(k.figur);
    try { await db.prepare("UPDATE spieler SET name=?,name_klein=?,figur=? WHERE id=?").bind(name, name.toLowerCase(), figur, ich.id).run(); }
    catch(e){ throw nameVergeben(e); }
    return {};
  },
  /* Eigenen Eintrag löschen. Geht die Leitung, übernimmt, wer am längsten dabei ist. Die letzte Person nimmt die Gruppe mit. */
  async "ich/loeschen"({ db, k, geheim }){
    const { id, gruppe } = await ichIn(db, geheim, k.gruppe);
    await db.batch([
      db.prepare("DELETE FROM werte WHERE spieler=?").bind(id),
      db.prepare("DELETE FROM spieler WHERE id=?").bind(id),
      db.prepare(`UPDATE spieler SET chef=1 WHERE nr=(SELECT min(nr) FROM spieler WHERE gruppe=?1) AND NOT EXISTS (SELECT 1 FROM spieler WHERE gruppe=?1 AND chef=1)`).bind(gruppe),
      db.prepare("DELETE FROM gruppen WHERE id=?1 AND NOT EXISTS (SELECT 1 FROM spieler WHERE gruppe=?1)").bind(gruppe),
    ]);
    return {};
  },
  /* Jemanden entfernen. Der alte Einladungslink gilt danach nicht mehr, sonst wäre die Person gleich wieder da. */
  async "mitglied/entfernen"({ db, k, geheim }){
    const ich = await nurChef(db, geheim, k.gruppe), wen = pruefeId(k.id);
    if(wen===ich.id) throw new Fehler(400,"id","Dich selbst löschst du über „Mein Eintrag“.");
    if(!await db.prepare("SELECT 1 FROM spieler WHERE id=? AND gruppe=?").bind(wen, ich.gruppe).first()) throw new Fehler(404,"id","Diese Person ist nicht mehr dabei.");
    await db.batch([
      db.prepare("DELETE FROM werte WHERE spieler=?").bind(wen),
      db.prepare("DELETE FROM spieler WHERE id=?").bind(wen),
      db.prepare("UPDATE gruppen SET code=? WHERE id=?").bind(zufall(16), ich.gruppe),
    ]);
    return {};
  },
  async "gruppe/loeschen"({ db, k, geheim }){
    const { gruppe } = await nurChef(db, geheim, k.gruppe);
    await db.batch([
      db.prepare("DELETE FROM werte WHERE spieler IN (SELECT id FROM spieler WHERE gruppe=?)").bind(gruppe),
      db.prepare("DELETE FROM spieler WHERE gruppe=?").bind(gruppe),
      db.prepare("DELETE FROM gruppen WHERE id=?").bind(gruppe),
    ]);
    return {};
  },
  /* Bestwerte melden. Es zählt immer der höchste, doppelt gemeldet ändert also nichts. */
  async "werte"({ db, k, geheim }){
    if(!k.werte || typeof k.werte!=="object" || Array.isArray(k.werte)) throw new Fehler(400,"werte","Da waren keine Werte dabei.");
    const gut = [], abgelehnt = [], eintraege = Object.entries(k.werte).slice(0,50);
    for(const [id,wert] of eintraege){
      const w = WERTUNGEN.find(x => x.id===id);
      if(w && Number.isInteger(wert) && wert>=w.min && wert<=w.max) gut.push([id,wert]); else abgelehnt.push(id);
    }
    if(!gut.length && abgelehnt.length) throw new Fehler(400,"werte","Diese Punkte sind im Spiel nicht möglich.");
    if(gut.length && geheim) await db.batch(gut.map(([id,wert]) =>
      db.prepare("INSERT INTO werte (spieler,wertung,wert) SELECT id,?2,?3 FROM spieler WHERE geheim=?1 ON CONFLICT(spieler,wertung) DO UPDATE SET wert=excluded.wert WHERE excluded.wert>wert").bind(geheim,id,wert)));
    return { abgelehnt };
  },
};

export async function onRequest({ request, env, params }){
  const url = new URL(request.url), pfad = [params.pfad].flat().join("/");
  try {
    const db = env.DB; let schluessel = leseSchluessel(request, url);
    if(request.method==="GET" && pfad==="stand"){
      if(!schluessel) return antwort({ gruppen:[] });
      const geheim = await hash(schluessel), s = await stand(db, geheim);
      return antwort(s, 200, keks(url, s.gruppen.length ? schluessel : ""));
    }
    const tun = Object.hasOwn(AKTIONEN, pfad) && AKTIONEN[pfad];
    if(!tun) throw new Fehler(404,"weg","Das gibt es hier nicht.");
    if(request.method!=="POST") throw new Fehler(405,"weg","So geht das nicht.",{ allow:"POST" });
    if(request.headers.get("origin")!==url.origin) throw new Fehler(403,"herkunft","Das geht nur von der Spieleseite aus.");
    const wer = adresse(request), grenzen = [["alles",wer,600,600]];
    if(pfad==="gruppe/ansehen" || pfad==="gruppe/beitreten") grenzen.push(["einladung",wer,120,3600]);
    if(schluessel) grenzen.push([pfad==="werte"?"werte":"tun", schluessel, 60, 600]);
    await bremse(db, grenzen);
    const k = await koerper(request);
    let geheim = schluessel && await hash(schluessel);
    if(!schluessel && (pfad==="gruppe/neu" || pfad==="gruppe/beitreten")){ schluessel = zufall(32); geheim = await hash(schluessel); }
    const erg = await tun({ db, k, geheim, wer });
    if(erg.ohneStand){ delete erg.ohneStand; return antwort(erg); }
    const s = await stand(db, geheim);
    return antwort({ ...s, ...erg }, 200, schluessel ? keks(url, s.gruppen.length ? schluessel : "") : {});
  } catch(e){
    if(e instanceof Fehler) return antwort({ fehler:e.message, art:e.art }, e.status, e.kopf);
    console.error("Rangliste:", e?.message);
    return antwort({ fehler:"Die Rangliste macht gerade Pause. Probier es später noch mal.", art:"server" }, 500);
  }
}
