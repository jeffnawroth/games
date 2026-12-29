/* Leaderboard with friends. Only loaded online, the games run just the same without this file.

   In a game:
     Leaderboard.showResult("board", score, target)  round over: report the best score and show the player's rank inside the element target
     Leaderboard.record("board", score)              only report, for example an old record while loading
     Leaderboard.best("board")                       best score so far, even if the game has lost its own save
     Leaderboard.hide()                              hide the rank again when the board shows something else
   The boards are listed in server/scores.js. Only the best score counts, reporting twice does no harm.

   Best scores are kept on the device first and then go to the server. If that fails, the next page tries again. */
window.Leaderboard=(()=>{
"use strict";
const START=new URL("./",document.currentScript.src).href,API=START+"api/";
const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem("leaderboard."+k))??fallback}catch(e){return fallback}};
const write=(k,v)=>{try{v==null?localStorage.removeItem("leaderboard."+k):localStorage.setItem("leaderboard."+k,JSON.stringify(v))}catch(e){}};
const createElement=(tag,className="",text="")=>{const e=document.createElement(tag);if(className)e.className=className;if(text)e.textContent=text;return e};

/* Until the code was translated to English everything was stored under German names. Take it over once; the old entries stay where they are.
   Returns whether this device was in a group, then the server has to tell us about it again. */
function takeOverOldData(){
  if(read("migrated",false))return false;
  const old=k=>{try{return JSON.parse(localStorage.getItem("rangliste."+k))}catch(e){return null}};
  const oldScores=old("werte")||{},best=read("scores",{}),group=old("aktiv"),challenge=old("duell");
  for(const k in oldScores)if(!(best[k]>=oldScores[k]))best[k]=oldScores[k]; // the better score wins
  write("scores",best);
  if(group&&!read("group",null))write("group",group);
  if(challenge&&!read("challenge",null))write("challenge",{board:challenge.wertung,score:challenge.wert,name:challenge.name});
  write("migrated",true);
  return !!old("stand")?.gruppen?.length;
}
const wasInGroup=takeOverOldData();

/* ---------- Record and report ---------- */
let scores=read("scores",{}),state=read("state",{groups:[]}),panel=null,syncing=null,again=false;
const unsynced=()=>{const s=read("synced",{});return Object.fromEntries(Object.entries(scores).filter(([k,v])=>!(s[k]>=v)))};
const markSynced=w=>{const s=read("synced",{});for(const k in w)s[k]=Math.max(s[k]??-Infinity,w[k]);write("synced",s)};

async function call(path,body){
  const r=await fetch(API+path,{...(body?{method:"POST",body:JSON.stringify(body),headers:{"content-type":"application/json"},keepalive:true}:{}),
    credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout?.(8000)});
  const j=await r.json(); // without a server an HTML page arrives here, which is then an error like any other
  if(!r.ok)throw Object.assign(new Error(j.error||"Das hat nicht geklappt."),{status:r.status,kind:j.kind});
  return j;
}
function applyState(s){
  if(!Array.isArray(s?.groups))return;
  const before=state.groups.map(g=>g.id);
  state={groups:s.groups,boards:s.boards||[]};write("state",state.groups.length?state:null);
  for(const g of state.groups){ // If the browser has lost its storage, the server still knows the player's best scores
    const mine=g.members.find(m=>m.id===g.me)?.scores||{};for(const k in mine)keep(k,mine[k]);
  }
  if(state.groups.some(g=>!before.includes(g.id)))write("synced",null); // new group: send all best scores once more
  if(panel)panel.render();
  document.dispatchEvent(new Event("leaderboard"));
}
/* Sends whatever is still missing and fetches the new state along the way. Never two requests at the same time. */
function sync(always=false){
  if(syncing){again=true;return syncing}
  const w=unsynced(),shouldReport=Object.keys(w).length>0&&state.groups.length>0;
  if(!shouldReport&&!always)return Promise.resolve(true);
  syncing=(shouldReport?call("scores",{scores:w}).then(s=>{markSynced(w);applyState(s)}):call("state").then(applyState))
    .then(()=>true,e=>{if(e.status===400)markSynced(w);return false}) // 400: do not resend impossible scores forever
    .then(async ok=>{syncing=null;const more=again||!shouldReport;again=false;if(ok&&more)await sync();return ok});
  return syncing;
}
function keep(id,score){
  score=Math.floor(score);if(!Number.isFinite(score)||score<=0)return;
  scores=read("scores",{});if(!(scores[id]>=score)){scores[id]=score;write("scores",scores)}
}
function record(id,score){keep(id,score);queueMicrotask(()=>sync())} // wait a moment so that several scores travel together

/* ---------- Calculate ---------- */
const findBoard=id=>(state.boards||[]).find(w=>w.id===id);
const formatNumber=(w,v)=>(v/w.divisor).toLocaleString("de-DE",{minimumFractionDigits:w.divisor>1?1:0,maximumFractionDigits:1});
const formatScore=(w,v)=>formatNumber(w,v)+" "+w.unit[v===w.divisor?0:1];
/* Rank = 1 + everybody who is better. Players who are level share the better rank. */
function rankRows(rows){
  rows.sort((a,b)=>b.score-a.score);
  for(const z of rows)z.rank=1+rows.filter(x=>x.score>z.score).length;
  return rows;
}
/* Multiplayer rounds: wins per member, for one game or for all of them together */
const togetherWins=(g,game)=>rankRows(g.members.map(m=>{const z=Object.entries(m.together||{}).filter(([s])=>!game||s===game).map(([,w])=>w);
  return{m,score:z.reduce((n,w)=>n+w.wins,0),rounds:z.reduce((n,w)=>n+w.rounds,0)}}).filter(z=>z.rounds));
const rankScores=(g,id)=>rankRows(g.members.filter(m=>m.scores[id]!=null).map(m=>({m,score:m.scores[id]})));
/* Points by rank: 10, 8, 6, 4, otherwise 2. If a game has several boards, they share the points. */
const pointsByRank=(rows,divisor=1)=>rows.map(z=>[z.m,([10,8,6,4][z.rank-1]??2)/divisor]);
function sumUp(g,pairs){
  const totals=new Map(g.members.map(m=>[m,0]));for(const [m,p] of pairs)totals.set(m,totals.get(m)+p);
  return rankRows([...totals].map(([m,score])=>({m,score})));
}
const gamePoints=(g,game)=>(state.boards||[]).filter(w=>w.game===game).flatMap((w,i,all)=>pointsByRank(rankScores(g,w.id),all.length));
/* The one leaderboard of the group: all games, plus the multiplayer wins as if they were one more game. All members are listed, those without points with rank 0. */
function overall(g){
  const games=[...new Set((state.boards||[]).map(w=>w.game))],winners=togetherWins(g).filter(z=>z.score); // no points without a win, otherwise everybody would be first
  return sumUp(g,[...games.flatMap(s=>gamePoints(g,s)),...pointsByRank(winners)]).map(z=>z.score?z:{...z,rank:0});
}
const leaders=(g,game)=>sumUp(g,gamePoints(g,game)).filter(z=>z.score&&z.rank===1).map(z=>z.m);
const activeGroup=()=>{const id=read("group",null);return state.groups.find(g=>g.id===id)||state.groups[0]||null};

/* ---------- Share ---------- */
const inviteLink=(g,id)=>START+"#group="+g.code+(id?"&board="+encodeURIComponent(id)+"&from="+g.me:"");
/* Share menu, otherwise clipboard. Result: "shared", "copied", "cancelled" or "show" (neither of them worked) */
async function share(message,url){
  if(navigator.share)try{await navigator.share({text:message,url});return "shared"}catch(e){if(e.name==="AbortError")return "cancelled"}
  try{await navigator.clipboard.writeText(message+" "+url);return "copied"}catch(e){return "show"}
}
const challengeText=(w,v)=>v===w.divisor?"Ich habe "+formatScore(w,v)+" in "+(w.context||w.title)+". Schaffst du mehr?":"Schlag meine "+formatScore(w,v)+" in "+(w.context||w.title)+"!";
/* Button that shares something and then says what happened */
function shareButton(button,getContent){
  const before=button.textContent;
  button.onclick=async()=>{
    const [message,url]=getContent(),r=await share(message,url);
    button.parentNode.querySelector("input.link")?.remove();
    if(r==="copied"){button.textContent="Link kopiert";setTimeout(()=>{button.textContent=before},2500)}
    if(r==="show"){const f=createElement("input","link");f.readOnly=true;f.value=url;f.setAttribute("aria-label","Link zum Kopieren");button.after(f);f.focus();f.select()}
  };
}

/* ---------- Panel inside the game ---------- */
const STYLE=`:host{all:initial;display:block;margin:18px auto 0;max-width:460px}
*{box-sizing:border-box}
section{font:17px/1.35 "Avenir Next","Trebuchet MS",system-ui,sans-serif;color:#231942;background:#fffdf4;border-radius:10px;padding:14px 16px 16px;text-align:left}
b{display:block;font:900 23px/1.15 "Arial Rounded MT Bold","Avenir Next","Trebuchet MS",system-ui,sans-serif;overflow-wrap:anywhere}
p{margin:5px 0 0;min-height:1.35em;overflow-wrap:anywhere}
div{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}
button,a{font:900 17px/1.15 "Arial Rounded MT Bold","Avenir Next","Trebuchet MS",system-ui,sans-serif;color:#231942;min-height:48px;padding:10px 16px;border:0;border-radius:12px;display:flex;align-items:center;justify-content:center;text-align:center;text-decoration:none;cursor:pointer;touch-action:manipulation;flex:1 1 auto}
button{background:#ffc52e}a{background:#23194214}
input{font:16px/1.2 system-ui,sans-serif;width:100%;padding:12px;border:2px solid #231942;border-radius:8px;background:#fff;color:#231942}
:focus-visible{outline:4px solid #1d766d;outline-offset:2px}`;
const hide=()=>{panel?.hostElement.remove();panel=null};
function showResult(id,score,target){
  hide();keep(id,score);
  const w=findBoard(id),g=activeGroup();
  if(w&&g&&target){
    const hostElement=createElement("div","leaderboard"),shadow=hostElement.attachShadow({mode:"open"}),section=createElement("section"),heading=createElement("b"),line1=createElement("p"),line2=createElement("p"),actions=createElement("div"),button=createElement("button","","Freunde herausfordern"),boardLink=createElement("a","","Rangliste");
    const style=createElement("style");style.textContent=STYLE;button.type="button";boardLink.href=START+"#leaderboard";
    actions.append(button,boardLink);section.append(heading,line1,line2,actions);shadow.append(style,section);
    section.setAttribute("aria-label","Rangliste");
    for(const type of ["keydown","keyup"])hostElement.addEventListener(type,e=>{if(e.key==="Enter"||e.key===" "||e.key==="Tab")e.stopPropagation()}); // otherwise the game takes the key away from the button
    shareButton(button,()=>{const g=activeGroup();return [challengeText(w,scores[id]),inviteLink(g,id)]});
    const render=()=>{
      const g=activeGroup();if(!g)return hide();
      const me=g.members.find(m=>m.id===g.me),best=Math.max(scores[id],me.scores[id]||0);
      const preview={...g,members:g.members.map(m=>m===me?{...m,scores:{...m.scores,[id]:best}}:m)};
      const rows=rankScores(preview,id),rank=rows.find(z=>z.m.id===g.me).rank,ahead=rows.filter(z=>z.rank<rank).pop(),tied=rows.filter(z=>z.rank===rank).length>1;
      const challenge=read("challenge",null),beaten=challenge&&challenge.board===id&&best>challenge.score;
      heading.textContent=(beaten?challenge.name+" geschlagen! ":"")+"Platz "+rank+(rows.length>1?" von "+rows.length:"")+(state.groups.length>1?" in „"+g.name+"“":"");
      const r=Math.floor(score);
      line1.textContent=r>=best?formatScore(w,r)+(panel.isRecord?", dein neuer Bestwert!":", dein Bestwert."):formatScore(w,r)+". Dein Bestwert: "+formatScore(w,best)+".";
      line2.textContent=ahead?"Noch "+formatScore(w,ahead.score-best)+" bis "+ahead.m.name+".":rows.length<2?"Noch hat hier niemand sonst gespielt.":tied?"Gleichstand ganz oben!":"Du liegst vorn!";
    };
    const before=g.members.find(m=>m.id===g.me).scores[id];
    panel={hostElement,render,isRecord:before!=null&&Math.floor(score)>before};
    target.append(hostElement);render();
  }
  if(state.groups.length)sync(true);
}

addEventListener("online",()=>sync());
addEventListener("pagehide",()=>{const d=read("challenge",null);if(d&&scores[d.board]>d.score)write("challenge",null)});
sync(wasInGroup);

return {showResult,record,hide,best:id=>scores[id]||0, // for the games
  // for the overview page
  refresh:()=>sync(true),call:async(w,i)=>{const s=await call(w,i);applyState(s);if(s.groups)sync();return s},
  state:()=>state,activeGroup,selectGroup:id=>{write("group",id);document.dispatchEvent(new Event("leaderboard"))},
  setChallenge:d=>write("challenge",d),rankScores,overall,leaders,togetherWins,formatScore,formatNumber,inviteLink,shareButton};
})();
