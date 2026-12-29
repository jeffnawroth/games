/* Regeln der gemeinsamen Runden. Hier steht reine Logik ohne Netz und Speicher, der Raum dazu ist runden/raum.js.
   art: wie der Server den Durchgang leitet (ARTEN weiter unten).
   wahl: was die Leitung vor dem Start einstellen darf, je Einstellung die Zahl der Möglichkeiten und der Vorschlag.
   zahlen: wie viele Zahlen eine Lage höchstens hat. dauer: Sekunden, nach denen der Durchgang spätestens endet.
   nachlauf: Sekunden für die anderen, wenn jemand im Ziel ist (sonst RAUM.nachlauf). zeichen: Nachrichtengröße (sonst RAUM.zeichen). */
export const SPIELE = {
  gurkenblitz: { name:"Gurkenblitz", art:"rennen", max:6, zahlen:8, dauer:420, mindest:40, wahl:{} },
  kometenhuepfer: { name:"Kometenhüpfer", art:"rennen", max:6, zahlen:8, dauer:420, mindest:15, wahl:{ planet:[3,0] } },
  klotzmos: { name:"Klotzmos", art:"rennen", max:6, zahlen:8, dauer:1500, mindest:20, nachlauf:120, wahl:{ kapitel:[5,0], stufe:[2,0] } },
  pupspokal: { name:"Pupspokal", art:"elfer", max:4, zahlen:1, dauer:1500, bedenken:15, zeigen:3.8, anzahl:[3,5], stechen:5, wahl:{ laenge:[2,1] } },
  happsahoi: { name:"Happs ahoi", art:"jagd", max:5, zahlen:160, zeichen:1800, dauer:300, spielzeit:240, mindest:40, still:20, wahl:{ hai:[4,0] } },
  flutlichtpokal: { name:"Flutlichtpokal", art:"anpfiff", max:6, zahlen:130, zeichen:1500, dauer:1020, minuten:[3,5,8], still:6, mindest:60, wahl:{ teams:[2,0], dauer:[3,1] } },
  zwickmoewe: { name:"Zwickmöwe", art:"fragen", max:6, zahlen:1, dauer:1200, bedenken:30, zeigen:4.5, anzahl:[10,20], wahl:{ ort:[3,2], laenge:[2,0] } },
};
export const RAUM = {
  vorlauf:4500,          // vom Tippen auf „Los“ bis zum Start
  nachlauf:60e3,         // so lange dürfen die anderen noch fahren, wenn jemand im Ziel ist
  gnade:30e3,            // so lange darf mitten im Durchgang die Verbindung fehlen
  leitung:15e3,          // danach übernimmt jemand anders die Leitung
  platz:10*60e3,         // danach wird ein verlassener Platz frei
  leer:30*60e3,          // danach verschwindet eine leere Runde
  still:25e3,            // ohne Lebenszeichen gilt die Leitung als tot
  proSekunde:25, stoss:60, zeichen:700,
};
const zahl = (n, min, max) => typeof n==="number" && Number.isFinite(n) && n>=min && n<=max;
const ganz = (n, min, max) => Number.isInteger(n) && n>=min && n<=max;

export const vorschlag = spiel => Object.fromEntries(Object.entries(SPIELE[spiel].wahl).map(([k,[,v]]) => [k,v]));
export function pruefeWahl(spiel, roh){
  const w = vorschlag(spiel);
  if(roh && typeof roh==="object") for(const [k,[n]] of Object.entries(SPIELE[spiel].wahl)) if(ganz(roh[k],0,n-1)) w[k] = roh[k];
  return w;
}
/* Eine Lage wird aus geprüften Zahlen neu gebaut, nie einfach weitergereicht. */
export function pruefeLage(spiel, d){
  const n = SPIELE[spiel].zahlen;
  return Array.isArray(d) && d.length>0 && d.length<=n && d.every(x => zahl(x,-1e7,1e7)) ? d.map(x => Math.round(x*1000)/1000) : null;
}

const zufallSprung = () => Math.floor(Math.random()*3)-1;
const dabei = r => r.plaetze.filter(p => p.dabei), offen = r => dabei(r).filter(p => !p.fertig && !p.aus);
/* Plätze vergeben: Wer gleichauf ist, teilt sich den Platz. Einen Sieg gibt es nur, wenn genau eine Person vorn liegt. */
function platziere(leute, wert, gilt=()=>true){
  const z = leute.map(p => ({ p, w:wert(p) })).sort((a,b) => b.w-a.w);
  const zeilen = z.map(({ p,w }) => ({ nr:p.nr, platz:1+z.findIndex(x => x.w===w), ...p.erg }));
  const vorn = z.filter(x => x.w===z[0]?.w);
  return { zeilen, sieger: vorn.length===1 && gilt(vorn[0].p) ? vorn[0].p.nr : null };
}

/* Ein Elfmeter im Pupspokal: w Richtung (-1 bis 1), k Kraft (0 bis 1), l Sprung des Torwarts (-1, 0, 1). Dieselbe Rechnung wie dort
   in bahn(), luigiHechtet() und flugSchritt(), Schritt für Schritt, damit alle denselben Ausgang sehen. Das Prüfskript vergleicht beide. */
export function elfmeter(w, k, l){
  const DT = 1/60, x = w*5.2, h = Math.max(.24, .3+2.95*k*k), T = 11/(13+15*k), a = Math.abs(x);
  let L = 0, wartet = .1, t = 0;
  do { t += DT; if(wartet>0) wartet -= DT; else L += Math.min(6*DT, Math.max(-6*DT, l*2.8-L)); } while(t<T);
  if(a<4-.24*.6 && h<2.7-.24*.6) return Math.abs(x-L)<1.12-.3*Math.max(0,h-1.3) ? "gehalten" : "tor";
  return a<4.24 && h<2.94 ? "pfosten" : h>=2.7 ? "drueber" : "vorbei";
}

/* Eine Art hat: start(r,t), melde(r,p,m,t) → hat sich etwas geändert?, frist(r) → Zeitpunkt oder null,
   weiter(r,t) nach Ablauf der Frist, fertig(r) → vorbei?, ergebnis(r) → { zeilen, sieger, abbruch }.
   abbruch: Die Runde ging nicht zu Ende und zählt nirgends.
   sieger ist eine Nummer, eine Liste von Nummern (gewinnen gemeinsam) oder null. */
export const ARTEN = {
  /* Alle fahren für sich dieselbe Strecke. Es zählt die Zeit seit dem gemeinsamen Start, gemessen am Server. */
  rennen: {
    start(r){ r.sp = {}; },
    melde(r, p, m, t){
      if(m.a!=="fertig" || p.fertig || p.aus) return false;
      const { mindest } = SPIELE[r.spiel], echt = t-r.um, strecke = zahl(m.strecke,0,1e7) ? m.strecke : 0;
      if(m.ziel!==true){ p.aus = true; p.strecke = Math.max(p.strecke||0, strecke); return true; }
      if(!zahl(m.zeit,0,1e7) || echt<mindest*1000) return false;            // so schnell kann niemand sein
      p.fertig = true; p.zeit = Math.round(Math.min(echt, Math.max(m.zeit, echt-5000))); // höchstens 5 s Nachsicht für langsames Netz
      if(!r.sp.nachlauf){ r.sp.nachlauf = true; r.frist = Math.min(r.frist, t+(SPIELE[r.spiel].nachlauf*1000||RAUM.nachlauf)); }
      return true;
    },
    frist: () => null, weiter(){},
    fertig: r => !offen(r).length,
    ergebnis(r){
      for(const p of dabei(r)) p.erg = p.fertig ? { zeit:p.zeit } : { strecke:Math.round(p.strecke||0), aus:true };
      return { ...platziere(dabei(r), p => p.fertig ? 1e9-p.zeit : (p.strecke||0)-1e7, p => p.fertig), abbruch:!dabei(r).some(p => p.fertig) };
    },
  },
  /* Elfmeterschießen reihum: Eine Person schießt, die nächste steht im Tor. Schuss und Sprung hält der Server zurück, bis beides
     da ist, dann rechnet er den Ausgang aus. Liegen danach mehrere vorn, schießen nur diese weiter, bis jemand allein vorn ist. */
  elfer: {
    start(r){
      const alle = dabei(r).map(p => p.nr), i = r.seed%alle.length;
      r.sp = { nr:-1, runde:0, von:SPIELE[r.spiel].anzahl[r.wahl.laenge], reihe:[...alle.slice(i), ...alle.slice(0,i)], i:-1, tore:Object.fromEntries(alle.map(n => [n,[]])),
        fig:Object.fromEntries(alle.map((n,j) => [n,j])), fest:[] };
      this.naechster(r, r.um+1500);
    },
    naechster(r, t){
      const s = r.sp, da = offen(r).map(p => p.nr), summe = n => s.tore[n].filter(Boolean).length;
      do s.i++; while(s.i<s.reihe.length && !da.includes(s.reihe[s.i]));
      if(s.i>=s.reihe.length){
        s.runde++; s.i = 0; s.reihe = s.reihe.filter(n => da.includes(n));
        if(s.runde>=s.von){
          const best = Math.max(...da.map(summe)); s.reihe = s.reihe.filter(n => summe(n)===best);
          if(s.reihe.length<2 || s.runde>=s.von+SPIELE[r.spiel].stechen){ s.ende = true; return; }
        }
      }
      if(!s.reihe.length){ s.ende = true; return; }
      const wer = s.reihe.filter(n => da.includes(n)), dran = s.reihe[s.i];
      Object.assign(s, { nr:s.nr+1, dran, tor:wer[(wer.indexOf(dran)+1)%wer.length], auf:false, bis:t+SPIELE[r.spiel].bedenken*1000, w:null, k:null, l:null, erg:null });
      if(s.tor===dran) s.tor = da.find(n => n!==dran) ?? null;
    },
    melde(r, p, m, t){
      const s = r.sp;
      if(p.aus || s.ende) return false;
      if(m.a==="figur"){ // Wunschfigur, solange sie noch niemand fest hat
        if(!ganz(m.i,0,6) || s.fest.includes(p.nr)) return false;
        const wer = Object.keys(s.fig).map(Number).find(n => n!==p.nr && s.fig[n]===m.i);
        s.fest.push(p.nr);
        if(wer===undefined) s.fig[p.nr] = m.i; else if(!s.fest.includes(wer)){ s.fig[wer] = s.fig[p.nr]; s.fig[p.nr] = m.i; }
        return true;
      }
      if(s.auf || m.nr!==s.nr) return false;
      if(m.a==="schuss" && p.nr===s.dran && s.w===null && zahl(m.w,-1,1) && zahl(m.k,0,1)){
        s.w = m.w; s.k = m.k; s.bis = Math.min(s.bis, t+4000);
        if(!r.plaetze.some(x => x.nr===s.tor && x.da && !x.aus)) s.l ??= zufallSprung();
      } else if(m.a==="sprung" && p.nr===s.tor && ganz(m.l,-1,1) && m.l!==s.l) s.l = m.l;
      else return false;
      if(s.w!==null && s.l!==null) this.auf(r, t);
      return true;
    },
    auf(r, t){
      const s = r.sp;
      if(s.w===null){ s.w = Math.random()*2-1; s.k = Math.random(); s.allein = s.nr; } // zu lange überlegt
      s.l ??= r.plaetze.some(x => x.nr===s.tor && x.da && !x.aus) ? 0 : zufallSprung();
      s.erg = elfmeter(s.w, s.k, s.l); s.tore[s.dran].push(s.erg==="tor"?1:0);
      s.auf = true; s.bis = t+SPIELE[r.spiel].zeigen*1000;
    },
    frist: r => r.sp.ende ? null : r.sp.bis,
    weiter(r, t){ if(r.sp.auf) this.naechster(r, t); else this.auf(r, t); },
    fertig: r => !!r.sp.ende || offen(r).length<2,
    zeige(r, ich){
      const { w, k, l, erg, reihe, i, fest, allein, ...s } = r.sp;
      return { ...s, geschossen:w!==null, sprung:ich===s.tor ? l : null, fest:fest.includes(ich), ...(s.auf ? { w, k, l, erg, allein:allein===s.nr } : {}) };
    },
    ergebnis(r){
      const s = r.sp, summe = p => s.tore[p.nr].filter(Boolean).length;
      for(const p of dabei(r)) p.erg = { tore:summe(p), von:s.tore[p.nr].length, ...(p.aus ? { aus:true } : {}) };
      const e = platziere(dabei(r), p => summe(p)-(p.aus?1000:0), p => !p.aus && s.runde>0);
      return { ...e, abbruch:!s.ende && e.sieger===null };
    },
  },
  /* Hai gegen Boote: Reihum ist jemand der Hai, die anderen fahren gemeinsam gegen ihn. Was der Hai erwischt und was ihn trifft, rechnet
     das Gerät des Hais und meldet das Ende. Der Server vergibt die Rollen, achtet auf die Zeit und darauf, dass sich der Hai noch rührt. */
  jagd: {
    start(r){
      const alle = dabei(r), hai = [...alle].sort((a,b) => (a.warHai||0)-(b.warHai||0))[0];
      hai.warHai = r.lauf;
      r.sp = { hai:hai.nr, boote:alle.filter(p => p!==hai).map(p => p.nr), bis:r.um+SPIELE[r.spiel].spielzeit*1000 };
    },
    melde(r, p, m, t){
      if(p.aus || r.sp.ende) return false;
      if(m.a==="fertig" && m.ziel===false){ p.aus = true; return true; }
      if(m.a!=="ende" || p.nr!==r.sp.hai || !["satt","muede","hunger"].includes(m.grund)) return false;
      if(m.grund==="satt" && t-r.um<SPIELE[r.spiel].mindest*1000) return false; // so schnell wird kein Hai satt
      Object.assign(r.sp, { ende:true, grund:m.grund });
      return true;
    },
    hai: r => r.plaetze.find(p => p.nr===r.sp.hai),
    frist(r){ return r.sp.ende ? null : Math.min(r.sp.bis, Math.max(r.um, this.hai(r)?.zuletzt||0)+SPIELE[r.spiel].still*1000); },
    weiter(r, t){ if(t>=r.sp.bis) Object.assign(r.sp, { ende:true, grund:"zeit" }); else this.hai(r).aus = true; },
    fertig(r){ const o = offen(r).map(p => p.nr); return !!r.sp.ende || !o.includes(r.sp.hai) || o.length<2; },
    ergebnis(r){
      const s = r.sp, lang = Date.now()-r.um>=30e3, hai = this.hai(r), boote = dabei(r).filter(p => p!==hai), noch = boote.filter(p => !p.aus);
      const grund = s.grund || (hai.aus ? "haiweg" : "booteweg"), satt = s.ende ? grund==="satt" : !hai.aus;
      const sieger = !s.ende && !lang ? [] : satt ? [hai.nr] : noch.map(p => p.nr);
      const zeile = p => ({ nr:p.nr, platz:sieger.includes(p.nr)||!sieger.length ? 1 : 2, hai:p===hai, punkte:Math.round(p.strecke||0), ...(p.aus ? { aus:true } : {}) });
      return { zeilen:[hai, ...boote].map(zeile).sort((a,b) => a.platz-b.platz || b.punkte-a.punkte), sieger:sieger.length ? sieger : null, grund, abbruch:!sieger.length };
    },
  },
  /* 5 gegen 5: Ein Gerät, der Wirt, rechnet das ganze Spiel und meldet den Endstand, die anderen schicken ihm ihre Tasten.
     Der Server verteilt Figuren und Mannschaften. Rührt sich der Wirt nicht mehr, rechnet jemand anders vom letzten Stand aus weiter. */
  anpfiff: {
    start(r){
      const alle = dabei(r), s = SPIELE[r.spiel], minuten = s.minuten[r.wahl.dauer], zusammen = r.wahl.teams===1 && alle.length<5; // je Mannschaft vier Feldspieler
      const misch = n => { const a = [...Array(n).keys()]; for(let i=n-1; i>0; i--){ const j = Math.floor(Math.random()*(i+1)); [a[i],a[j]] = [a[j],a[i]]; } return a; };
      const fig = misch(10), los = misch(alle.length), dreh = Math.random()<.5 ? 1 : 0;
      r.sp = { wirt:(alle.find(p => p.nr===r.chef && p.da) || alle.find(p => p.da) || alle[0]).nr, seit:r.um, minuten, zusammen,
        leute:alle.map((p,i) => ({ nr:p.nr, fig:fig[i], seite:zusammen ? 0 : (los[i]+dreh)%2 })), bis:r.um+(minuten*60+480)*1000 };
    },
    melde(r, p, m, t){
      const s = r.sp, n = s.leute.length;
      if(p.aus || s.ende) return false;
      if(m.a==="fertig" && m.ziel===false){ p.aus = true; return true; }
      if(m.a!=="ende" || p.nr!==s.wirt || t-r.um<s.minuten*60e3-5000) return false; // die Uhr im Spiel läuft nie schneller als die echte
      if(!Array.isArray(m.tore) || m.tore.length!==2 || !m.tore.every(x => ganz(x,0,99))) return false;
      const eigene = Array.isArray(m.eigene) && m.eigene.length===n && m.eigene.every(x => ganz(x,0,99)) ? m.eigene : Array(n).fill(0);
      // Steht es gleich, zählt das Elfmeterschießen
      const e = m.elfer, elfer = m.tore[0]===m.tore[1] && Array.isArray(e) && e.length===2 && e.every(x => ganz(x,0,99)) && e[0]!==e[1] ? [...e] : null;
      Object.assign(s, { ende:true, tore:[...m.tore], eigene:[...eigene], ...(elfer ? { elfer } : {}) });
      return true;
    },
    lebt: (r, p) => Math.max(r.sp.seit, p.zuletzt||0)+SPIELE[r.spiel].still*1000,
    frist(r){
      const s = r.sp, w = r.plaetze.find(p => p.nr===s.wirt); if(s.ende) return null;
      return Math.min(s.bis, !w || w.aus ? r.um : this.lebt(r, w));
    },
    weiter(r, t){
      const s = r.sp; if(t>=s.bis){ s.ende = true; return; }
      // Den Nächsten nehmen, von dem zuletzt etwas kam. Ist gerade niemand wach, bekommt der bisherige noch eine Frist
      const neu = offen(r).filter(p => p.nr!==s.wirt && p.da && t-(p.zuletzt||0)<3000).sort((a,b) => (b.zuletzt||0)-(a.zuletzt||0))[0];
      if(neu) s.wirt = neu.nr; s.seit = t;
    },
    fertig: r => !!r.sp.ende || offen(r).length<2,
    ergebnis(r){
      const s = r.sp, da = s.leute.map((l,i) => ({ ...l, i, p:r.plaetze.find(p => p.nr===l.nr) })).filter(l => l.p?.dabei), noch = da.filter(l => !l.p.aus);
      const zaehlt = s.elfer || s.tore; let seite = -1; if(zaehlt) seite = zaehlt[0]>zaehlt[1] ? 0 : zaehlt[1]>zaehlt[0] ? 1 : -1;
      const weg = !s.tore && !s.zusammen && noch.length===1 && Date.now()-r.um>=SPIELE[r.spiel].mindest*1000; // die anderen haben aufgegeben
      const sieger = weg ? [noch[0].nr] : s.tore ? noch.filter(l => l.seite===seite).map(l => l.nr) : [];
      const zeile = l => ({ nr:l.nr, platz:sieger.includes(l.nr) || seite<0 && !weg ? 1 : 2, seite:l.seite, fig:l.fig, tore:s.eigene?.[l.i]||0, ...(l.p.aus ? { aus:true } : {}) });
      return { zeilen:da.map(zeile).sort((a,b) => a.platz-b.platz || b.tore-a.tore), sieger:sieger.length ? sieger : null, stand:s.tore||null, ...(s.elfer ? { elfer:s.elfer } : {}), seite, gemeinsam:s.zusammen, grund:s.tore ? "schluss" : weg ? "aufgegeben" : "abbruch", abbruch:!s.tore && !weg };
    },
  },
  /* Alle beantworten gleichzeitig dieselbe Frage. Die Antworten hält der Server zurück, bis alle geantwortet haben
     oder die Bedenkzeit um ist. Es gewinnt niemand, gezählt wird, wie oft je zwei dasselbe sagen. */
  fragen: {
    start(r){
      const { anzahl, bedenken } = SPIELE[r.spiel];
      r.sp = { nr:0, von:anzahl[r.wahl.laenge], auf:false, bis:r.um+bedenken*1000, a:{}, paare:{} };
    },
    melde(r, p, m, t){
      const s = r.sp;
      if(m.a!=="antwort" || p.aus || s.auf || m.frage!==s.nr || (m.seite!==0 && m.seite!==1) || s.a[p.nr]!==undefined) return false;
      s.a[p.nr] = m.seite;
      if(offen(r).every(x => s.a[x.nr]!==undefined || !x.da)) this.auf(r, t);
      return true;
    },
    auf(r, t){
      const s = r.sp, wer = Object.keys(s.a).map(Number).sort((a,b) => a-b);
      s.auf = true; s.bis = t+SPIELE[r.spiel].zeigen*1000;
      wer.forEach((a,i) => { for(const b of wer.slice(i+1)){ const k = s.paare[a+"-"+b] ||= [0,0]; k[1]++; if(s.a[a]===s.a[b]) k[0]++; } });
    },
    frist: r => r.sp.bis,
    weiter(r, t){
      const s = r.sp;
      if(!s.auf) return this.auf(r, t);
      s.nr++; s.auf = false; s.a = {}; s.bis = t+SPIELE[r.spiel].bedenken*1000;
    },
    fertig: r => r.sp.nr>=r.sp.von || offen(r).length<2,
    zeige(r, nr){
      const { nr:frage, von, auf, bis, a } = r.sp;
      return { nr:frage, von, auf, bis, schon:Object.keys(a).map(Number), a: auf ? a : a[nr]===undefined ? {} : { [nr]:a[nr] } };
    },
    ergebnis(r){
      const paare = Object.entries(r.sp.paare).map(([k,[gleich,von]]) => [...k.split("-").map(Number), gleich, von]);
      return { zeilen:dabei(r).map(p => ({ nr:p.nr, platz:1 })), sieger:null, zusammen:true, paare, abbruch:r.sp.nr+(r.sp.auf?1:0)<r.sp.von };
    },
  },
};
