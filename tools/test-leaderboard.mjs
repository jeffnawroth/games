/* Prüft den Server der Rangliste: node werkzeuge/rangliste-pruefen.mjs [Adresse]
   Vorher lokal starten, siehe README. Legt eine Testgruppe an und löscht sie wieder.
   Mit --bremse zusätzlich die Bremse: Danach nimmt der Server von dieser Adresse eine Stunde lang keine neuen Gruppen an. */
import { WERTUNGEN } from "../server/regeln.js";
const START=(process.argv.slice(2).find(a=>!a.startsWith("--"))||"http://localhost:8788").replace(/\/$/,"");
let gut=0,schlecht=0;
const pruefe=(was,ok,mehr="")=>{ok?gut++:schlecht++;console.log((ok?"  ok      ":"  FEHLER  ")+was+(ok?"":" "+JSON.stringify(mehr)))};
class Geraet{
  keks="";
  async ruf(weg,inhalt,kopf={}){
    const r=await fetch(START+"/api/"+weg,{method:inhalt===undefined?"GET":"POST",body:inhalt===undefined?undefined:typeof inhalt==="string"?inhalt:JSON.stringify(inhalt),
      headers:{...(inhalt===undefined?{}:{"content-type":"application/json",origin:START}),...(this.keks?{cookie:this.keks}:{}),...kopf}});
    const c=r.headers.get("set-cookie");if(c){this.kopf=c;this.keks=/Max-Age=0/.test(c)?"":c.split(";")[0]}
    const roh=await r.text();let j={};try{j=JSON.parse(roh)}catch{}
    return {s:r.status,j,roh};
  }
}
const a=new Geraet(),b=new Geraet(),c=new Geraet(),fremd=new Geraet(),A={name:"Turbogurke",figur:"gurke"};
const w0=WERTUNGEN[0],werte=v=>({werte:{[w0.id]:v}});
let r=await a.ruf("stand");pruefe("ohne Gruppe: leerer Stand, kein Cookie",r.s===200&&!r.j.gruppen.length&&!a.keks,r);

console.log("Eingaben");
for(const [was,name] of [["zu kurz","a"],["zu lang","a".repeat(17)],["riesig","a".repeat(3000)],["HTML","<b>Mia</b>"],["Skript","<script>1"],["Adresse","a@b.de"],["Telefonnummer","Mia 01701234"],["Zahl statt Text",5],["leer",""],["nur Leerzeichen","     "],["Steuerzeichen","Mia\u202Eabc"]])
  {r=await a.ruf("gruppe/neu",{...A,name});pruefe("Name "+was+" abgelehnt",r.s===400&&r.j.art==="name",r)}
r=await a.ruf("gruppe/neu",{...A,figur:"<img>"});pruefe("fremde Figur abgelehnt",r.s===400,r);
r=await a.ruf("gruppe/neu","kein json");pruefe("kaputtes JSON abgelehnt",r.s===400,r);
r=await a.ruf("gruppe/neu",JSON.stringify({...A,x:"y".repeat(5000)}));pruefe("zu großer Körper abgelehnt",r.s===413,r);
r=await a.ruf("gruppe/neu",A,{origin:"https://boese.example"});pruefe("fremde Herkunft abgelehnt",r.s===403,r);
r=await a.ruf("gruppe/neu",JSON.stringify(A),{"content-type":"text/plain"});pruefe("falsches Format abgelehnt",r.s===415,r);
r=await a.ruf("gibtsnicht",{});pruefe("unbekannter Weg abgelehnt",r.s===404,r);
r=await a.ruf("constructor",{});pruefe("eingebaute Namen sind keine Wege",r.s===404,r);
r=await a.ruf("werte");pruefe("Werte per GET abgelehnt",r.s===405,r);

console.log("Gruppe");
r=await a.ruf("gruppe/neu",A);const g=r.j.gruppen?.[0];pruefe("Gruppe gegründet",r.s===200&&g?.mitglieder[0].chef,r);
pruefe("Cookie ist für Skripte unsichtbar",/HttpOnly/.test(a.kopf)&&/SameSite=Lax/.test(a.kopf)&&(!START.startsWith("https")||/__Host-.*Secure/.test(a.kopf)));
pruefe("Antwort verrät den Geräte-Schlüssel nicht",!r.roh.includes(a.keks.split("=")[1])&&!/geheim/.test(r.roh));
r=await b.ruf("gruppe/ansehen",{code:g.code});pruefe("Einladung ansehen zeigt Name und Größe",r.j.gruppe?.anzahl===1&&!r.roh.includes("Turbogurke")&&!r.j.gruppe.dabei,r);
r=await b.ruf("gruppe/ansehen",{code:"A".repeat(22)});pruefe("erratener Link abgelehnt",r.s===404,r);
r=await b.ruf("gruppe/beitreten",{...A,name:"TURBOGURKE",code:g.code});pruefe("doppelter Name abgelehnt",r.s===409,r);
const [b1,b2]=await Promise.all([1,2].map(()=>b.ruf("gruppe/beitreten",{name:"Mia",figur:"oma",code:g.code})));pruefe("beigetreten",b1.s===200,b1);
const beide=b1.j.gruppen[0];const mia=beide.mitglieder.find(m=>m.name==="Mia");
r=await b.ruf("gruppe/beitreten",{name:"Mia2",figur:"oma",code:g.code});pruefe("zweimal beitreten macht nichts doppelt",r.s===200&&r.j.gruppen[0].mitglieder.filter(m=>/^Mia/.test(m.name)).length<=2,r);

console.log("Punkte");
r=await a.ruf("werte",werte(w0.min+240));pruefe("Punkte angekommen",r.j.gruppen?.[0].mitglieder[0].werte[w0.id]===w0.min+240,r);
r=await a.ruf("werte",werte(w0.min));pruefe("weniger Punkte ändern nichts",r.j.gruppen[0].mitglieder[0].werte[w0.id]===w0.min+240,r);
for(const w of WERTUNGEN)for(const [was,v] of [["zu viel",w.max+1],["zu wenig",w.min-1],["Kommazahl",w.min+.5],["Text","9"],["null",null]]){r=await a.ruf("werte",{werte:{[w.id]:v}});pruefe(w.id+" "+was+" abgelehnt",r.s===400,r)}
r=await a.ruf("werte",{werte:{quatsch:5}});pruefe("unbekannte Wertung abgelehnt",r.s===400,r);
r=await a.ruf("werte",{werte:[1]});pruefe("Liste statt Werte abgelehnt",r.s===400,r);
r=await fremd.ruf("werte",werte(w0.max));pruefe("ohne Gruppe landet nichts",r.s===200&&!r.j.gruppen.length,r);
r=await b.ruf("gruppe/ansehen",{code:g.code,wertung:w0.id,von:g.ich});pruefe("Herausforderung nennt den echten Wert",r.j.duell?.von.wert===w0.min+240,r);

console.log("Rechte");
for(const [was,gruppenname] of [["zu kurz","a"],["zu lang","a".repeat(31)],["HTML","<b>Wir</b>"],["Telefonnummer","Ruf 0171234"],["kein Text",5],["null",null]])
  {r=await c.ruf("gruppe/neu",{name:"Fremd",figur:"farn",gruppenname});pruefe("Gruppenname "+was+" abgelehnt",r.s===400&&r.j.art==="gruppenname",r)}
const h=(await c.ruf("gruppe/neu",{name:"Fremd",figur:"farn",gruppenname:"Klasse 4b"})).j.gruppen[0];pruefe("eigener Gruppenname beim Gründen",h?.name==="Klasse 4b",h);
r=await a.ruf("gruppe/umbenennen",{gruppe:g.id,gruppenname:"  Mia &  die Bande "});pruefe("Leitung benennt die Gruppe um",r.j.gruppen?.[0].name==="Mia & die Bande",r);
r=await b.ruf("stand");pruefe("neuer Name kommt bei allen an",r.j.gruppen[0].name==="Mia & die Bande"&&r.j.gruppen[0].code===g.code,r);
r=await b.ruf("gruppe/umbenennen",{gruppe:g.id,gruppenname:"Meine"});pruefe("ohne Leitung: umbenennen geht nicht",r.s===403,r);
r=await c.ruf("gruppe/umbenennen",{gruppe:g.id,gruppenname:"Meine"});pruefe("fremde Gruppe: umbenennen geht nicht",r.s===403,r);
r=await c.ruf("ich/loeschen",{gruppe:g.id});pruefe("fremde Gruppe: verlassen geht nicht",r.s===403,r);
r=await c.ruf("gruppe/loeschen",{gruppe:g.id});pruefe("fremde Gruppe: löschen geht nicht",r.s===403,r);
r=await c.ruf("mitglied/entfernen",{gruppe:h.id,id:mia.id});pruefe("Mitglied fremder Gruppe entfernen geht nicht",r.s===404,r);
r=await b.ruf("gruppe/loeschen",{gruppe:g.id});pruefe("ohne Leitung: löschen geht nicht",r.s===403,r);
r=await b.ruf("mitglied/entfernen",{gruppe:g.id,id:g.ich});pruefe("ohne Leitung: entfernen geht nicht",r.s===403,r);
r=await c.ruf("stand");pruefe("fremde Gruppe ist nicht zu sehen",!r.roh.includes(g.id)&&!r.roh.includes("Mia"),r);
r=await b.ruf("ich/aendern",{gruppe:g.id,name:"turbogurke",figur:"oma"});pruefe("umbenennen auf vergebenen Namen abgelehnt",r.s===409,r);
r=await b.ruf("ich/aendern",{gruppe:g.id,name:"Zoé-Mia",figur:"zisch"});pruefe("umbenennen",r.j.gruppen?.[0].mitglieder.some(m=>m.name==="Zoé-Mia"&&m.figur==="zisch"),r);

console.log("Löschen");
r=await a.ruf("mitglied/entfernen",{gruppe:g.id,id:mia.id});pruefe("entfernt, Link ist neu",r.j.gruppen?.[0].mitglieder.length===1&&r.j.gruppen[0].code!==g.code,r);
const code=r.j.gruppen[0].code;
r=await b.ruf("stand");pruefe("Entfernte sehen nichts mehr",!r.j.gruppen.length&&!b.keks,r);
r=await b.ruf("gruppe/beitreten",{name:"Mia",figur:"oma",code:g.code});pruefe("alter Link gilt nicht mehr",r.s===404,r);
await b.ruf("gruppe/beitreten",{name:"Mia",figur:"oma",code});
r=await a.ruf("ich/loeschen",{gruppe:g.id});pruefe("eigener Eintrag gelöscht",r.s===200&&!r.j.gruppen.length,r);
r=await b.ruf("stand");pruefe("Leitung ist übergegangen, Punkte sind weg",r.j.gruppen[0].mitglieder.length===1&&r.j.gruppen[0].mitglieder[0].chef&&!r.roh.includes("Turbogurke"),r);
r=await b.ruf("ich/loeschen",{gruppe:g.id});r=await a.ruf("gruppe/ansehen",{code});pruefe("letzte Person nimmt die Gruppe mit",r.s===404,r);

console.log("Grenzen");
const viele=await Promise.all(Array.from({length:24},(_,i)=>new Geraet().ruf("gruppe/beitreten",{name:"Gast "+i,figur:"farn",code:h.code})));
r=await c.ruf("stand");pruefe("höchstens 20 pro Gruppe, auch gleichzeitig",r.j.gruppen[0].mitglieder.length===20&&viele.filter(x=>x.s===409).length===5,viele.map(x=>x.s));
let bremse=0;for(let i=0;i<8;i++)bremse+=(await Promise.all(Array.from({length:10},()=>c.ruf("werte",werte(w0.min))))).filter(x=>x.s===429).length;
pruefe("zu viele Anfragen werden gebremst",bremse===20,bremse);
r=await c.ruf("gruppe/loeschen",{gruppe:h.id});pruefe("Leitung löscht die ganze Gruppe",r.s===200&&!r.j.gruppen.length,r);
if(process.argv.includes("--bremse")){const s=[];for(let i=0;i<22;i++){const x=new Geraet(),y=await x.ruf("gruppe/neu",A);s.push(y.s);if(y.s===200)await x.ruf("gruppe/loeschen",{gruppe:y.j.gruppe})}pruefe("zu viele neue Gruppen werden gebremst",s.at(-1)===429,s)}
console.log(`\n${gut} in Ordnung, ${schlecht} Fehler`);process.exit(schlecht?1:0);
