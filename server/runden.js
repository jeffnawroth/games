/* Regeln der gemeinsamen Runden. Hier steht reine Logik ohne Netz und Speicher, der Raum dazu ist runden/raum.js.
   art: wie der Server den Durchgang leitet (ARTEN weiter unten).
   wahl: was die Leitung vor dem Start einstellen darf, je Einstellung die Zahl der Möglichkeiten und der Vorschlag.
   zahlen: wie viele Zahlen eine Lage höchstens hat. dauer: Sekunden, nach denen der Durchgang spätestens endet. */
export const SPIELE = {
  gurkenblitz: { name:"Gurkenblitz", art:"rennen", max:6, zahlen:8, dauer:420, mindest:40, wahl:{} },
  kometenhuepfer: { name:"Kometenhüpfer", art:"rennen", max:6, zahlen:8, dauer:420, mindest:15, wahl:{ planet:[3,0] } },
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

const dabei = r => r.plaetze.filter(p => p.dabei), offen = r => dabei(r).filter(p => !p.fertig && !p.aus);
/* Plätze vergeben: Wer gleichauf ist, teilt sich den Platz. Einen Sieg gibt es nur, wenn genau eine Person vorn liegt. */
function platziere(leute, wert, gilt=()=>true){
  const z = leute.map(p => ({ p, w:wert(p) })).sort((a,b) => b.w-a.w);
  const zeilen = z.map(({ p,w }) => ({ nr:p.nr, platz:1+z.findIndex(x => x.w===w), ...p.erg }));
  const vorn = z.filter(x => x.w===z[0]?.w);
  return { zeilen, sieger: vorn.length===1 && gilt(vorn[0].p) ? vorn[0].p.nr : null };
}

/* Eine Art hat: start(r,t), melde(r,p,m,t) → hat sich etwas geändert?, frist(r) → Zeitpunkt oder null,
   weiter(r,t) nach Ablauf der Frist, fertig(r) → vorbei?, ergebnis(r) → { zeilen, sieger }. */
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
      if(!r.sp.nachlauf){ r.sp.nachlauf = true; r.frist = Math.min(r.frist, t+RAUM.nachlauf); }
      return true;
    },
    frist: () => null, weiter(){},
    fertig: r => !offen(r).length,
    ergebnis(r){
      for(const p of dabei(r)) p.erg = p.fertig ? { zeit:p.zeit } : { strecke:Math.round(p.strecke||0), aus:true };
      return platziere(dabei(r), p => p.fertig ? 1e9-p.zeit : (p.strecke||0)-1e7, p => p.fertig);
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
      return { zeilen:dabei(r).map(p => ({ nr:p.nr, platz:1 })), sieger:null, zusammen:true, paare };
    },
  },
};
