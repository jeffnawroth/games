/* Rangliste mit Freunden. Lädt nur online, die Spiele laufen ohne diese Datei genauso.

   Im Spiel:
     Rangliste.runde("wertung", wert, kasten)  Runde vorbei: Bestwert melden und im Element kasten den eigenen Platz zeigen
     Rangliste.merke("wertung", wert)          nur melden, zum Beispiel einen alten Rekord beim Laden
     Rangliste.best("wertung")                 bisheriger Bestwert, auch wenn das Spiel seinen eigenen Stand verloren hat
     Rangliste.weg()                           den Platz wieder ausblenden, wenn die Tafel etwas anderes zeigt
   Wertungen stehen in server/regeln.js. Es zählt immer der Bestwert, doppelt melden schadet nicht.

   Bestwerte liegen zuerst auf dem Gerät und gehen dann an den Server. Klappt das nicht, versucht es die nächste Seite wieder. */
window.Rangliste=(()=>{
"use strict";
const START=new URL("./",document.currentScript.src).href,API=START+"api/";
const lies=(k,sonst)=>{try{return JSON.parse(localStorage.getItem("rangliste."+k))??sonst}catch(e){return sonst}};
const schreib=(k,v)=>{try{v==null?localStorage.removeItem("rangliste."+k):localStorage.setItem("rangliste."+k,JSON.stringify(v))}catch(e){}};
const neu=(art,klasse="",text="")=>{const e=document.createElement(art);if(klasse)e.className=klasse;if(text)e.textContent=text;return e};

/* ---------- Merken und melden ---------- */
let werte=lies("werte",{}),stand=lies("stand",{gruppen:[]}),kasten=null,laeuft=null,nochmal=false;
const offen=()=>{const s=lies("sicher",{});return Object.fromEntries(Object.entries(werte).filter(([k,v])=>!(s[k]>=v)))};
const sicher=w=>{const s=lies("sicher",{});for(const k in w)s[k]=Math.max(s[k]??-Infinity,w[k]);schreib("sicher",s)};

async function ruf(weg,inhalt){
  const r=await fetch(API+weg,{...(inhalt?{method:"POST",body:JSON.stringify(inhalt),headers:{"content-type":"application/json"},keepalive:true}:{}),
    credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout?.(8000)});
  const j=await r.json(); // ohne Server kommt hier eine HTML-Seite an, das ist dann ein Fehler wie jeder andere
  if(!r.ok)throw Object.assign(new Error(j.fehler||"Das hat nicht geklappt."),{status:r.status,art:j.art});
  return j;
}
function nimm(s){
  if(!Array.isArray(s?.gruppen))return;
  const vorher=stand.gruppen.map(g=>g.id);
  stand={gruppen:s.gruppen,wertungen:s.wertungen||[]};schreib("stand",stand.gruppen.length?stand:null);
  for(const g of stand.gruppen){ // Hat der Browser seinen Speicher verloren, kennt der Server die eigenen Bestwerte noch
    const meine=g.mitglieder.find(m=>m.id===g.ich)?.werte||{};for(const k in meine)behalte(k,meine[k]);
  }
  if(stand.gruppen.some(g=>!vorher.includes(g.id)))schreib("sicher",null); // neue Gruppe: alle Bestwerte noch einmal schicken
  if(kasten)kasten.male();
  document.dispatchEvent(new Event("rangliste"));
}
/* Schickt, was noch fehlt, und holt dabei den neuen Stand. Nie zwei Anfragen gleichzeitig. */
function abgleich(immer=false){
  if(laeuft){nochmal=true;return laeuft}
  const w=offen(),melden=Object.keys(w).length>0&&stand.gruppen.length>0;
  if(!melden&&!immer)return Promise.resolve(true);
  laeuft=(melden?ruf("werte",{werte:w}).then(s=>{sicher(w);nimm(s)}):ruf("stand").then(nimm))
    .then(()=>true,e=>{if(e.status===400)sicher(w);return false}) // 400: unmögliche Werte nicht ewig wieder schicken
    .then(async gut=>{laeuft=null;const mehr=nochmal||!melden;nochmal=false;if(gut&&mehr)await abgleich();return gut});
  return laeuft;
}
function behalte(id,wert){
  wert=Math.floor(wert);if(!Number.isFinite(wert)||wert<=0)return;
  werte=lies("werte",{});if(!(werte[id]>=wert)){werte[id]=wert;schreib("werte",werte)}
}
function merke(id,wert){behalte(id,wert);queueMicrotask(()=>abgleich())} // kurz warten, damit mehrere Werte zusammen reisen

/* ---------- Rechnen ---------- */
const wertung=id=>(stand.wertungen||[]).find(w=>w.id===id);
const zahl=(w,v)=>(v/w.teiler).toLocaleString("de-DE",{minimumFractionDigits:w.teiler>1?1:0,maximumFractionDigits:1});
const text=(w,v)=>zahl(w,v)+" "+w.einheit[v===w.teiler?0:1];
/* Platz = 1 + alle, die besser sind. Gleichstand teilt sich den besseren Platz. */
function platziere(liste){
  liste.sort((a,b)=>b.wert-a.wert);
  for(const z of liste)z.platz=1+liste.filter(x=>x.wert>z.wert).length;
  return liste;
}
/* Gemeinsame Runden: Siege je Mitglied, für ein Spiel oder für alle zusammen */
const zusammen=(g,spiel)=>platziere(g.mitglieder.map(m=>{const z=Object.entries(m.zusammen||{}).filter(([s])=>!spiel||s===spiel).map(([,w])=>w);
  return{m,wert:z.reduce((n,w)=>n+w.siege,0),runden:z.reduce((n,w)=>n+w.runden,0)}}).filter(z=>z.runden));
const plaetze=(g,id)=>platziere(g.mitglieder.filter(m=>m.werte[id]!=null).map(m=>({m,wert:m.werte[id]})));
/* Punkte nach Platz: 10, 8, 6, 4, sonst 2. Hat ein Spiel mehrere Wertungen, teilen sie sich die Punkte. */
const fuerPlatz=(liste,teiler=1)=>liste.map(z=>[z.m,([10,8,6,4][z.platz-1]??2)/teiler]);
function summiere(g,paare){
  const summe=new Map(g.mitglieder.map(m=>[m,0]));for(const [m,p] of paare)summe.set(m,summe.get(m)+p);
  return platziere([...summe].map(([m,wert])=>({m,wert})));
}
const spielpunkte=(g,spiel)=>(stand.wertungen||[]).filter(w=>w.spiel===spiel).flatMap((w,i,alle)=>fuerPlatz(plaetze(g,w.id),alle.length));
/* Die eine Rangliste der Gruppe: alle Spiele, dazu die gemeinsamen Siege wie ein weiteres Spiel. Alle Mitglieder stehen drin, ohne Punkte mit Platz 0. */
function gesamt(g){
  const spiele=[...new Set((stand.wertungen||[]).map(w=>w.spiel))],siege=zusammen(g).filter(z=>z.wert); // ohne Sieg keine Punkte, sonst wären alle Erste
  return summiere(g,[...spiele.flatMap(s=>spielpunkte(g,s)),...fuerPlatz(siege)]).map(z=>z.wert?z:{...z,platz:0});
}
const vorn=(g,spiel)=>summiere(g,spielpunkte(g,spiel)).filter(z=>z.wert&&z.platz===1).map(z=>z.m);
const aktive=()=>{const id=lies("aktiv",null);return stand.gruppen.find(g=>g.id===id)||stand.gruppen[0]||null};

/* ---------- Verschicken ---------- */
const link=(g,id)=>START+"#gruppe="+g.code+(id?"&spiel="+encodeURIComponent(id)+"&von="+g.ich:"");
/* Teilen-Menü, sonst Zwischenablage. Ergebnis: "geteilt", "kopiert", "abbruch" oder "zeigen" (nichts davon ging) */
async function teile(satz,url){
  if(navigator.share)try{await navigator.share({text:satz,url});return "geteilt"}catch(e){if(e.name==="AbortError")return "abbruch"}
  try{await navigator.clipboard.writeText(satz+" "+url);return "kopiert"}catch(e){return "zeigen"}
}
const kampfansage=(w,v)=>v===w.teiler?"Ich habe "+text(w,v)+" in "+(w.wo||w.titel)+". Schaffst du mehr?":"Schlag meine "+text(w,v)+" in "+(w.wo||w.titel)+"!";
/* Knopf, der etwas verschickt und danach sagt, was passiert ist */
function teileKnopf(knopf,was){
  const alt=knopf.textContent;
  knopf.onclick=async()=>{
    const [satz,url]=was(),r=await teile(satz,url);
    knopf.parentNode.querySelector("input.link")?.remove();
    if(r==="kopiert"){knopf.textContent="Link kopiert";setTimeout(()=>{knopf.textContent=alt},2500)}
    if(r==="zeigen"){const f=neu("input","link");f.readOnly=true;f.value=url;f.setAttribute("aria-label","Link zum Kopieren");knopf.after(f);f.focus();f.select()}
  };
}

/* ---------- Kasten im Spiel ---------- */
const STIL=`:host{all:initial;display:block;margin:18px auto 0;max-width:460px}
*{box-sizing:border-box}
section{font:17px/1.35 "Avenir Next","Trebuchet MS",system-ui,sans-serif;color:#231942;background:#fffdf4;border-radius:10px;padding:14px 16px 16px;text-align:left}
b{display:block;font:900 23px/1.15 "Arial Rounded MT Bold","Avenir Next","Trebuchet MS",system-ui,sans-serif;overflow-wrap:anywhere}
p{margin:5px 0 0;min-height:1.35em;overflow-wrap:anywhere}
div{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}
button,a{font:900 17px/1.15 "Arial Rounded MT Bold","Avenir Next","Trebuchet MS",system-ui,sans-serif;color:#231942;min-height:48px;padding:10px 16px;border:0;border-radius:12px;display:flex;align-items:center;justify-content:center;text-align:center;text-decoration:none;cursor:pointer;touch-action:manipulation;flex:1 1 auto}
button{background:#ffc52e}a{background:#23194214}
input{font:16px/1.2 system-ui,sans-serif;width:100%;padding:12px;border:2px solid #231942;border-radius:8px;background:#fff;color:#231942}
:focus-visible{outline:4px solid #1d766d;outline-offset:2px}`;
const weg=()=>{kasten?.wirt.remove();kasten=null};
function runde(id,wert,ziel){
  weg();behalte(id,wert);
  const w=wertung(id),g=aktive();
  if(w&&g&&ziel){
    const wirt=neu("div","rangliste"),blatt=wirt.attachShadow({mode:"open"}),feld=neu("section"),kopf=neu("b"),z1=neu("p"),z2=neu("p"),reihe=neu("div"),knopf=neu("button","","Freunde herausfordern"),liste=neu("a","","Rangliste");
    const stil=neu("style");stil.textContent=STIL;knopf.type="button";liste.href=START+"#rangliste";
    reihe.append(knopf,liste);feld.append(kopf,z1,z2,reihe);blatt.append(stil,feld);
    feld.setAttribute("aria-label","Rangliste");
    for(const art of ["keydown","keyup"])wirt.addEventListener(art,e=>{if(e.key==="Enter"||e.key===" "||e.key==="Tab")e.stopPropagation()}); // sonst nimmt das Spiel dem Knopf die Taste weg
    teileKnopf(knopf,()=>{const g=aktive();return [kampfansage(w,werte[id]),link(g,id)]});
    const male=()=>{
      const g=aktive();if(!g)return weg();
      const ich=g.mitglieder.find(m=>m.id===g.ich),best=Math.max(werte[id],ich.werte[id]||0);
      const probe={...g,mitglieder:g.mitglieder.map(m=>m===ich?{...m,werte:{...m.werte,[id]:best}}:m)};
      const liste=plaetze(probe,id),platz=liste.find(z=>z.m.id===g.ich).platz,vor=liste.filter(z=>z.platz<platz).pop(),gleich=liste.filter(z=>z.platz===platz).length>1;
      const duell=lies("duell",null),geschafft=duell&&duell.wertung===id&&best>duell.wert;
      kopf.textContent=(geschafft?duell.name+" geschlagen! ":"")+"Platz "+platz+(liste.length>1?" von "+liste.length:"")+(stand.gruppen.length>1?" in „"+g.name+"“":"");
      const r=Math.floor(wert);
      z1.textContent=r>=best?text(w,r)+(kasten.rekord?", dein neuer Bestwert!":", dein Bestwert."):text(w,r)+". Dein Bestwert: "+text(w,best)+".";
      z2.textContent=vor?"Noch "+text(w,vor.wert-best)+" bis "+vor.m.name+".":liste.length<2?"Noch hat hier niemand sonst gespielt.":gleich?"Gleichstand ganz oben!":"Du liegst vorn!";
    };
    const alt=g.mitglieder.find(m=>m.id===g.ich).werte[id];
    kasten={wirt,male,rekord:alt!=null&&Math.floor(wert)>alt};
    ziel.append(wirt);male();
  }
  if(stand.gruppen.length)abgleich(true);
}

addEventListener("online",()=>abgleich());
addEventListener("pagehide",()=>{const d=lies("duell",null);if(d&&werte[d.wertung]>d.wert)schreib("duell",null)});
abgleich();

return {runde,merke,weg,best:id=>werte[id]||0, // für die Spiele
  // für die Übersicht
  laden:()=>abgleich(true),ruf:async(w,i)=>{const s=await ruf(w,i);nimm(s);if(s.gruppen)abgleich();return s},
  stand:()=>stand,aktive,waehle:id=>{schreib("aktiv",id);document.dispatchEvent(new Event("rangliste"))},
  duell:d=>schreib("duell",d),plaetze,gesamt,vorn,zusammen,text,zahl,link,teileKnopf};
})();
