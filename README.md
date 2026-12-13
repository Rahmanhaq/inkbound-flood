# inkbound-flood

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Rahmanhaq/inkbound-flood/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Rahmanhaq/inkbound-flood/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**INKBOUND FLOOD** — chart a drowning labyrinth before the tide takes the map. You are the last cartographer of a flooded chart-house: ink each wing onto your parchment map as you walk, steal its brass key, dodge the wardens on patrol, and reach the lit gate while the tide creeps up from the south sluices.

- **12 flooded wings** in Story mode, from The Sluice Steps to the Heart of the Flood — bigger mazes, more wardens, less patient water.
- **4 warden kinds**: Patrollers walk a fixed round you can learn, Hunters break off and chase, Sentinels guard the key and the gate, and the Bellringer tolls every 18 seconds — waking every Hunter to your scent.
- **24 sluice wheels** (two per wing): step on a brass wheel to drain the tide back and buy charting time.
- **An ink map that fills as you go**, a compass needle to your objective, loose chart pages in dead ends, and a rising tide that floods low cells and slows your wading.
- **Every run timed and counted**: run timer, par time, steps, score, pages, hearts — plus **36 medals** (gold/silver/bronze per wing) and saved best times.
- **4 modes** (Story, Time Trial, Daily Chart, Endless Charts) and **3 tides** (Calm, Standard, Flood).

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Play with keyboard and mouse: WASD / arrows or click a cell to walk there, swipe or the on-screen pad on touch, P pause, R restart wing, M mute, H handbook. All art is drawn on canvas and all sound is synthesised with WebAudio — no files are fetched, the game plays fully offline.

## How it is built

- `game/` — the playable game as static files, no build step, no network requests. `game/index.html` opens in desktop Chrome and plays offline.
- `game/src/maze.js` — seeded recursive-backtracker maze generation with braiding, BFS pathfinding, wing definitions, and furniture placement (key, pages, warden posts) that is always reachable.
- `game/src/main.js` — game state, wardens, tide, ink-map minimap, rendering, input, staged screenshot moments (`?shot=cover|play|warden|complete`).
- `game/src/audio.js` — synthesised WebAudio: footsteps, key, gate, alarms, and the breathing tide.
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to `/output` and writes `dossier.json` with the vendored make.fun library.
- `screenshots/` — four real renders of the game at 1280×720 (see `shots.json`).

MIT licensed. An original game: its own idea, art, sounds and names.
