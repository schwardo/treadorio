# Treadorio

**Play it at [treador.io](https://treador.io).**

Treadorio is a factory game you play while walking on a treadmill. You walk round a loop beside a conveyor belt. Plots line the loop, and as you pass each one you press a number key to build on it. Your aim is to keep the factory filling orders. The game is designed for almost no input: walk, glance, press a key, keep walking.

## How it plays

- **Walking.** Press Space to start or stop. The game can't see your treadmill, so you set its pace and incline to match. Your walker goes round the loop at that speed, and keys 1 to 4 choose what to do at the plot you're passing.
- **Building.** Mines sit on deposits of iron ore, copper ore, coal and stone. Smelters turn ore into plates and stone into bricks. Steel mills make steel. Assemblers make gears, wire, circuits, motors, furnaces, engines, generators and, on power only, mining drills. Every machine takes what it needs off the belt and puts what it makes back on. Each new game has a random seed that places the deposits and shifts the wind; the totals are the same in every game.
- **Orders.** The depot takes the item the current order needs. Filling an order pays a bonus and opens the next item on the tech tree. Each item opens one order before you first have to deliver it.
- **Money.** It comes from orders, from markets, and from climbing: on an incline, every 20 cm you climb pays $1.
- **The belt.** The belt carries only so many of each item, and a full belt jams. Warehouses store surpluses and markets sell them. The depot sells a longer loop, a second lane and then a third, and the belt limit is a free safeguard you can raise, lower or turn off there.
- **Power.** Machines burn coal unless they're wired to power from coal plants, solar panels, windmills, geothermal generators (on deposits prospected deeper) and batteries. A stretch of wire carries at most 3 machines, and a power building starts a new stretch.
- **The stock exchange.** A late building that lists 3, 6, then 10 stocks to put spare money into. Prices take a random walk as you walk, set by the game's seed, and stay on show at the top.
- **The special project.** The late game's big job, built in stages. What it is stays a surprise: keep it out of the rules page and anything else a player sees before reaching it.

It plays with a keyboard or, on a touchscreen such as an iPad, with a row of on-screen buttons. While you walk it keeps the screen awake.

The full rules are at [treador.io/rules](https://treador.io/rules/).

## Saving

On treador.io your factory saves itself to the server every 5 minutes while you walk, and whenever you stop or leave the page. The browser keeps its own copy every 10 seconds.

- **Signed in**, you can keep up to 50 games, each at its own address (`play/#ID`) and listed on the landing page. Achievements are kept with the account, and only signed-in players earn them. Marathon counts the miles from all of an account's games, so deleting a game first records its miles in `walked.json`. An account is one provider's sign-in; two providers make two accounts.
- **Signed out**, it is saved under a private link, which is the page's address. Anyone with the link can open and change that factory. Starting a new game or opening somebody's link puts the present game by, and the landing page lists the ones this browser has had.
- **Signing in while playing** copies that factory into the account as a new game. Opening a factory link while signed in offers a copy. The original is never changed, and achievements are not copied.

## The code

The game is a page and three scripts, with no build step.

| Path | What it is |
|---|---|
| `index.html`, `home.js`, `rules/`, `about/`, `site.css`, `site.js` | The landing, rules and about pages, and the account links on them |
| `stats.js` | Counts page views with Vercel Web Analytics, on treador.io only. It cuts everything after `#` off the address first, since that can be a save code |
| `play/index.html`, `play/game.js` | The game |
| `play/tiles.js` | The animated picture of each building, and the items: used by the map and by the key on the rules page (`rules/key.js`) |
| `play/check.js` | What counts as a factory: used by the game and by the server |
| `api/save.js`, `api/games.js`, `api/_lib/saves.js` | Saves by code, and an account's games: Vercel functions storing them in Vercel Blob |
| `api/auth/`, `api/_lib/auth.js` | Sign-in. No user database: the player's provider and id are in an encrypted cookie. Signing out also marks that sign-in as ended in the store (`ended/`), so copies of the cookie stop working |
| `vercel.json` | The security headers sent with every page. The local server sends the same ones |
| `dev/server.js` | A local stand-in for the site, with saves kept in memory |
| `dev/sim.js` | A bot that plays many games to compare how hard the random layouts are: `node dev/sim.js` |
| `test/` | Tests for the save API and sign-in |

```
npm install
npm run dev     # http://localhost:4173
npm test
```

Opened straight from disk, `play/index.html` still works and saves to the browser's local storage only.

## Saves are not trusted

A save can come from anybody, since a link is all it takes to hand one over. The game writes parts of a save into the page as HTML, and a malformed one would stop the page. So `good` in `play/check.js` has to pass a save before it is taken: by the server when it is saved, and by the game whenever it loads one. It refuses text that could be markup (any of `< > & " ' \``, or over 200 characters) and any field of the wrong kind or out of range. **A new item, building, achievement or field in a save must be added there too**, and must be optional if older saves lack it. The tests compare its lists with the game's and play the game at random to see that every save passes.

Saving by code needs no sign-in, so it is limited twice:

- The Vercel project's firewall has a rule, "Rate limit save writes": 20 writes a minute from each address to any path starting `/api/save` or `/api/games`, then 429. The game saves every 5 minutes while you walk, and whenever you stop or leave the page. The rule is kept in Vercel (the project's Firewall page), not in this repository. It has to match by prefix, because `/api/save.js` runs the same function as `/api/save`.
- The server lets one address start 30 new saves a day (`NEW_PER_DAY` in `api/_lib/saves.js`), counted by empty files under `limits/`, named by a hash of the address.

The headers in `vercel.json` allow scripts only from the site's own files. A script or handler (`onclick="..."`) written into a page does not run, so keep all of it in `.js` files.

## Sign-in settings

| Variable | What it is |
|---|---|
| `AUTH_SECRET` | Random text that encrypts the cookies. Changing it signs everyone out |
| `AUTH_ORIGIN` | The site's main address, such as `https://treador.io` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Also `DISCORD_` and `GITHUB_`. A provider is offered once both of its values are set |

Each provider needs the callback address `<AUTH_ORIGIN>/api/auth/callback/<google, discord or github>`. The local server offers a pretend account instead.
