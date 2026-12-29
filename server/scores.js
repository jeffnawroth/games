/* What counts on the leaderboard. Add new games here only, everything else follows automatically.

   id          unique name of the board, this is what the game reports
   game        folder of the game. If a game has several boards, together they count as one game.
   title       name of the game (shown to players)
   context     only with several boards: phrase for "Schlag meine 500 Punkte in …", otherwise title is used
   name        name of the board, shown above the list
   unit        singular and plural
   divisor     scores are integers. 10 means: 713 is shown as 71,3
   min, max    what is possible in the game at all. The server rejects everything else.
   description one sentence for kids on what earns points

   Higher is always better, and the reported score is always the best score.
   Board ids, game folders and character ids are stored in the database, so never rename them. */
export const BOARDS = [
  { id:"kometenhuepfer", game:"kometenhuepfer", title:"Kometenhüpfer", name:"Beste Reise", unit:["Punkt","Punkte"], divisor:1, min:1000, max:6020,
    description:"Jeder geschaffte Planet bringt 1.000 Punkte, jeder Kristall 20, und wer schnell ist, bekommt bis zu 300 dazu." },
  { id:"gurkenblitz", game:"gurkenblitz", title:"Gurkenblitz", name:"Heißester Eintopf", unit:["Grad","Grad"], divisor:10, min:200, max:780,
    description:"Je schneller du bei Oma E bist, desto heißer ist der Eintopf noch." },
  { id:"pupspokal", game:"pupspokal", title:"Pupspokal", name:"Gewonnene Pokale", unit:["Pokal","Pokale"], divisor:1, min:1, max:9999,
    description:"Jeder Pupspokal, den du allein gegen den Computer holst, zählt. Spiele zu zweit zählen nicht mit." },
  { id:"flutlichtpokal", game:"flutlichtpokal", title:"Flutlichtpokal", name:"Gewonnene Pokale", unit:["Pokal","Pokale"], divisor:1, min:1, max:9999,
    description:"Jeder Pokal, den du allein gegen den Computer holst, zählt, in der Mini-WM und bei 5 gegen 5. Spiele zu zweit und mit Freunden zählen nicht mit." },
  { id:"happsahoi-frei", game:"happsahoi", title:"Happs ahoi", context:"Happs ahoi im Freien Spiel", name:"Freies Spiel", unit:["Punkt","Punkte"], divisor:1, min:1, max:999999,
    description:"Deine beste Fahrt mit dem Boot. Gerettete Badegäste und schlafende Haie bringen Punkte." },
  { id:"happsahoi-hai", game:"happsahoi", title:"Happs ahoi", context:"Happs ahoi als Hai", name:"Hai sein", unit:["Punkt","Punkte"], divisor:1, min:1, max:999999,
    description:"Deine beste Runde als Hai. Für alles, was du happst, gibt es Punkte." },
  { id:"klotzmos", game:"klotzmos", title:"Klotzmos", name:"Reisefortschritt", unit:["Punkt","Punkte"], divisor:1, min:10, max:680,
    description:"Jedes geschaffte Kapitel bringt 100 Punkte, jeder Sternschnipsel 10." },
];

export const CHARACTERS = ["funka","zisch","brocken","blubb","farn","gurke","oma","luigi"];

export const LIMITS = { members:20, groups:10, daysWithoutVisit:365 };
