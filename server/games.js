/* Rules of the multiplayer games. This is pure logic without network or storage, the room itself is in rooms/room.js.
   kind: how the server runs a round (see KINDS below).
   options: what the host may set before the start; for each option the number of choices and the default.
   maxNumbers: how many numbers a snapshot may have. duration: seconds after which a round ends at the latest.
   finishGrace: seconds left for the others once someone has finished (otherwise ROOM.finishGrace). maxChars: message size (otherwise ROOM.maxChars). */
export const GAMES = {
  gurkenblitz: { name:"Gurkenblitz", kind:"race", max:6, maxNumbers:8, duration:420, minDuration:40, options:{} },
  kometenhuepfer: { name:"Kometenhüpfer", kind:"race", max:6, maxNumbers:8, duration:420, minDuration:15, options:{ planet:[3,0] } },
  klotzmos: { name:"Klotzmos", kind:"race", max:6, maxNumbers:8, duration:1500, minDuration:20, finishGrace:120, options:{ chapter:[5,0], difficulty:[2,0] } },
  pupspokal: { name:"Pupspokal", kind:"penalties", max:4, maxNumbers:1, duration:1500, thinkTime:15, revealTime:3.8, totals:[3,5], tieBreakRounds:5, options:{ length:[2,1] } },
  happsahoi: { name:"Happs ahoi", kind:"hunt", max:5, maxNumbers:160, maxChars:1800, duration:300, playTime:240, minDuration:40, silenceLimit:20, options:{ shark:[4,0] } },
  flutlichtpokal: { name:"Flutlichtpokal", kind:"match", max:6, maxNumbers:130, maxChars:1500, duration:1020, minutes:[3,5,8], silenceLimit:6, minDuration:60, options:{ teams:[2,0], duration:[3,1] } },
  zwickmoewe: { name:"Zwickmöwe", kind:"quiz", max:6, maxNumbers:1, duration:1200, thinkTime:30, revealTime:4.5, totals:[10,20], options:{ place:[3,2], length:[2,0] } },
};
export const ROOM = {
  countdown:4500,          // from tapping "Los" to the start
  finishGrace:60e3,         // how long the others may keep going once someone has finished
  reconnectGrace:30e3,            // how long a connection may be missing in the middle of a round
  hostGrace:15e3,          // after this someone else becomes host
  seatTimeout:10*60e3,         // after this an abandoned seat is freed
  emptyTimeout:30*60e3,          // after this an empty room disappears
  silenceLimit:25e3,            // without a sign of life for this long, the connection counts as dead
  perSecond:25, burst:60, maxChars:700,
};
const inRange = (n, min, max) => typeof n==="number" && Number.isFinite(n) && n>=min && n<=max;
const intInRange = (n, min, max) => Number.isInteger(n) && n>=min && n<=max;

export const defaultOptions = game => Object.fromEntries(Object.entries(GAMES[game].options).map(([k,[,v]]) => [k,v]));
export function checkOptions(game, raw){
  const w = defaultOptions(game);
  if(raw && typeof raw==="object") for(const [k,[n]] of Object.entries(GAMES[game].options)) if(intInRange(raw[k],0,n-1)) w[k] = raw[k];
  return w;
}
/* A snapshot is rebuilt from checked numbers, never simply passed on. */
export function checkSnapshot(game, d){
  const n = GAMES[game].maxNumbers;
  return Array.isArray(d) && d.length>0 && d.length<=n && d.every(x => inRange(x,-1e7,1e7)) ? d.map(x => Math.round(x*1000)/1000) : null;
}

const randomDive = () => Math.floor(Math.random()*3)-1;
const playing = r => r.seats.filter(p => p.playing), active = r => playing(r).filter(p => !p.finished && !p.out);
/* Rank players: whoever is level shares the rank. There is only a win if exactly one person is in the lead. */
function rankPlayers(players, scoreOf, mayWin=()=>true){
  const z = players.map(p => ({ p, score:scoreOf(p) })).sort((a,b) => b.score-a.score);
  const rows = z.map(({ p,score:w }) => ({ seat:p.seat, rank:1+z.findIndex(x => x.score===w), ...p.details }));
  const leaders = z.filter(x => x.score===z[0]?.score);
  return { rows, winner: leaders.length===1 && mayWin(leaders[0].p) ? leaders[0].p.seat : null };
}

/* A penalty in Pupspokal: aim (-1 to 1), power (0 to 1), dive of the goalkeeper (-1, 0, 1). The same calculation as over there in
   shotPath(), keeperDive() and flightStep(), step by step, so that everybody sees the same outcome. The test script compares both. */
export function penaltyOutcome(aim, power, dive){
  const DT = 1/60, x = aim*5.2, h = Math.max(.24, .3+2.95*power*power), T = 11/(13+15*power), a = Math.abs(x);
  let L = 0, wait = .1, t = 0;
  do { t += DT; if(wait>0) wait -= DT; else L += Math.min(6*DT, Math.max(-6*DT, dive*2.8-L)); } while(t<T);
  if(a<4-.24*.6 && h<2.7-.24*.6) return Math.abs(x-L)<1.12-.3*Math.max(0,h-1.3) ? "saved" : "goal";
  return a<4.24 && h<2.94 ? "post" : h>=2.7 ? "over" : "wide";
}

/* A kind has: start(r,t), report(r,p,m,t) → did anything change?, deadline(r) → point in time or null,
   advance(r,t) once the deadline has passed, isDone(r) → over?, result(r) → { rows, winner, cancelled }.
   cancelled: the round was not played to the end and counts nowhere.
   winner is a seat, a list of seats (they win together) or null. */
export const KINDS = {
  /* Everybody runs the same course on their own. What counts is the time since the common start, measured on the server. */
  race: {
    start(r){ r.state = {}; },
    report(r, p, m, t){
      if(m.a!=="finish" || p.finished || p.out) return false;
      const { minDuration } = GAMES[r.game], elapsed = t-r.startsAt, distance = inRange(m.distance,0,1e7) ? m.distance : 0;
      if(m.completed!==true){ p.out = true; p.distance = Math.max(p.distance||0, distance); return true; }
      if(!inRange(m.time,0,1e7) || elapsed<minDuration*1000) return false;            // nobody can be that fast
      p.finished = true; p.time = Math.round(Math.min(elapsed, Math.max(m.time, elapsed-5000))); // at most 5 s of leniency for slow networks
      if(!r.state.graceStarted){ r.state.graceStarted = true; r.deadline = Math.min(r.deadline, t+(GAMES[r.game].finishGrace*1000||ROOM.finishGrace)); }
      return true;
    },
    deadline: () => null, advance(){},
    isDone: r => !active(r).length,
    result(r){
      for(const p of playing(r)) p.details = p.finished ? { time:p.time } : { distance:Math.round(p.distance||0), out:true };
      return { ...rankPlayers(playing(r), p => p.finished ? 1e9-p.time : (p.distance||0)-1e7, p => p.finished), cancelled:!playing(r).some(p => p.finished) };
    },
  },
  /* Penalty shoot-out in turns: one person shoots, the next one is in goal. The server holds back shot and dive until both
     are there, then it works out the outcome. If several are level afterwards, only they keep shooting until someone leads alone. */
  penalties: {
    start(r){
      const seats = playing(r).map(p => p.seat), i = r.seed%seats.length;
      r.state = { turn:-1, round:0, total:GAMES[r.game].totals[r.options.length], order:[...seats.slice(i), ...seats.slice(0,i)], i:-1, goals:Object.fromEntries(seats.map(n => [n,[]])),
        fig:Object.fromEntries(seats.map((n,j) => [n,j])), locked:[] };
      this.nextTurn(r, r.startsAt+1500);
    },
    nextTurn(r, t){
      const s = r.state, activeSeats = active(r).map(p => p.seat), goalsOf = n => s.goals[n].filter(Boolean).length;
      do s.i++; while(s.i<s.order.length && !activeSeats.includes(s.order[s.i]));
      if(s.i>=s.order.length){
        s.round++; s.i = 0; s.order = s.order.filter(n => activeSeats.includes(n));
        if(s.round>=s.total){
          const best = Math.max(...activeSeats.map(goalsOf)); s.order = s.order.filter(n => goalsOf(n)===best);
          if(s.order.length<2 || s.round>=s.total+GAMES[r.game].tieBreakRounds){ s.ended = true; return; }
        }
      }
      if(!s.order.length){ s.ended = true; return; }
      const candidates = s.order.filter(n => activeSeats.includes(n)), shooter = s.order[s.i];
      Object.assign(s, { turn:s.turn+1, shooter, keeper:candidates[(candidates.indexOf(shooter)+1)%candidates.length], revealed:false, until:t+GAMES[r.game].thinkTime*1000, aim:null, power:null, dive:null, outcome:null });
      if(s.keeper===shooter) s.keeper = activeSeats.find(n => n!==shooter) ?? null;
    },
    report(r, p, m, t){
      const s = r.state;
      if(p.out || s.ended) return false;
      if(m.a==="character"){ // preferred character, as long as nobody has locked it
        if(!intInRange(m.i,0,6) || s.locked.includes(p.seat)) return false;
        const holder = Object.keys(s.fig).map(Number).find(n => n!==p.seat && s.fig[n]===m.i);
        s.locked.push(p.seat);
        if(holder===undefined) s.fig[p.seat] = m.i; else if(!s.locked.includes(holder)){ s.fig[holder] = s.fig[p.seat]; s.fig[p.seat] = m.i; }
        return true;
      }
      if(s.revealed || m.turn!==s.turn) return false;
      if(m.a==="shot" && p.seat===s.shooter && s.aim===null && inRange(m.aim,-1,1) && inRange(m.power,0,1)){
        s.aim = m.aim; s.power = m.power; s.until = Math.min(s.until, t+4000);
        if(!r.seats.some(x => x.seat===s.keeper && x.online && !x.out)) s.dive ??= randomDive();
      } else if(m.a==="dive" && p.seat===s.keeper && intInRange(m.dive,-1,1) && m.dive!==s.dive) s.dive = m.dive;
      else return false;
      if(s.aim!==null && s.dive!==null) this.reveal(r, t);
      return true;
    },
    reveal(r, t){
      const s = r.state;
      if(s.aim===null){ s.aim = Math.random()*2-1; s.power = Math.random(); s.auto = s.turn; } // thought about it for too long
      s.dive ??= r.seats.some(x => x.seat===s.keeper && x.online && !x.out) ? 0 : randomDive();
      s.outcome = penaltyOutcome(s.aim, s.power, s.dive); s.goals[s.shooter].push(s.outcome==="goal"?1:0);
      s.revealed = true; s.until = t+GAMES[r.game].revealTime*1000;
    },
    deadline: r => r.state.ended ? null : r.state.until,
    advance(r, t){ if(r.state.revealed) this.nextTurn(r, t); else this.reveal(r, t); },
    isDone: r => !!r.state.ended || active(r).length<2,
    view(r, seat){
      const { aim, power, dive, outcome, order, i, locked, auto, ...s } = r.state;
      return { ...s, shotTaken:aim!==null, myDive:seat===s.keeper ? dive : null, locked:locked.includes(seat), ...(s.revealed ? { aim, power, dive, outcome, auto:auto===s.turn } : {}) };
    },
    result(r){
      const s = r.state, goalsOf = p => s.goals[p.seat].filter(Boolean).length;
      for(const p of playing(r)) p.details = { goals:goalsOf(p), shots:s.goals[p.seat].length, ...(p.out ? { out:true } : {}) };
      const e = rankPlayers(playing(r), p => goalsOf(p)-(p.out?1000:0), p => !p.out && s.round>0);
      return { ...e, cancelled:!s.ended && e.winner===null };
    },
  },
  /* Shark against boats: people take turns being the shark, the others play against them together. What the shark catches and what hits it
     is calculated on the shark's device, which reports the end. The server assigns the roles, keeps the time and checks that the shark still moves. */
  hunt: {
    start(r){
      const players = playing(r), shark = [...players].sort((a,b) => (a.lastSharkRun||0)-(b.lastSharkRun||0))[0];
      shark.lastSharkRun = r.run;
      r.state = { shark:shark.seat, boats:players.filter(p => p!==shark).map(p => p.seat), until:r.startsAt+GAMES[r.game].playTime*1000 };
    },
    report(r, p, m, t){
      if(p.out || r.state.ended) return false;
      if(m.a==="finish" && m.completed===false){ p.out = true; return true; }
      if(m.a!=="end" || p.seat!==r.state.shark || !["full","tired","hungry"].includes(m.reason)) return false;
      if(m.reason==="full" && t-r.startsAt<GAMES[r.game].minDuration*1000) return false; // no shark gets full that quickly
      Object.assign(r.state, { ended:true, reason:m.reason });
      return true;
    },
    shark: r => r.seats.find(p => p.seat===r.state.shark),
    deadline(r){ return r.state.ended ? null : Math.min(r.state.until, Math.max(r.startsAt, this.shark(r)?.lastSeen||0)+GAMES[r.game].silenceLimit*1000); },
    advance(r, t){ if(t>=r.state.until) Object.assign(r.state, { ended:true, reason:"time" }); else this.shark(r).out = true; },
    isDone(r){ const o = active(r).map(p => p.seat); return !!r.state.ended || !o.includes(r.state.shark) || o.length<2; },
    result(r){
      const s = r.state, longEnough = Date.now()-r.startsAt>=30e3, shark = this.shark(r), boats = playing(r).filter(p => p!==shark), remaining = boats.filter(p => !p.out);
      const reason = s.reason || (shark.out ? "sharkLeft" : "boatsLeft"), sharkWins = s.ended ? reason==="full" : !shark.out;
      const winners = !s.ended && !longEnough ? [] : sharkWins ? [shark.seat] : remaining.map(p => p.seat);
      const row = p => ({ seat:p.seat, rank:winners.includes(p.seat)||!winners.length ? 1 : 2, shark:p===shark, points:Math.round(p.distance||0), ...(p.out ? { out:true } : {}) });
      return { rows:[shark, ...boats].map(row).sort((a,b) => a.rank-b.rank || b.points-a.points), winner:winners.length ? winners : null, reason, cancelled:!winners.length };
    },
  },
  /* 5 a side: one device, the simulator, calculates the whole match and reports the final score, the others send it their inputs.
     The server assigns characters and teams. If the simulator goes quiet, someone else carries on from the latest state. */
  match: {
    start(r){
      const players = playing(r), s = GAMES[r.game], minutes = s.minutes[r.options.duration], coop = r.options.teams===1 && players.length<5; // four outfield players per team
      const shuffle = n => { const a = [...Array(n).keys()]; for(let i=n-1; i>0; i--){ const j = Math.floor(Math.random()*(i+1)); [a[i],a[j]] = [a[j],a[i]]; } return a; };
      const fig = shuffle(10), draw = shuffle(players.length), flip = Math.random()<.5 ? 1 : 0;
      r.state = { simulator:(players.find(p => p.seat===r.host && p.online) || players.find(p => p.online) || players[0]).seat, since:r.startsAt, minutes, coop,
        players:players.map((p,i) => ({ seat:p.seat, fig:fig[i], side:coop ? 0 : (draw[i]+flip)%2 })), until:r.startsAt+(minutes*60+480)*1000 };
    },
    report(r, p, m, t){
      const s = r.state, n = s.players.length;
      if(p.out || s.ended) return false;
      if(m.a==="finish" && m.completed===false){ p.out = true; return true; }
      if(m.a!=="end" || p.seat!==s.simulator || t-r.startsAt<s.minutes*60e3-5000) return false; // the match clock never runs faster than the real one
      if(!Array.isArray(m.goals) || m.goals.length!==2 || !m.goals.every(x => intInRange(x,0,99))) return false;
      const personalGoals = Array.isArray(m.personalGoals) && m.personalGoals.length===n && m.personalGoals.every(x => intInRange(x,0,99)) ? m.personalGoals : Array(n).fill(0);
      // if the score is level, the penalty shoot-out decides
      const e = m.shootout, shootout = m.goals[0]===m.goals[1] && Array.isArray(e) && e.length===2 && e.every(x => intInRange(x,0,99)) && e[0]!==e[1] ? [...e] : null;
      Object.assign(s, { ended:true, goals:[...m.goals], personalGoals:[...personalGoals], ...(shootout ? { shootout } : {}) });
      return true;
    },
    aliveUntil: (r, p) => Math.max(r.state.since, p.lastSeen||0)+GAMES[r.game].silenceLimit*1000,
    deadline(r){
      const s = r.state, simulator = r.seats.find(p => p.seat===s.simulator); if(s.ended) return null;
      return Math.min(s.until, !simulator || simulator.out ? r.startsAt : this.aliveUntil(r, simulator));
    },
    advance(r, t){
      const s = r.state; if(t>=s.until){ s.ended = true; return; }
      // Take the one we heard from most recently. If nobody is awake right now, the current one gets another chance
      const next = active(r).filter(p => p.seat!==s.simulator && p.online && t-(p.lastSeen||0)<3000).sort((a,b) => (b.lastSeen||0)-(a.lastSeen||0))[0];
      if(next) s.simulator = next.seat; s.since = t;
    },
    isDone: r => !!r.state.ended || active(r).length<2,
    result(r){
      const s = r.state, present = s.players.map((l,i) => ({ ...l, i, p:r.seats.find(p => p.seat===l.seat) })).filter(l => l.p?.playing), remaining = present.filter(l => !l.p.out);
      const decisive = s.shootout || s.goals; let side = -1; if(decisive) side = decisive[0]>decisive[1] ? 0 : decisive[1]>decisive[0] ? 1 : -1;
      const conceded = !s.goals && !s.coop && remaining.length===1 && Date.now()-r.startsAt>=GAMES[r.game].minDuration*1000; // the others have given up
      const winners = conceded ? [remaining[0].seat] : s.goals ? remaining.filter(l => l.side===side).map(l => l.seat) : [];
      const row = l => ({ seat:l.seat, rank:winners.includes(l.seat) || side<0 && !conceded ? 1 : 2, side:l.side, fig:l.fig, goals:s.personalGoals?.[l.i]||0, ...(l.p.out ? { out:true } : {}) });
      return { rows:present.map(row).sort((a,b) => a.rank-b.rank || b.goals-a.goals), winner:winners.length ? winners : null, score:s.goals||null, ...(s.shootout ? { shootout:s.shootout } : {}), side, coop:s.coop, reason:s.goals ? "finalWhistle" : conceded ? "conceded" : "aborted", cancelled:!s.goals && !conceded };
    },
  },
  /* Everybody answers the same question at the same time. The server holds back the answers until everybody has answered
     or time is up. Nobody wins, it only counts how often each pair says the same. */
  quiz: {
    start(r){
      const { totals, thinkTime } = GAMES[r.game];
      r.state = { question:0, total:totals[r.options.length], revealed:false, until:r.startsAt+thinkTime*1000, answers:{}, pairs:{} };
    },
    report(r, p, m, t){
      const s = r.state;
      if(m.a!=="answer" || p.out || s.revealed || m.question!==s.question || (m.side!==0 && m.side!==1) || s.answers[p.seat]!==undefined) return false;
      s.answers[p.seat] = m.side;
      if(active(r).every(x => s.answers[x.seat]!==undefined || !x.online)) this.reveal(r, t);
      return true;
    },
    reveal(r, t){
      const s = r.state, answered = Object.keys(s.answers).map(Number).sort((a,b) => a-b);
      s.revealed = true; s.until = t+GAMES[r.game].revealTime*1000;
      answered.forEach((a,i) => { for(const b of answered.slice(i+1)){ const k = s.pairs[a+"-"+b] ||= [0,0]; k[1]++; if(s.answers[a]===s.answers[b]) k[0]++; } });
    },
    deadline: r => r.state.until,
    advance(r, t){
      const s = r.state;
      if(!s.revealed) return this.reveal(r, t);
      s.question++; s.revealed = false; s.answers = {}; s.until = t+GAMES[r.game].thinkTime*1000;
    },
    isDone: r => r.state.question>=r.state.total || active(r).length<2,
    view(r, seat){
      const { question, total, revealed, until, answers } = r.state;
      return { question, total, revealed, until, answered:Object.keys(answers).map(Number), answers: revealed ? answers : answers[seat]===undefined ? {} : { [seat]:answers[seat] } };
    },
    result(r){
      const pairs = Object.entries(r.state.pairs).map(([k,[same,asked]]) => [...k.split("-").map(Number), same, asked]);
      return { rows:playing(r).map(p => ({ seat:p.seat, rank:1 })), winner:null, together:true, pairs, cancelled:r.state.question+(r.state.revealed?1:0)<r.state.total };
    },
  },
};
