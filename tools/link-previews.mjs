// Paints the link previews (link-preview.jpg, 1200 × 630) that appear when somebody sends a link.
// Usage:  node tools/link-previews.mjs            all pictures
//         node tools/link-previews.mjs klotzmos   just one game ("home" = overview page)
// Only needs Node and Google Chrome. Reads GAMES and PICTURES straight from the index.html of the overview page.
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const root=join(dirname(fileURLToPath(import.meta.url)),"..");
const chrome=process.env.CHROME||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const only=process.argv.slice(2);

// Runs in the browser, after the script of the overview page
function renderAll(only){
  const W=1200,H=630,FONT="'Arial Rounded MT Bold','Avenir Next','Trebuchet MS',sans-serif",images={};
  const createCanvas=()=>{const c=document.createElement("canvas");c.width=W;c.height=H;return c};
  const drawMat=(g,f)=>{
    g.fillStyle=f;g.fillRect(0,0,W,H);
    for(const [step,thickness,color] of [[35,1,"#ffffff14"],[175,2.5,"#ffffff2c"]]){g.fillStyle=color;for(let x=W/2%step;x<W;x+=step)g.fillRect(x-thickness/2,0,thickness,H);for(let y=H/2%step;y<H;y+=step)g.fillRect(0,y-thickness/2,W,thickness)}
  };
  const withShadow=(g,paint)=>{g.save();g.shadowColor="#0007";g.shadowBlur=22;g.shadowOffsetY=10;paint();g.restore()};

  // One game: its peephole box in the middle, below it the label with the name.
  // Everything important is within the middle 630 pixels because some apps crop to a square.
  function renderGame(game){
    const c=createCanvas(),g=c.getContext("2d"),f=toHex(game.color),b=608,h=456,x=(W-b)/2,y=24;
    drawMat(g,mix(f,"#1a1030",.3));
    withShadow(g,()=>{g.fillStyle=f;box(g,x-26,y-40,b+52,h+72,14)});
    for(let i=0;i<(b+20)/7;i++){g.fillStyle=i%2?"#a87843":"#cf9f66";g.fillRect(x-10+i*7,y-10,Math.min(7,b+20-i*7),h+20)}
    // Paint the scene on a canvas of its own so that nothing spills over the edge
    const s=document.createElement("canvas");s.width=b;s.height=h;const m=s.getContext("2d");m.setTransform(b/400,0,0,b/400,0,0);
    if(Object.hasOwn(PICTURES,game.picture||""))PICTURES[game.picture](m,1,0);else drawFallback(m,1,0,game);
    g.drawImage(s,x,y);
    let p=92;const setFont=()=>{g.font="900 "+p+"px "+FONT;return g.measureText(game.name).width};while(setFont()>530)p-=2;
    const labelWidth=Math.max(420,setFont()+76),labelX=(W-labelWidth)/2;
    withShadow(g,()=>{g.fillStyle="#fffdf4";poly(g,labelX,489,W/2,484,labelX+labelWidth,488,labelX+labelWidth-4,545,labelX+labelWidth,609,W/2+30,605,labelX+3,610,labelX+5,540)});
    g.fillStyle="#231942";g.textAlign="center";g.textBaseline="middle";g.fillText(game.name,W/2,551);
    return c;
  }

  // The figures are paperCutout(...) calls inside the scenes. Paint once and take notes.
  function collectFigures(){
    const original=paperCutout,all={};
    for(const name in PICTURES){const list=all[name]=[];paperCutout=(g,x,y,b,h,paint,border)=>list.push({b,h,paint,border});PICTURES[name](createCanvas().getContext("2d"),1,0)}
    paperCutout=original;return all;
  }

  function renderHome(){
    const c=createCanvas(),g=c.getContext("2d"),all=collectFigures();
    drawMat(g,"#1d766d");
    // Title made of paper letters like on the overview page
    ["Spiele","sammlung"].forEach((word,n)=>[...word].forEach((z,i)=>{
      const j=i+n*6,b=70,h=82,x=W/2+(i-(word.length-1)/2)*(b-1),y=62+n*92+[0,4,-3,2,-2][j%5];
      g.save();g.translate(x,y);g.rotate([-4,3,-2,5,-3,2,4][j%7]*Math.PI/180);
      g.fillStyle="#0003";g.fillRect(-b/2,-h/2+5,b,h);g.fillStyle=["#ffc52e","#ff9a7f","#a9ead9","#fffdf4","#ffb3d1","#c9b8ff"][j%6];g.fillRect(-b/2,-h/2,b,h);
      g.fillStyle="#231942";g.font="900 60px "+FONT;g.textAlign="center";g.textBaseline="middle";g.fillText(z,0,4);g.restore();
    }));
    // [scene, which figure counted from the end, x, y of the feet, size]; the ones in the back first
    for(const [scene,n,x,y,s] of [
      ["zwickmoewe",2,160,225,1.7],["happsahoi",2,985,350,1.15],
      ["gurkenblitz",3,345,440,1.6],
      ["klotzmos",2,120,590,1.75],["gurkalender",3,1085,600,1.7],
      ["gurkenblitz",1,600,600,1.35],
      ["kometenhuepfer",2,345,602,1.35],["pupspokal",1,852,602,1.6],
    ]){
      const f=all[scene].at(-n);g.save();g.scale(s,s);paperCutout(g,x/s,y/s,f.b*1.2,f.h*1.1,f.paint,f.border);g.restore();
    }
    return c;
  }

  const wanted=name=>!only.length||only.includes(name);
  if(wanted("home"))images["."]=renderHome();
  for(const game of GAMES)if(wanted(game.folder))images[game.folder]=renderGame(game);
  for(const k in images)images[k]=images[k].toDataURL("image/jpeg",.86);
  const output=document.createElement("pre");output.id="link-previews";output.textContent=JSON.stringify(images);document.body.replaceChildren(output);
}

const folder=mkdtempSync(join(tmpdir(),"link-previews-"));
try{
  const page=join(folder,"page.html");
  writeFileSync(page,readFileSync(join(root,"index.html"),"utf8")+`\n<script>(${renderAll})(${JSON.stringify(only)})</script>`);
  const dom=execFileSync(chrome,["--headless=new","--disable-gpu","--no-first-run","--user-data-dir="+join(folder,"profile"),"--dump-dom",pathToFileURL(page).href],{maxBuffer:1e8,stdio:["ignore","pipe","ignore"],timeout:90000}).toString();
  const match=dom.match(/<pre id="link-previews">(.*?)<\/pre>/s);
  if(!match)throw new Error("Chrome did not return any pictures. Does the overview page run without errors?");
  const images=Object.entries(JSON.parse(match[1]));
  if(!images.length)throw new Error("No game with this folder name in GAMES: "+only.join(", "));
  for(const [target,data] of images){
    const content=Buffer.from(data.split(",")[1],"base64"),file=join(target,"link-preview.jpg");
    writeFileSync(join(root,file),content);console.log(file,Math.round(content.length/1024)+" KB");
  }
}finally{rmSync(folder,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
