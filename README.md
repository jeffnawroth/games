# Spielesammlung

Kleine Browserspiele, zusammen mit meinem Neffen erfunden. Spielen: **https://games.jeffnawroth.me**. Ohne Internet geht es auch: `index.html` doppelklicken und Spiel aussuchen.

Online kann man sich mit Freunden messen: Gruppe gründen, Link verschicken, spielen. Wie das funktioniert, steht unter [Rangliste mit Freunden](#rangliste-mit-freunden).

| Spiel | Worum geht es? |
|---|---|
| [Kometenhüpfer](kometenhuepfer/index.html) | Jump 'n' Run über drei Planeten mit vier Helden |
| [Gurkenblitz](gurkenblitz/index.html) | Autorennen mit Farn und Gurke quer durch die Riesenstadt, bevor Omas Eintopf kalt wird |
| [Gurkalender](gurkalender/index.html) | Adventskalender mit 24 Türchen voller verrückter Gurken und einem Album zum Sammeln |
| [Zwickmöwe](zwickmoewe/index.html) | „Würdest du eher …?“ für zwei: 144 verrückte Fragen für die Fahrt nach Fehmarn und den Urlaub dort |
| [Pupspokal](pupspokal/index.html) | Albernes Fußballturnier bei 50 Grad: Elfmeter, Mini-WM und Freistoß-Finale vor 50.000 Gurken |
| [Happs ahoi](happsahoi/index.html) | Schnellboot gegen übermüdete Megalodons: Inseln, U-Boot, Schnarchgrund, vier Kapitel, und im Hai-Modus happst du selbst |
| [Klotzmos](klotzmos/index.html) | 3D-Abenteuer aus deinen Augen: eckige Planeten, Leuchtwaffen, Superkräfte, eigenes Raumschiff und ein Lavadrache mit kalter Stirn |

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

Auf der Übersicht gründet man eine Gruppe und verschickt den Einladungslink. Wer ihn öffnet, sucht sich Spitznamen und Figur aus und ist dabei, ohne Konto. Danach melden die Spiele ihre Bestwerte von selbst.

| Spiel | Was zählt |
|---|---|
| Kometenhüpfer | Punkte einer Reise: 1.000 je Planet, 20 je Kristall, bis zu 300 fürs Tempo |
| Gurkenblitz | Temperatur des Eintopfs im Ziel |
| Pupspokal | Allein gewonnene Pokale |
| Happs ahoi | Punkte im Freien Spiel und als Hai, zwei Listen, zusammen so viel wert wie ein Spiel |
| Klotzmos | 100 Punkte je geschafftes Kapitel, 10 je Sternschnipsel |
| Gurkalender, Zwickmöwe | Nichts. Türchen öffnen und Fragen beantworten ist kein Wettkampf |

Für die **Gesamtwertung** gibt es in jedem Spiel Punkte nach Platz: 10, 8, 6, 4 und für alle weiteren 2. So zählt jedes Spiel gleich viel, egal wie groß seine Zahlen sind.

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

Das `?.` ist wichtig: Ohne Internet und per Doppelklick gibt es `Rangliste` nicht, und das Spiel muss trotzdem laufen. Gemeldet wird immer der Bestwert, doppelt melden schadet also nicht. Wer etwas zählt, zum Beispiel Pokale, meldet die Gesamtzahl.

### Wie es gebaut ist

- `rangliste.js` läuft im Browser, `functions/api/[[pfad]].js` auf dem Server (Cloudflare Pages Functions), gespeichert wird in einer D1-Datenbank in der EU. Alles bleibt im kostenlosen Rahmen.
- Gespeichert werden nur Spitzname, Figur und Punkte. Dazu kommt je Gerät ein zufälliges Cookie, damit man seinen Eintrag wiederfindet. Gegen zu viele Anfragen zählt der Server mit. Dafür merkt er sich von der Internetadresse nur einen Prüfwert, aus dem sie sich nicht ablesen lässt. Die erste Anfrage an einem neuen Tag löscht die alten Prüfwerte.
- Gruppen findet man nur über ihren Link. Wer eine Gruppe leitet, kann andere entfernen, danach gilt ein neuer Link. Seinen eigenen Eintrag kann jeder löschen. Gruppen, die ein Jahr lang niemand besucht, verschwinden.
- **Schummelsicher ist es nicht.** Der Server lehnt unmögliche Werte ab, aber wer sich auskennt, kann einen möglichen Wert erfinden. Unter Freunden reicht das.

### Auf dem eigenen Rechner ausprobieren

Braucht Node, aber kein Cloudflare-Konto:

```sh
sh werkzeuge/einsammeln.sh
npx wrangler@4 d1 migrations apply DB --local
npx wrangler@4 pages dev
```

Dann die angezeigte Adresse öffnen. Nach Änderungen an den Seiten den ersten Befehl wiederholen. Den Server prüft `node werkzeuge/rangliste-pruefen.mjs http://localhost:8788`, mit `--bremse` auch die Grenze für zu viele Anfragen.

## Veröffentlichen

Alles auf `main` geht automatisch online (`.github/workflows/deploy.yml`, Cloudflare Pages). Veröffentlicht werden die Übersicht, die Rangliste und jeder Ordner mit einer `index.html`, eingesammelt von `werkzeuge/einsammeln.sh`. Neue Dateien in `server/migrationen` ändern vorher die Datenbank.

Zum Ausprobieren im Netz den Ablauf „Deploy“ auf GitHub von Hand auf einem anderen Branch starten. Er landet dann unter einer Vorschau-Adresse mit eigener Datenbank.

Das Cloudflare-Token (`CLOUDFLARE_API_TOKEN`) braucht zwei Rechte: „Account · Cloudflare Pages · Edit“ und „Account · D1 · Edit“.

Bei unbekannten Adressen erscheint `404.html`.
