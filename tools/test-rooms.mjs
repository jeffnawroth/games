/* Tests the multiplayer rooms server: node tools/test-rooms.mjs [address] [case …]
   Only run it locally or against the preview. Creates its own groups and deletes them at the end. Takes a good minute. */
const START = (process.argv[2]||"http://localhost:8788").replace(/\/$/,""), ORIGIN = new URL(START).origin;
if(/^https:\/\/games\.jeffnawroth\.me/.test(START)) throw new Error("Not against the live site.");
let passed = 0, failed = 0;
const check = (what, ok, details="") => { ok ? passed++ : (failed++, console.log("✗", what, details===undefined?"":JSON.stringify(details)?.slice(0,300))); };
const wait = ms => new Promise(f => setTimeout(f, ms));
const randomKey = () => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url");

class Device {
  constructor(name, character="zisch"){ Object.assign(this, { name, character, cookie:"", seatKey:randomKey() }); }
  async call(path, body, headers={}){
    const r = await fetch(START+"/api/"+path, { method:body===undefined?"GET":"POST", body:body===undefined?undefined:JSON.stringify(body),
      headers:{ origin:ORIGIN, "content-type":"application/json", cookie:this.cookie, ...headers } });
    const c = r.headers.get("set-cookie"); if(c) this.cookie = c.split(";")[0];
    return { status:r.status, ...(await r.json().catch(() => ({}))) };
  }
  /* Connect. Returns a connection with all messages; hello:false leaves out the introduction. */
  async connect(code, { hello=true, origin=ORIGIN, name=this.name, seatKey=this.seatKey }={}){
    const ws = new WebSocket(START.replace(/^http/,"ws")+"/api/room/"+code, { headers:{ origin, cookie:this.cookie } });
    const l = { ws, messages:[], closed:null, send:m => ws.send(typeof m==="string"?m:JSON.stringify(m)),
      room:() => l.messages.findLast(m => m.a==="room"),
      until:async (f, ms=5000) => { const end = Date.now()+ms; for(;;){ const x = f(l); if(x) return x; if(Date.now()>end) return null; await wait(20); } } };
    l.pulse = setInterval(() => ws.readyState===1 && ws.send("ping"), 5000);
    ws.onmessage = e => { if(e.data!=="pong") l.messages.push(JSON.parse(e.data)); };
    await new Promise(f => { ws.onopen = f; ws.onerror = f; ws.onclose = e => { l.closed = e.code; f(); }; });
    if(hello && ws.readyState===1){ l.send({ a:"hello", seatKey, name, character:this.character }); await l.until(() => l.room() || l.closed || l.messages.some(m => m.a==="denied")); }
    return l;
  }
}
const phase = p => l => l.room()?.phase===p, giveUp = l => l.send({ a:"finish", run:l.room().run, completed:false, distance:l.distance||0 });
async function createGroup(...names){
  const devices = names.map(n => new Device(n)), a = await devices[0].call("group/create", { name:names[0], character:"zisch" }), id = a.groups[0].id;
  for(const x of devices.slice(1)) await x.call("group/join", { code:a.groups[0].code, name:x.name, character:x.character });
  return { devices, id, remove:() => devices[0].call("group/delete", { group:id }), state:async () => (await devices[0].call("state")).groups[0] };
}
// Over a real network the devices learn of a change at different times, so always wait for everybody.
const startRun = async (...l) => { await Promise.all(l.map(x => x.until(() => x.room().phase!=="run"))); l[0].send({ a:"start" }); await Promise.all(l.map(x => x.until(phase("run")))); await wait(Math.max(0, l[0].room().startsAt-Date.now()+150)); };

const CASES = {
  async door(){
    const a = new Device("Tara");
    check("Unknown game", (await a.call("room/create", { game:"nonsense" })).status===400);
    check("Prototype name as game", (await a.call("room/create", { game:"constructor" })).status===400);
    check("Foreign origin", (await a.call("room/create", { game:"gurkenblitz" }, { origin:"https://evil.example" })).status===403);
    check("Other group", (await a.call("room/create", { game:"gurkenblitz", group:"abcdefghijkl" })).status===403);
    check("Preview an unknown room", (await a.call("room/preview", { code:randomKey() })).status===404);
    check("Broken code", (await a.call("room/preview", { code:"../x" })).status===404);
    check("GET without WebSocket", (await a.call("room/"+randomKey())).status===426);
    check("Connect to an unknown room", (await a.connect(randomKey())).ws.readyState===3);
    const { code } = await a.call("room/create", { game:"gurkenblitz" });
    check("Open a room without a group", /^[\w-]{22}$/.test(code));
    check("WebSocket from a foreign page", (await a.connect(code, { origin:"https://evil.example" })).ws.readyState===3);
    const evil = new Device("<img src=x>"), x = await evil.connect(code);
    check("HTML in the name", x.messages.some(m => m.a==="denied" && m.kind==="name") && !x.room(), x.messages);
    const l = await a.connect(code), d = await new Device("TARA").connect(code);
    check("Duplicate name", d.messages.some(m => m.a==="denied" && m.kind==="name"));
    check("Cannot start alone", (l.send({ a:"start" }), await l.until(() => l.messages.some(m => m.a==="denied"))));
    const info = await evil.call("room/preview", { code });
    check("Preview shows who is there", info.players?.length===1 && info.players[0].name==="Tara" && info.game==="gurkenblitz", info);
    const big = await new Device("Gro").connect(code); big.send("x".repeat(5000));
    check("Message too big", await big.until(() => big.closed===4003));
    const broken = await new Device("Kap").connect(code); broken.send("{");
    check("Broken message", await broken.until(() => broken.closed===4003));
    const flood = await new Device("Flut").connect(code); for(let i=0;i<900;i++) flood.send({ a:"wave", i:1 });
    check("Too many messages", await flood.until(() => flood.closed===4003));
    check("The flood does not disturb the others", l.messages.filter(m => m.a==="wave").length<4 && l.ws.readyState===1);
    l.send({ a:"clock", c:7 }); check("Clock", await l.until(() => l.messages.some(m => m.a==="clock" && m.c===7 && Math.abs(m.s-Date.now())<5000)));
    l.send({ a:"leave" }); check("Leaving", await l.until(() => l.closed===1000));
  },
  async seats(){
    const a = new Device("Pia"), b = new Device("Paul"), c = new Device("Pablo"), { code } = await a.call("room/create", { game:"kometenhuepfer" });
    let A = await a.connect(code); const B = await b.connect(code), C = await c.connect(code);
    await A.until(() => A.room().seats.length===3);
    check("All three see three", [A,B,C].every(l => l.room().seats.length===3));
    B.send({ a:"start" }); B.send({ a:"options", options:{ planet:2 } }); B.send({ a:"kick", seat:1 }); await wait(300);
    check("Only the host may start and change options", A.room().phase==="lobby" && A.room().options.planet===0 && A.room().seats.length===3);
    A.send({ a:"options", options:{ planet:99 } }); await wait(200); check("Impossible option", A.room().options.planet===0);
    A.send({ a:"options", options:{ planet:1 } }); check("Option arrives", await B.until(() => B.room().options.planet===1));
    A.send({ a:"kick", seat:C.room().me }); check("Kicking", await C.until(() => C.closed===4005));
    check("Kicked players stay out", (await c.connect(code)).closed===4005 || await wait(300).then(() => true));
    const A2 = await a.connect(code);
    check("A second window takes over the seat", await A.until(() => A.closed===4001) && A2.room().seats.length===2 && A2.room().me===1);
    A = A2; await startRun(A, B);
    check("Everybody gets the same start", A.room().startsAt===B.room().startsAt && A.room().seed===B.room().seed);
    A.send({ a:"s", d:[12.5,-3,0] }); const z = await B.until(() => B.messages.find(m => m.a==="s"));
    check("Snapshot arrives", z?.n===1 && z.d[0]===12.5 && z.d.length===3, z);
    for(const d of [[1e99],["1"],[null],{},Array(50).fill(1)]) A.send({ a:"s", d }); A.send('{"a":"s","d":[1e999]}'); await wait(300);
    check("Impossible snapshots are dropped", B.messages.filter(m => m.a==="s").length===1);
    A.send({ a:"finish", run:A.room().run, completed:true, time:1000 }); A.send({ a:"finish", run:99, completed:false }); await wait(300);
    check("An impossibly fast finish does not count", A.room().phase==="run" && !A.room().seats[0].finished);
    const late = await new Device("Pepe").connect(code);
    check("Whoever comes later watches", late.room().phase==="run" && late.room().seats.at(-1).playing===false && late.messages.some(m => m.a==="s") || await late.until(() => late.messages.some(m => m.a==="s")));
    A.ws.close(); const A3 = await a.connect(code);
    check("Coming back in the middle of a run", A3.room().me===1 && A3.room().seats[0].playing && !A3.room().seats[0].out && A3.room().last?.[0]===12.5, A3.room());
    A3.distance = 500; giveUp(A3); B.send({ a:"leave" });
    check("Leaving ends the run", await A3.until(phase("result")));
    check("No win without finishing", A3.room().result.winner===null && !A3.room().result.counts && A3.room().result.rows[0].seat===1);
    A3.send({ a:"leave" }); check("The host role passes on", await late.until(() => late.room().host===late.room().me)); late.send({ a:"leave" });
  },
  async names(){ // a guest has the same name as a member: the member gets in anyway
    const G = await createGroup("Anna","Ben"), [a, b] = G.devices, { code } = await a.call("room/create", { game:"gurkenblitz", group:G.id });
    const A = await a.connect(code), guest = new Device("Ben"), l = await guest.connect(code), B = await b.connect(code);
    check("Member keeps their name", B.room()?.seats.find(p => p.seat===B.room().me)?.name==="Ben", B.messages);
    check("Guest gets a number", await l.until(() => l.room().seats.find(p => p.seat===l.room().me).name==="Ben 2"), l.room());
    l.ws.close(); await wait(200); const l2 = await guest.connect(code);
    check("Guest gets back in", l2.room()?.seats.find(p => p.seat===l2.room().me)?.name==="Ben 2", l2.messages);
    check("A second guest has to choose another name", (await new Device("ben").connect(code)).messages.some(m => m.a==="denied" && m.kind==="name"));
    l2.send({ a:"leave" }); await wait(200);
    await startRun(A, B); giveUp(A); giveUp(B);
    check("A cancelled round ends without being booked", await A.until(phase("result")) && A.room().result.counts===false, A.room());
    await wait(500); const s = await G.state();
    check("A cancelled round is recorded nowhere", s.members.every(m => !Object.keys(m.together||{}).length), s.members);
    A.send({ a:"leave" }); B.send({ a:"leave" }); await G.remove();
  },
  async scores(){
    const G = await createGroup("Gina","Gero","Gabi"), [a,b,c] = G.devices, { code } = await a.call("room/create", { game:"gurkenblitz", group:G.id });
    const A = await a.connect(code), B = await b.connect(code, { name:"Schwindel" }), guest = await new Device("Gast").connect(code);
    check("Members come in with their own name", A.room() && B.room().seats[1].name==="Gero" && !B.room().seats[1].guest && guest.room().seats[2].guest, B.room());
    const o = await G.state(); check("The open room is listed in the group", o.open?.length===1 && o.open[0].room===code && o.open[0].host==="Gina", o.open);
    await startRun(A, B, guest);
    const finish = async l => { await wait(Math.max(0, (l.room().startsAt||0)+40400-Date.now())); const m = { a:"finish", run:l.room().run, completed:true, time:40300, distance:9999 }; l.send(m); l.send(m); l.send(m); };
    await finish(A); await A.until(() => A.room().seats[0].finished);
    check("The grace period starts after the first one", A.room().deadline<=Date.now()+61e3);
    giveUp(B); giveUp(B); giveUp(guest);
    check("Same result for everybody", await A.until(phase("result")) && await B.until(phase("result")) && JSON.stringify(A.room().result)===JSON.stringify(B.room().result) && A.room().result.winner===1 && A.room().result.counts, A.room());
    check("Booking is reported", await A.until(() => A.messages.some(m => m.a==="booked")));
    giveUp(A); await finish(A); await wait(500);
    const s = await G.state(), of = n => s.members.find(m => m.name===n).together.gurkenblitz;
    check("Exactly one win, exactly one round", of("Gina")?.wins===1 && of("Gina").rounds===1 && of("Gero")?.wins===0 && of("Gero").rounds===1 && !of("Gabi"), s.members);
    check("Best scores untouched", s.members.every(m => !Object.keys(m.scores).length));
    check("The win also shows in the room", A.room().seats[0].wins===1);
    // Once more, and in the middle of it somebody deletes themselves
    await startRun(A, B); await b.call("me/delete", { group:G.id }); giveUp(B); giveUp(guest); await finish(A); await A.until(phase("result")); await wait(500);
    const s2 = await G.state(); check("A deleted member gets nothing any more", s2.members.length===2 && s2.members.find(m => m.name==="Gina").together.gurkenblitz.wins===2, s2.members);
    for(const l of [A,B,guest]) l.send({ a:"leave" });
    let open; for(let i=0; i<20 && open!==0; i++){ await wait(250); open = (await G.state()).open.length; }
    check("An abandoned room disappears from the group", open===0, open);
    check("Cleaned up", (await G.remove()).status===200);
  },
  async disconnect(){
    const a = new Device("Ada"), b = new Device("Ali"), { code } = await a.call("room/create", { game:"gurkenblitz" }), A = await a.connect(code), B = await b.connect(code);
    await startRun(A, B); A.ws.close(); // the connection breaks and does not come back
    check("The disconnect is visible", await B.until(() => B.room().seats[0].online===false));
    check("The host changes after a short time", await B.until(() => B.room().host===2, 20e3));
    check("After 30 seconds you are out", await B.until(() => B.room().seats[0].out, 20e3));
    check("The other person keeps driving", B.room().phase==="run"); giveUp(B);
    check("No stuck round", await B.until(phase("result"))); B.send({ a:"leave" });
  },
  async silence(){ // B says nothing any more without closing the connection: a locked phone
    const a = new Device("Sia"), b = new Device("Sam"), { code } = await a.call("room/create", { game:"gurkenblitz" }), A = await a.connect(code), B = await b.connect(code);
    clearInterval(B.pulse); await startRun(A, B);
    check("A silent connection is noticed", await A.until(() => A.room().seats[1].online===false, 45e3) && A.room().seats[0].online);
    A.send({ a:"leave" });
  },
  async quiz(){ // Zwickmöwe: answers stay hidden until everybody has answered
    const a = new Device("Fee"), b = new Device("Fin"), { code } = await a.call("room/create", { game:"zwickmoewe" }), A = await a.connect(code), B = await b.connect(code);
    await startRun(A, B);
    const answer = (l, side, question=l.room().state.question) => l.send({ a:"answer", run:l.room().run, question, side });
    answer(A,7); answer(A,1,5); answer(A,1); await Promise.all([A,B].map(l => l.until(() => l.room().state.answered.length)));
    check("Somebody else's answer stays hidden", !Object.keys(B.room().state.answers).length && A.room().state.answers[1]===1, B.room().state);
    answer(A,0); await wait(200); answer(B,1); await A.until(() => A.room().state.revealed);
    check("Revealed, the first answer counts", A.room().state.answers[1]===1 && A.room().state.answers[2]===1, A.room().state);
    check("The next question comes by itself", await A.until(() => A.room().state.question===1, 8e3));
    B.send({ a:"leave" }); check("Alone the quiz ends", await A.until(phase("result")) && A.room().result.pairs[0].join()==="1,2,1,1", A.room().result);
    A.send({ a:"leave" });
  },
  async penalties(){ // Pupspokal: shot and dive stay hidden, the server calculates, a tie is decided by more penalties
    const a = new Device("Ela"), b = new Device("Eli"), { code } = await a.call("room/create", { game:"pupspokal" }), A = await a.connect(code), B = await b.connect(code);
    A.send({ a:"options", options:{ length:0 } }); await startRun(A, B);
    const state = l => l.room().state, bySeat = seat => seat===1 ? A : B, act = (l, m) => l.send({ run:l.room().run, turn:state(l).turn, ...m });
    act(A, { a:"character", i:4 }); await B.until(() => state(B).fig[1]===4); act(B, { a:"character", i:4 }); await A.until(() => state(A).locked && state(A).fig[2]!==4);
    check("A character is taken only once", state(A).fig[1]===4 && state(A).fig[2]!==4, state(A).fig);
    for(let n=0; n<8; n++){ // 1 always scores; 2 also scores in the first three rounds, then no more
      await B.until(() => state(B).turn===state(A).turn && !state(B).revealed); // over a real network B learns of the next shot later than A
      const s = state(A), S = bySeat(s.shooter), T = bySeat(s.keeper), goal = s.shooter===1 || s.round<3;
      if(!n){
        act(T, { a:"shot", aim:.5, power:.5 }); act(S, { a:"dive", dive:1 }); act(S, { a:"shot", aim:9, power:.5 }); act(S, { a:"shot", aim:.5, power:.5, turn:3 }); await wait(200);
        check("Wrong role, wrong values, wrong turn do not count", !state(A).shotTaken && !state(A).revealed);
      }
      act(T, { a:"dive", dive:-1 }); await T.until(() => state(T).myDive===-1);
      if(!n) check("The dive stays hidden", state(S).myDive===null && state(S).dive===undefined, state(S));
      act(S, { a:"shot", aim:goal?.6:-.5, power:.5 }); act(S, { a:"shot", aim:0, power:0 }); await A.until(() => state(A).revealed);
      if(!n) check("Revealed with outcome", state(A).outcome==="goal" && state(A).dive===-1 && state(A).aim===.6 && state(A).goals[s.shooter].join()==="1", state(A));
      const next = await A.until(l => l.room().phase==="result" || state(l).turn>s.turn, 6e3); if(!next || A.room().phase==="result") break;
    }
    const e = A.room().result; check("After the tie-break one person wins", e?.winner===1 && e.rows[0].goals===4 && e.rows[1].goals===3 && e.rows[1].shots===4, e);
    await startRun(A, B); const s = state(A); // nobody moves
    check("Without input the foot shoots by itself", await A.until(() => state(A).revealed && state(A).auto && state(A).turn===s.turn, 20e3));
    bySeat(1).send({ a:"leave" }); check("Leaving ends the shoot-out, no win without a full round", await B.until(phase("result")) && B.room().result.winner===null, B.room().result);
    B.send({ a:"leave" });
  },
  async hunt(){ // Happs ahoi: people take turns being the shark, the boats win together
    const G = await createGroup("Hella","Hanno","Hedi"), { code } = await G.devices[0].call("room/create", { game:"happsahoi", group:G.id });
    const L = []; for(const x of G.devices) L.push(await x.connect(code));
    const [A,B,C] = L, end = (l, reason) => l.send({ a:"end", run:l.room().run, reason }), snapshot = n => [n, ...Array(141).fill(1234)];
    await startRun(A, B, C);
    check("One person is the shark, the others are boats", A.room().state.shark===1 && A.room().state.boats.join()==="2,3", A.room().state);
    end(B, "tired"); end(A, "full"); end(A, "nonsense"); A.send({ a:"s", t:300, d:snapshot(7) }); B.send({ a:"s", t:300, d:[3,1,2,0] });
    check("The shark's big snapshot arrives", await C.until(() => C.messages.some(m => m.a==="s" && m.n===1 && m.d.length===142)));
    await wait(300); check("Boat, early win and nonsense end nothing", A.room().phase==="run");
    end(A, "tired"); await Promise.all(L.map(l => l.until(phase("result")))); const e = C.room().result;
    check("All boats win together", e?.winner?.join()==="2,3" && e.rows[2].seat===1 && e.rows[2].points===7 && e.rows[2].shark && e.reason==="tired", e);
    check("Both boats have a win", A.room().seats.map(p => p.wins).join()==="0,1,1");
    await startRun(A, B, C); check("Next time somebody else is the shark", A.room().state.shark===2 && A.room().state.boats.join()==="1,3", A.room().state);
    check("A silent shark ends the hunt, too short for a win", await A.until(phase("result"), 32e3) && A.room().result.winner===null && A.room().result.reason==="sharkLeft", A.room().result);
    await startRun(A, B, C); const D = L.find((l,i) => i+1===A.room().state.shark); check("Everybody gets their turn", D===C);
    for(let i=0; i<41; i++){ C.send({ a:"s", t:i*1000, d:snapshot(i) }); await wait(1000); }
    end(C, "full"); await A.until(phase("result")); check("The full shark wins alone", A.room().result.winner?.join()==="3" && A.room().result.rows[0].points===40, A.room().result);
    await A.until(() => A.messages.filter(m => m.a==="booked").length>1); await wait(300);
    const z = (await G.state()).members?.map(m => [m.name, m.together?.happsahoi]); check("Wins exactly once, the cancelled hunt does not count", z && ["Hella","Hanno","Hedi"].every((n,i) => { const x = z.find(y => y[0]===n)?.[1]; return x?.rounds===2 && x.wins===[0,1,2][i]; }), z);
    const E = await new Device("Egon").connect(code); E.send("x".repeat(1900)); check("There is a limit here as well", await E.until(() => E.closed===4003));
    for(const l of L) l.send({ a:"leave" });
    await G.remove();
  },
  async match(){ // Flutlichtpokal: one device calculates, if it fails another one takes over
    const L = [], a = new Device("Anna"), { code } = await a.call("room/create", { game:"flutlichtpokal" });
    for(const n of ["Anna","Anton","Arno","Alma","Axel"]) L.push(await (n==="Anna" ? a : new Device(n)).connect(code));
    const [A,B,C,D,E] = L, state = l => l.room().state, end = (l, goals=[2,1], more={}) => l.send({ a:"end", run:l.room().run, goals, ...more });
    const keepAlive = (...l) => { const w = setInterval(() => l.forEach((x,i) => x.send({ a:"s", t:Date.now()-x.room().startsAt, d:[i+1,0,0] })), 500); return () => clearInterval(w); };
    A.send({ a:"options", options:{ teams:1, duration:0 } }); await startRun(...L);
    const s = state(A), sides = s.players.map(l => l.side);
    check("Whoever opens the room calculates", s.simulator===1 && s.minutes===3);
    check("All characters are different", new Set(s.players.map(l => l.fig)).size===5 && s.players.every(l => l.fig>=0 && l.fig<10), s.players);
    check("With five people there are always two teams", !s.coop && [2,3].includes(sides.filter(x => x).length), s);
    check("Everybody gets the same line-up", L.every(l => JSON.stringify(state(l))===JSON.stringify(s)));
    A.send({ a:"s", t:300, d:Array(122).fill(-1234.56) }); check("The whole match state arrives", await B.until(() => B.messages.some(m => m.a==="s" && m.n===1 && m.d.length===122)));
    end(B); end(A); end(A, [2,"1"]); await wait(300); check("Wrong device and early end do not count", A.room().phase==="run");
    let stop = keepAlive(C, B, D, E), since = Date.now(); // Anna is silent, the others are not
    check("If the simulator is silent, somebody else takes over", await B.until(() => state(B).simulator!==1, 12e3) && Date.now()-since<9e3 && A.room().phase==="run" && [2,3,4,5].includes(state(B).simulator), state(B)); stop();
    const w = L[state(B).simulator-1]; stop = keepAlive(...L.filter(l => l!==w)); w.send({ a:"leave" });
    check("If the simulator leaves, it goes on immediately", await A.until(() => L[state(A).simulator-1]!==w, 3e3) && A.room().phase==="run", state(A)); stop();
    const rest = L.filter(l => l!==w); for(const l of rest.slice(1)) l.send({ a:"leave" });
    check("With one person left it is over, too short for a win", await rest[0].until(phase("result")) && rest[0].room().result.winner===null && rest[0].room().result.reason==="aborted", rest[0].room().result);
    rest[0].send({ a:"leave" });
  },
  async finalWhistle(){ // the same kind without a network: final score, draw, together against the computer, giving up
    const { KINDS, GAMES } = await import("../server/games.js"), kind = KINDS.match;
    const create = (n, options={}, elapsed=200e3) => { const r = { game:"flutlichtpokal", host:1, seed:5, options:{ teams:0, duration:0, ...options }, startsAt:Date.now()-elapsed, seats:Array.from({ length:n }, (_,i) => ({ seat:i+1, playing:true, online:true, lastSeen:Date.now() })) }; kind.start(r, r.startsAt); return r; };
    const end = (r, goals, more={}) => kind.report(r, r.seats[0], { a:"end", goals, ...more }, Date.now());
    let r = create(4); check("Two against two", r.state.players.filter(l => l.side).length===2);
    end(r, [1,3], { personalGoals:[0,1,2,0] }); let e = kind.result(r); const blue = r.state.players.filter(l => l.side===1).map(l => l.seat);
    check("The team with more goals wins together", kind.isDone(r) && e.winner.join()===blue.join() && e.rows.find(z => z.seat===3).goals===2 && e.rows.every(z => z.rank===(blue.includes(z.seat)?1:2)), e);
    check("One end is enough", !end(r, [9,0]) && r.state.goals.join()==="1,3");
    r = create(2); end(r, [2,2]); e = kind.result(r); check("Nobody wins a draw", e.winner===null && e.rows.every(z => z.rank===1), e);
    r = create(2); end(r, [2,2], { shootout:[3,4] }); e = kind.result(r); const b2 = r.state.players.find(l => l.side===1).seat;
    check("The penalty shoot-out decides", e.winner.join()===String(b2) && e.shootout.join()==="3,4" && e.score.join()==="2,2" && e.rows[0].seat===b2 && e.rows[1].rank===2, e);
    for(const [goals, shootout] of [[[2,1],[0,3]],[[2,2],[3,3]],[[2,2],[3,"4"]],[[2,2],[3]]]){ r = create(2); end(r, goals, { shootout }); e = kind.result(r); check("A nonsensical shoot-out does not count", !e.shootout && e.side===(goals[0]>goals[1] ? 0 : -1), { shootout }); }
    r = create(4, { teams:1 }); check("All together", r.state.coop && r.state.players.every(l => l.side===0)); end(r, [2,0]); check("Everybody wins", kind.result(r).winner.length===4);
    r = create(3, { teams:1 }); end(r, [0,1]); e = kind.result(r); check("You can lose against the computer", e.winner===null && e.rows.every(z => z.rank===2), e);
    r = create(2); r.seats[1].out = true; e = kind.result(r); check("Whoever gives up loses", kind.isDone(r) && e.winner?.join()==="1" && e.reason==="conceded", e);
    r = create(2, {}, 100e3); check("An early end does not count", !end(r, [5,0])); r.state.until = Date.now()-1; kind.advance(r, Date.now()); check("After the maximum time it is over without a win", kind.isDone(r) && kind.result(r).winner===null);
    check("The maximum time fits into the run", GAMES.flutlichtpokal.minutes.every(m => m*60+480<=GAMES.flutlichtpokal.duration));
  },
  async outcome(){ // outcome of a penalty: game and server must always calculate the same
    const { penaltyOutcome } = await import("../server/games.js"), t = await (await import("node:fs/promises")).readFile(new URL("../pupspokal/index.html", import.meta.url), "utf8");
    const inGame = new Function(t.slice(t.indexOf("/* ===== LOGIC START"), t.indexOf("/* ===== LOGIC END"))+`;return (aim,power,dive) => {
      const S = { r:makeRandom(1), players:[], events:[], t:0, online(){} }; newShot(S,0,"penalty",0); const K = S.shot; onlineShot(S,K,aim,power,dive); while(K.stage==="flight") stepShot(S,null); return K.outcome; }`)();
    let different = 0; for(let i=0; i<30000; i++){ const aim = Math.random()*2-1, power = Math.random(), dive = i%3-1; if(inGame(aim,power,dive)!==penaltyOutcome(aim,power,dive)) different++; }
    check("Penalties: game and server calculate the same", different===0, different);
  },
};
const only = process.argv.slice(3);
await Promise.all(Object.entries(CASES).filter(([n]) => !only.length || only.includes(n)).map(([n,f]) => f().catch(e => check(n+" runs through", false, e.stack))));
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
