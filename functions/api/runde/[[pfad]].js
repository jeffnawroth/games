/* Tür zu den gemeinsamen Runden: prüft Herkunft und Anfragebremse und reicht an den Raum weiter (runden/raum.js).
   POST /api/runde/neu {spiel, gruppe?} → {code}, POST /api/runde/ansehen {code} → wer da ist, GET /api/runde/<code> → WebSocket */
import { Fehler, antwort, hash, zufall, koerper, bremse, adresse, leseSchluessel, pruefeCode, pruefeId } from "../../../server/gemeinsam.js";
import { SPIELE } from "../../../server/runden.js";

const LOKAL = ["localhost","127.0.0.1"];
function raum(env, url, code){
  const alle = LOKAL.includes(url.hostname) ? env.RUNDEN : env.RUNDEN.jurisdiction("eu"); // die Runde bleibt in der EU, lokal kennt wrangler das nicht
  return alle.get(alle.idFromName(code));
}

export async function onRequest({ request, env, params }){
  const url = new URL(request.url), pfad = [params.pfad||""].flat().join("/");
  try {
    if(request.headers.get("origin")!==url.origin) throw new Fehler(403,"herkunft","Das geht nur von der Spieleseite aus.");
    const wer = adresse(request), schluessel = leseSchluessel(request, url), geheim = schluessel ? await hash(schluessel) : "";
    if(request.method==="GET"){
      if(request.headers.get("upgrade")?.toLowerCase()!=="websocket") throw new Fehler(426,"weg","So geht das nicht.",{ upgrade:"websocket" });
      const code = pruefeCode(pfad);
      await bremse(env.DB, [["verbinden",wer,400,600]]);
      // Kopfzeilen neu bauen, damit niemand x-geheim selbst mitschicken kann
      return await raum(env, url, code).fetch(new Request("https://runde/verbinden", { headers:{ upgrade:"websocket", "x-geheim":geheim } }));
    }
    if(request.method!=="POST") throw new Fehler(405,"weg","So geht das nicht.",{ allow:"POST" });
    if(pfad!=="neu" && pfad!=="ansehen") throw new Fehler(404,"weg","Das gibt es hier nicht.");
    await bremse(env.DB, [["alles",wer,600,600], pfad==="neu" ? ["runde",wer,60,3600] : ["ansehen",wer,300,600]]);
    const k = await koerper(request);
    if(pfad==="ansehen") return await raum(env, url, pruefeCode(k.code)).fetch(new Request("https://runde/info", { headers:{ "x-geheim":geheim } }));
    if(typeof k.spiel!=="string" || !Object.hasOwn(SPIELE, k.spiel)) throw new Fehler(400,"spiel","Dieses Spiel geht nicht zusammen.");
    let gruppe = null;
    if(k.gruppe!=null){
      gruppe = pruefeId(k.gruppe);
      if(!geheim || !await env.DB.prepare("SELECT 1 FROM spieler WHERE geheim=? AND gruppe=?").bind(geheim, gruppe).first()) throw new Fehler(403,"fremd","In dieser Gruppe bist du nicht.");
    }
    const code = zufall(16);
    return await raum(env, url, code).fetch(new Request("https://runde/neu", { method:"POST", body:JSON.stringify({ code, spiel:k.spiel, gruppe }) }));
  } catch(e){
    if(e instanceof Fehler) return antwort({ fehler:e.message, art:e.art }, e.status, e.kopf);
    console.error("Runde:", e?.message);
    return antwort({ fehler:"Das gemeinsame Spielen macht gerade Pause. Probier es später noch mal.", art:"server" }, 500);
  }
}
