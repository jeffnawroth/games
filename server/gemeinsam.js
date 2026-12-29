/* Was Rangliste und gemeinsame Runden auf dem Server beide brauchen: Prüfen, Bremse und „Wer bin ich“. */
import { FIGUREN, GRENZEN } from "./regeln.js";

export const TAG = 86400;
export const jetzt = () => Math.floor(Date.now()/1000), heute = () => Math.floor(jetzt()/TAG);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2,"0")).join("");
export const hash = async t => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
export const zufall = n => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");

export class Fehler extends Error { constructor(status, art, text, kopf={}){ super(text); Object.assign(this,{status,art,kopf}); } }
export const antwort = (inhalt, status=200, kopf={}) => new Response(JSON.stringify(inhalt), { status,
  headers:{ "content-type":"application/json; charset=utf-8", "cache-control":"no-store", "x-content-type-options":"nosniff", ...kopf } });

/* ---------- Prüfen ---------- */
function pruefeText(roh, art, wort, max, zeichen){
  if(typeof roh!=="string" || roh.length>200) throw new Fehler(400,art,`Der ${wort} passt so nicht.`);
  const name = roh.normalize("NFC").trim().replace(/\s+/g," "), laenge = [...name].length;
  if(laenge<2) throw new Fehler(400,art,`Der ${wort} braucht mindestens 2 Zeichen.`);
  if(laenge>max) throw new Fehler(400,art,`Der ${wort} darf höchstens ${max} Zeichen haben.`);
  if(!/^[\p{L}\p{N}]/u.test(name) || [...name].some(z => !/[\p{L}\p{N} ]/u.test(z) && !zeichen.includes(z))) throw new Fehler(400,art,`Im ${wort}n gehen nur Buchstaben, Zahlen, Leerzeichen und ${zeichen}`);
  if((name.match(/\p{N}/gu)||[]).length>4) throw new Fehler(400,art,"Bitte höchstens 4 Ziffern, damit keine Telefonnummer im Namen landet.");
  return name;
}
export const pruefeName = roh => pruefeText(roh, "name", "Spitzname", 16, ". _ ! ' -");
export const pruefeGruppenname = roh => pruefeText(roh, "gruppenname", "Gruppenname", 30, ". _ ! ' & -");
export const pruefeFigur = f => { if(!FIGUREN.includes(f)) throw new Fehler(400,"figur","Diese Figur gibt es nicht."); return f; };
export const pruefeCode = c => { if(typeof c!=="string" || !/^[\w-]{22}$/.test(c)) throw new Fehler(404,"link","Dieser Link gilt nicht mehr. Lass dir einen neuen schicken."); return c; };
export const pruefeId = i => { if(typeof i!=="string" || !/^[\w-]{12}$/.test(i)) throw new Fehler(400,"id","Das hat nicht geklappt."); return i; };

export async function koerper(request){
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
    db.prepare(`DELETE FROM siege WHERE spieler IN (SELECT id FROM spieler WHERE gruppe IN ${alt})`).bind(grenze),
    db.prepare(`DELETE FROM offen WHERE bis<?2 OR gruppe IN ${alt}`).bind(grenze, jetzt()),
    db.prepare("DELETE FROM verbucht WHERE tag<?").bind(tag-7),
    db.prepare(`DELETE FROM spieler WHERE gruppe IN ${alt}`).bind(grenze),
    db.prepare("DELETE FROM gruppen WHERE aktiv<?").bind(grenze),
  ]);
}
export function adresse(request){
  const ip = request.headers.get("cf-connecting-ip") || "lokal";
  return ip.includes(":") ? ip.split(":").slice(0,4).join(":") : ip; // bei IPv6 zählt der ganze Anschluss
}
/* grenzen: [Name, wer, wie oft, in wie vielen Sekunden] */
export async function bremse(db, grenzen){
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
export function leseSchluessel(request, url){
  const treffer = (request.headers.get("cookie")||"").split(/;\s*/).find(c => c.startsWith(keksname(url)+"="));
  const wert = treffer?.slice(keksname(url).length+1);
  return wert && /^[\w-]{43}$/.test(wert) ? wert : null;
}
export const keks = (url, wert) => ({ "set-cookie":`${keksname(url)}=${wert||""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${wert?400*TAG:0}${url.protocol==="https:"?"; Secure":""}` });
