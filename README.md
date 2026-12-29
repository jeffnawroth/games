# Spielesammlung

Small browser games, invented together with my nephew. Play them at **https://games.jeffnawroth.me**. It also works without internet: double-click `index.html` and pick a game.

Online you can compete with friends: create a group, send the link, play. You can also play against each other at the same time, everybody on their own device. [Leaderboard with friends](#leaderboard-with-friends) and [Playing together](#playing-together) explain how that works.

| Game | What is it about? |
|---|---|
| [Kometenhüpfer](kometenhuepfer/index.html) | Jump 'n' run across three planets with four heroes |
| [Gurkenblitz](gurkenblitz/index.html) | Car race with a fern and a cucumber right through the giant city, before grandma's stew gets cold |
| [Gurkalender](gurkalender/index.html) | Advent calendar with 24 doors full of crazy cucumbers and an album to collect them in |
| [Zwickmöwe](zwickmoewe/index.html) | "Would you rather …?" for two: 144 crazy questions for the trip to Fehmarn and the holiday there |
| [Pupspokal](pupspokal/index.html) | Silly football tournament at 50 degrees: penalties, a mini World Cup and a free-kick final in front of 50,000 cucumbers |
| [Happs ahoi](happsahoi/index.html) | Speedboat against overtired megalodons: islands, a submarine, snoring grounds, four chapters, and in shark mode you do the biting yourself |
| [Klotzmos](klotzmos/index.html) | 3D adventure through your own eyes: angular planets, glowing weapons, superpowers, your own spaceship and a lava dragon with a cold forehead |
| [Flutlichtpokal](flutlichtpokal/index.html) | Serious 3D football in a big stadium, the remake of Pupspokal: a mini World Cup alone or in pairs, 5 a side in two halves, as outfield player or goalkeeper, with free kicks, corners, penalties and cards |

## Language

Code, comments, file names, tables and documentation are in English. Everything players see is in **German**, because the games are made for German-speaking children.

These names stay German on purpose. Renaming them would break links or saved data:

- Names and folders of the games (`kometenhuepfer`, `gurkenblitz`, …). They are the names of the games and part of public addresses.
- Ids of characters and boards (`zisch`, `gurke`, `happsahoi-frei`, …). They are stored in the database and on the players' devices.
- The cookie `rangliste`. Without it nobody would find their entry again.
- The Cloudflare resources `games-rangliste*` and `games-runden*` and the Durable Object class `Runde`.
- The migrations `0001_rangliste.sql` and `0002_runden.sql`. They have already been applied, and wrangler tracks them by file name. `0003_english_names.sql` renames the tables and columns.

Saved games, rooms and invitation links from before the switch to English still work: the pages read the old names once and write the new ones.

## Adding a new game

1. A folder of its own with a single `index.html` that runs by double click: no installation, no internet, no build.
2. All visible text in German. We make up characters, graphics, music and names ourselves.
3. If the game has a character or a vehicle, the **first-person view** is the default: you look through the character's eyes. If there are several views, **V** and a visible button switch between them at any time ("Sicht: Ich", "Sicht: Klassisch"), also in the menu and by touch. Switching only changes the picture, never the state of the game, and the game remembers the choice.
4. A favicon of its own as SVG right in the head of the page (`<link rel="icon" href="data:image/svg+xml,…">`), the other games are good examples. Plus the same motif as `apple-touch-icon.png` in the folder of the game: 180 × 180 pixels, filled to the edges, no rounded corners. It appears when somebody adds the game to their home screen.
5. Information for search engines and shared links in the head of the page: copy the block from `theme-color` to `twitter:card` from another game and adjust color, name, sentence, picture description and all addresses.
6. The way back to the overview: a link `<a href="../index.html">Alle Spiele</a>` in the start menu, in the pause menu and on the final screen, easy to find on a phone too. In the middle of a running game it would only be in the way. Careful: the keyboard controls must not swallow Enter on that link.
7. Add the game to the table above.
8. Add it to the list `GAMES` in the overview page `index.html`. The list is at the very top of the script, one line per game. Card, link and "Überrasch mich" follow from it automatically:

   ```js
   { folder:"my-game", name:"Mein Spiel", tagline:"Ein kurzer Satz, was man tut.", color:"#2f9e6b", picture:"mygame" },
   ```

   | Field | Meaning |
   |---|---|
   | `folder` | Name of the folder that contains the game's `index.html` |
   | `name` | Name on the card |
   | `tagline` | One short sentence, about 60 characters at most |
   | `color` | Color of the box as a hex value, preferably one that no other game has |
   | `picture` | Name of the preview picture in `PICTURES`. Leave it out if there is none yet |

### Preview picture

Without a picture of its own, the overview page shows a fallback: a little stage with the name of the game.

A picture is a drawing function in `PICTURES`, also in `index.html`:

- `mygame(g,t,look){ … }` paints with Canvas on an area of 400 × 300.
- `t` is the time in seconds. It only runs while somebody looks at the card, the still picture is taken at `t = 1`.
- `look` goes from -1 to 1. Move things in front more than things in the back and the box looks deep.
- `paperCutout(…)` cuts out a figure with a white border and a shadow.
- The real characters from the game look best. Kometenhüpfer and Gurkenblitz are good examples.

### Link preview

When somebody sends a link, for example on WhatsApp, `link-preview.jpg` (1200 × 630 pixels) from the folder of the game appears. It is made from the entry in `GAMES` and the preview picture:

```sh
node tools/link-previews.mjs my-game
```

Without a name the command paints all link previews again, with `home` only the one of the overview page. It needs Node and Google Chrome.

## Leaderboard with friends

On the overview page you create a group, give it a name or take the random one, and send the invitation link. Whoever opens it picks a nickname and a character and is in, without an account. From then on the games report best scores by themselves.

| Game | What counts |
|---|---|
| Kometenhüpfer | Points of one journey: 1,000 per planet, 20 per crystal, up to 300 for speed |
| Gurkenblitz | Temperature of the stew at the finish |
| Pupspokal | Cups won alone |
| Flutlichtpokal | Cups won alone, in the mini World Cup and in 5 a side |
| Happs ahoi | Points in free play and as the shark, two boards that together are worth as much as one game |
| Klotzmos | 100 points per finished chapter, 10 per star snippet |
| Gurkalender, Zwickmöwe | Nothing. Opening doors and answering questions is not a competition |

There is **one leaderboard** per group. In every game you get points for your rank: 10, 8, 6, 4 and 2 for everybody else. That way every game counts the same, no matter how big its numbers are. Wins in multiplayer rounds, all games added up, count like one more game. Whoever has no points yet is listed at the end without a rank. Tapping a game shows the best scores and who has won there how often.

### Connecting a new game

Optional, and only if it suits the game.

1. Add a line to `BOARDS` in `server/scores.js`. The fields are explained there. Work out `min` and `max` honestly: the server rejects everything outside. More must always be better. The overview page shows the new board by itself.
2. Right before `</body>` of the game:

   ```html
   <!-- Leaderboard with friends: online only, the game also runs without it -->
   <script>if(location.protocol.startsWith("http")){const s=document.createElement("script");s.src="../leaderboard.js";document.head.append(s)}</script>
   ```

3. At the end of a run, once the final screen is visible, report the score. `box` is the element at whose end the player's own rank should appear:

   ```js
   window.Leaderboard?.showResult("mygame",points,box);
   ```

4. Wherever that screen disappears or shows something else: `window.Leaderboard?.hide()`.
5. If there already is a saved record, report it on loading: in the snippet from step 2, add `s.onload=()=>Leaderboard.record("mygame",best);` before `document.head`.

The `?.` matters: without internet and by double click there is no `Leaderboard`, and the game has to run anyway. What is reported is always the best score, so reporting twice does no harm. A game that counts something, cups for example, reports the total and keeps counting from `Math.max(own count, Leaderboard.best("mygame"))`. Browsers sometimes delete their storage, then the server still knows the number.

### How it is built

- `leaderboard.js` runs in the browser, `functions/api/[[path]].js` on the server (Cloudflare Pages Functions), and the data is stored in a D1 database in the EU. Everything stays within the free plan.
- Only group name, nickname, character, points and wins in multiplayer rounds are stored. In addition there is a random cookie per device, so that you find your entry again. The server counts requests to limit them. For that it only remembers a checksum of the internet address, from which the address cannot be read. The first request on a new day deletes the old checksums.
- Groups can only be found through their link. The owner of a group can rename it and remove others. After removing somebody, a new link applies. Everybody can leave a group, which deletes their own entry. Groups that nobody visits for a year disappear.
- **It is not cheat-proof.** The server rejects impossible scores, but somebody who knows how can make up a possible one. Among friends that is good enough.

### Trying it on your own computer

Needs Node, but no Cloudflare account:

```sh
sh tools/build.sh
npx wrangler@4 d1 migrations apply DB --local
npx wrangler@4 pages dev -c wrangler.toml -c rooms/wrangler.toml --port 8788
```

Then open the address it prints. After changing a page, repeat the first command. `node tools/test-leaderboard.mjs http://localhost:8788` tests the server, with `--rate-limit` also the limit for too many requests. `node tools/test-rooms.mjs http://localhost:8788` tests the multiplayer rounds. Two players means two different browsers or browser profiles, because the cookie belongs to the browser.

## Playing together

Open a round in the game or on the overview page, send the link, tap "Los geht's". Members of the same group also see the open round on the overview page. Whoever is not in a group picks a nickname and a character just for this round. If a guest has the same name as somebody from the group, the guest gets a number added to the name.

| Game | What you do together | Players |
|---|---|---|
| Gurkenblitz | Race on the same track, you see the other cars | 2 to 6 |
| Kometenhüpfer | Race on the same planet | 2 to 6 |
| Klotzmos | Race through the same chapter, everybody with their own enemies | 2 to 6 |
| Pupspokal | Penalty shoot-out in turns, one shoots, one is in goal | 2 to 4 |
| Happs ahoi | Everybody takes a turn as the shark, the others stop it with boats | 2 to 5 |
| Flutlichtpokal | 5 a side, against each other or all together against the computer, with extra time and penalties if it is level | 2 to 6 |
| Zwickmöwe | Answer at the same time and count who thinks alike. Nobody wins here | 2 to 6 |
| Gurkalender | Nothing. Everybody opens their own doors | |

**Points:** Wins count on the leaderboard of the group, together as much as one game. At least two members of the group must have played. Aborted rounds do not count. Best scores and saved games are not touched.

### How it is built

- `multiplayer.js` runs in the browser: waiting room, connection, shared clock, ranking, result. `functions/api/room/[[path]].js` checks the request and passes it on to the worker in `rooms/`. There every room is a Durable Object of its own that everybody is connected to by WebSocket. Which games exist and who wins is defined in `server/games.js`.
- **Why not directly from device to device (WebRTC)?** The children's devices could then see each other's internet addresses. This way only the server sees them.
- A room can only be found through its random link or your own group. There is no chat, only six fixed smileys. Abandoned rooms delete themselves.
- If the connection breaks, the device reconnects by itself, even after reloading the page. Whoever is gone for too long is out, and the others keep playing. There is no pause.
- Everything stays within the free plan: about 28 hours of room time per day, all rooms added up. Once it is used up, no new rooms open until the next day. Playing alone is not affected.
- **It is not cheat-proof.** The server checks whether somebody belongs to the room, how big and how frequent messages are and whether a result is possible. In the penalty shoot-out it works out by itself whether the ball is in. How far somebody has got and whether the shark bites is reported by the player's own device, though. Somebody who knows how can make things up there.

### Connecting a game to the rooms

1. Add the game to `GAMES` in `server/games.js`. `kind` says how it is played: `race` (everybody on their own, the first one wins), `quiz`, `penalties`, `hunt` or `match` (one device calculates the game for everybody, as in Flutlichtpokal). For a race, `race` is all you need. If nothing fits, write a new kind there.
2. Add the name to `GAME_NAMES` in `multiplayer.js` and the game to `MULTIPLAYER` in `index.html`.
3. Put a hidden button into the start menu: `<button id="bMultiplayer" hidden>Mit Freunden spielen</button>`. It only appears if there is a server.
4. At the end of the page load `../multiplayer.js` after `../leaderboard.js`, only on http(s), and register the game:

   ```js
   Multiplayer.register({ id:"mygame", button:$("bMultiplayer"), description:"Ein Satz, wer gewinnt.",
     start(l){ … },               // new round: l.run, l.seed (the same for everybody), l.options
     snapshot:()=>[distance,x,y], // ten times per second: progress first, then what the others need for drawing
     end(result){ … },            // stop the game, multiplayer.js shows the result
     home(){ … },                 // back to the game's own menu
     rowText:row=>"…" });         // right column of the result
   ```

5. In the game, time runs by `Multiplayer.time()`, in milliseconds since the start and the same on all devices. `Multiplayer.players()` returns the others for drawing, `Multiplayer.report(…)` reports the finish, `Multiplayer.openMenu()` replaces the pause. `Multiplayer.flush()` sends your own snapshot right away instead of with the next tick.
6. During a round do not save or report anything of the single-player game, no records either. Looking away must not stop the round.

Gurkenblitz is the best example.

## Deployment

Everything on `main` goes live automatically (`.github/workflows/deploy.yml`, Cloudflare Pages). That includes the overview page, the leaderboard, `multiplayer.js` and every folder with an `index.html`, collected by `tools/build.sh`. The script adds a checksum to the addresses of `leaderboard.js` and `multiplayer.js`, so that browsers do not keep using the old script for hours after a change. Before that, new files from `server/migrations` are applied to the database and the worker from `rooms/` is deployed.

To try something out online, start the workflow "Deploy" on GitHub by hand on another branch. It ends up at a preview address with its own database and its own worker.

The Cloudflare token (`CLOUDFLARE_API_TOKEN`) needs three permissions: "Account · Cloudflare Pages · Edit", "Account · D1 · Edit" and "Account · Workers Scripts · Edit".

Unknown addresses show `404.html`.
