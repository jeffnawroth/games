# Spielesammlung

Kleine Browserspiele, zusammen mit meinem Neffen erfunden. Spielen: **https://games.jeffnawroth.me**. Ohne Internet geht es auch: `index.html` doppelklicken und Spiel aussuchen.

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

## Veröffentlichen

Alles auf `main` geht automatisch online (`.github/workflows/deploy.yml`, Cloudflare Pages). Veröffentlicht werden die Übersicht und jeder Ordner mit einer `index.html`. Bei unbekannten Adressen erscheint `404.html`.
