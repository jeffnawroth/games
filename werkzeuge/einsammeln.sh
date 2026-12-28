#!/bin/sh
# Sammelt in dist ein, was ins Netz kommt: Übersicht, Fehlerseite, Symbole, Link-Bild, Rangliste und Ordner mit einer index.html.
set -eu
cd "$(dirname "$0")/.."
rm -rf dist
mkdir dist
cp index.html 404.html favicon.ico apple-touch-icon.png site.webmanifest linkbild.jpg rangliste.js runde.js _routes.json dist/
cp -R icons dist/
for seite in */index.html; do
  ordner=$(dirname "$seite")
  if [ "$ordner" != dist ]; then cp -R "$ordner" dist/; fi
done
find dist -type f
