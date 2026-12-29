/* Multiplayer rounds, the browser part. Games load it only over http(s) (after leaderboard.js) and sign up with Multiplayer.register({...}).
   Without a network or when opened as a file it is simply missing, then the button for playing together stays hidden. The README explains how to connect a game. */
(()=>{"use strict";
const START=new URL(".",document.currentScript.src).href,API=START+"api/room/";
const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem("rooms."+k))??fallback}catch(e){return fallback}};
const write=(k,v)=>{try{localStorage.setItem("rooms."+k,JSON.stringify(v))}catch(e){}};
/* Name and character from before the code was translated to English, as long as nothing newer is stored */
const readMe=()=>{const me=read("me",null);if(me)return me;try{const {name,figur}=JSON.parse(localStorage.getItem("runden.ich"));return {name,character:figur}}catch(e){return {}}};
const createElement=(tag,className,text)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!=null)e.textContent=text;return e};
const CHARACTERS=[["funka","Funka"],["zisch","Zisch"],["brocken","Brocken"],["blubb","Blubb"],["farn","Farn"],["gurke","Gurke"],["oma","Oma E"],["luigi","Luigi Buffet"]];
const COLORS=["#e8402c","#1f7fe0","#e59a00","#8a3fd1","#0f9a6b","#e0489b"]; // one per seat, also for the names inside the game
const WAVES=["👋","👍","😂","🎉","😮","💪"];
const CLOSE_TEXTS={1000:"",4000:"Diese Runde ist vorbei.",4001:"Du spielst gerade in einem anderen Fenster weiter.",4002:"Diese Runde ist schon voll.",4003:"Da ging etwas schief. Lade die Seite neu und versuch es noch mal.",4005:"Du bist nicht mehr in dieser Runde."};

let game=null,code=null,ws=null,room=null,connected=false,lastHeard=0,attempts=0,reconnectTimer=0,closed=true,run=0,menuOpen=false,me={},notice="";
let clockOffset=0,bestRoundTrip=1e9;              // server clock = performance.now()+clockOffset
const tracks=new Map(),waves=new Map();   // snapshots of the others, latest waves
let pendingReports=[];                         // repeated until the server knows about them

async function call(path,body){
  let r;try{r=await fetch(API+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)})}catch(e){throw Object.assign(new Error("Gerade kommt keine Verbindung zustande. Probier es gleich noch mal."),{status:0})}
  const a=await r.json().catch(()=>null);
  if(!r.ok||!a)throw Object.assign(new Error(a?.error||"Das gemeinsame Spielen macht gerade Pause. Probier es später noch mal."),{status:r.status,kind:a?.kind});
  return a;
}
function seatKey(c){ // this device's secret for this room, so that you get your seat back after a reload
  const keys=read("seats",{});
  if(!keys[c]){keys[c]=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
    for(const k of Object.keys(keys).slice(0,-12))delete keys[k];write("seats",keys)}
  return keys[c];
}
const forgetSeatKey=c=>{const keys=read("seats",{});delete keys[c];write("seats",keys)};

/* ---------- Connection ---------- */
const serverClock=()=>performance.now()+clockOffset;
const time=()=>room&&room.phase==="run"?serverClock()-room.startsAt:0;
const mySeat=()=>room?.seats.find(p=>p.seat===room.me);
const color=seat=>COLORS[(seat-1)%COLORS.length];
const send=m=>{if(ws&&ws.readyState===1&&connected){ws.send(JSON.stringify(m));return true}return false};
function connect(){
  clearTimeout(reconnectTimer);if(closed||!code)return;
  if(ws){const old=ws;ws=null;try{old.close()}catch(e){}}
  const w=ws=new WebSocket(API.replace(/^http/,"ws")+code);let opened=false;
  lastHeard=performance.now();
  setTimeout(()=>{if(w===ws&&w.readyState===0){attempts++;connect()}},Math.min(12000,5000+attempts*1500)); // stuck after losing the network: start over
  w.onopen=()=>{if(w!==ws)return;opened=true;lastHeard=performance.now();w.send(JSON.stringify({a:"hello",seatKey:seatKey(code),...me}));bestRoundTrip=1e9;for(let i=0;i<5;i++)setTimeout(()=>w===ws&&w.readyState===1&&askClock(),i*120)};
  w.onmessage=e=>{if(w!==ws)return;lastHeard=performance.now();if(e.data!=="pong")receive(JSON.parse(e.data))};
  w.onclose=async e=>{
    if(w!==ws)return;ws=null;connected=false;
    if(e.code in CLOSE_TEXTS&&opened)return closeRoom(CLOSE_TEXTS[e.code],e.code!==4001);
    if(!opened)try{await call("preview",{code})}catch(f){if(f.status===404)return closeRoom(CLOSE_TEXTS[4000],true)}
    if(closed||ws)return;
    attempts++;reconnectTimer=setTimeout(connect,Math.min(8000,400*2**attempts)*(.6+Math.random()*.6));render();
  };
}
const askClock=()=>ws.send(JSON.stringify({a:"clock",c:performance.now()}));
setInterval(()=>{
  if(closed||!ws)return;
  if(performance.now()-lastHeard>20000)return connect(); // nothing heard any more: the connection is dead
  if(ws.readyState===1){ws.send("ping");if(Math.random()<.3)askClock();for(const m of pendingReports)send(m.m)}
},6000);
function wake(){if(closed||!code)return;if(!ws||ws.readyState>1){attempts=0;connect()}else if(ws.readyState===1){const w=ws,t=performance.now();ws.send("ping");setTimeout(()=>{if(w===ws&&lastHeard<t)connect()},4000)}}
addEventListener("online",wake);document.addEventListener("visibilitychange",()=>{if(!document.hidden)wake()});

function receive(m){
  if(m.a==="clock"){const t=performance.now(),roundTrip=t-m.c;if(roundTrip<bestRoundTrip+15){if(roundTrip<bestRoundTrip)bestRoundTrip=roundTrip;clockOffset=m.s+roundTrip/2-t}return}
  if(m.a==="s"){const s=tracks.get(m.n)||[];s.push(m);if(s.length>12)s.shift();tracks.set(m.n,s);return}
  if(m.a==="wave"){waves.set(m.n,{i:m.i,t:performance.now()});render();setTimeout(render,2600);return}
  if(m.a==="booked"){window.Leaderboard?.refresh?.();return}
  if(m.a==="denied"){notice=m.text;if(m.kind==="name"&&!room){const c=code;disconnect();return showInvitation(c)}render();return}
  if(m.a!=="room")return;
  if(m.game!==game.id){location.replace(START+m.game+"/#room="+code);if(new URL(location).pathname.includes("/"+m.game+"/"))location.reload();return}
  if(!connected&&bestRoundTrip>1e8)clockOffset=m.s-performance.now(); // rough, until the clocks have been compared
  const before=room,reconnected=!connected;room=m;connected=true;attempts=0;
  if(!before||before.phase!==m.phase||before.run!==m.run)notice="";
  pendingReports=pendingReports.filter(x=>x.m.run===m.run&&m.phase==="run"&&x.isPending(m));
  if(reconnected)for(const x of pendingReports)send(x.m);
  const p=mySeat();
  if(m.phase==="run"&&run!==m.run){
    run=m.run;menuOpen=false;tracks.clear();
    if(p.playing&&!p.finished&&!p.out){document.activeElement?.blur?.();game.start({run,seed:m.seed,options:m.options,last:m.last,elapsed:Math.max(0,time())})}
  }
  if(m.phase!=="run"&&before?.phase==="run"){menuOpen=false;game.end?.(m.result)}
  game.onRoom?.(m);render();
}
function disconnect(){closed=true;clearTimeout(reconnectTimer);const w=ws;ws=null;connected=false;if(w)try{w.close(1000)}catch(e){}}
function closeRoom(text,forget){
  const wasRunning=room?.phase==="run";disconnect();if(forget&&code)forgetSeatKey(code);
  room=null;run=0;pendingReports=[];tracks.clear();code=null;clearHash();
  if(wasRunning)game.end?.(null);game.home?.();
  if(text)showPanel(createElement("h2","",text),actions(button("Neue Runde",showNewRoom,"primary"),button("Zu",closePanel)));else closePanel();
}
const clearHash=()=>{if(/^#(room|multiplayer|runde|zusammen)/.test(location.hash))history.replaceState(null,"",location.pathname+location.search)};
function leave(){send({a:"leave"});closeRoom("",true)}
function enter(c,person){code=c;me=person||me;closed=false;attempts=0;room=null;run=0;notice="";history.replaceState(null,"","#room="+c);connect();render()}

/* Snapshots of the others, slightly delayed and smoothed between two messages. discrete: positions that must not be blended.
   jumpIndex: a position that changes when something has jumped. Then nothing is blended between the two messages at all. */
function players(){
  if(room?.phase!=="run")return [];
  const t=time()-(game.delay||260),list=[];
  for(const p of room.seats){
    const s=tracks.get(p.seat);if(p.seat===room.me||!p.playing||!s?.length)continue;
    let i=s.length-1;while(i>0&&s[i].t>t)i--;
    const a=s[i],b=s[i+1];let d=a.d;
    if(b&&b.t>a.t&&t>a.t&&(game.jumpIndex===undefined||a.d[game.jumpIndex]===b.d[game.jumpIndex])){const k=(t-a.t)/(b.t-a.t);d=a.d.map((v,j)=>{if(game.discrete?.includes(j)||b.d[j]===undefined)return v;let w=b.d[j]-v;if(game.angles?.includes(j))w=Math.atan2(Math.sin(w),Math.cos(w));return v+w*k})}
    else if(!b&&s.length>1&&!p.finished&&!p.out&&p.online&&(game.jumpIndex===undefined||a.d[game.jumpIndex]===s[i-1]?.d[game.jumpIndex])){const v=s[i-1],k=Math.min(.25,Math.max(0,(t-a.t)/1000)),dt=(a.t-v.t)/1000;if(k&&dt>.02&&dt<.5)d=a.d.map((x,j)=>game.discrete?.includes(j)||game.angles?.includes(j)?x:x+(x-(v.d[j]??x))/dt*k)}
    list.push({seat:p.seat,name:p.name,character:p.character,color:color(p.seat),d,stale:t-s.at(-1).t>1500,online:p.online,finished:p.finished,out:p.out});
  }
  return list;
}
let lastSent=0;
function sendSnapshot(){
  if(!connected||room?.phase!=="run"||!game.snapshot)return;
  const p=mySeat(),t=time();if(!p?.playing||p.finished||p.out||t<0||ws.bufferedAmount>4000)return; // when the connection is congested, better skip one
  const d=game.snapshot(true);if(d){lastSent=performance.now();send({a:"s",t:Math.round(t),d:d.map(x=>Math.round(x*100)/100)})}
}
setInterval(sendSnapshot,100);
const flush=()=>{if(performance.now()-lastSent>=70)sendSnapshot()}; // for keys that should not wait for the next tick
/* Report something important. It is repeated until isPending(room) says no, so it does not get lost if the connection drops. */
function report(m,isPending=r=>{const p=r.seats.find(x=>x.seat===r.me);return p&&!p.finished&&!p.out}){
  m={...m,run};pendingReports=pendingReports.filter(x=>x.m.a!==m.a);pendingReports.push({m,isPending});send(m);render();
}

/* ---------- User interface ---------- */
const STYLE=`:host{all:initial}
*{box-sizing:border-box}
.overlay{position:fixed;inset:0;z-index:2147483000;display:flex;overflow:auto;padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));background:#130d28b8;touch-action:pan-y;overscroll-behavior:contain;-webkit-user-select:none;user-select:none}
.overlay.light{background:none;pointer-events:none;align-items:flex-end}.overlay.light .panel{pointer-events:auto;margin:auto auto 0;max-width:430px;padding:12px 16px 14px}
.panel{font:17px/1.35 "Avenir Next","Trebuchet MS",system-ui,sans-serif;color:#231942;background:#fffdf4;border-radius:16px;padding:18px 20px 20px;width:100%;max-width:520px;margin:auto;box-shadow:0 16px 50px #0007}
h2,h3{font:900 25px/1.15 "Arial Rounded MT Bold","Avenir Next","Trebuchet MS",system-ui,sans-serif;margin:0 0 6px;overflow-wrap:anywhere}h3{font-size:18px;margin:14px 0 6px}
p{margin:6px 0 0;overflow-wrap:anywhere}.small{font-size:15px;color:#5b5373}.error{color:#b3261e;font-weight:700}
.actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}
button{font:900 17px/1.15 "Arial Rounded MT Bold","Avenir Next","Trebuchet MS",system-ui,sans-serif;color:#231942;background:#23194214;min-height:48px;padding:10px 16px;border:0;border-radius:12px;cursor:pointer;touch-action:manipulation;flex:1 1 auto}
button.primary{background:#ffc52e}button.secondary{flex:0 1 auto}button:disabled{opacity:.45;cursor:default}
ul{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:6px}
li{display:flex;align-items:center;gap:10px;background:#2319420d;border-radius:12px;padding:5px 12px 5px 6px;min-height:52px}li.me{background:#ffc52e40}li.away{opacity:.55}
.avatar{flex:none;width:44px;height:44px;background-size:800% 100%;background-repeat:no-repeat}
.dot{flex:none;width:12px;height:12px;border-radius:50%}
.name{flex:1 1 auto;min-width:0;font-weight:800;overflow-wrap:anywhere}.name small{display:block;font-weight:500;font-size:14px;color:#5b5373}
.trailing{flex:none;text-align:right;font-weight:800;font-variant-numeric:tabular-nums}.trailing small{display:block;font-weight:500;font-size:14px;color:#5b5373}
.rank{flex:none;width:26px;text-align:center;font:900 20px/1 "Arial Rounded MT Bold",system-ui,sans-serif}
li button{flex:none;min-height:40px;padding:6px 12px;font-size:15px}
.options{display:flex;flex-wrap:wrap;gap:8px}.options button{flex:1 1 90px;min-height:44px;font-size:16px}.options button[aria-pressed=true]{background:#1d766d;color:#fff;opacity:1}
.waves{display:flex;gap:6px;margin-top:12px}.waves button{flex:1 1 0;padding:0;min-height:44px;font-size:22px}
.wave{font-size:26px;animation:hop .5s}@keyframes hop{40%{transform:translateY(-9px) scale(1.25)}}
label.field{display:block;font-weight:800;margin-top:12px}input.text,input.link{font:18px/1.2 system-ui,sans-serif;width:100%;padding:12px;margin-top:5px;border:2px solid #231942;border-radius:10px;background:#fff;color:#231942;-webkit-user-select:text;user-select:text}
.characters{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px}.characters button{padding:4px;display:grid;place-items:center;min-height:64px}.characters button[aria-pressed=true]{background:#1d766d}
.characters .avatar{width:56px;height:56px}
:focus-visible{outline:4px solid #1d766d;outline-offset:2px}
.countdown{position:fixed;inset:0;z-index:2147482900;display:grid;place-items:center;pointer-events:none;font:900 min(38vw,38vh)/1 "Arial Rounded MT Bold","Avenir Next",system-ui,sans-serif;color:#fff;text-shadow:0 5px 0 #231942,0 0 30px #0009}
.offline{position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 40%);transform:translateX(-50%);z-index:2147482950;pointer-events:none;font:800 16px/1.3 system-ui,sans-serif;background:#b3261e;color:#fff;border-radius:99px;padding:8px 16px;text-align:center}
.bar{position:fixed;z-index:2147482800;pointer-events:none;display:flex;flex-direction:column;gap:3px;font:800 14px/1.1 "Avenir Next","Trebuchet MS",system-ui,sans-serif;color:#fff}
.bar div{display:flex;align-items:center;gap:5px;background:#130d28a8;border-radius:99px;padding:2px 10px 2px 3px;border-left:5px solid;max-width:170px}.bar span:last-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.bar .avatar{width:24px;height:24px}.bar .me{background:#130d28e6}
@media(max-height:460px){.panel{padding:12px 16px;max-width:640px}ul.two-columns{grid-template-columns:1fr 1fr}h2{font-size:21px}.characters{grid-template-columns:repeat(8,1fr)}.bar{font-size:12px}.bar div{max-width:130px}}
@media(prefers-reduced-motion:reduce){.wave{animation:none}}`;
const hostElement=createElement("div"),shadow=hostElement.attachShadow({mode:"open"}),overlay=createElement("div","overlay"),panel=createElement("section","panel"),countdown=createElement("div","countdown"),offline=createElement("div","offline"),bar=createElement("div","bar");
hostElement.id="multiplayer-panel";
{const s=createElement("style");s.textContent=STYLE;overlay.append(panel);panel.setAttribute("role","dialog");panel.setAttribute("aria-label","Zusammen spielen");panel.tabIndex=-1;panel.style.outline="none";
 for(const e of [overlay,countdown,offline,bar])e.hidden=true;s.textContent+="[hidden]{display:none!important}";bar.setAttribute("aria-hidden","true");shadow.append(s,bar,countdown,offline,overlay)}
for(const type of ["keydown","keyup","pointerdown","pointerup","pointermove","touchstart","touchend","touchmove","mousedown","mouseup","click","wheel"])hostElement.addEventListener(type,e=>e.stopPropagation(),{passive:true});
// While the panel is open, the game behind it does not get any keys
addEventListener("keydown",e=>{if(!overlay.hidden&&!overlay.classList.contains("light")&&!e.composedPath().includes(hostElement)&&!e.metaKey&&!e.ctrlKey){e.stopImmediatePropagation();if(e.key==="Tab"||e.key==="Enter"){e.preventDefault();(panel.querySelector("button.primary:not(:disabled)")||panel).focus()}}},true);

const button=(text,action,className="")=>{const k=createElement("button",className,text);k.type="button";k.onclick=action;return k};
const actions=(...k)=>{const r=createElement("div","actions");r.append(...k.filter(Boolean));return r};
const portrait=character=>{const b=createElement("span","avatar"),i=Math.max(0,CHARACTERS.findIndex(f=>f[0]===character));b.style.backgroundImage=`url("${START}icons/characters.webp")`;b.style.backgroundPosition=i/7*100+"% 0";b.setAttribute("aria-hidden","true");return b};
function showPanel(...content){
  const wasHidden=overlay.hidden,focused=shadow.activeElement?.textContent,scrollTop=overlay.scrollTop;overlay.hidden=false;overlay.classList.remove("light");panel.replaceChildren(...content.filter(Boolean));
  if(wasHidden)panel.focus({preventScroll:true});else if(focused)[...panel.querySelectorAll("button")].find(k=>k.textContent===focused)?.focus({preventScroll:true});
  overlay.scrollTop=scrollTop;
}
const closePanel=()=>{overlay.hidden=true;clearHash()};
/* Nickname and character for everybody who is not recognized through a group */
function identityForm(submitLabel,onSubmit){
  const saved=readMe(),f=createElement("div"),l=createElement("label","field","Dein Spitzname"),n=createElement("input","text"),picker=createElement("div","characters"),error=createElement("p","error",notice);
  let character=saved.character||CHARACTERS[Math.random()*8|0][0];notice="";error.setAttribute("role","alert");
  n.maxLength=16;n.value=saved.name||"";n.autocomplete="off";n.placeholder="Nicht dein ganzer Name";l.append(n);
  for(const [id,name] of CHARACTERS){const k=button("",()=>{character=id;for(const x of picker.children)x.setAttribute("aria-pressed",x===k)});k.append(portrait(id));k.setAttribute("aria-label",name);k.setAttribute("aria-pressed",id===character);picker.append(k)}
  const k=button(submitLabel,async()=>{const name=n.value.trim();if([...name].length<2){error.textContent="Der Spitzname braucht mindestens 2 Zeichen.";n.focus();return}
    k.disabled=true;write("me",{name,character});try{await onSubmit({name,character})}catch(e){error.textContent=e.message;k.disabled=false}},"primary");
  n.onkeydown=e=>{if(e.key==="Enter")k.click()};
  f.append(l,picker,error,actions(k,button("Zurück",closePanel,"secondary")));return f;
}
/* New room: members of a group play for it. Everybody else picks a nickname and a character. */
function showNewRoom(){
  const g=window.Leaderboard?.activeGroup?.()||null,heading=createElement("h2","","Zusammen spielen"),description=createElement("p","",game.description);
  const open=async(person,group)=>{const {code:c}=await call("create",{game:game.id,group});enter(c,person)};
  if(g){
    const m=g.members.find(m=>m.id===g.me),error=createElement("p","error"),l=createElement("ul"),z=createElement("li","me");error.setAttribute("role","alert");
    z.append(portrait(m.character),createElement("span","name",m.name));l.append(z);
    const k=button("Runde öffnen",async()=>{k.disabled=true;try{await open({name:m.name,character:m.character},g.id)}catch(e){error.textContent=e.message;k.disabled=false}},"primary");
    const openRooms=(g.open||[]).map(o=>{const z=createElement("li"),n=createElement("span","name",o.host+" wartet");n.append(createElement("small","",gameTitle(o.game)+", "+(o.count===1?"eine Person":o.count+" Leute")+" da"));z.append(n,button("Mitspielen",()=>{if(o.game===game.id)enter(o.room,{name:m.name,character:m.character});else location.href=START+o.game+"/#room="+o.room}));return z});
    const openList=createElement("ul");openList.append(...openRooms);
    showPanel(heading,description,l,createElement("p","small","„"+g.name+"“ sieht deine Runde sofort. Alle anderen holst du mit dem Link dazu."),error,actions(k,button("Zurück",closePanel,"secondary")),openRooms.length?createElement("h3","","Schon offen"):null,openRooms.length?openList:null);
  }else showPanel(heading,description,createElement("p","small","Du bekommst einen Link zum Verschicken. Ein Konto braucht niemand."),identityForm("Runde öffnen",person=>open(person,null)));
}
const GAME_NAMES={gurkenblitz:"Gurkenblitz",kometenhuepfer:"Kometenhüpfer",pupspokal:"Pupspokal",happsahoi:"Happs ahoi",klotzmos:"Klotzmos",zwickmoewe:"Zwickmöwe",flutlichtpokal:"Flutlichtpokal"};
const MAX_PLAYERS={pupspokal:4,happsahoi:5}; // otherwise 6, as in server/games.js
const gameTitle=id=>GAME_NAMES[id]||id;
/* Behind an invitation link */
async function showInvitation(c){
  showPanel(createElement("h2","","Runde wird gesucht …"));
  let r;try{r=await call("preview",{code:c})}catch(e){
    if(e.status===404)clearHash();
    return showPanel(createElement("h2","",e.message),actions(e.status===404?button("Neue Runde",showNewRoom,"primary"):button("Noch mal versuchen",()=>showInvitation(c),"primary"),button("Zu",closePanel)));
  }
  if(r.game!==game.id){location.replace(START+r.game+"/#room="+c);return}
  if(!notice&&(read("seats",{})[c]||(r.me&&r.players.some(p=>p.name===r.me.name))))return enter(c,r.me||readMe()); // after a reload carry on right away
  const host=r.players.find(p=>p.host)||r.players[0],l=createElement("ul","two-columns");
  for(const p of r.players){const z=createElement("li");z.append(portrait(p.character),createElement("span","name",p.name));l.append(z)}
  const heading=createElement("h2","",host?host.name+" wartet auf dich":"Du bist eingeladen"),description=createElement("p","",game.description);
  if(r.me)showPanel(heading,description,l,notice?createElement("p","error",notice):createElement("p","","Du spielst als "+r.me.name+"."),actions(button("Mitspielen",()=>enter(c,r.me),"primary"),button("Nein danke",closePanel,"secondary")));
  else showPanel(heading,description,l,identityForm("Mitspielen",async person=>enter(c,person)));
}
function inviteButton(className){
  const k=button("Link zur Runde schicken",null,className);
  window.Leaderboard.shareButton(k,()=>["Komm, wir spielen zusammen "+gameTitle(game.id)+"!",START+game.id+"/#room="+code]);return k;
}
const joinNames=n=>n.length<2?n.join(""):n.slice(0,-1).join(", ")+" und "+n.at(-1);
const displayName=p=>p.seat===room.me?p.name+" (du)":p.name;
function seatRow(p,trailing,caption){
  const z=createElement("li",(p.seat===room.me?"me ":"")+(p.online===false?"away":"")),n=createElement("span","name",displayName(p)),w=waves.get(p.seat);
  if(caption)n.append(createElement("small","",caption));z.append(portrait(p.character),n);
  if(w&&performance.now()-w.t<2500)z.append(createElement("span","wave",WAVES[w.i]));
  if(trailing){const r=createElement("span","trailing");r.append(...[trailing].flat());z.append(r)}
  return z;
}
const waveRow=()=>{const r=createElement("div","waves");WAVES.forEach((w,i)=>{const k=button(w,()=>send({a:"wave",i}));k.setAttribute("aria-label","Winken: "+w);r.append(k)});return r};
const winsText=n=>n===1?"1 Sieg":n+" Siege";
let gamePickerOpen=false;
function render(){
  if(!game)return;
  if(!code){offline.hidden=bar.hidden=true;return}
  const disconnected=!connected,p=mySeat();
  offline.hidden=!(disconnected&&room);offline.textContent="Verbindung weg. Ich versuche es wieder …";
  bar.hidden=!(room?.phase==="run"&&game.bar&&p?.playing);
  if(!room)return showPanel(createElement("h2","","Verbinde …"),actions(button("Abbrechen",()=>closeRoom("",true))));
  const isHost=room.host===room.me,online=room.seats.filter(x=>x.online),host=room.seats.find(x=>x.seat===room.host);
  if(room.phase==="run"){
    const stillPlaying=room.seats.filter(x=>x.playing&&!x.finished&&!x.out),quitButton=button(p.playing&&!p.finished&&!p.out?"Aufgeben und gehen":"Runde verlassen",leave);
    if(menuOpen)return showPanel(createElement("h2","","Die Runde läuft weiter"),createElement("p","","Beim Zusammenspielen gibt es keine Pause."),actions(button("Weiterspielen",()=>{menuOpen=false;render()},"primary"),game.help&&p.playing&&!p.finished&&!p.out?button(game.help.text,()=>{menuOpen=false;render();game.help.run()}):null,quitButton));
    if(!p.playing)return showPanel(createElement("h2","","Die anderen spielen gerade"),createElement("p","","Beim nächsten Mal bist du dabei."),actions(quitButton));
    if((p.finished||p.out)&&game.showWaiting!==false){
      showPanel(createElement("h2","",p.finished?game.finishText?.(p)||"Geschafft!":"Du bist raus"),createElement("p","","Warte noch auf "+joinNames(stillPlaying.map(x=>x.name))+"."),actions(quitButton));
      overlay.classList.add("light");return;
    }
    overlay.hidden=true;return;
  }
  const footer=[notice?createElement("p","error",notice):null,disconnected?createElement("p","error","Verbindung weg. Ich versuche es wieder …"):null];
  const optionRows=[];
  for(const [id,w] of Object.entries(game.options||{})){
    const r=createElement("div","options");w.names.forEach((n,i)=>{const k=button(n,()=>{room.options={...room.options,[id]:i};send({a:"options",options:room.options});render()});k.setAttribute("aria-pressed",room.options[id]===i);k.disabled=!isHost;r.append(k)});
    optionRows.push(createElement("h3","",w.title),r);
  }
  const startButton=t=>isHost?Object.assign(button(t,()=>{send({a:"start"})},"primary"),{disabled:online.length<2||disconnected}):null;
  const hint=isHost?online.length<2?createElement("p","small","Sobald jemand dazukommt, kannst du starten."):null:createElement("p","small",(host?.name||"Jemand")+" startet die Runde.");
  const otherGame=isHost?button("Anderes Spiel",()=>{gamePickerOpen=!gamePickerOpen;render()}):null;
  const gamePicker=isHost&&gamePickerOpen?actions(...Object.keys(GAME_NAMES).filter(id=>id!==game.id&&(MAX_PLAYERS[id]||6)>=room.seats.length).map(id=>button(GAME_NAMES[id],()=>send({a:"game",game:id})))):null;
  const l=createElement("ul","two-columns"),e=room.phase==="result"&&room.result;
  if(e){
    l.className="";
    for(const z of e.rows){
      const q=room.seats.find(x=>x.seat===z.seat),x=seatRow({...z,online:q?.online??false},[game.rowText?.(z,e)||"",...(q&&e.rows.length>1&&!e.together?[createElement("small","",winsText(q.wins))]:[])]);
      if(!e.together)x.prepend(createElement("span","rank",z.rank+"."));l.append(x);
    }
    for(const q of room.seats)if(!e.rows.some(z=>z.seat===q.seat))l.append(seatRow(q,"",q.online?"ist neu dabei":"gerade weg"));
    const leaders=[e.winner??[]].flat(),s=leaders.length>0,names=e.rows.filter(z=>leaders.includes(z.seat)).map(z=>z.name);
    const heading=createElement("h2","",game.resultTitle?.(e,room.me)||(leaders.includes(room.me)?leaders.length>1?"Ihr gewinnt!":"Du gewinnst!":s?joinNames(names)+(leaders.length>1?" gewinnen!":" gewinnt!"):"Niemand gewinnt"));
    return showPanel(heading,l,e.counts?createElement("p","small",e.together?"Die Runde steht in eurer Gruppe.":s?"Der Sieg zählt in eurer Rangliste.":"Die Runde steht in eurer Gruppe."):null,waveRow(),...optionRows,hint,...footer,actions(startButton("Noch mal"),otherGame,inviteButton(),button("Verlassen",leave,"secondary")),gamePicker);
  }
  for(const q of room.seats){
    const x=seatRow(q,q.wins?winsText(q.wins):"",!q.online?"gerade weg":q.seat===room.host?"startet die Runde":q.guest?"zu Gast":"");
    if(isHost&&q.seat!==room.me){const k=button("Raus",()=>{if(k.dataset.confirm)send({a:"kick",seat:q.seat});else{k.dataset.confirm=1;k.textContent="Wirklich?"}});k.setAttribute("aria-label",q.name+" aus der Runde nehmen");x.append(k)}
    l.append(x);
  }
  showPanel(createElement("h2","",gameTitle(game.id)+" zusammen"),createElement("p","small",game.description),l,waveRow(),...optionRows,hint,...footer,actions(startButton("Los geht’s"),inviteButton(online.length<2&&isHost?"primary":""),otherGame,button("Verlassen",leave,"secondary")),gamePicker);
}
/* Countdown and standings */
let lastCount="",lastBarUpdate=0;
(function frame(){
  requestAnimationFrame(frame);
  const t=time(),p=room?.phase==="run"&&mySeat(),z=p&&p.playing?t<-3000?"":t<0?String(Math.ceil(-t/1000)):t<700?"Los!":"":"";
  if(z!==lastCount){lastCount=z;countdown.textContent=z;countdown.hidden=!z;countdown.style.fontSize=z==="Los!"?"min(20vw,30vh)":"";if(z)game.beep?.(z==="Los!")}
  if(!p||bar.hidden||performance.now()-lastBarUpdate<300)return;
  lastBarUpdate=performance.now();
  const mine=game.snapshot?.(),w=x=>x.finished?1e9-(x.time||0):x.seat===room.me?mine?.[0]??-1:tracks.get(x.seat)?.at(-1).d[0]??-1;
  Object.assign(bar.style,innerHeight<460&&game.bar.landscape||game.bar);
  bar.replaceChildren(...room.seats.filter(x=>x.playing).map(x=>[x,w(x)]).sort((a,b)=>b[1]-a[1]).map(([x],i)=>{const d=createElement("div",x.seat===room.me?"me":"");d.style.borderColor=color(x.seat);d.style.opacity=x.out||!x.online?.5:1;d.append(portrait(x.character),createElement("span","",(i+1)+". "+(x.seat===room.me?"Du":x.name)+(x.finished?" 🏁":x.out?" raus":!x.online?" weg?":"")));return d}));
})();
function readHash(){ // #runde and #zusammen come from links that are older than the English code
  const c=/^#(?:room|runde)=([\w-]{22})$/.exec(location.hash)?.[1];
  if(c&&c!==code){if(code){send({a:"leave"});disconnect();code=null;room=null;game.home?.()}showInvitation(c)}
  else if(["#multiplayer","#zusammen"].includes(location.hash)&&!code)showNewRoom();
}
addEventListener("hashchange",()=>game&&readHash());

window.Multiplayer={
  register(s){game=s;document.body.append(hostElement);if(s.button){s.button.hidden=false;s.button.onclick=()=>code?render():showNewRoom()}window.Leaderboard?.refresh?.();readHash()},
  get active(){return !!code},                                   // in a room, so do not save anything from the single-player game
  get running(){return room?.phase==="run"&&!!mySeat()?.playing},
  get open(){return !overlay.hidden},
  get room(){return room},
  time,players,report,flush,color,gameTitle,portrait,
  serverTime:()=>time()+(room?.startsAt||0),                        // for deadlines that the server gives as a point in time
  openMenu(){if(room?.phase==="run"){menuOpen=true;render()}}, // instead of a pause
};
})();
