// Malt die Link-Bilder (linkbild.jpg, 1200 × 630), die erscheinen, wenn man einen Link verschickt.
// Aufruf:  node werkzeuge/linkbilder.mjs            alle Bilder
//          node werkzeuge/linkbilder.mjs klotzmos   nur ein Spiel ("start" = Übersicht)
// Braucht nur Node und Google Chrome. Liest SPIELE und BILDER direkt aus der index.html der Übersicht.
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const wurzel=join(dirname(fileURLToPath(import.meta.url)),"..");
const chrome=process.env.CHROME||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const nur=process.argv.slice(2);

// Läuft im Browser, nach dem Skript der Übersicht
function malen(nur){
  const B=1200,H=630,SCHRIFT="'Arial Rounded MT Bold','Avenir Next','Trebuchet MS',sans-serif",bilder={};
  const leinwand=()=>{const c=document.createElement("canvas");c.width=B;c.height=H;return c};
  const matte=(g,f)=>{
    g.fillStyle=f;g.fillRect(0,0,B,H);
    for(const [schritt,breit,farbe] of [[35,1,"#ffffff14"],[175,2.5,"#ffffff2c"]]){g.fillStyle=farbe;for(let x=B/2%schritt;x<B;x+=schritt)g.fillRect(x-breit/2,0,breit,H);for(let y=H/2%schritt;y<H;y+=schritt)g.fillRect(0,y-breit/2,B,breit)}
  };
  const schatten=(g,malen)=>{g.save();g.shadowColor="#0007";g.shadowBlur=22;g.shadowOffsetY=10;malen();g.restore()};

  // Ein Spiel: sein Guckkasten in der Mitte, darunter der Zettel mit dem Namen.
  // Alles Wichtige liegt in den mittleren 630 Pixeln, weil manche Apps quadratisch zuschneiden.
  function spielbild(spiel){
    const c=leinwand(),g=c.getContext("2d"),f=alsHex(spiel.farbe),b=608,h=456,x=(B-b)/2,y=24;
    matte(g,misch(f,"#1a1030",.3));
    schatten(g,()=>{g.fillStyle=f;kiste(g,x-26,y-40,b+52,h+72,14)});
    for(let i=0;i<(b+20)/7;i++){g.fillStyle=i%2?"#a87843":"#cf9f66";g.fillRect(x-10+i*7,y-10,Math.min(7,b+20-i*7),h+20)}
    // Szene auf eigener Fläche malen, damit nichts über den Rand läuft
    const s=document.createElement("canvas");s.width=b;s.height=h;const m=s.getContext("2d");m.setTransform(b/400,0,0,b/400,0,0);
    if(Object.hasOwn(BILDER,spiel.bild||""))BILDER[spiel.bild](m,1,0);else malErsatz(m,1,0,spiel);
    g.drawImage(s,x,y);
    let p=92;const schrift=()=>{g.font="900 "+p+"px "+SCHRIFT;return g.measureText(spiel.name).width};while(schrift()>530)p-=2;
    const zb=Math.max(420,schrift()+76),zx=(B-zb)/2;
    schatten(g,()=>{g.fillStyle="#fffdf4";poly(g,zx,489,B/2,484,zx+zb,488,zx+zb-4,545,zx+zb,609,B/2+30,605,zx+3,610,zx+5,540)});
    g.fillStyle="#231942";g.textAlign="center";g.textBaseline="middle";g.fillText(spiel.name,B/2,551);
    return c;
  }

  // Die Figuren stehen als papier(...)-Aufrufe in den Szenen. Einmal malen und dabei mitschreiben.
  function figuren(){
    const echt=papier,alle={};
    for(const name in BILDER){const liste=alle[name]=[];papier=(g,x,y,b,h,malen,rand)=>liste.push({b,h,malen,rand});BILDER[name](leinwand().getContext("2d"),1,0)}
    papier=echt;return alle;
  }

  function startbild(){
    const c=leinwand(),g=c.getContext("2d"),alle=figuren();
    matte(g,"#1d766d");
    // Titel aus Papierbuchstaben wie auf der Übersicht
    ["Spiele","sammlung"].forEach((wort,n)=>[...wort].forEach((z,i)=>{
      const j=i+n*6,b=70,h=82,x=B/2+(i-(wort.length-1)/2)*(b-1),y=62+n*92+[0,4,-3,2,-2][j%5];
      g.save();g.translate(x,y);g.rotate([-4,3,-2,5,-3,2,4][j%7]*Math.PI/180);
      g.fillStyle="#0003";g.fillRect(-b/2,-h/2+5,b,h);g.fillStyle=["#ffc52e","#ff9a7f","#a9ead9","#fffdf4","#ffb3d1","#c9b8ff"][j%6];g.fillRect(-b/2,-h/2,b,h);
      g.fillStyle="#231942";g.font="900 60px "+SCHRIFT;g.textAlign="center";g.textBaseline="middle";g.fillText(z,0,4);g.restore();
    }));
    // [Szene, wievielte Figur von hinten gezählt, x, y der Füße, Größe]; Hinteres zuerst
    for(const [szene,n,x,y,s] of [
      ["zwickmoewe",2,160,225,1.7],["happsahoi",2,985,350,1.15],
      ["gurkenblitz",3,345,440,1.6],
      ["klotzmos",2,120,590,1.75],["gurkalender",3,1085,600,1.7],
      ["gurkenblitz",1,600,600,1.35],
      ["kometenhuepfer",2,345,602,1.35],["pupspokal",1,852,602,1.6],
    ]){
      const f=alle[szene].at(-n);g.save();g.scale(s,s);papier(g,x/s,y/s,f.b*1.2,f.h*1.1,f.malen,f.rand);g.restore();
    }
    return c;
  }

  const will=name=>!nur.length||nur.includes(name);
  if(will("start"))bilder["."]=startbild();
  for(const spiel of SPIELE)if(will(spiel.ordner))bilder[spiel.ordner]=spielbild(spiel);
  for(const k in bilder)bilder[k]=bilder[k].toDataURL("image/jpeg",.86);
  const aus=document.createElement("pre");aus.id="linkbilder";aus.textContent=JSON.stringify(bilder);document.body.replaceChildren(aus);
}

const ordner=mkdtempSync(join(tmpdir(),"linkbilder-"));
try{
  const seite=join(ordner,"seite.html");
  writeFileSync(seite,readFileSync(join(wurzel,"index.html"),"utf8")+`\n<script>(${malen})(${JSON.stringify(nur)})</script>`);
  const dom=execFileSync(chrome,["--headless=new","--disable-gpu","--no-first-run","--user-data-dir="+join(ordner,"profil"),"--dump-dom",pathToFileURL(seite).href],{maxBuffer:1e8,stdio:["ignore","pipe","ignore"],timeout:90000}).toString();
  const fund=dom.match(/<pre id="linkbilder">(.*?)<\/pre>/s);
  if(!fund)throw new Error("Chrome hat keine Bilder geliefert. Läuft die Übersicht ohne Fehler?");
  const bilder=Object.entries(JSON.parse(fund[1]));
  if(!bilder.length)throw new Error("Kein Spiel mit diesem Ordnernamen in SPIELE: "+nur.join(", "));
  for(const [ziel,daten] of bilder){
    const inhalt=Buffer.from(daten.split(",")[1],"base64"),datei=join(ziel,"linkbild.jpg");
    writeFileSync(join(wurzel,datei),inhalt);console.log(datei,Math.round(inhalt.length/1024)+" KB");
  }
}finally{rmSync(ordner,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
