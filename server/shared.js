/* What leaderboard and multiplayer rooms both need on the server: validation, rate limiting and "who am I". */
import { CHARACTERS, LIMITS } from "./scores.js";

export const DAY = 86400;
export const now = () => Math.floor(Date.now()/1000), today = () => Math.floor(now()/DAY);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2,"0")).join("");
export const hash = async t => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
export const randomToken = n => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");

export class ApiError extends Error { constructor(status, kind, text, headers={}){ super(text); Object.assign(this,{status,kind,headers}); } }
export const jsonResponse = (body, status=200, headers={}) => new Response(JSON.stringify(body), { status,
  headers:{ "content-type":"application/json; charset=utf-8", "cache-control":"no-store", "x-content-type-options":"nosniff", ...headers } });

/* ---------- Validation ---------- */
function checkText(raw, kind, label, max, symbols){
  if(typeof raw!=="string" || raw.length>200) throw new ApiError(400,kind,`Der ${label} passt so nicht.`);
  const name = raw.normalize("NFC").trim().replace(/\s+/g," "), length = [...name].length;
  if(length<2) throw new ApiError(400,kind,`Der ${label} braucht mindestens 2 Zeichen.`);
  if(length>max) throw new ApiError(400,kind,`Der ${label} darf höchstens ${max} Zeichen haben.`);
  if(!/^[\p{L}\p{N}]/u.test(name) || [...name].some(z => !/[\p{L}\p{N} ]/u.test(z) && !symbols.includes(z))) throw new ApiError(400,kind,`Im ${label}n gehen nur Buchstaben, Zahlen, Leerzeichen und ${symbols}`);
  if((name.match(/\p{N}/gu)||[]).length>4) throw new ApiError(400,kind,"Bitte höchstens 4 Ziffern, damit keine Telefonnummer im Namen landet.");
  return name;
}
export const checkName = raw => checkText(raw, "name", "Spitzname", 16, ". _ ! ' -");
export const checkGroupName = raw => checkText(raw, "groupName", "Gruppenname", 30, ". _ ! ' & -");
export const checkCharacter = f => { if(!CHARACTERS.includes(f)) throw new ApiError(400,"character","Diese Figur gibt es nicht."); return f; };
export const checkCode = c => { if(typeof c!=="string" || !/^[\w-]{22}$/.test(c)) throw new ApiError(404,"link","Dieser Link gilt nicht mehr. Lass dir einen neuen schicken."); return c; };
export const checkId = i => { if(typeof i!=="string" || !/^[\w-]{12}$/.test(i)) throw new ApiError(400,"id","Das hat nicht geklappt."); return i; };

export async function readBody(request){
  if(!/^application\/json\b/.test(request.headers.get("content-type")||"")) throw new ApiError(415,"format","Nur JSON.");
  const text = await request.text();
  if(text.length>4000) throw new ApiError(413,"format","Zu viel auf einmal.");
  let body; try { body = JSON.parse(text); } catch { throw new ApiError(400,"format","Das war kein JSON."); }
  if(!body || typeof body!=="object" || Array.isArray(body)) throw new ApiError(400,"format","Das hat nicht geklappt.");
  return body;
}

/* ---------- Rate limiting ---------- */
let salt = { day:0, value:"" };
async function dailySalt(db){
  const day = today();
  if(salt.day===day) return salt.value;
  const inserted = await db.prepare("INSERT OR IGNORE INTO salts (day,value) VALUES (?,?)").bind(day, randomToken(16)).run();
  const { value } = await db.prepare("SELECT value FROM salts WHERE day=?").bind(day).first();
  if(inserted.meta.changes) await cleanUp(db, day); // the first request of the day cleans up
  salt = { day, value };
  return value;
}
async function cleanUp(db, day){
  const stale = "(SELECT id FROM groups WHERE last_active_day<?1)", cutoff = day-LIMITS.daysWithoutVisit;
  await db.batch([
    db.prepare("DELETE FROM salts WHERE day<?").bind(day),
    db.prepare("DELETE FROM rate_limits WHERE expires_at<?").bind(now()),
    db.prepare(`DELETE FROM scores WHERE player_id IN (SELECT id FROM players WHERE group_id IN ${stale})`).bind(cutoff),
    db.prepare(`DELETE FROM wins WHERE player_id IN (SELECT id FROM players WHERE group_id IN ${stale})`).bind(cutoff),
    db.prepare(`DELETE FROM open_rooms WHERE expires_at<?2 OR group_id IN ${stale}`).bind(cutoff, now()),
    db.prepare("DELETE FROM booked_runs WHERE day<?").bind(day-7),
    db.prepare(`DELETE FROM players WHERE group_id IN ${stale}`).bind(cutoff),
    db.prepare("DELETE FROM groups WHERE last_active_day<?").bind(cutoff),
  ]);
}
export function clientAddress(request){
  const ip = request.headers.get("cf-connecting-ip") || "local";
  return ip.includes(":") ? ip.split(":").slice(0,4).join(":") : ip; // with IPv6 the whole subnet counts as one client
}
/* limits: [name, who, how often, within how many seconds] */
export async function rateLimit(db, limits){
  const s = await dailySalt(db), t = now();
  const statements = await Promise.all(limits.map(async ([kind,who,,seconds]) => {
    const bucket = Math.floor(t/seconds);
    return db.prepare("INSERT INTO rate_limits (key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count")
      .bind((await hash(`${s}|${kind}|${who}|${bucket}`)).slice(0,32), (bucket+1)*seconds);
  }));
  const results = await db.batch(statements);
  results.forEach((e,i) => { const [,,max,seconds] = limits[i];
    if(e.results[0].count>max) throw new ApiError(429,"rateLimit","Das waren zu viele Versuche. Mach kurz Pause und probier es dann noch mal.",{ "retry-after":String(seconds-t%seconds) }); });
}

/* ---------- Who am I ---------- */
// The cookie is the only thing that identifies a player, so its original name stays: a new name would throw everybody out of their groups.
const cookieName = url => url.protocol==="https:" ? "__Host-rangliste" : "rangliste";
export function readKey(request, url){
  const match = (request.headers.get("cookie")||"").split(/;\s*/).find(c => c.startsWith(cookieName(url)+"="));
  const value = match?.slice(cookieName(url).length+1);
  return value && /^[\w-]{43}$/.test(value) ? value : null;
}
export const keyCookie = (url, value) => ({ "set-cookie":`${cookieName(url)}=${value||""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${value?400*DAY:0}${url.protocol==="https:"?"; Secure":""}` });
