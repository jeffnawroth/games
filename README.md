# Spielesammlung

Kleine Browserspiele, zusammen mit meinem Neffen erfunden. Spielen: **https://games.jeffnawroth.me**. Ohne Internet geht es auch: `index.html` doppelklicken und Spiel aussuchen.

Online kann man sich mit Freunden messen: Gruppe gründen, Link verschicken, spielen. Und man kann gleichzeitig gegeneinander spielen, jeder am eigenen Gerät. Wie das funktioniert, steht unter [Rangliste mit Freunden](#rangliste-mit-freunden) und [Zusammen spielen](#zusammen-spielen).

| Spiel | Worum geht es? |
|---|---|
| [Kometenhüpfer](kometenhuepfer/index.html) | Jump 'n' Run über drei Planeten mit vier Helden |
| [Gurkenblitz](gurkenblitz/index.html) | Autorennen mit Farn und Gurke quer durch die Riesenstadt, bevor Omas Eintopf kalt wird |
| [Gurkalender](gurkalender/index.html) | Adventskalender mit 24 Türchen voller verrückter Gurken und einem Album zum Sammeln |
| [Zwickmöwe](zwickmoewe/index.html) | „Würdest du eher …?“ für zwei: 144 verrückte Fragen für die Fahrt nach Fehmarn und den Urlaub dort |
| [Pupspokal](pupspokal/index.html) | Albernes Fußballturnier bei 50 Grad: Elfmeter, Mini-WM und Freistoß-Finale vor 50.000 Gurken |
| [Happs ahoi](happsahoi/index.html) | Schnellboot gegen übermüdete Megalodons: Inseln, U-Boot, Schnarchgrund, vier Kapitel, und im Hai-Modus happst du selbst |
| [Klotzmos](klotzmos/index.html) | 3D-Abenteuer aus deinen Augen: eckige Planeten, Leuchtwaffen, Superkräfte, eigenes Raumschiff und ein Lavadrache mit kalter Stirn |
| [Flutlichtpokal](flutlichtpokal/index.html) | Ernster 3D-Fußball im großen Stadion, die Neuauflage vom Pupspokal: Mini-WM einzeln oder zu zweit, 5 gegen 5 in zwei Halbzeiten, als Feldspieler oder Torwart, mit Freistößen, Ecken, Elfmetern und Karten |

## Neues Spiel hinzufügen

1. Eigener Ordner mit einer einzigen `index.html`, die per Doppelklick läuft: ohne Installation, ohne Internet, ohne Build.
2. Texte auf Deutsch. Figuren, Grafik, Musik und Namen denken wir uns selbst aus.
3. Hat das Spiel eine Figur oder ein Fahrzeug, ist die **Ich-Sicht** der Standard: Man schaut aus den Augen der Figur. Gibt es mehrere Ansichten, schaltet man jederzeit mit **V** und einem sichtbaren Knopf um ("Sicht: Ich", "Sicht: Klassisch"), auch im Menü und per Touch. Umschalten ändert nur das Bild, nie den Spielstand, und das Spiel merkt sich die Wahl.
4. Eigenes Favicon als SVG direkt in den Kopf der Seite (`<link rel="icon" href="data:image/svg+xml,…">`), Vorbild sind die anderen Spiele. Dazu das gleiche Motiv als `apple-touch-icon.png` in den Ordner des Spiels: 180 × 180 Pixel, volle Farbfläche ohne runde Ecken. Es erscheint, wenn man das Spiel auf den Startbildschirm legt.
5. Angaben für Suchmaschinen und verschickte Links in den Kopf der Seite: den Block von `theme-color` bis `twitter:card` aus einem anderen Spiel kopieren und Farbe, Name, Satz, Bildbeschreibung und alle Adressen anpassen.
6. Rückweg zur Übersicht: ein Link `<a href="../index.html">Alle Spiele</a>` im Startmenü, in der Pause und auf der Endtafel, auch auf dem Handy ohne Suchen zu finden. Mitten im laufenden Spiel stört er nur. Achtung: Die Tastatursteuerung darf Enter auf dem Link nicht abfangen.
7. Hier oben in die Tabelle eintragen.
8. Auf der Startseite `index.html` in die Liste `SPIELE` eintragen. Sie steht ganz oben im Skript, eine Zeile pro Spiel. Karte, Link und "Überrasch mich" entstehen daraus von selbst:

   ```js
   { ordner:"meinspiel", name:"Mein Spiel", satz:"Ein kurzer Satz, was man tut.", farbe:"#2f9e6b", bild:"meinspiel" },
   ```

   | Feld | Bedeutung |
   |---|---|
   | `ordner` | Name des Ordners, in dem die `index.html` des Spiels liegt |
   | `name` | Name auf der Karte |
   | `satz` | Ein kurzer Satz, höchstens etwa 60 Zeichen |
   | `farbe` | Farbe des Kartons als Hex-Wert, am besten eine, die noch kein Spiel hat |
   | `bild` | Name des Vorschaubilds in `BILDER`. Weglassen, wenn es noch keins gibt |

### Vorschaubild

Ohne eigenes Bild zeigt die Startseite automatisch ein Ersatzbild: eine kleine Bühne mit dem Namen des Spiels.

Ein eigenes Bild ist eine Zeichenfunktion in `BILDER`, ebenfalls in `index.html`:

- `meinspiel(g,t,blick){ … }` malt mit Canvas auf eine Fläche von 400 × 300.
- `t` ist die Zeit in Sekunden. Sie läuft nur, solange die Karte angeschaut wird, bei `t = 1` entsteht das Standbild.
- `blick` geht von -1 bis 1. Vorderes damit stärker verschieben als Hinteres, dann wirkt der Karton tief.
- `papier(…)` schneidet eine Figur mit weißem Rand und Schatten aus.
- Am schönsten sind die echten Figuren aus dem Spiel. Kometenhüpfer und Gurkenblitz sind gute Vorlagen.

### Link-Bild

Verschickt man einen Link, zum Beispiel per WhatsApp, erscheint das `linkbild.jpg` (1200 × 630 Pixel) aus dem Ordner des Spiels. Es entsteht aus dem Eintrag in `SPIELE` und dem Vorschaubild:

```sh
node werkzeuge/linkbilder.mjs meinspiel
```

Ohne Namen malt der Befehl alle Link-Bilder neu, mit `start` nur das der Übersicht. Er braucht Node und Google Chrome.

## Rangliste mit Freunden

Auf der Übersicht gründet man eine Gruppe, gibt ihr einen Namen oder nimmt den gewürfelten und verschickt den Einladungslink. Wer ihn öffnet, sucht sich Spitznamen und Figur aus und ist dabei, ohne Konto. Danach melden die Spiele ihre Bestwerte von selbst.

| Spiel | Was zählt |
|---|---|
| Kometenhüpfer | Punkte einer Reise: 1.000 je Planet, 20 je Kristall, bis zu 300 fürs Tempo |
| Gurkenblitz | Temperatur des Eintopfs im Ziel |
| Pupspokal | Allein gewonnene Pokale |
| Flutlichtpokal | Allein gewonnene Pokale, in der Mini-WM und im 5 gegen 5 |
| Happs ahoi | Punkte im Freien Spiel und als Hai, zwei Listen, zusammen so viel wert wie ein Spiel |
| Klotzmos | 100 Punkte je geschafftes Kapitel, 10 je Sternschnipsel |
| Gurkalender, Zwickmöwe | Nichts. Türchen öffnen und Fragen beantworten ist kein Wettkampf |

Es gibt **eine Rangliste** je Gruppe. In jedem Spiel bekommt man Punkte nach Platz: 10, 8, 6, 4 und für alle weiteren 2. So zählt jedes Spiel gleich viel, egal wie groß seine Zahlen sind. Die Siege aus gemeinsamen Runden, alle Spiele zusammengezählt, sind dabei wie ein weiteres Spiel. Wer noch keine Punkte hat, steht am Ende ohne Platz. Tippt man auf ein Spiel, sieht man die Bestwerte und wer dort wie oft gewonnen hat.

### Ein neues Spiel anschließen

Freiwillig und nur, wenn es zum Spiel passt.

1. In `server/regeln.js` eine Zeile in `WERTUNGEN` eintragen. Die Felder sind dort erklärt. `min` und `max` ehrlich ausrechnen: Alles außerhalb lehnt der Server ab. Mehr muss immer besser sein. Die Übersicht zeigt die neue Liste von selbst.
2. Direkt vor `</body>` ins Spiel:

   ```html
   <!-- Rangliste mit Freunden: nur online, das Spiel läuft auch ohne -->
   <script>if(location.protocol.startsWith("http")){const s=document.createElement("script");s.src="../rangliste.js";document.head.append(s)}</script>
   ```

3. Am Ende einer Runde, nachdem die Endtafel zu sehen ist, den Wert melden. `kasten` ist das Element, an dessen Ende der eigene Platz erscheinen soll:

   ```js
   window.Rangliste?.runde("meinspiel",punkte,kasten);
   ```

4. Überall, wo die Tafel verschwindet oder etwas anderes zeigt: `window.Rangliste?.weg()`.
5. Gibt es schon einen gespeicherten Rekord, ihn beim Laden nachmelden: im Schnipsel aus Schritt 2 vor `document.head` noch `s.onload=()=>Rangliste.merke("meinspiel",rekord);` einfügen.

Das `?.` ist wichtig: Ohne Internet und per Doppelklick gibt es `Rangliste` nicht, und das Spiel muss trotzdem laufen. Gemeldet wird immer der Bestwert, doppelt melden schadet also nicht. Wer etwas zählt, zum Beispiel Pokale, meldet die Gesamtzahl und zählt dabei ab `Math.max(eigener Stand, Rangliste.best("meinspiel"))` weiter. Browser löschen ihren Speicher manchmal, der Server kennt die Zahl dann noch.

### Wie es gebaut ist

- `rangliste.js` läuft im Browser, `functions/api/[[pfad]].js` auf dem Server (Cloudflare Pages Functions), gespeichert wird in einer D1-Datenbank in der EU. Alles bleibt im kostenlosen Rahmen.
- Gespeichert werden nur Gruppenname, Spitzname, Figur, Punkte und die Siege aus gemeinsamen Runden. Dazu kommt je Gerät ein zufälliges Cookie, damit man seinen Eintrag wiederfindet. Gegen zu viele Anfragen zählt der Server mit. Dafür merkt er sich von der Internetadresse nur einen Prüfwert, aus dem sie sich nicht ablesen lässt. Die erste Anfrage an einem neuen Tag löscht die alten Prüfwerte.
- Gruppen findet man nur über ihren Link. Wer eine Gruppe leitet, kann sie umbenennen und andere entfernen. Nach dem Entfernen gilt ein neuer Link. Verlassen kann eine Gruppe jeder, dabei wird der eigene Eintrag gelöscht. Gruppen, die ein Jahr lang niemand besucht, verschwinden.
- **Schummelsicher ist es nicht.** Der Server lehnt unmögliche Werte ab, aber wer sich auskennt, kann einen möglichen Wert erfinden. Unter Freunden reicht das.

### Auf dem eigenen Rechner ausprobieren

Braucht Node, aber kein Cloudflare-Konto:

```sh
sh werkzeuge/einsammeln.sh
npx wrangler@4 d1 migrations apply DB --local
npx wrangler@4 pages dev -c wrangler.toml -c runden/wrangler.toml --port 8788
```

Dann die angezeigte Adresse öffnen. Nach Änderungen an den Seiten den ersten Befehl wiederholen. Den Server prüft `node werkzeuge/rangliste-pruefen.mjs http://localhost:8788`, mit `--bremse` auch die Grenze für zu viele Anfragen. Die gemeinsamen Runden prüft `node werkzeuge/runden-pruefen.mjs http://localhost:8788`. Mitspieler sind zwei verschiedene Browser oder Browserprofile, denn das Cookie gilt je Browser.

## Zusammen spielen

Im Spiel oder auf der Übersicht eine Runde öffnen, den Link verschicken, auf „Los geht’s“ tippen. Wer in derselben Gruppe ist, sieht die offene Runde auch auf der Übersicht. Wer in keiner Gruppe ist, sucht sich Spitznamen und Figur nur für diese Runde aus. Heißt ein Gast wie jemand aus der Gruppe, bekommt der Gast eine Nummer an den Namen.

| Spiel | Was man zusammen macht | Leute |
|---|---|---|
| Gurkenblitz | Rennen auf derselben Strecke, man sieht die anderen Autos | 2 bis 6 |
| Kometenhüpfer | Wettlauf auf demselben Planeten | 2 bis 6 |
| Klotzmos | Wettlauf durch dasselbe Kapitel, jeder mit eigenen Gegnern | 2 bis 6 |
| Pupspokal | Elfmeterschießen reihum, einer schießt, einer steht im Tor | 2 bis 4 |
| Happs ahoi | Reihum ist einer der Hai, die anderen halten ihn mit Booten auf | 2 bis 5 |
| Flutlichtpokal | 5 gegen 5, gegeneinander oder alle zusammen gegen den Computer, bei Gleichstand mit Verlängerung und Elfmeterschießen | 2 bis 6 |
| Zwickmöwe | Gleichzeitig antworten und zählen, wer gleich denkt. Hier gewinnt niemand | 2 bis 6 |
| Gurkalender | Nichts. Türchen öffnet jeder für sich | |

**Punkte:** Siege zählen in der Rangliste der Gruppe, zusammen so viel wie ein Spiel. Dafür müssen mindestens zwei aus der Gruppe mitgespielt haben. Abgebrochene Runden zählen nicht. Bestwerte und Spielstände bleiben unberührt.

### Wie es gebaut ist

- `runde.js` läuft im Browser: Warteraum, Verbindung, gemeinsame Uhr, Rangfolge, Ergebnis. `functions/api/runde/[[pfad]].js` prüft die Anfrage und reicht sie an den Worker in `runden/` weiter. Dort ist jede Runde ein eigenes Durable Object, mit dem alle über WebSockets verbunden sind. Welche Spiele es gibt und wer gewinnt, steht in `server/runden.js`.
- **Warum nicht direkt von Gerät zu Gerät (WebRTC)?** Dabei könnten die Geräte der Kinder gegenseitig ihre Internetadressen sehen. So sieht sie nur der Server.
- Eine Runde findet man nur über ihren zufälligen Link oder die eigene Gruppe. Es gibt keinen Chat, nur sechs feste Smileys. Verlassene Runden löschen sich selbst.
- Bricht die Verbindung ab, verbindet sich das Gerät von selbst wieder, auch nach dem Neuladen. Wer zu lange weg ist, scheidet aus, und die anderen spielen weiter. Eine Pause gibt es nicht.
- Alles bleibt im kostenlosen Rahmen: ungefähr 28 Stunden Rundenzeit am Tag, alle Runden zusammengerechnet. Ist er aufgebraucht, gehen bis zum nächsten Tag keine neuen Runden auf. Das Spielen allein merkt davon nichts.
- **Schummelsicher ist es nicht.** Der Server prüft, ob jemand zur Runde gehört, wie groß und wie häufig Nachrichten sind und ob ein Ergebnis möglich ist. Beim Elfmeterschießen rechnet er selbst aus, ob der Ball drin ist. Wie weit jemand ist und ob der Hai zubeißt, meldet aber das eigene Gerät. Wer sich auskennt, kann da etwas erfinden.

### Ein Spiel an die Runden anschließen

1. In `server/runden.js` das Spiel in `SPIELE` eintragen. `art` sagt, wie gespielt wird: `rennen` (jeder für sich, der Erste gewinnt), `fragen`, `elfer`, `jagd` oder `anpfiff` (ein Gerät rechnet das Spiel für alle, wie beim Flutlichtpokal). Für einen Wettlauf reicht `rennen`. Passt nichts, dort eine neue Art schreiben.
2. In `runde.js` den Namen in `NAMEN` ergänzen, in `index.html` das Spiel in `ZUSAMMEN`.
3. Einen versteckten Knopf ins Startmenü setzen: `<button id="bZusammen" hidden>Mit Freunden spielen</button>`. Er erscheint nur, wenn es einen Server gibt.
4. Am Ende der Seite `../runde.js` nach `../rangliste.js` laden, nur bei http(s), und das Spiel anmelden:

   ```js
   Runde.spiel({ id:"meinspiel", knopf:$("bZusammen"), so:"Ein Satz, wer gewinnt.",
     start(l){ … },            // neue Runde: l.lauf, l.seed (für alle gleich), l.wahl
     lage:()=>[weg,x,y],       // zehnmal je Sekunde: zuerst der Fortschritt, dann was die anderen zum Zeichnen brauchen
     ende(ergebnis){ … },      // Spiel anhalten, die Ergebnistafel zeigt runde.js
     heim(){ … },              // zurück ins eigene Menü
     zeile:z=>"…" });          // rechte Spalte im Ergebnis
   ```

5. Im Spiel läuft die Zeit nach `Runde.zeit()`, in Millisekunden seit dem Start und auf allen Geräten gleich. `Runde.leute()` liefert die anderen zum Zeichnen, `Runde.melde(…)` meldet das Ziel, `Runde.menue()` ersetzt die Pause. `Runde.eilig()` schickt die eigene Lage sofort statt erst beim nächsten Takt.
6. In einer Runde nichts vom Einzelspiel speichern oder melden, auch keine Rekorde. Wegschauen darf die Runde nicht anhalten.

Gurkenblitz ist die beste Vorlage.

## Veröffentlichen

Alles auf `main` geht automatisch online (`.github/workflows/deploy.yml`, Cloudflare Pages). Veröffentlicht werden die Übersicht, die Rangliste, `runde.js` und jeder Ordner mit einer `index.html`, eingesammelt von `werkzeuge/einsammeln.sh`. Dabei bekommen `rangliste.js` und `runde.js` eine Prüfsumme an ihre Adresse, damit Browser nach einer Änderung nicht noch stundenlang das alte Skript benutzen. Vorher kommen neue Dateien aus `server/migrationen` in die Datenbank und der Worker aus `runden/` ins Netz.

Zum Ausprobieren im Netz den Ablauf „Deploy“ auf GitHub von Hand auf einem anderen Branch starten. Er landet dann unter einer Vorschau-Adresse mit eigener Datenbank und eigenem Worker.

Das Cloudflare-Token (`CLOUDFLARE_API_TOKEN`) braucht drei Rechte: „Account · Cloudflare Pages · Edit“, „Account · D1 · Edit“ und „Account · Workers Scripts · Edit“.

Bei unbekannten Adressen erscheint `404.html`.
