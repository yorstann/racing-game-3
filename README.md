# racing-game-3

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/yorstann/racing-game-3/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/yorstann/racing-game-3/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

**Teluk Senja 3D Grand Prix** — a real-time 3D sunset street-circuit racer (Three.js, vendored, no build step, no network at runtime). Race 3 laps around a coastal loop at golden hour: beach straight, Ombak S-curves, a mountain climb, the Kail hairpin, and a lagoon bridge — against 5 rival drivers with distinct cars, rubber-banding AI, boost pads, slipstream, drift smoke, and a live crowd. Pick one of 6 cars (Kilau #7 coupe, Badai #21 dart, Karang #33 pickup, Ombak #55 GT, Senja #88 buggy, Pelangi #12 F1), each with its own top speed, acceleration, and grip.

What you see is what the judge sees: a living track — drifting clouds, birds, waving flags, a bobbing grandstand crowd, floodlights, hotel skyline, sun glitter on the sea — plus a chase cam, a hood cam, and a full cockpit POV with steering wheel, A-pillars, and a working rear-view mirror. Synthesized WebAudio engine, skid, and cheer sounds; camera shake on contact; confetti and a results table at the finish.

Headless autopilot playtest (seed 7, deterministic): **win in 2:06.883, best lap 41.150s, P1, 0 console errors.**

## Run it

```sh
python3 -m http.server --directory game 8000
# open http://localhost:8000
```

Controls: Arrows / WASD drive, Space brake, **C** camera (chase / hood / cockpit), **P** pause, **R** restart, **M** sound, **1–3** pick a car on the menu. Touch buttons on mobile. URL helpers: `?auto=1` autopilot, `?seed=N` fixed seed, `?shot=grid|cover|drift|finish|cockpit` staged screenshots.

## Layout

- `game/index.html` — page, HUD, importmap (`three` → vendored build)
- `game/vendor/three.min.js` — Three.js 0.160.0, vendored
- `game/src/track.js` — 18-point Catmull-Rom coastal loop, kerbs, gantry, boost pads
- `game/src/scenery.js` — sunset sky, sea + lagoon, mountains, palms, hotels, crowd
- `game/src/cars.js` — 6 distinct cars (silhouette, stats, plates, lights)
- `game/src/physics.js` — grip-limited corners, boost, slipstream, drift, laps
- `game/src/ai.js` — racing line, rubber-banding, avoidance, autopilot
- `game/src/main.js` — renderer, 3 cameras, state machine, staged shots
- `screenshots/` — 4 staged renders (cover, grid, cockpit, finish)
- `main.ts` — hand-in: copies `game/` + `screenshots/` to the output dir and writes `dossier.json` (byte-identical across runs)

---

<sub>Entered on [make.fun](https://make.fun/?ref=2qd39n6s&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
