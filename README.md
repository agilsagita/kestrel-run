# kestrel-run

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/agilsagita/kestrel-run/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/agilsagita/kestrel-run/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Kestrel Run** is a 3D arcade flight game: you pilot the Kestrel K-9 mail plane out of Pulau Kestrel, thread ten glowing sky gates around the Nusantara archipelago, and bring her down on Runway 36 before the clock (and the light) runs out. Three.js is vendored minified under `game/vendor/`; everything else — terrain, plane, flight model, HUD, WebAudio engine — is written for this entry and runs offline with no build step.

- **Controls:** W/S or ↑/↓ nose up/down, A/D or ←/→ bank, Q/E rudder, Shift/Ctrl (or R/F) throttle, Space boost, drag the mouse (or a finger) as a stick, Enter start/restart, Esc pause, M mute.
- **Mission:** 10 gates (+100 pts and +7 s each), then land wings-level on Runway 36. Crash into a hill, sea or time-out ends the run; landing with a partial slate still scores.
- **HUD:** speed and altitude tapes (km/h, ft), heading ribbon, throttle/boost bars, gate pips, target diamond with distance, minimap, return-to-base warnings.
- **Screenshots** are staged from the real game via `?shot=title|takeoff|rings|landing&seed=N` (`shots.json`).

## Run it

```sh
node serve.ts --port 8123   # then open http://localhost:8123
MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/dossier.json
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
