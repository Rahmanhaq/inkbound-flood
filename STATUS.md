# INKBOUND FLOOD — build status (v1, 12 Dec 2026 ~19:12 WIB)

Bounty best-maze-game-20261212-1200 re-verified free before building:
entryFeeUsd null, entryFeesUsd "0.00", 0 payers. Deadline 13 Dec 19:00 WIB.

## What was built
Complete original maze game, static files, no network: 12 flooded wings
(15×11 → 29×19), 3 warden kinds (Patroller/Hunter/Sentinel), brass key +
locked sluice gate, 3 loose chart pages per wing, rising tide that floods
low cells, ink-map minimap that fills as you walk, compass objective,
timer/par/steps/score/pages/hearts HUD, Story + Time Trial + Endless modes,
Calm/Standard/Flood tides, 36 medals, saved best times, WebAudio sound,
keyboard + click-to-walk + touch swipe/pad, pause/restart/mute/handbook.

## Tests (all passed)
- Solvability: 3 modes × 14 wings × 5 seeds — exit, key and all 3 pages
  BFS-reachable, warden posts placed, every time.
- Browser playthrough (headless Chrome, CDP): title → wing 1 walk to key →
  gate → complete screen, gold medal, score 1090, 60 steps. Next-wing,
  tide-timeout game over, retry, Time Trial (120 s tide-clock, 3 wardens)
  and Endless all verified. Console clean, no exceptions.
- Revision pass after screenshot review: KEY/GATE labels un-clipped,
  warden legend fits the panel, objective text clears the compass,
  uncharted parchment dotted, end-screen score no longer double-counts.
- Screenshots: 4 real renders, 1280×720 JPEG, 124–147 KiB each (< 256 KiB).
- Dossier: `node main.ts` run twice, outputs byte-identical.

## Submit notes for the main session
- Title: INKBOUND FLOOD: chart a drowning labyrinth before the tide takes the map - 12 flooded wings, 3 warden kinds on patrol, brass keys and sluice gates, an ink map that fills as you walk, timed and counted runs, 3 modes, 36 medals
- README badges assume GitHub repo Rahmanhaq/inkbound-flood; create it
  (after bounty open ✓), push, set About website to the bounty page +
  topic makefun, or update the badge URLs if the repo name differs.
- .makefun/owner.json already holds the keypair-2 wallet address.
- No freshness anchor: worker must not touch keypair-2, so this is a
  repo_url entry (thinking_fresh only gates source bundles).
