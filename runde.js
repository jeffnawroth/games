/* Gemeinsame Runden, Teil im Browser. Spiele laden ihn nur über http(s) nach (nach rangliste.js) und melden sich mit Runde.spiel({...}) an.
   Ohne Netz oder als Datei fehlt er einfach, dann bleibt der Knopf „Zusammen spielen“ verborgen. Wie man ein Spiel anschließt, steht im README. */
(()=>{"use strict";
const START=new URL(".",document.currentScript.src).href,API=START+"api/runde/";
const lies=(k,sonst)=>{try{return JSON.parse(localStorage.getItem("runden."+k))??sonst}catch(e){return sonst}};
const schreib=(k,v)=>{try{localStorage.setItem("runden."+k,JSON.stringify(v))}catch(e){}};
const neu=(art,klasse,text)=>{const e=document.createElement(art);if(klasse)e.className=klasse;if(text!=null)e.textContent=text;return e};
const FIGUREN=[["funka","Funka"],["zisch","Zisch"],["brocken","Brocken"],["blubb","Blubb"],["farn","Farn"],["gurke","Gurke"],["oma","Oma E"],["luigi","Luigi Buffet"]];
const FARBEN=["#e8402c","#1f7fe0","#e59a00","#8a3fd1","#0f9a6b","#e0489b"]; // je Platz eine, auch für Namen im Spiel
const WINKE=["👋","👍","😂","🎉","😮","💪"];
const SCHLUSS={1000:"",4000:"Diese Runde ist vorbei.",4001:"Du spielst gerade in einem anderen Fenster weiter.",4002:"Diese Runde ist schon voll.",4003:"Da ging etwas schief. Lade die Seite neu und versuch es noch mal.",4005:"Du bist nicht mehr in dieser Runde."};

let spiel=null,code=null,ws=null,raum=null,verbunden=false,zuletzt=0,versuch=0,wecker=0,ende=true,lauf=0,offenMenue=false,ich={},grund="",gruppeWahl=true;
let abstand=0,besterWeg=1e9;              // Uhr des Servers = performance.now()+abstand
const spuren=new Map(),winke=new Map();   // Lagen der anderen, letzte Winke
let meldungen=[];                         // wird wiederholt, bis der Server sie kennt

async function ruf(weg,inhalt){
  let r;try{r=await fetch(API+weg,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(inhalt)})}catch(e){throw Object.assign(new Error("Gerade kommt keine Verbindung zustande. Probier es gleich noch mal."),{status:0})}
  const a=await r.json().catch(()=>null);
  if(!r.ok||!a)throw Object.assign(new Error(a?.fehler||"Das gemeinsame Spielen macht gerade Pause. Probier es später noch mal."),{status:r.status,art:a?.art});
  return a;
}
function platz(c){ // Geheimnis dieses Geräts für diese Runde, damit man nach dem Neuladen wieder auf seinem Platz sitzt
  const alle=lies("platz",{});
  if(!alle[c]){alle[c]=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
    for(const k of Object.keys(alle).slice(0,-12))delete alle[k];schreib("platz",alle)}
  return alle[c];
}
const vergissPlatz=c=>{const alle=lies("platz",{});delete alle[c];schreib("platz",alle)};

/* ---------- Leitung ---------- */
const uhr=()=>performance.now()+abstand;
const zeit=()=>raum&&raum.phase==="lauf"?uhr()-raum.um:0;
const ichPlatz=()=>raum?.plaetze.find(p=>p.nr===raum.ich);
const farbe=nr=>FARBEN[(nr-1)%FARBEN.length];
const sende=m=>{if(ws&&ws.readyState===1&&verbunden){ws.send(JSON.stringify(m));return true}return false};
function verbinde(){
  clearTimeout(wecker);if(ende||!code)return;
  if(ws){const alt=ws;ws=null;try{alt.close()}catch(e){}}
  const w=ws=new WebSocket(API.replace(/^http/,"ws")+code);let offen=false;
  zuletzt=performance.now();
  setTimeout(()=>{if(w===ws&&w.readyState===0){versuch++;verbinde()}},Math.min(12000,5000+versuch*1500)); // hängt nach einem Funkloch fest: neu anfangen
  w.onopen=()=>{if(w!==ws)return;offen=true;zuletzt=performance.now();w.send(JSON.stringify({a:"hallo",platz:platz(code),...ich}));besterWeg=1e9;for(let i=0;i<5;i++)setTimeout(()=>w===ws&&w.readyState===1&&frageUhr(),i*120)};
  w.onmessage=e=>{if(w!==ws)return;zuletzt=performance.now();if(e.data!=="pong")empfange(JSON.parse(e.data))};
  w.onclose=async e=>{
    if(w!==ws)return;ws=null;verbunden=false;
    if(e.code in SCHLUSS&&offen)return schluss(SCHLUSS[e.code],e.code!==4001);
    if(!offen)try{await ruf("ansehen",{code})}catch(f){if(f.status===404)return schluss(SCHLUSS[4000],true)}
    if(ende||ws)return;
    versuch++;wecker=setTimeout(verbinde,Math.min(8000,400*2**versuch)*(.6+Math.random()*.6));male();
  };
}
const frageUhr=()=>ws.send(JSON.stringify({a:"uhr",c:performance.now()}));
setInterval(()=>{
  if(ende||!ws)return;
  if(performance.now()-zuletzt>20000)return verbinde(); // nichts mehr gehört: Leitung ist tot
  if(ws.readyState===1){ws.send("ping");if(Math.random()<.3)frageUhr();for(const m of meldungen)sende(m.m)}
},6000);
function wach(){if(ende||!code)return;if(!ws||ws.readyState>1){versuch=0;verbinde()}else if(ws.readyState===1){const w=ws,t=performance.now();ws.send("ping");setTimeout(()=>{if(w===ws&&zuletzt<t)verbinde()},4000)}}
addEventListener("online",wach);document.addEventListener("visibilitychange",()=>{if(!document.hidden)wach()});

function empfange(m){
  if(m.a==="uhr"){const t=performance.now(),weg=t-m.c;if(weg<besterWeg+15){if(weg<besterWeg)besterWeg=weg;abstand=m.s+weg/2-t}return}
  if(m.a==="z"){const s=spuren.get(m.n)||[];s.push(m);if(s.length>12)s.shift();spuren.set(m.n,s);return}
  if(m.a==="wink"){winke.set(m.n,{i:m.i,t:performance.now()});male();setTimeout(male,2600);return}
  if(m.a==="gebucht"){window.Rangliste?.laden?.();return}
  if(m.a==="nein"){grund=m.text;if(m.art==="name"&&!raum){const c=code;trenne();return einladung(c)}male();return}
  if(m.a!=="raum")return;
  if(m.spiel!==spiel.id){location.replace(START+m.spiel+"/#runde="+code);if(new URL(location).pathname.includes("/"+m.spiel+"/"))location.reload();return}
  if(!verbunden&&besterWeg>1e8)abstand=m.s-performance.now(); // grob, bis die Uhr verglichen ist
  const vorher=raum,wieder=!verbunden;raum=m;verbunden=true;versuch=0;
  if(!vorher||vorher.phase!==m.phase||vorher.lauf!==m.lauf)grund="";
  meldungen=meldungen.filter(x=>x.m.lauf===m.lauf&&m.phase==="lauf"&&x.gilt(m));
  if(wieder)for(const x of meldungen)sende(x.m);
  const p=ichPlatz();
  if(m.phase==="lauf"&&lauf!==m.lauf){
    lauf=m.lauf;offenMenue=false;spuren.clear();
    if(p.dabei&&!p.fertig&&!p.aus){document.activeElement?.blur?.();spiel.start({lauf,seed:m.seed,wahl:m.wahl,letzte:m.letzte,schon:Math.max(0,zeit())})}
  }
  if(m.phase!=="lauf"&&vorher?.phase==="lauf"){offenMenue=false;spiel.ende?.(m.ergebnis)}
  spiel.raum?.(m);male();
}
function trenne(){ende=true;clearTimeout(wecker);const w=ws;ws=null;verbunden=false;if(w)try{w.close(1000)}catch(e){}}
function schluss(text,vergiss){
  const lief=raum?.phase==="lauf";trenne();if(vergiss&&code)vergissPlatz(code);
  raum=null;lauf=0;meldungen=[];spuren.clear();code=null;loescheHash();
  if(lief)spiel.ende?.(null);spiel.heim?.();
  if(text)zeigeKarte(neu("h2","",text),reihe(knopf("Neue Runde",anfang,"haupt"),knopf("Zu",zu)));else zu();
}
const loescheHash=()=>{if(/^#(runde|zusammen)/.test(location.hash))history.replaceState(null,"",location.pathname+location.search)};
function verlasse(){sende({a:"weg"});schluss("",true)}
function betritt(c,wer){code=c;ich=wer||ich;ende=false;versuch=0;raum=null;lauf=0;grund="";history.replaceState(null,"","#runde="+c);verbinde();male()}

/* Lage der anderen, etwas verzögert und zwischen zwei Meldungen geglättet. stufen: Stellen, die man nicht mischen darf.
   bruch: eine Stelle, die sich ändert, wenn etwas gesprungen ist. Dann wird zwischen den beiden Meldungen gar nicht gemischt. */
function leute(){
  if(raum?.phase!=="lauf")return [];
  const t=zeit()-(spiel.verzug||260),erg=[];
  for(const p of raum.plaetze){
    const s=spuren.get(p.nr);if(p.nr===raum.ich||!p.dabei||!s?.length)continue;
    let i=s.length-1;while(i>0&&s[i].t>t)i--;
    const a=s[i],b=s[i+1];let d=a.d;
    if(b&&b.t>a.t&&t>a.t&&(spiel.bruch===undefined||a.d[spiel.bruch]===b.d[spiel.bruch])){const k=(t-a.t)/(b.t-a.t);d=a.d.map((v,j)=>{if(spiel.stufen?.includes(j)||b.d[j]===undefined)return v;let w=b.d[j]-v;if(spiel.winkel?.includes(j))w=Math.atan2(Math.sin(w),Math.cos(w));return v+w*k})}
    else if(!b&&s.length>1&&!p.fertig&&!p.aus&&p.da&&(spiel.bruch===undefined||a.d[spiel.bruch]===s[i-1]?.d[spiel.bruch])){const v=s[i-1],k=Math.min(.25,Math.max(0,(t-a.t)/1000)),dt=(a.t-v.t)/1000;if(k&&dt>.02&&dt<.5)d=a.d.map((x,j)=>spiel.stufen?.includes(j)||spiel.winkel?.includes(j)?x:x+(x-(v.d[j]??x))/dt*k)}
    erg.push({nr:p.nr,name:p.name,figur:p.figur,farbe:farbe(p.nr),d,alt:t-s.at(-1).t>1500,da:p.da,fertig:p.fertig,aus:p.aus});
  }
  return erg;
}
let gesendet=0;
function schickeLage(){
  if(!verbunden||raum?.phase!=="lauf"||!spiel.lage)return;
  const p=ichPlatz(),t=zeit();if(!p?.dabei||p.fertig||p.aus||t<0||ws.bufferedAmount>4000)return; // bei Stau lieber auslassen
  const d=spiel.lage(true);if(d){gesendet=performance.now();sende({a:"z",t:Math.round(t),d:d.map(x=>Math.round(x*100)/100)})}
}
setInterval(schickeLage,100);
const eilig=()=>{if(performance.now()-gesendet>=70)schickeLage()}; // für Tasten, die nicht auf den nächsten Takt warten sollen
/* Etwas Wichtiges melden. Es wird wiederholt, bis gilt(raum) nein sagt, geht also auch bei Verbindungsabbruch nicht verloren. */
function melde(m,gilt=r=>{const p=r.plaetze.find(x=>x.nr===r.ich);return p&&!p.fertig&&!p.aus}){
  m={...m,lauf};meldungen=meldungen.filter(x=>x.m.a!==m.a);meldungen.push({m,gilt});sende(m);male();
}

/* ---------- Oberfläche ---------- */
const STIL=`:host{all:initial}
*{box-sizing:border-box}
.decke{position:fixed;inset:0;z-index:2147483000;display:flex;overflow:auto;padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));background:#130d28b8;touch-action:pan-y;overscroll-behavior:contain;-webkit-user-select:none;user-select:none}
.decke.leicht{background:none;pointer-events:none;align-items:flex-end}.decke.leicht .kasten{pointer-events:auto;margin:auto auto 0;max-width:430px;padding:12px 16px 14px}
.kasten{font:17px/1.35 "Avenir Next","Trebuchet MS",system-ui,sans-serif;color:#231942;background:#fffdf4;border-radius:16px;padding:18px 20px 20px;width:100%;max-width:520px;margin:auto;box-shadow:0 16px 50px #0007}
h2,h3{font:900 25px/1.15 "Arial Rounded MT Bold","Avenir Next","Trebuchet MS",system-ui,sans-serif;margin:0 0 6px;overflow-wrap:anywhere}h3{font-size:18px;margin:14px 0 6px}
p{margin:6px 0 0;overflow-wrap:anywhere}.klein{font-size:15px;color:#5b5373}.fehler{color:#b3261e;font-weight:700}
.reihe{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}
button{font:900 17px/1.15 "Arial Rounded MT Bold","Avenir Next","Trebuchet MS",system-ui,sans-serif;color:#231942;background:#23194214;min-height:48px;padding:10px 16px;border:0;border-radius:12px;cursor:pointer;touch-action:manipulation;flex:1 1 auto}
button.haupt{background:#ffc52e}button.weg{flex:0 1 auto}button:disabled{opacity:.45;cursor:default}
ul{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:6px}
li{display:flex;align-items:center;gap:10px;background:#2319420d;border-radius:12px;padding:5px 12px 5px 6px;min-height:52px}li.ich{background:#ffc52e40}li.fort{opacity:.55}
.bild{flex:none;width:44px;height:44px;background-size:800% 100%;background-repeat:no-repeat}
.punkt{flex:none;width:12px;height:12px;border-radius:50%}
.name{flex:1 1 auto;min-width:0;font-weight:800;overflow-wrap:anywhere}.name small{display:block;font-weight:500;font-size:14px;color:#5b5373}
.rechts{flex:none;text-align:right;font-weight:800;font-variant-numeric:tabular-nums}.rechts small{display:block;font-weight:500;font-size:14px;color:#5b5373}
.platz{flex:none;width:26px;text-align:center;font:900 20px/1 "Arial Rounded MT Bold",system-ui,sans-serif}
li button{flex:none;min-height:40px;padding:6px 12px;font-size:15px}
.wahl{display:flex;flex-wrap:wrap;gap:8px}.wahl button{flex:1 1 90px;min-height:44px;font-size:16px}.wahl button[aria-pressed=true]{background:#1d766d;color:#fff;opacity:1}
.winke{display:flex;gap:6px;margin-top:12px}.winke button{flex:1 1 0;padding:0;min-height:44px;font-size:22px}
.wink{font-size:26px;animation:hops .5s}@keyframes hops{40%{transform:translateY(-9px) scale(1.25)}}
label.feld{display:block;font-weight:800;margin-top:12px}input.text,input.link{font:18px/1.2 system-ui,sans-serif;width:100%;padding:12px;margin-top:5px;border:2px solid #231942;border-radius:10px;background:#fff;color:#231942;-webkit-user-select:text;user-select:text}
.figuren{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px}.figuren button{padding:4px;display:grid;place-items:center;min-height:64px}.figuren button[aria-pressed=true]{background:#1d766d}
.figuren .bild{width:56px;height:56px}
:focus-visible{outline:4px solid #1d766d;outline-offset:2px}
.zaehl{position:fixed;inset:0;z-index:2147482900;display:grid;place-items:center;pointer-events:none;font:900 min(38vw,38vh)/1 "Arial Rounded MT Bold","Avenir Next",system-ui,sans-serif;color:#fff;text-shadow:0 5px 0 #231942,0 0 30px #0009}
.funk{position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 40%);transform:translateX(-50%);z-index:2147482950;pointer-events:none;font:800 16px/1.3 system-ui,sans-serif;background:#b3261e;color:#fff;border-radius:99px;padding:8px 16px;text-align:center}
.leiste{position:fixed;z-index:2147482800;pointer-events:none;display:flex;flex-direction:column;gap:3px;font:800 14px/1.1 "Avenir Next","Trebuchet MS",system-ui,sans-serif;color:#fff}
.leiste div{display:flex;align-items:center;gap:5px;background:#130d28a8;border-radius:99px;padding:2px 10px 2px 3px;border-left:5px solid;max-width:170px}.leiste span:last-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.leiste .bild{width:24px;height:24px}.leiste .ich{background:#130d28e6}
@media(max-height:460px){.kasten{padding:12px 16px;max-width:640px}ul.zwei{grid-template-columns:1fr 1fr}h2{font-size:21px}.figuren{grid-template-columns:repeat(8,1fr)}.leiste{font-size:12px}.leiste div{max-width:130px}}
@media(prefers-reduced-motion:reduce){.wink{animation:none}}`;
const wirt=neu("div"),blatt=wirt.attachShadow({mode:"open"}),decke=neu("div","decke"),kasten=neu("section","kasten"),zaehl=neu("div","zaehl"),funk=neu("div","funk"),leiste=neu("div","leiste");
wirt.id="runde-kasten";
{const s=neu("style");s.textContent=STIL;decke.append(kasten);kasten.setAttribute("role","dialog");kasten.setAttribute("aria-label","Zusammen spielen");kasten.tabIndex=-1;kasten.style.outline="none";
 for(const e of [decke,zaehl,funk,leiste])e.hidden=true;s.textContent+="[hidden]{display:none!important}";leiste.setAttribute("aria-hidden","true");blatt.append(s,leiste,zaehl,funk,decke)}
for(const art of ["keydown","keyup","pointerdown","pointerup","pointermove","touchstart","touchend","touchmove","mousedown","mouseup","click","wheel"])wirt.addEventListener(art,e=>e.stopPropagation(),{passive:true});
// Solange der Kasten offen ist, bekommt das Spiel dahinter keine Tasten
addEventListener("keydown",e=>{if(!decke.hidden&&!decke.classList.contains("leicht")&&!e.composedPath().includes(wirt)&&!e.metaKey&&!e.ctrlKey){e.stopImmediatePropagation();if(e.key==="Tab"||e.key==="Enter"){e.preventDefault();(kasten.querySelector("button.haupt:not(:disabled)")||kasten).focus()}}},true);

const knopf=(text,tun,art="")=>{const k=neu("button",art,text);k.type="button";k.onclick=tun;return k};
const reihe=(...k)=>{const r=neu("div","reihe");r.append(...k.filter(Boolean));return r};
const bild=figur=>{const b=neu("span","bild"),i=Math.max(0,FIGUREN.findIndex(f=>f[0]===figur));b.style.backgroundImage=`url("${START}icons/figuren.webp")`;b.style.backgroundPosition=i/7*100+"% 0";b.setAttribute("aria-hidden","true");return b};
function zeigeKarte(...inhalt){
  const war=decke.hidden,fokus=blatt.activeElement?.textContent,oben=decke.scrollTop;decke.hidden=false;decke.classList.remove("leicht");kasten.replaceChildren(...inhalt.filter(Boolean));
  if(war)kasten.focus({preventScroll:true});else if(fokus)[...kasten.querySelectorAll("button")].find(k=>k.textContent===fokus)?.focus({preventScroll:true});
  decke.scrollTop=oben;
}
const zu=()=>{decke.hidden=true;loescheHash()};
/* Spitzname und Figur für alle, die nicht über eine Gruppe erkannt werden */
function ausweis(los,tun){
  const da=lies("ich",{}),f=neu("div"),l=neu("label","feld","Dein Spitzname"),n=neu("input","text"),fig=neu("div","figuren"),fehler=neu("p","fehler",grund);
  let figur=da.figur||FIGUREN[Math.random()*8|0][0];grund="";fehler.setAttribute("role","alert");
  n.maxLength=16;n.value=da.name||"";n.autocomplete="off";n.placeholder="Nicht dein ganzer Name";l.append(n);
  for(const [id,name] of FIGUREN){const k=knopf("",()=>{figur=id;for(const x of fig.children)x.setAttribute("aria-pressed",x===k)});k.append(bild(id));k.setAttribute("aria-label",name);k.setAttribute("aria-pressed",id===figur);fig.append(k)}
  const k=knopf(los,async()=>{const name=n.value.trim();if([...name].length<2){fehler.textContent="Der Spitzname braucht mindestens 2 Zeichen.";n.focus();return}
    k.disabled=true;schreib("ich",{name,figur});try{await tun({name,figur})}catch(e){fehler.textContent=e.message;k.disabled=false}},"haupt");
  n.onkeydown=e=>{if(e.key==="Enter")k.click()};
  f.append(l,fig,fehler,reihe(k,knopf("Zurück",zu,"weg")));return f;
}
/* Neue Runde: in der Gruppe oder ohne */
function anfang(){
  const g=window.Rangliste?.aktive?.()||null,kopf=neu("h2","","Zusammen spielen"),so=neu("p","",spiel.so);
  const oeffne=async(wer,gruppe)=>{const {code:c}=await ruf("neu",{spiel:spiel.id,gruppe});betritt(c,wer)};
  if(g&&gruppeWahl){
    const m=g.mitglieder.find(m=>m.id===g.ich),fehler=neu("p","fehler"),l=neu("ul"),z=neu("li","ich");fehler.setAttribute("role","alert");
    z.append(bild(m.figur),neu("span","name",m.name));l.append(z);
    const k=knopf("Runde öffnen",async()=>{k.disabled=true;try{await oeffne({name:m.name,figur:m.figur},g.id)}catch(e){fehler.textContent=e.message;k.disabled=false}},"haupt");
    const offene=(g.offen||[]).map(o=>{const z=neu("li"),n=neu("span","name",o.von+" wartet");n.append(neu("small","",titel(o.spiel)+", "+(o.anzahl===1?"eine Person":o.anzahl+" Leute")+" da"));z.append(n,knopf("Mitspielen",()=>{if(o.spiel===spiel.id)betritt(o.runde,{name:m.name,figur:m.figur});else location.href=START+o.spiel+"/#runde="+o.runde}));return z});
    const lo=neu("ul");lo.append(...offene);
    zeigeKarte(kopf,so,l,neu("p","klein","Für „"+g.name+"“. Alle aus der Gruppe sehen deine Runde, andere kommen über den Link dazu. Siege zählen in der Gruppe."),fehler,reihe(k,knopf("Ohne Gruppe",()=>{gruppeWahl=false;anfang()}),knopf("Zurück",zu,"weg")),offene.length?neu("h3","","Schon offen"):null,offene.length?lo:null);
  }else{gruppeWahl=true;zeigeKarte(kopf,so,neu("p","klein","Du bekommst einen Link zum Verschicken. Ein Konto braucht niemand."),ausweis("Runde öffnen",wer=>oeffne(wer,null)))}
}
const NAMEN={gurkenblitz:"Gurkenblitz",kometenhuepfer:"Kometenhüpfer",pupspokal:"Pupspokal",happsahoi:"Happs ahoi",klotzmos:"Klotzmos",zwickmoewe:"Zwickmöwe",flutlichtpokal:"Flutlichtpokal"};
const HOECHSTENS={pupspokal:4,happsahoi:5}; // sonst 6, wie in server/runden.js
const titel=id=>NAMEN[id]||id;
/* Hinter einem Einladungslink */
async function einladung(c){
  zeigeKarte(neu("h2","","Runde wird gesucht …"));
  let r;try{r=await ruf("ansehen",{code:c})}catch(e){
    if(e.status===404)loescheHash();
    return zeigeKarte(neu("h2","",e.message),reihe(e.status===404?knopf("Neue Runde",anfang,"haupt"):knopf("Noch mal versuchen",()=>einladung(c),"haupt"),knopf("Zu",zu)));
  }
  if(r.spiel!==spiel.id){location.replace(START+r.spiel+"/#runde="+c);return}
  if((lies("platz",{})[c]&&!grund)||(r.ich&&r.leute.some(p=>p.name===r.ich.name)))return betritt(c,r.ich||lies("ich",{})); // nach dem Neuladen gleich weiter
  const chef=r.leute.find(p=>p.chef)||r.leute[0],l=neu("ul","zwei");
  for(const p of r.leute){const z=neu("li");z.append(bild(p.figur),neu("span","name",p.name));l.append(z)}
  const kopf=neu("h2","",chef?chef.name+" wartet auf dich":"Du bist eingeladen"),so=neu("p","",spiel.so);
  if(r.ich)zeigeKarte(kopf,so,l,neu("p","","Du spielst als "+r.ich.name+"."),reihe(knopf("Mitspielen",()=>betritt(c,r.ich),"haupt"),knopf("Nein danke",zu,"weg")));
  else zeigeKarte(kopf,so,l,ausweis("Mitspielen",async wer=>betritt(c,wer)));
}
function einlader(art){
  const k=knopf("Freunde einladen",null,art);
  window.Rangliste.teileKnopf(k,()=>["Komm, wir spielen zusammen "+titel(spiel.id)+"!",START+spiel.id+"/#runde="+code]);return k;
}
const aufzaehlung=n=>n.length<2?n.join(""):n.slice(0,-1).join(", ")+" und "+n.at(-1);
const nenne=p=>p.nr===raum.ich?p.name+" (du)":p.name;
function zeilePlatz(p,rechts,klein){
  const z=neu("li",(p.nr===raum.ich?"ich ":"")+(p.da===false?"fort":"")),n=neu("span","name",nenne(p)),w=winke.get(p.nr);
  if(klein)n.append(neu("small","",klein));z.append(bild(p.figur),n);
  if(w&&performance.now()-w.t<2500)z.append(neu("span","wink",WINKE[w.i]));
  if(rechts){const r=neu("span","rechts");r.append(...[rechts].flat());z.append(r)}
  return z;
}
const winkReihe=()=>{const r=neu("div","winke");WINKE.forEach((w,i)=>{const k=knopf(w,()=>sende({a:"wink",i}));k.setAttribute("aria-label","Winken: "+w);r.append(k)});return r};
const siege=n=>n===1?"1 Sieg":n+" Siege";
let wahlOffen=false;
function male(){
  if(!spiel)return;
  if(!code){funk.hidden=leiste.hidden=true;return}
  const getrennt=!verbunden,p=ichPlatz();
  funk.hidden=!(getrennt&&raum);funk.textContent="Verbindung weg. Ich versuche es wieder …";
  leiste.hidden=!(raum?.phase==="lauf"&&spiel.leiste&&p?.dabei);
  if(!raum)return zeigeKarte(neu("h2","","Verbinde …"),reihe(knopf("Abbrechen",()=>schluss("",true))));
  const chef=raum.chef===raum.ich,da=raum.plaetze.filter(x=>x.da),leitung=raum.plaetze.find(x=>x.nr===raum.chef);
  if(raum.phase==="lauf"){
    const noch=raum.plaetze.filter(x=>x.dabei&&!x.fertig&&!x.aus),gibAuf=knopf(p.dabei&&!p.fertig&&!p.aus?"Aufgeben und gehen":"Runde verlassen",verlasse);
    if(offenMenue)return zeigeKarte(neu("h2","","Die Runde läuft weiter"),neu("p","","Beim Zusammenspielen gibt es keine Pause."),reihe(knopf("Weiterspielen",()=>{offenMenue=false;male()},"haupt"),spiel.hilfe&&p.dabei&&!p.fertig&&!p.aus?knopf(spiel.hilfe.text,()=>{offenMenue=false;male();spiel.hilfe.tun()}):null,gibAuf));
    if(!p.dabei)return zeigeKarte(neu("h2","","Die anderen spielen gerade"),neu("p","","Beim nächsten Mal bist du dabei."),reihe(gibAuf));
    if((p.fertig||p.aus)&&spiel.warten!==false){
      zeigeKarte(neu("h2","",p.fertig?spiel.imZiel?.(p)||"Geschafft!":"Du bist raus"),neu("p","","Warte noch auf "+aufzaehlung(noch.map(x=>x.name))+"."),reihe(gibAuf));
      decke.classList.add("leicht");return;
    }
    decke.hidden=true;return;
  }
  const fuss=[grund?neu("p","fehler",grund):null,getrennt?neu("p","fehler","Verbindung weg. Ich versuche es wieder …"):null];
  const einst=[];
  for(const [id,w] of Object.entries(spiel.wahl||{})){
    const r=neu("div","wahl");w.namen.forEach((n,i)=>{const k=knopf(n,()=>{raum.wahl={...raum.wahl,[id]:i};sende({a:"wahl",wahl:raum.wahl});male()});k.setAttribute("aria-pressed",raum.wahl[id]===i);k.disabled=!chef;r.append(k)});
    einst.push(neu("h3","",w.titel),r);
  }
  const los=t=>chef?Object.assign(knopf(t,()=>{sende({a:"los"})},"haupt"),{disabled:da.length<2||getrennt}):null;
  const warten=chef?da.length<2?neu("p","klein","Sobald jemand dazukommt, kannst du starten."):null:neu("p","klein",(leitung?.name||"Jemand")+" startet die Runde.");
  const andere=chef?knopf("Anderes Spiel",()=>{wahlOffen=!wahlOffen;male()}):null;
  const spiele=chef&&wahlOffen?reihe(...Object.keys(NAMEN).filter(id=>id!==spiel.id&&(HOECHSTENS[id]||6)>=raum.plaetze.length).map(id=>knopf(NAMEN[id],()=>sende({a:"spiel",spiel:id})))):null;
  const l=neu("ul","zwei"),e=raum.phase==="ergebnis"&&raum.ergebnis;
  if(e){
    l.className="";
    for(const z of e.zeilen){
      const q=raum.plaetze.find(x=>x.nr===z.nr),x=zeilePlatz({...z,da:q?.da??false},[spiel.zeile?.(z,e)||"",...(q&&e.zeilen.length>1&&!e.zusammen?[neu("small","",siege(q.siege))]:[])]);
      if(!e.zusammen)x.prepend(neu("span","platz",z.platz+"."));l.append(x);
    }
    for(const q of raum.plaetze)if(!e.zeilen.some(z=>z.nr===q.nr))l.append(zeilePlatz(q,"",q.da?"ist neu dabei":"gerade weg"));
    const vorn=[e.sieger??[]].flat(),s=vorn.length>0,namen=e.zeilen.filter(z=>vorn.includes(z.nr)).map(z=>z.name);
    const kopf=neu("h2","",spiel.titel?.(e,raum.ich)||(vorn.includes(raum.ich)?vorn.length>1?"Ihr gewinnt!":"Du gewinnst!":s?aufzaehlung(namen)+(vorn.length>1?" gewinnen!":" gewinnt!"):"Niemand gewinnt"));
    return zeigeKarte(kopf,l,e.zaehlt?neu("p","klein",e.zusammen?"Die Runde steht in eurer Gruppe.":s?"Der Sieg zählt in eurer Gruppe.":"Die Runde steht in eurer Gruppe."):null,winkReihe(),...einst,warten,...fuss,reihe(los("Noch mal"),andere,einlader(),knopf("Verlassen",verlasse,"weg")),spiele);
  }
  for(const q of raum.plaetze){
    const x=zeilePlatz(q,q.siege?siege(q.siege):"",!q.da?"gerade weg":q.nr===raum.chef?"startet die Runde":q.gast?"zu Gast, ohne Gruppe":"");
    if(chef&&q.nr!==raum.ich){const k=knopf("Raus",()=>{if(k.dataset.sicher)sende({a:"raus",nr:q.nr});else{k.dataset.sicher=1;k.textContent="Wirklich?"}});k.setAttribute("aria-label",q.name+" aus der Runde nehmen");x.append(k)}
    l.append(x);
  }
  zeigeKarte(neu("h2","",titel(spiel.id)+" zusammen"),neu("p","klein",spiel.so),l,winkReihe(),...einst,warten,...fuss,reihe(los("Los geht’s"),einlader(da.length<2&&chef?"haupt":""),andere,knopf("Verlassen",verlasse,"weg")),spiele);
}
/* Countdown und Reihenfolge */
let letzteZahl="",letzteLeiste=0;
(function bildlauf(){
  requestAnimationFrame(bildlauf);
  const t=zeit(),p=raum?.phase==="lauf"&&ichPlatz(),z=p&&p.dabei?t<-3000?"":t<0?String(Math.ceil(-t/1000)):t<700?"Los!":"":"";
  if(z!==letzteZahl){letzteZahl=z;zaehl.textContent=z;zaehl.hidden=!z;zaehl.style.fontSize=z==="Los!"?"min(20vw,30vh)":"";if(z)spiel.piep?.(z==="Los!")}
  if(!p||leiste.hidden||performance.now()-letzteLeiste<300)return;
  letzteLeiste=performance.now();
  const meins=spiel.lage?.(),w=x=>x.fertig?1e9-(x.zeit||0):x.nr===raum.ich?meins?.[0]??-1:spuren.get(x.nr)?.at(-1).d[0]??-1;
  Object.assign(leiste.style,innerHeight<460&&spiel.leiste.quer||spiel.leiste);
  leiste.replaceChildren(...raum.plaetze.filter(x=>x.dabei).map(x=>[x,w(x)]).sort((a,b)=>b[1]-a[1]).map(([x],i)=>{const d=neu("div",x.nr===raum.ich?"ich":"");d.style.borderColor=farbe(x.nr);d.style.opacity=x.aus||!x.da?.5:1;d.append(bild(x.figur),neu("span","",(i+1)+". "+(x.nr===raum.ich?"Du":x.name)+(x.fertig?" 🏁":x.aus?" raus":!x.da?" weg?":"")));return d}));
})();
function ausHash(){
  const c=/^#runde=([\w-]{22})$/.exec(location.hash)?.[1];
  if(c&&c!==code){if(code){sende({a:"weg"});trenne();code=null;raum=null;spiel.heim?.()}einladung(c)}
  else if(location.hash==="#zusammen"&&!code)anfang();
}
addEventListener("hashchange",()=>spiel&&ausHash());

window.Runde={
  spiel(s){spiel=s;document.body.append(wirt);if(s.knopf){s.knopf.hidden=false;s.knopf.onclick=()=>code?male():anfang()}window.Rangliste?.laden?.();ausHash()},
  get an(){return !!code},                                   // in einer Runde, also nichts vom Einzelspiel speichern
  get laeuft(){return raum?.phase==="lauf"&&!!ichPlatz()?.dabei},
  get offen(){return !decke.hidden},
  get raum(){return raum},
  zeit,leute,melde,eilig,farbe,titel,bild,
  serverzeit:()=>zeit()+(raum?.um||0),                        // für Fristen, die der Server als Zeitpunkt nennt
  menue(){if(raum?.phase==="lauf"){offenMenue=true;male()}}, // statt Pause
};
})();
