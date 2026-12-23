# Treadorio

**Play it at [treador.io](https://treador.io).**

Treadorio is a factory game you play while walking on a treadmill. You walk round a loop beside a conveyor belt. Plots line the loop, and as you pass each one you press a number key to build on it. Your aim is to keep the factory filling orders. The game is designed for almost no input: walk, glance, press a key, keep walking.

## How it plays

- **Walking.** Press Space to start or stop. The game can't see your treadmill, so you set its pace and incline to match. Your walker goes round the loop at that speed, and keys 1 to 4 choose what to do at the plot you're passing.
- **Building.** Mines sit on deposits of iron ore, copper ore, coal and stone. Smelters turn ore into plates and stone into bricks. Steel mills make steel. Assemblers make gears, wire, circuits, motors, furnaces, engines, generators and, on power only, mining drills. Every machine takes what it needs off the belt and puts what it makes back on.
- **Orders.** The depot takes the item the current order needs. Filling an order pays a bonus and opens the next item on the tech tree. Each item opens one order before you first have to deliver it.
- **Money.** It comes from orders, from markets, and from climbing: on an incline, every 20 cm you climb pays $1.
- **The belt.** The belt carries only so many of each item, and a full belt jams. Warehouses store surpluses and markets sell them. The depot sells a longer loop, a second lane and then a third, and the belt limit is a free safeguard you can raise, lower or turn off there.
- **Power.** Machines burn coal unless they're wired to power from coal plants, solar panels, windmills and batteries. A stretch of wire carries at most 3 machines, and a power building starts a new stretch.

It plays with a keyboard or, on a touchscreen such as an iPad, with a row of on-screen buttons. While you walk it keeps the screen awake.

The full rules are at [treador.io/rules](https://treador.io/rules/).

## Saving

On treador.io your factory saves itself to the server under a private link, which the game shows under **Save code**. Open that link in another browser or device to carry on there. There are no accounts, so anyone with the link can open and change the factory.

## The code

The whole game is one self-contained page, `play/index.html`, with no build step.

| Path | What it is |
|---|---|
| `index.html`, `rules/`, `about/`, `site.css` | The landing, rules and about pages |
| `play/index.html` | The game |
| `api/save.js`, `api/_lib/saves.js` | The save API, a Vercel function storing saves in Vercel Blob |
| `dev/server.js` | A local stand-in for the site, with saves kept in memory |
| `test/` | Tests for the save API |

```
npm install
npm run dev     # http://localhost:4173
npm test
```

Opened straight from disk, `play/index.html` still works and saves to the browser's local storage only.
