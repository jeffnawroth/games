/* Leaderboard server: a Cloudflare Pages Function with a D1 database (binding DB).
   Who you are is stored in a cookie that JavaScript cannot read. The database only holds its hash. */
import { BOARDS, LIMITS } from "../../server/scores.js";
import { ApiError, jsonResponse, hash, randomToken, today, now, readBody, rateLimit, clientAddress, readKey, keyCookie, checkName, checkGroupName, checkCharacter, checkCode, checkId } from "../../server/shared.js";

const pickOne = list => list[crypto.getRandomValues(new Uint32Array(1))[0]%list.length];
/* In case nobody sends a name along */
const randomGroupName = () => "Die "+pickOne(["Turbo","Blubber","Glitzer","Donner","Kometen","Pups","Zitter","Wackel","Raketen","Knatter","Schlummer","Konfetti"])
  +"-"+pickOne(["Gurken","Möwen","Haie","Farne","Krebse","Robben","Eintöpfe","Schneemänner","Drachen","Klötze","Pokale","Bananen"]);

/* ---------- State ---------- */
async function loadState(db, secretHash){
  if(!secretHash) return { groups:[] };
  const myGroups = "(SELECT group_id FROM players WHERE secret_hash=?1)", day = today();
  const [g,s,w,z,o] = await db.batch([
    db.prepare(`SELECT id,code,name,last_active_day FROM groups WHERE id IN ${myGroups}`).bind(secretHash),
    db.prepare(`SELECT id,group_id,name,character,is_owner,secret_hash=?1 AS is_me FROM players WHERE group_id IN ${myGroups} ORDER BY join_order`).bind(secretHash),
    db.prepare(`SELECT player_id,board,score FROM scores WHERE player_id IN (SELECT id FROM players WHERE group_id IN ${myGroups})`).bind(secretHash),
    db.prepare(`SELECT player_id,game,rounds,wins FROM wins WHERE player_id IN (SELECT id FROM players WHERE group_id IN ${myGroups})`).bind(secretHash),
    db.prepare(`SELECT room,group_id,game,host,count FROM open_rooms WHERE group_id IN ${myGroups} AND count>0 AND expires_at>?2`).bind(secretHash, now()),
  ]);
  if(g.results.some(x => x.last_active_day<day)) await db.prepare(`UPDATE groups SET last_active_day=?2 WHERE id IN ${myGroups} AND last_active_day<?2`).bind(secretHash,day).run();
  const scores = {}, together = {};
  for(const { player_id:player,board,score } of w.results) (scores[player] ||= {})[board] = score;
  for(const { player_id:player,game,rounds,wins } of z.results) (together[player] ||= {})[game] = { rounds, wins };
  const joinIndex = id => s.results.findIndex(x => x.group_id===id && x.is_me);
  return { boards:BOARDS, groups: g.results.sort((a,b) => joinIndex(a.id)-joinIndex(b.id)).map(({ id,code,name }) => {
    const members = s.results.filter(x => x.group_id===id);
    return { id, code, name, me:members.find(x => x.is_me).id,
      members: members.map(x => ({ id:x.id, name:x.name, character:x.character, owner:!!x.is_owner, scores:scores[x.id]||{}, together:together[x.id]||{} })),
      open: o.results.filter(x => x.group_id===id).map(({ room,game,host,count }) => ({ room, game, host, count })) };
  }) };
}
async function requireMember(db, secretHash, group){
  const me = secretHash && await db.prepare("SELECT id,group_id,is_owner FROM players WHERE secret_hash=? AND group_id=?").bind(secretHash, checkId(group)).first();
  if(!me) throw new ApiError(403,"notMember","In dieser Gruppe bist du nicht.");
  return me;
}
async function requireOwner(db, secretHash, group){
  const me = await requireMember(db, secretHash, group);
  if(!me.is_owner) throw new ApiError(403,"notOwner","Das darf nur, wer die Gruppe leitet.");
  return me;
}
const nameTaken = e => /UNIQUE constraint failed: players\.group_id, players\.name_lower/.test(e?.message) ? new ApiError(409,"name","Den Spitznamen gibt es in der Gruppe schon.") : e;

/* ---------- What you can do ---------- */
const ACTIONS = {
  async "group/create"({ db, body, secretHash, who }){
    const group = body.groupName===undefined ? randomGroupName() : checkGroupName(body.groupName);
    const name = checkName(body.name), character = checkCharacter(body.character), { n } = await db.prepare("SELECT count(*) AS n FROM players WHERE secret_hash=?").bind(secretHash).first();
    if(n>=LIMITS.groups) throw new ApiError(409,"full",`Mehr als ${LIMITS.groups} Gruppen gehen nicht.`);
    await rateLimit(db, [["create",who,20,3600]]); // only now, so that typos in the name do not count
    const id = randomToken(9);
    await db.batch([
      db.prepare("INSERT INTO groups (id,code,name,last_active_day) VALUES (?,?,?,?)").bind(id, randomToken(16), group, today()),
      db.prepare("INSERT INTO players (id,group_id,secret_hash,name,name_lower,character,is_owner) VALUES (?,?,?,?,?,?,1)").bind(randomToken(9), id, secretHash, name, name.toLowerCase(), character),
    ]);
    return { group:id };
  },
  /* Preview behind the invite link: only name and size of the group, and for a challenge also who is challenging you */
  async "group/preview"({ db, body, secretHash }){
    const g = await db.prepare("SELECT id,name,(SELECT count(*) FROM players WHERE group_id=groups.id) AS count FROM groups WHERE code=?").bind(checkCode(body.code)).first();
    if(!g) checkCode(null);
    const joined = !!(secretHash && await db.prepare("SELECT 1 FROM players WHERE group_id=? AND secret_hash=?").bind(g.id, secretHash).first());
    const board = BOARDS.find(w => w.id===body.board);
    const from = board && typeof body.from==="string" ? await db.prepare("SELECT s.id,s.name,s.character,w.score FROM players s JOIN scores w ON w.player_id=s.id AND w.board=? WHERE s.id=? AND s.group_id=?").bind(board.id, body.from, g.id).first() : null;
    return { group:{ id:g.id, name:g.name, count:g.count, full:g.count>=LIMITS.members, joined }, challenge: from ? { board, from } : null, withoutState:true };
  },
  async "group/join"({ db, body, secretHash }){
    const code = checkCode(body.code), g = await db.prepare("SELECT id FROM groups WHERE code=?").bind(code).first();
    if(!g) checkCode(null);
    if(await db.prepare("SELECT 1 FROM players WHERE group_id=? AND secret_hash=?").bind(g.id, secretHash).first()) return { group:g.id };
    const name = checkName(body.name), character = checkCharacter(body.character), { n } = await db.prepare("SELECT count(*) AS n FROM players WHERE secret_hash=?").bind(secretHash).first();
    if(n>=LIMITS.groups) throw new ApiError(409,"full",`Mehr als ${LIMITS.groups} Gruppen gehen nicht.`);
    let result;
    try {
      result = await db.prepare(`INSERT INTO players (id,group_id,secret_hash,name,name_lower,character) SELECT ?1,?2,?3,?4,?5,?6
        WHERE (SELECT count(*) FROM players WHERE group_id=?2)<?7 AND EXISTS (SELECT 1 FROM groups WHERE id=?2 AND code=?8)`)
        .bind(randomToken(9), g.id, secretHash, name, name.toLowerCase(), character, LIMITS.members, code).run();
    } catch(e){
      if(/players\.group_id, players\.secret_hash/.test(e?.message)) return { group:g.id }; // tapped twice in quick succession
      throw nameTaken(e);
    }
    if(!result.meta.changes) throw new ApiError(409,"full",`Die Gruppe ist voll. Mehr als ${LIMITS.members} gehen nicht.`);
    return { group:g.id };
  },
  async "me/update"({ db, body, secretHash }){
    const me = await requireMember(db, secretHash, body.group), name = checkName(body.name), character = checkCharacter(body.character);
    try { await db.prepare("UPDATE players SET name=?,name_lower=?,character=? WHERE id=?").bind(name, name.toLowerCase(), character, me.id).run(); }
    catch(e){ throw nameTaken(e); }
    return {};
  },
  /* Delete your own entry. If the owner leaves, whoever has been in the group longest takes over. The last person takes the group with them. */
  async "me/delete"({ db, body, secretHash }){
    const { id, group_id:group } = await requireMember(db, secretHash, body.group);
    await db.batch([
      db.prepare("DELETE FROM scores WHERE player_id=?").bind(id),
      db.prepare("DELETE FROM wins WHERE player_id=?").bind(id),
      db.prepare("DELETE FROM players WHERE id=?").bind(id),
      db.prepare(`UPDATE players SET is_owner=1 WHERE join_order=(SELECT min(join_order) FROM players WHERE group_id=?1) AND NOT EXISTS (SELECT 1 FROM players WHERE group_id=?1 AND is_owner=1)`).bind(group),
      db.prepare("DELETE FROM open_rooms WHERE group_id=?1 AND NOT EXISTS (SELECT 1 FROM players WHERE group_id=?1)").bind(group),
      db.prepare("DELETE FROM groups WHERE id=?1 AND NOT EXISTS (SELECT 1 FROM players WHERE group_id=?1)").bind(group),
    ]);
    return {};
  },
  /* Remove someone. The old invite link stops working afterwards, otherwise that person would be right back in. */
  async "member/remove"({ db, body, secretHash }){
    const me = await requireOwner(db, secretHash, body.group), memberId = checkId(body.id);
    if(memberId===me.id) throw new ApiError(400,"id","Dich selbst löschst du über „Gruppe verlassen“.");
    if(!await db.prepare("SELECT 1 FROM players WHERE id=? AND group_id=?").bind(memberId, me.group_id).first()) throw new ApiError(404,"id","Diese Person ist nicht mehr dabei.");
    await db.batch([
      db.prepare("DELETE FROM scores WHERE player_id=?").bind(memberId),
      db.prepare("DELETE FROM wins WHERE player_id=?").bind(memberId),
      db.prepare("DELETE FROM players WHERE id=?").bind(memberId),
      db.prepare("UPDATE groups SET code=? WHERE id=?").bind(randomToken(16), me.group_id),
    ]);
    return {};
  },
  async "group/rename"({ db, body, secretHash }){
    const { group_id:group } = await requireOwner(db, secretHash, body.group);
    await db.prepare("UPDATE groups SET name=? WHERE id=?").bind(checkGroupName(body.groupName), group).run();
    return {};
  },
  async "group/delete"({ db, body, secretHash }){
    const { group_id:group } = await requireOwner(db, secretHash, body.group);
    await db.batch([
      db.prepare("DELETE FROM scores WHERE player_id IN (SELECT id FROM players WHERE group_id=?)").bind(group),
      db.prepare("DELETE FROM wins WHERE player_id IN (SELECT id FROM players WHERE group_id=?)").bind(group),
      db.prepare("DELETE FROM open_rooms WHERE group_id=?").bind(group),
      db.prepare("DELETE FROM players WHERE group_id=?").bind(group),
      db.prepare("DELETE FROM groups WHERE id=?").bind(group),
    ]);
    return {};
  },
  /* Report best scores. Only the highest one counts, so reporting twice changes nothing. */
  async "scores"({ db, body, secretHash }){
    if(!body.scores || typeof body.scores!=="object" || Array.isArray(body.scores)) throw new ApiError(400,"scores","Da waren keine Werte dabei.");
    const accepted = [], rejected = [], entries = Object.entries(body.scores).slice(0,50);
    for(const [id,score] of entries){
      const w = BOARDS.find(x => x.id===id);
      if(w && Number.isInteger(score) && score>=w.min && score<=w.max) accepted.push([id,score]); else rejected.push(id);
    }
    if(!accepted.length && rejected.length) throw new ApiError(400,"scores","Diese Punkte sind im Spiel nicht möglich.");
    if(accepted.length && secretHash) await db.batch(accepted.map(([id,score]) =>
      db.prepare("INSERT INTO scores (player_id,board,score) SELECT id,?2,?3 FROM players WHERE secret_hash=?1 ON CONFLICT(player_id,board) DO UPDATE SET score=excluded.score WHERE excluded.score>score").bind(secretHash,id,score)));
    return { rejected };
  },
};

export async function onRequest({ request, env, params }){
  const url = new URL(request.url), path = [params.path].flat().join("/");
  try {
    const db = env.DB; let key = readKey(request, url);
    if(request.method==="GET" && path==="state"){
      if(!key) return jsonResponse({ groups:[] });
      const secretHash = await hash(key), s = await loadState(db, secretHash);
      return jsonResponse(s, 200, keyCookie(url, s.groups.length ? key : ""));
    }
    const action = Object.hasOwn(ACTIONS, path) && ACTIONS[path];
    if(!action) throw new ApiError(404,"route","Das gibt es hier nicht.");
    if(request.method!=="POST") throw new ApiError(405,"route","So geht das nicht.",{ allow:"POST" });
    if(request.headers.get("origin")!==url.origin) throw new ApiError(403,"origin","Das geht nur von der Spieleseite aus.");
    const who = clientAddress(request), limits = [["all",who,600,600]];
    if(path==="group/preview" || path==="group/join") limits.push(["invite",who,120,3600]);
    if(key) limits.push([path==="scores"?"scores":"action", key, 60, 600]);
    await rateLimit(db, limits);
    const body = await readBody(request);
    let secretHash = key && await hash(key);
    if(!key && (path==="group/create" || path==="group/join")){ key = randomToken(32); secretHash = await hash(key); }
    const result = await action({ db, body, secretHash, who });
    if(result.withoutState){ delete result.withoutState; return jsonResponse(result); }
    const s = await loadState(db, secretHash);
    return jsonResponse({ ...s, ...result }, 200, key ? keyCookie(url, s.groups.length ? key : "") : {});
  } catch(e){
    if(e instanceof ApiError) return jsonResponse({ error:e.message, kind:e.kind }, e.status, e.headers);
    console.error("Leaderboard:", e?.message);
    return jsonResponse({ error:"Die Rangliste macht gerade Pause. Probier es später noch mal.", kind:"server" }, 500);
  }
}
