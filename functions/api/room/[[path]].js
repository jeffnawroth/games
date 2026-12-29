/* Entrance to the multiplayer rooms: checks origin and rate limits, then hands over to the room (rooms/room.js).
   POST /api/room/create {game, group?} → {code}, POST /api/room/preview {code} → who is there, GET /api/room/<code> → WebSocket */
import { ApiError, jsonResponse, hash, randomToken, readBody, rateLimit, clientAddress, readKey, checkCode, checkId } from "../../../server/shared.js";
import { GAMES } from "../../../server/games.js";

const LOCAL_HOSTS = ["localhost","127.0.0.1"];
function roomStub(env, url, code){
  const rooms = LOCAL_HOSTS.includes(url.hostname) ? env.ROOMS : env.ROOMS.jurisdiction("eu"); // the room stays in the EU, wrangler does not know that locally
  return rooms.get(rooms.idFromName(code));
}

export async function onRequest({ request, env, params }){
  const url = new URL(request.url), path = [params.path||""].flat().join("/");
  try {
    if(request.headers.get("origin")!==url.origin) throw new ApiError(403,"origin","Das geht nur von der Spieleseite aus.");
    const who = clientAddress(request), key = readKey(request, url), secretHash = key ? await hash(key) : "";
    if(request.method==="GET"){
      if(request.headers.get("upgrade")?.toLowerCase()!=="websocket") throw new ApiError(426,"route","So geht das nicht.",{ upgrade:"websocket" });
      const code = checkCode(path);
      await rateLimit(env.DB, [["connect",who,400,600]]);
      // rebuild the headers so that nobody can send x-secret-hash themselves
      return await roomStub(env, url, code).fetch(new Request("https://room/connect", { headers:{ upgrade:"websocket", "x-secret-hash":secretHash } }));
    }
    if(request.method!=="POST") throw new ApiError(405,"route","So geht das nicht.",{ allow:"POST" });
    if(path!=="create" && path!=="preview") throw new ApiError(404,"route","Das gibt es hier nicht.");
    await rateLimit(env.DB, [["all",who,600,600], path==="create" ? ["room",who,60,3600] : ["preview",who,300,600]]);
    const body = await readBody(request);
    if(path==="preview") return await roomStub(env, url, checkCode(body.code)).fetch(new Request("https://room/info", { headers:{ "x-secret-hash":secretHash } }));
    if(typeof body.game!=="string" || !Object.hasOwn(GAMES, body.game)) throw new ApiError(400,"game","Dieses Spiel geht nicht zusammen.");
    let group = null;
    if(body.group!=null){
      group = checkId(body.group);
      if(!secretHash || !await env.DB.prepare("SELECT 1 FROM players WHERE secret_hash=? AND group_id=?").bind(secretHash, group).first()) throw new ApiError(403,"notMember","In dieser Gruppe bist du nicht.");
    }
    const code = randomToken(16);
    return await roomStub(env, url, code).fetch(new Request("https://room/create", { method:"POST", body:JSON.stringify({ code, game:body.game, group }) }));
  } catch(e){
    if(e instanceof ApiError) return jsonResponse({ error:e.message, kind:e.kind }, e.status, e.headers);
    console.error("Room:", e?.message);
    return jsonResponse({ error:"Das gemeinsame Spielen macht gerade Pause. Probier es später noch mal.", kind:"server" }, 500);
  }
}
