/* A multiplayer room: one Durable Object per room, the players are connected to it by WebSocket.
   It can only be reached through functions/api/room, where origin and rate limits have already been checked.
   Only what a restart needs is stored: who is there, what is running, the result. Snapshots (where someone is right now)
   are only passed on. An empty room deletes itself. */
import { DurableObject } from "cloudflare:workers";
import { GAMES, ROOM, KINDS, defaultOptions, checkOptions, checkSnapshot } from "../server/games.js";
import { ApiError, jsonResponse, randomToken, today, now as nowSeconds, checkName, checkCharacter } from "../server/shared.js";

export const CLOSE = { gone:4000, elsewhere:4001, full:4002, violation:4003, kicked:4005 }; // close codes after which nobody reconnects

export class Room extends DurableObject {
  constructor(ctx, env){
    super(ctx, env);
    this.room = ctx.storage.kv.get("room") || null;
    this.buckets = new WeakMap(); this.snapshots = new Map(); this.lastHeard = new WeakMap();
    this.announced = Promise.resolve();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping","pong"));
  }

  /* ---------- Calls from the Pages Function ---------- */
  async fetch(request){
    const path = new URL(request.url).pathname, secretHash = request.headers.get("x-secret-hash") || "";
    try {
      if(path==="/create"){
        if(this.room) throw new ApiError(409,"room","Das hat nicht geklappt. Probier es noch mal.");
        const { code, game, group } = await request.json();
        this.room = { id:randomToken(9), code, game, group, phase:"lobby", run:0, options:defaultOptions(game), host:0, nextSeat:1, seats:[], banned:[], bookings:[], emptySince:Date.now() };
        await this.save();
        return jsonResponse({ code });
      }
      if(!this.room) throw new ApiError(404,"room","Diese Runde gibt es nicht mehr.");
      const member = await this.findMember(secretHash);
      if(path==="/info"){
        const online = this.room.seats.filter(p => p.online);
        return jsonResponse({ game:this.room.game, phase:this.room.phase, group:!!this.room.group, me:member && { name:member.name, character:member.character },
          players:online.map(p => ({ name:p.name, character:p.character, host:p.seat===this.room.host })), full:this.room.seats.length>=GAMES[this.room.game].max });
      }
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ member, seat:0, since:Date.now() });
      return new Response(null, { status:101, webSocket:client });
    } catch(e){
      if(e instanceof ApiError) return jsonResponse({ error:e.message, kind:e.kind }, e.status);
      console.error("Room:", e?.message);
      return jsonResponse({ error:"Das gemeinsame Spielen macht gerade Pause. Probier es später noch mal.", kind:"server" }, 500);
    }
  }
  async findMember(secretHash){
    if(!secretHash || !this.room.group) return null;
    return await this.env.DB.prepare("SELECT id,name,character FROM players WHERE secret_hash=? AND group_id=?").bind(secretHash, this.room.group).first().catch(() => null);
  }

  /* ---------- Messages ---------- */
  async webSocketMessage(ws, text){
    if(!this.room) return this.closeSocket(ws, CLOSE.gone, "gone");
    const t = Date.now(), e = this.buckets.get(ws) || { tokens:ROOM.burst, t, overflow:0 };
    this.buckets.set(ws, e);
    e.tokens = Math.min(ROOM.burst, e.tokens+(t-e.t)/1000*ROOM.perSecond); e.t = t;
    if(e.tokens<1){ if(++e.overflow>300) this.closeSocket(ws, CLOSE.violation, "too many messages"); return; }
    e.tokens--;
    if(typeof text!=="string" || text.length>(GAMES[this.room.game].maxChars||ROOM.maxChars)) return this.closeSocket(ws, CLOSE.violation, "too big");
    let m; try { m = JSON.parse(text); } catch { return this.closeSocket(ws, CLOSE.violation, "not JSON"); }
    if(!m || typeof m!=="object") return this.closeSocket(ws, CLOSE.violation, "not JSON");

    const a = ws.deserializeAttachment(), r = this.room;
    if(m.a==="clock") return this.send(ws, { a:"clock", c:Number.isFinite(m.c)?m.c:0, s:t });
    if(!a.seat) return m.a==="hello" ? this.hello(ws, a, m) : undefined;
    const p = r.seats.find(x => x.seat===a.seat);
    if(!p) return this.closeSocket(ws, CLOSE.kicked, "kicked");
    p.lastSeen = t;

    if(m.a==="s"){ // snapshot, where someone is right now: check it and pass it on to the others
      if(r.phase!=="run" || !p.playing || p.finished || p.out) return;
      const d = checkSnapshot(r.game, m.d);
      if(!d) return;
      this.snapshots.set(p.seat, d); if(d[0]>(p.distance||0)) p.distance = d[0];
      const elapsed = Math.max(0,t-r.startsAt); // the player's own clock gives smoother movement, but may only be slightly off
      return this.broadcast({ a:"s", n:p.seat, t:Number.isFinite(m.t) && Math.abs(m.t-elapsed)<1000 ? Math.round(m.t) : elapsed, d }, ws);
    }
    if(m.a==="wave"){
      if(Number.isInteger(m.i) && m.i>=0 && m.i<6 && t-(p.lastWave||0)>700){ p.lastWave = t; this.broadcast({ a:"wave", n:p.seat, i:m.i }); }
      return;
    }
    if(m.a==="leave"){ this.leave(p, t); this.closeSocket(ws, 1000, "bye"); return this.update(); }
    if(r.phase==="run"){
      if(p.playing && m.run===r.run && t>=r.startsAt-200 && KINDS[GAMES[r.game].kind].report(r, p, m, t)) return this.update();
      return;
    }
    if(p.seat!==r.host) return; // from here on only the host
    if(m.a==="options") r.options = checkOptions(r.game, m.options);
    else if(m.a==="game"){
      if(!Object.hasOwn(GAMES, m.game) || m.game===r.game || r.seats.length>GAMES[m.game].max) return;
      Object.assign(r, { game:m.game, options:defaultOptions(m.game), phase:"lobby", result:null }); this.announce();
    }
    else if(m.a==="kick"){
      const target = r.seats.find(x => x.seat===m.seat && x.seat!==p.seat);
      if(!target) return;
      r.banned = [...r.banned, target.key].slice(-20); r.seats = r.seats.filter(x => x!==target);
      for(const w of this.socketsOf(target.seat)) this.closeSocket(w, CLOSE.kicked, "kicked");
    }
    else if(m.a==="start"){
      const online = r.seats.filter(x => x.online && this.isAlive(x, t, 75e3));
      if(online.length<2) return this.send(ws, { a:"denied", text:"Zum Loslegen müsst ihr mindestens zu zweit sein." });
      this.startRun(online, t);
    }
    else return;
    return this.update();
  }

  async hello(ws, a, m){
    const r = this.room;
    if(typeof m.seatKey!=="string" || !/^[\w-]{22}$/.test(m.seatKey)) return this.closeSocket(ws, CLOSE.violation, "seat");
    const key = a.member ? "m:"+a.member.id : "g:"+m.seatKey;
    if(r.banned.includes(key)) return this.closeSocket(ws, CLOSE.kicked, "kicked");
    let p = r.seats.find(x => x.key===key), name, character;
    try {
      ({ name, character } = a.member || p || { name:checkName(m.name), character:checkCharacter(m.character) });
      const duplicate = this.seatByName(name, p);
      if(duplicate && !a.member) throw new ApiError(409,"name","Den Spitznamen gibt es in dieser Runde schon.");
      if(duplicate) for(let n=2; ; n++){ // in a group you are called what you are called: the guest with the same name gets a number
        const renamed = [...name].slice(0,13).join("").trim()+" "+n;
        if(!this.seatByName(renamed)){ duplicate.name = renamed; break; }
      }
    } catch(e){ return this.send(ws, { a:"denied", kind:e.kind||"name", text:e.message }); }
    if(!p){
      if(r.seats.length>=GAMES[r.game].max){ // an abandoned seat makes room for new players
        const free = r.seats.find(x => !x.online && !(r.phase==="run" && x.playing));
        if(!free) return this.closeSocket(ws, CLOSE.full, "full");
        r.seats = r.seats.filter(x => x!==free);
      }
      p = { seat:r.nextSeat++, key, member:a.member?.id || null, wins:0 };
      r.seats.push(p);
    }
    const oldSockets = this.socketsOf(p.seat);
    Object.assign(p, { name, character, online:true, lastSeen:Date.now(), awaySince:null, leaving:false });
    ws.serializeAttachment({ ...a, seat:p.seat });
    for(const w of oldSockets) this.closeSocket(w, CLOSE.elsewhere, "elsewhere"); // the same device in a second window
    r.emptySince = null;
    if(!r.seats.some(x => x.seat===r.host)) r.host = p.seat;
    this.announce();
    await this.update();
    for(const [n,d] of this.snapshots) if(n!==p.seat) this.send(ws, { a:"s", n, t:Math.max(0,Date.now()-r.startsAt), d });
  }

  seatByName(name, except){ return this.room.seats.find(x => x!==except && x.name.toLowerCase()===name.toLowerCase()); }

  /* ---------- Run ---------- */
  startRun(players, t){
    const r = this.room, { kind, duration } = GAMES[r.game];
    r.seats = r.seats.filter(p => !p.leaving);
    r.run++; r.phase = "run"; r.startsAt = t+ROOM.countdown; r.deadline = r.startsAt+duration*1000; r.seed = 1+Math.floor(Math.random()*2147483000); r.result = null;
    for(const p of r.seats) Object.assign(p, { playing:players.includes(p), finished:false, out:false, time:0, distance:0, details:null });
    this.snapshots.clear();
    KINDS[kind].start(r, t); this.announce();
  }
  endRun(){
    const r = this.room, players = r.seats.filter(p => p.playing), { rows, winner, cancelled, ...rest } = KINDS[GAMES[r.game].kind].result(r);
    for(const z of rows){ const p = players.find(x => x.seat===z.seat); z.name = p.name; z.character = p.character; }
    const hasWon = p => [winner].flat().includes(p.seat);
    for(const p of players) if(hasWon(p)) p.wins++;
    // In the group it only counts if at least two members took part and the run was played to the end.
    const memberPlayers = players.filter(p => p.member), counts = !cancelled && !!r.group && memberPlayers.length>1 && rows.length>1;
    r.result = { run:r.run, rows, winner, counts, ...rest };
    if(counts) r.bookings.push({ run:r.id+":"+r.run, game:r.game, players:memberPlayers.map(p => [p.member, hasWon(p)?1:0]), attempts:0, retryAt:0 });
    r.phase = "result"; r.state = null; this.snapshots.clear();
    r.seats = r.seats.filter(p => !p.leaving);
    for(const p of r.seats) Object.assign(p, { playing:false, finished:false, out:false, details:null });
  }
  /* Book the wins. The entry in "booked_runs" and the wins go through together or not at all. */
  async book(t){
    for(const b of [...this.room.bookings]){
      if(b.retryAt>t) continue;
      let ok = false;
      try {
        await this.env.DB.batch([
          this.env.DB.prepare("INSERT INTO booked_runs (run,day) VALUES (?,?)").bind(b.run, today()),
          ...b.players.map(([memberId,won]) => this.env.DB.prepare(`INSERT INTO wins (player_id,game,rounds,wins) SELECT id,?2,1,?3 FROM players WHERE id=?1 AND group_id=?4
            ON CONFLICT(player_id,game) DO UPDATE SET rounds=rounds+1, wins=wins+excluded.wins`).bind(memberId, b.game, won, this.room.group)),
        ]);
        ok = true;
      } catch(e){
        ok = /UNIQUE constraint failed: booked_runs/.test(e?.message); // was already in there
        if(!ok) console.error("Booking:", e?.message);
      }
      if(!this.room) return;
      if(ok || ++b.attempts>30) this.room.bookings = this.room.bookings.filter(x => x!==b);
      else b.retryAt = t+Math.min(300e3, 5e3*2**b.attempts);
      if(ok) this.broadcast({ a:"booked", run:b.run.split(":")[1]|0 });
    }
  }
  /* Show the room as open in the group. If that fails, only the link works.
     One update after the other: if they overtook each other, a room everybody has left would still look open. */
  announce(closed){
    const r = this.room; if(!r.group) return;
    const count = r.seats.filter(p => p.online).length, hostName = r.seats.find(p => p.seat===r.host)?.name || "";
    const update = closed ? this.env.DB.prepare("DELETE FROM open_rooms WHERE room=?").bind(r.code)
      : this.env.DB.prepare(`INSERT INTO open_rooms (room,group_id,game,host,count,expires_at) SELECT ?1,id,?3,?4,?5,?6 FROM groups WHERE id=?2
          ON CONFLICT(room) DO UPDATE SET game=excluded.game, host=excluded.host, count=excluded.count, expires_at=excluded.expires_at`)
        .bind(r.code, r.group, r.game, hostName, count, nowSeconds()+7200);
    this.announced = this.announced.then(() => update.run()).catch(e => console.error("Open rooms:", e?.message));
    this.ctx.waitUntil(this.announced);
  }

  /* ---------- Coming and going ---------- */
  leave(p, t){
    const r = this.room;
    Object.assign(p, { online:false, awaySince:t, leaving:true });
    if(r.phase==="run" && p.playing){ if(!p.finished) p.out = true; } else r.seats = r.seats.filter(x => x!==p);
    this.ensureHost(true); this.markEmpty(t); this.announce();
  }
  async webSocketClose(ws, code){
    try { ws.close(code===1005||code===1006 ? 1000 : code, ""); } catch {}
    await this.disconnected(ws);
  }
  async webSocketError(ws){ await this.disconnected(ws); }
  async disconnected(ws){
    const seat = ws.deserializeAttachment()?.seat, p = this.room?.seats.find(x => x.seat===seat);
    if(!p || !p.online || this.socketsOf(seat, ws).length) return;
    p.online = false; p.awaySince = Date.now();
    this.markEmpty(p.awaySince); this.announce();
    await this.update();
  }
  markEmpty(t){ if(!this.room.seats.some(p => p.online)) this.room.emptySince ??= t; }
  ensureHost(immediately){
    const r = this.room, host = r.seats.find(p => p.seat===r.host);
    if(host && host.online) return;
    if(host && !immediately && Date.now()-host.awaySince<ROOM.hostGrace) return;
    const next = r.seats.find(p => p.online); if(next && next.seat!==r.host){ r.host = next.seat; this.announce(); }
  }
  isAlive(p, t, limit){
    return this.socketsOf(p.seat).some(w => t-Math.max(p.lastSeen||0, this.ctx.getWebSocketAutoResponseTimestamp(w)?.getTime()||0, w.deserializeAttachment().since)<limit);
  }

  /* ---------- Deadlines: a single alarm for everything ---------- */
  async alarm(){
    if(!this.room) return this.ctx.storage.deleteAll(); // nothing left, or a leftover in the old storage format
    const t = Date.now(), r = this.room, game = GAMES[r.game], kind = KINDS[game.kind];
    if(r.emptySince && t-r.emptySince>=ROOM.emptyTimeout && !r.bookings.length) return this.destroy();
    if(r.phase==="run"){
      for(const p of r.seats) if(p.online && p.playing && !this.isAlive(p, t, ROOM.silenceLimit)){ // phone locked or network gone without saying goodbye
        for(const w of this.socketsOf(p.seat)){ try { w.close(4010,"silent"); } catch {} }
        p.online = false; p.awaySince = t; this.markEmpty(t);
      }
      for(const p of r.seats) if(p.playing && !p.online && !p.finished && !p.out && t-p.awaySince>=ROOM.reconnectGrace) p.out = true;
      const f = kind.deadline(r);
      if(f && t>=f) kind.advance(r, t);
      if(t>=r.deadline) for(const p of r.seats) if(p.playing && !p.finished) p.out = true;
    } else {
      const before = r.seats.length;
      r.seats = r.seats.filter(p => p.online || t-p.awaySince<ROOM.seatTimeout);
      if(before!==r.seats.length) this.announce();
    }
    this.ensureHost();
    await this.update();
  }
  /* After every change: detect the end, save, send everybody the new state, set the alarm, book wins */
  async update(){
    const r = this.room; if(!r) return;
    if(r.phase==="run" && KINDS[GAMES[r.game].kind].isDone(r)) this.endRun();
    await this.save();
    for(const ws of this.ctx.getWebSockets()){ const seat = ws.deserializeAttachment()?.seat; if(seat) this.send(ws, this.view(seat)); }
    if(r.bookings.some(b => b.retryAt<=Date.now())){ await this.book(Date.now()); if(this.room) await this.save(); }
  }
  async save(){
    const r = this.room, t = Date.now();
    this.ctx.storage.kv.put("room", r);
    const f = [];
    if(r.emptySince) f.push(r.emptySince+ROOM.emptyTimeout);
    for(const b of r.bookings) f.push(b.retryAt||t+60e3);
    const host = r.seats.find(p => p.seat===r.host);
    if(host && !host.online && r.seats.some(p => p.online)) f.push(host.awaySince+ROOM.hostGrace);
    if(r.phase==="run"){
      const s = KINDS[GAMES[r.game].kind].deadline(r);
      f.push(r.deadline, t+8e3); if(s) f.push(s);
      for(const p of r.seats) if(p.playing && !p.online && !p.finished && !p.out) f.push(p.awaySince+ROOM.reconnectGrace);
    } else for(const p of r.seats) if(!p.online) f.push(p.awaySince+ROOM.seatTimeout);
    if(f.length) await this.ctx.storage.setAlarm(Math.max(t+50, Math.min(...f))); else await this.ctx.storage.deleteAlarm();
  }
  async destroy(){
    this.announce(true);
    for(const w of this.ctx.getWebSockets()) this.closeSocket(w, CLOSE.gone, "gone");
    this.room = null; await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll();
  }

  /* ---------- Sending ---------- */
  view(seat){
    const r = this.room, kind = KINDS[GAMES[r.game].kind];
    return { a:"room", s:Date.now(), me:seat, game:r.game, group:!!r.group, phase:r.phase, run:r.run, options:r.options, host:r.host,
      ...(r.phase==="run" ? { startsAt:r.startsAt, deadline:r.deadline, seed:r.seed, state:kind.view ? kind.view(r, seat) : r.state, last:this.snapshots.get(seat)||null } : {}),
      result:r.result||null,
      seats:r.seats.map(p => ({ seat:p.seat, name:p.name, character:p.character, guest:!!r.group && !p.member, online:p.online, playing:!!p.playing, finished:!!p.finished, out:!!p.out, time:p.time||0, wins:p.wins })) };
  }
  socketsOf(seat, except){ return this.ctx.getWebSockets().filter(w => w!==except && w.readyState===1 && w.deserializeAttachment()?.seat===seat); }
  send(ws, m){ try { ws.send(JSON.stringify(m)); } catch {} }
  broadcast(m, except){ const text = JSON.stringify(m); for(const w of this.ctx.getWebSockets()) if(w!==except && w.deserializeAttachment()?.seat) try { w.send(text); } catch {} }
  closeSocket(ws, code, reason){ try { ws.serializeAttachment({ seat:0, since:0 }); ws.close(code, reason); } catch {} }
}

/* Cloudflare knows the class under its first name (class_name in both wrangler.toml files). Renaming it there would need a migration of its own. */
export { Room as Runde };
export default { fetch: () => new Response("Hier ist nichts.", { status:404 }) };
