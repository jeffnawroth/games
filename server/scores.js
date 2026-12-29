/* Was in der Rangliste zählt. Neue Spiele nur hier eintragen, der Rest geht von allein.

   id         eindeutiger Name der Wertung, so meldet ihn das Spiel
   spiel      Ordner des Spiels. Hat ein Spiel mehrere Wertungen, zählen sie zusammen wie ein Spiel.
   titel      Name des Spiels
   wo         Nur bei mehreren Wertungen: Satzteil für „Schlag meine 500 Punkte in …“, sonst gilt titel
   name       Name der Wertung, erscheint über der Liste
   einheit    Einzahl und Mehrzahl
   teiler     Werte sind ganze Zahlen. 10 heißt: 713 erscheint als 71,3
   min, max   Was im Spiel überhaupt möglich ist. Alles andere lehnt der Server ab.
   erklaerung Ein Satz für Kinder, wofür es Punkte gibt

   Mehr ist immer besser, und der gemeldete Wert ist immer der Bestwert. */
export const WERTUNGEN = [
  { id:"kometenhuepfer", spiel:"kometenhuepfer", titel:"Kometenhüpfer", name:"Beste Reise", einheit:["Punkt","Punkte"], teiler:1, min:1000, max:6020,
    erklaerung:"Jeder geschaffte Planet bringt 1.000 Punkte, jeder Kristall 20, und wer schnell ist, bekommt bis zu 300 dazu." },
  { id:"gurkenblitz", spiel:"gurkenblitz", titel:"Gurkenblitz", name:"Heißester Eintopf", einheit:["Grad","Grad"], teiler:10, min:200, max:780,
    erklaerung:"Je schneller du bei Oma E bist, desto heißer ist der Eintopf noch." },
  { id:"pupspokal", spiel:"pupspokal", titel:"Pupspokal", name:"Gewonnene Pokale", einheit:["Pokal","Pokale"], teiler:1, min:1, max:9999,
    erklaerung:"Jeder Pupspokal, den du allein gegen den Computer holst, zählt. Spiele zu zweit zählen nicht mit." },
  { id:"flutlichtpokal", spiel:"flutlichtpokal", titel:"Flutlichtpokal", name:"Gewonnene Pokale", einheit:["Pokal","Pokale"], teiler:1, min:1, max:9999,
    erklaerung:"Jeder Pokal, den du allein gegen den Computer holst, zählt, in der Mini-WM und bei 5 gegen 5. Spiele zu zweit und mit Freunden zählen nicht mit." },
  { id:"happsahoi-frei", spiel:"happsahoi", titel:"Happs ahoi", wo:"Happs ahoi im Freien Spiel", name:"Freies Spiel", einheit:["Punkt","Punkte"], teiler:1, min:1, max:999999,
    erklaerung:"Deine beste Fahrt mit dem Boot. Gerettete Badegäste und schlafende Haie bringen Punkte." },
  { id:"happsahoi-hai", spiel:"happsahoi", titel:"Happs ahoi", wo:"Happs ahoi als Hai", name:"Hai sein", einheit:["Punkt","Punkte"], teiler:1, min:1, max:999999,
    erklaerung:"Deine beste Runde als Hai. Für alles, was du happst, gibt es Punkte." },
  { id:"klotzmos", spiel:"klotzmos", titel:"Klotzmos", name:"Reisefortschritt", einheit:["Punkt","Punkte"], teiler:1, min:10, max:680,
    erklaerung:"Jedes geschaffte Kapitel bringt 100 Punkte, jeder Sternschnipsel 10." },
];

export const FIGUREN = ["funka","zisch","brocken","blubb","farn","gurke","oma","luigi"];

export const GRENZEN = { mitglieder:20, gruppen:10, tageOhneBesuch:365 };
