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

## v2 iteration (12 Dec 2026 ~19:20 WIB, local commit only — not pushed/submitted)
Judge-view fix: the v1 cover was the title overlay, so the maze, lit exit,
ink map and timed/counted HUD only peeked from behind the panel — yet the
cover is the largest image on the judge's contact sheet. v2 changes:
- New staged shot `hero` (wing 9, key held, EXIT lit, ink map 57% charted,
  3 wardens, tide rising) is now `1-cover.jpg`; the title screen moves to
  `2-title.jpg`, ink-map play to `3-ink-map.jpg`, charted/atlas stays 4th.
  shots.json updated to match. All four re-rendered 1280x720 JPEG,
  154-182 KiB (< 256 KiB).
- KEY / GATE / EXIT / IN labels are now bold 14px on dark pills
  (labelPill in game/src/main.js), readable when shrunk to thumbnail size;
  previously ~10px plain text in large wings.
- Inline SVG favicon (data URI) in game/index.html; console now clean.
Tests re-run: solvability 140/140 (3 modes x wings x 5 seeds, exit/key/pages
BFS-reachable, warden posts placed); headless playthrough title -> wing 1
key (47 steps) -> exit -> complete, gold medal, score 1068, 60 steps ->
next wing -> R restart -> pause; tide-out game over -> retry; Time Trial
and Endless start clean; zero console errors; dossier byte-identical x2.

## v3 iteration (13 Dec 2026 ~08:10 WIB, local commit only — not pushed/submitted)
Round results: round 1 rank 2,653/9,797 (56.8%), round 2 rank 6,194/10,918 —
far outside the paid 50. Judge-view diagnosis: cover readable but the player
small, shot 3 near-duplicate of the cover, depth numbers modest. v3 adds real
depth and visible drama:
- 4th warden kind, the Bellringer (wings 10-12, Time Trial, late Endless now
  field 4 wardens): tolls every 18 s, all Hunters chase for 4 s. Bell +
  sluice sounds synthesised in audio.js.
- 24 sluice wheels (2 per wing, BFS-placed mid-distance): stepping on one
  drains the tide back 16% of the limit (+75), panel counter + minimap dots.
- 4th mode, Daily Chart (date-seeded wing, same for everyone).
- Exit beacon beam, danger vignette as the tide closes in, label pills
  clamped inside the maze frame, title card scrollbar removed.
- Screenshots re-rendered: cover = wing 10 hero (all 4 warden kinds in the
  legend, sluice wheel labelled, key held, EXIT beam); shot 3 is now the
  Bellringer moment in Time Trial (tide gauge red, 00:19 left, hearts 2/3)
  instead of a near-duplicate play shot. 1280x720 JPEG, 151-201 KiB.
Tests: solvability 270/270 (4 modes x wings x 5 seeds; exit/key/pages/both
sluices BFS-reachable, warden posts placed); headless Chrome playthrough
title -> sluice turned (tide bonus) -> key -> gate -> complete + medal ->
next wing; 4 warden kinds present wing 10; forced Bellringer toll wakes
Hunters; Daily/Time Trial/Endless start clean; tide game over -> retry;
zero console errors; dossier byte-identical x2.
Proposed title (192 chars): INKBOUND FLOOD: chart a drowning labyrinth before the tide takes the map - 12 wings, 4 warden kinds, 24 sluice wheels that drain the tide, an ink map that fills as you walk, 4 modes, 36 medals

## v4 iteration (13 Dec 2026 ~13:35 WIB, local commit only — not pushed/submitted)
Round 3 with v3: rank 328/12,800 (67.1%), up from 6,194/10,918. Final
deadline 13 Dec 19:00 WIB. Judge-view diagnosis of v3: cover dense and
readable, but the cartographer small/easy to lose, EXIT beam clipped at the
frame edge, SLUICE label crossed by wall strokes, KEY label clipped in
shot 3, tide not yet threatening on the cover. v4 (visible drama, no
mechanic rework):
- Cartographer scaled up with a pulsing gold hero ring + YOU label;
  wardens scaled up; Hunter staged 3 corridors away (chase reads,
  no sprite overlap) in both gameplay shots.
- EXIT/GATE beacon beam now reaches into the maze (down from a north
  gate) with climbing sparkles; KEY/GATE/EXIT labels larger; furniture
  drawn after walls so labels are never crossed out; label pills clamp
  by their own width.
- Foam crest on the flood shoreline; panel shows honest BFS steps to
  the goal ("16 steps through the flood") and tide percent risen.
- Cover restaged at the climax: tide 80% (gauge red, vignette), pages
  3/3, key held, ink map 55% charted, Hunter alert behind, score 1740.
- Screenshots re-rendered real 1280x720 JPEG, 124-167 KiB (< 256 KiB).
Tests: solvability 140/140 (4 modes x wings x 5 seeds; exit/key/pages/
sluices BFS-reachable, warden posts placed); headless Chrome playthrough
title -> sluice turned -> key -> gate -> complete, gold medal, score
1271, 70 steps -> next wing -> tide-out game over -> retry; Trial/Daily/
Endless start clean; wing 10 fields all 4 warden kinds; zero console
errors; dossier byte-identical x2.
Proposed title (179 chars): INKBOUND FLOOD: outrun the Hunter, drain the tide, chart the drowning labyrinth - 12 wings, 4 warden kinds, 24 sluice wheels, an ink map that fills as you walk, 4 modes, 36 medals
