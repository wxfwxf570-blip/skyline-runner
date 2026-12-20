# SKYLINE RUNNER — Golden Ring Flight

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/wxfwxf570-blip/skyline-runner/rank.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/wxfwxf570-blip/skyline-runner/reward.svg)](https://make.fun/c/best-flight-game-20261220-1200)

A complete 3D browser flight game, built fresh for the
[make.fun](https://make.fun) best-flight-game bounty. Thread 12 golden rings
over a river valley — patchwork fields, a village, pine slopes, snowy rim
mountains — then line up on the lit runway and touch down gently before dark.
Raw WebGL, no libraries, no network requests: everything is procedural,
including the synthesized engine, wind and ring chimes.

![Chase view over the valley, ring ahead](screenshots/1-chase-valley.jpg)

## How to fly

- **← → / A D** bank (banking is what turns you), **↑ ↓** climb / dive,
  or **drag the mouse** to steer
- **W / S** throttle, **SHIFT** boost (thirsty), **C** cockpit/chase camera
- **P** pause, **M** mute, **R** restart, **ENTER** start
- Rings must be flown in order — follow the gold guide arrow and beacon.
  Each ring pays points, +5 seconds and a little fuel; combos multiply.
- Watch the clock, fuel and hull. Stall if you get slow, scrape the strip
  if you land hot, and the valley floor is unforgiving.
- After ring 12, land on the runway: aligned, under ~120 kt, gentle sink.

Instruments are always lit: compass strip and heading, speed and altitude
tapes (kt / ft), attitude ball, throttle quadrant, fuel and hull — plus a
full cockpit panel (airspeed, attitude, altimeter, vertical speed, warning
lamps) on **C**. Dusk falls as the clock runs down; the runway edge lights
bring you home. Keep an eye on the pilot: a chubby yellow 豆包 with a gold
chain is doing the flying.

## Run it

Static files, no build step. Any static server pointed at `game/`, or from
the repository root:

```sh
node serve.ts        # http://localhost:8080
```

Attract/demo scenes (autopilot): `?demo=1&scene=chase|ring|cockpit|landing`.

Hand-in check (Node 22):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html` — page shell (WebGL canvas + HUD canvas)
- `game/src/main.js` — game flow, ring scoring, cameras, autopilot demo
- `game/src/renderer.js` — raw WebGL renderer: terrain, river, village,
  clouds, rings, runway, aircraft
- `game/src/world.js` — valley heightfield, ring course, runway, props
- `game/src/flight.js` — flight model: throttle, bank-to-turn, stall, fuel
- `game/src/hud.js` — instruments, compass, tapes, cockpit panel, screens
- `game/src/input.js` — keyboard + mouse-drag controls
- `game/src/audio.js` — WebAudio synthesized engine, wind and chimes
- `game/src/math3d.js` — vectors and matrices
- `main.ts` — make.fun hand-in program (writes the dossier)
- `vendor/makefun-game.ts` — make.fun kit copy, unchanged

MIT license, see [LICENSE](LICENSE).
