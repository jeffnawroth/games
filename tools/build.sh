#!/bin/sh
# Collects everything that goes online in dist: overview, error page, icons, link preview, leaderboard and every folder with an index.html.
set -eu
cd "$(dirname "$0")/.."
rm -rf dist
mkdir dist
cp index.html 404.html favicon.ico apple-touch-icon.png site.webmanifest link-preview.jpg leaderboard.js multiplayer.js _routes.json dist/
cp -R icons dist/
for page in */index.html; do
  folder=$(dirname "$page")
  if [ "$folder" != dist ]; then cp -R "$folder" dist/; fi
done
# Browsers keep scripts for hours. The checksum in the address makes sure that a new page also gets the new script.
for script in leaderboard multiplayer; do
  checksum=$(cksum < "$script.js" | cut -d ' ' -f 1)
  find dist -name '*.html' -exec sed -i.bak -e "s#\"$script\.js\"#\"$script.js?v=$checksum\"#g" -e "s#\"\.\./$script\.js\"#\"../$script.js?v=$checksum\"#g" {} +
done
find dist -name '*.bak' -exec rm {} +
find dist -type f
