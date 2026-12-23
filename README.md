# Ember Bay Kart

[![make.fun bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/WM-LGTM/makefun-ember-bay-kart/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/WM-LGTM/makefun-ember-bay-kart/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

A complete, original kart racer that plays offline in a desktop browser
from its own static files. Eight karts race three laps of a lantern-lit
coastal circuit at sunset: a staggered starting grid under the Ember Bay
gantry, item boxes, drift-boost, boost pads, rival AI that fights back
with its own items, a lap counter, live position, minimap and a finish
you can cross first.

## Play

```sh
node serve.ts   # then open http://localhost:8080
```

Or serve `game/` with any static HTTP server. No build step, no network
requests, no libraries — plain canvas and WebAudio synthesis.

## Controls

- **↑ / W** throttle, **↓ / S** brake, **← → / A D** steer
- **Shift** drift through bends to charge a mini-boost, release to fire it
- **Space** (or double-click) use the held item; hold the mouse button to
  drive and lean toward the pointer to steer
- **P / Esc** pause, **R** restart, **M** mute

## Items

Trailing racers draw stronger items, so no race is settled early:

- **Comet Tailwind** — a long boost with flames and speed streaks
- **Bubble Shield** — blocks one hit
- **Starfruit Peel** — dropped behind you; spins whoever clips it
- **Lantern Rocket** — homes on the kart ahead

## Layout

- `game/index.html` — the page; loads the modules below, nothing external
- `game/src/track.js` — the bay circuit spline, racing line, scenery plan
- `game/src/racers.js` — grid, player physics with drift, rival AI
- `game/src/items.js` — item boxes, item rolls, peels and rockets
- `game/src/render.js` — chase-camera renderer, karts, HUD, minimap
- `game/src/input.js` — keyboard and mouse
- `game/src/audio.js` — synthesised engine, chimes and fanfare
- `game/src/main.js` — race director and the `?shot=` screenshot scenes
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to the
  output and writes `dossier.json` with `vendor/makefun-game.ts`
- `screenshots/` — real renders of the game (grid, race, boost, finish)

Entered in the make.fun bounty
[Make the best kart racer game](https://make.fun/bounty/best-kart-racer-game-20261222-1600).
MIT licensed.
