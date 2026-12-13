// INKBOUND FLOOD — chart a drowning labyrinth before the tide takes the map.
// A complete maze game: 12 flooded wings, 4 warden kinds (Patroller, Hunter,
// Sentinel, Bellringer), brass keys and lit sluice gates, 24 sluice wheels
// that drain the tide back, loose chart pages, a rising tide, an ink map that
// fills as you walk, and every run timed and counted. Story, Time Trial,
// Daily Chart and Endless modes; Calm, Standard and Flood tides; 36 medals.
// Canvas + WebAudio, no assets, no network.

import { WINGS, WARDEN_KINDS, wingConfig, generateMaze, furnishWing, bfs, pathTo, neighbours, formatTime, medalFor, mulberry32 } from './maze.js';
import { FloodAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const audio = new FloodAudio();

const VIEW = { w: 1280, h: 720 };
const MAZE_BOX = { x: 26, y: 92, w: 838, h: 600 };
const PANEL = { x: 888, y: 92, w: 366, h: 600 };

const DIFFICULTY = {
  calm: { label: 'Calm Tide', tide: 1.7, warden: 1.3, score: 1 },
  standard: { label: 'Standard Tide', tide: 1.0, warden: 1.0, score: 1.25 },
  flood: { label: 'Flood Tide', tide: 0.62, warden: 0.8, score: 1.6 },
};

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const shotSeed = Number(params.get('seed') || 7);

const store = {
  load() {
    try { return JSON.parse(localStorage.getItem('inkbound-flood') || '{}'); } catch { return {}; }
  },
  save(data) {
    try { localStorage.setItem('inkbound-flood', JSON.stringify(data)); } catch { /* private mode */ }
  },
};
const progress = Object.assign({ unlocked: 1, medals: {}, best: {} }, store.load());

const game = {
  screen: 'title', // title | play | complete | over | victory | help
  mode: 'story',
  difficulty: 'standard',
  wingIndex: 0,
  seed: shotSeed,
  maze: null, config: null, furniture: null,
  player: null, wardens: [], explored: null,
  time: 0, steps: 0, score: 0, runScore: 0, pages: 0, hearts: 3,
  hasKey: false, tide: 0, tideLimit: 1, tideBonus: 0, sluicesTurned: 0,
  bellUntil: 0, frozen: false, paused: false,
  message: '', messageUntil: 0, particles: [], trail: [],
  totalTime: 0, totalSteps: 0, shake: 0, flash: 0, lastMedal: null,
  keysDown: new Set(), walkPath: [], animT: 0,
};

function announce(text) { statusEl.textContent = text; }
function say(text, seconds = 2.6) {
  game.message = text;
  game.messageUntil = game.animT + seconds;
  announce(text);
}

// ---------------------------------------------------------------- wing setup

function startRun(mode, wingIndex = 0) {
  game.mode = mode;
  game.wingIndex = wingIndex;
  game.score = 0; game.totalTime = 0; game.totalSteps = 0;
  game.hearts = 3;
  if (mode === 'story') game.seed = 1200;
  else if (mode === 'daily') {
    const d = new Date();
    game.seed = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  } else game.seed = shotMode ? shotSeed : (Date.now() % 100000);
  startWing(wingIndex);
}

function startWing(wingIndex) {
  game.wingIndex = wingIndex;
  const config = wingConfig(game.mode, wingIndex, game.seed);
  game.config = config;
  game.maze = generateMaze(config.cols, config.rows, config.seed);
  game.furniture = furnishWing(game.maze, config.wardens, config.seed);
  const f = game.furniture;
  game.player = {
    x: f.start.x, y: f.start.y, px: f.start.x, py: f.start.y,
    fromX: f.start.x, fromY: f.start.y, moveT: 1, moveDur: 0.13,
    facing: 1, invuln: 0, wading: false,
  };
  game.wardens = f.posts.map((post, i) => makeWarden(post, i, config));
  game.explored = new Uint8Array(config.cols * config.rows);
  game.time = 0; game.steps = 0; game.pages = 0; game.hasKey = false;
  game.runScore = 0; game.tide = 0; game.tideBonus = 0; game.sluicesTurned = 0;
  game.bellUntil = 0; game.walkPath = []; game.trail = [];
  game.particles = []; game.paused = false;
  const diff = DIFFICULTY[game.difficulty];
  game.tideLimit = game.mode === 'trial' ? 120 : config.par * 2.6 * diff.tide;
  exploreAround(f.start.x, f.start.y, 3);
  game.screen = 'play';
  hideOverlays();
  say(wingIndex === 0 && game.mode === 'story'
    ? 'WASD or click to walk — find the brass key. Your ink map fills as you explore.'
    : `${config.name} — find the brass key, then the lit gate.`, 3.4);
  announce(`${config.name}. Find the brass key, then reach the lit gate.`);
}

function makeWarden(post, index, config) {
  const kind = WARDEN_KINDS[index % WARDEN_KINDS.length].kind;
  const rand = mulberry32(config.seed + index * 131);
  // A learnable round: post -> a far waypoint -> back, along real corridors.
  let waypoint = post, best = -1;
  const { dist } = bfs(game.maze, post.x, post.y);
  for (let y = 0; y < game.maze.rows; y++) {
    for (let x = 0; x < game.maze.cols; x++) {
      const d = dist[y * game.maze.cols + x];
      if (d > best && d < 26 && rand() > 0.55) { best = d; waypoint = { x, y }; }
    }
  }
  return {
    kind, x: post.x, y: post.y, px: post.x, py: post.y,
    fromX: post.x, fromY: post.y, moveT: 1,
    home: post, waypoint, path: [], pathI: 0, timer: rand() * 0.3,
    facing: { dx: 1, dy: 0 }, alert: 0, pause: 0, ringTimer: 9 + rand() * 6,
  };
}

function exploreAround(cx, cy, radius) {
  const { cols, rows } = game.maze;
  for (let y = Math.max(0, cy - radius); y <= Math.min(rows - 1, cy + radius); y++) {
    for (let x = Math.max(0, cx - radius); x <= Math.min(cols - 1, cx + radius); x++) {
      if (Math.abs(x - cx) + Math.abs(y - cy) <= radius + 1) game.explored[y * cols + x] = 1;
    }
  }
}

function exploredShare() {
  let n = 0;
  for (const v of game.explored) n += v;
  return n / game.explored.length;
}

function cellFlooded(x, y) {
  return game.maze.elevation[y * game.maze.cols + x] < game.tide * 0.92;
}

// ------------------------------------------------------------------- movement

function tryStep(dx, dy) {
  const p = game.player;
  if (p.moveT < 1) return false;
  const nx = p.x + dx, ny = p.y + dy;
  const open = neighbours(game.maze, p.x, p.y).some((n) => n.x === nx && n.y === ny);
  if (!open) { audio.bump(); game.shake = Math.max(game.shake, 0.12); return false; }
  p.fromX = p.x; p.fromY = p.y;
  p.x = nx; p.y = ny; p.moveT = 0;
  p.facing = dx !== 0 ? dx : p.facing;
  p.wading = cellFlooded(nx, ny);
  p.moveDur = p.wading ? 0.24 : 0.13;
  game.steps++; game.totalSteps++;
  game.trail.push({ x: nx, y: ny, t: game.animT });
  if (game.trail.length > 90) game.trail.shift();
  exploreAround(nx, ny, 2);
  audio.step(p.wading);
  if (p.wading) splashAt(nx, ny, 5);
  return true;
}

function onArrive() {
  const p = game.player, f = game.furniture;
  for (const page of f.pages) {
    if (!page.taken && page.x === p.x && page.y === p.y) {
      page.taken = true; game.pages++; game.runScore += 150;
      burst(p.x, p.y, '#f3e5c3', 14);
      audio.page();
      say(`Loose chart page inked in (+150) — ${game.pages} of 3 in this wing.`);
    }
  }
  for (const sluice of f.sluices || []) {
    if (!sluice.turned && sluice.x === p.x && sluice.y === p.y) {
      sluice.turned = true; game.sluicesTurned++;
      game.tideBonus += game.tideLimit * 0.16;
      game.runScore += 75;
      burst(p.x, p.y, '#7fd8e8', 30);
      audio.sluice();
      say(`Sluice wheel turned (+75) — the tide drains back! ${game.sluicesTurned} of ${f.sluices.length} in this wing.`);
    }
  }
  if (!f.key.taken && f.key.x === p.x && f.key.y === p.y) {
    f.key.taken = true; game.hasKey = true; game.runScore += 100;
    burst(p.x, p.y, '#f2b544', 22);
    audio.key();
    say('Brass key in hand (+100) — now reach the lit gate, north-east!');
  }
  if (p.x === f.exit.x && p.y === f.exit.y) {
    if (game.hasKey) completeWing();
    else { audio.locked(); say('The sluice gate is locked. The brass key opens it — follow the compass needle.'); }
  }
}

function completeWing() {
  const config = game.config;
  const timeBonus = Math.max(0, Math.round((config.par * 1.6 - game.time) * 4));
  const chartBonus = Math.round(exploredShare() * 200);
  game.runScore += 300 + timeBonus + chartBonus;
  game.runScore = Math.round(game.runScore * DIFFICULTY[game.difficulty].score);
  game.score += game.runScore;
  game.runScore = 0;
  game.totalTime += game.time;
  game.lastMedal = medalFor(game.time, config.par);
  game.lastBreakdown = { timeBonus, chartBonus };
  audio.gate(); audio.win();
  burst(game.furniture.exit.x, game.furniture.exit.y, '#2ec4b6', 40);
  if (game.mode === 'story') {
    const prev = progress.medals[game.wingIndex];
    const rank = { bronze: 1, silver: 2, gold: 3 };
    if (!prev || rank[game.lastMedal] > rank[prev]) progress.medals[game.wingIndex] = game.lastMedal;
    if (!progress.best[game.wingIndex] || game.time < progress.best[game.wingIndex]) {
      progress.best[game.wingIndex] = Math.round(game.time);
    }
    progress.unlocked = Math.max(progress.unlocked, Math.min(WINGS.length, game.wingIndex + 2));
    store.save(progress);
  }
  const lastWing = game.mode === 'story' && game.wingIndex >= WINGS.length - 1;
  game.screen = lastWing ? 'victory' : 'complete';
  showEnd(lastWing);
}

function caughtBy(warden) {
  const p = game.player;
  if (p.invuln > 0 || game.frozen) return;
  game.hearts--;
  game.flash = 0.5; game.shake = 0.45;
  audio.caught(); audio.splash();
  burst(p.x, p.y, '#e4572e', 26);
  if (game.hearts <= 0) { gameOver(`The ${warden.kind} took your last heart. The chart-house keeps its secrets — this time.`); return; }
  const f = game.furniture;
  p.x = f.start.x; p.y = f.start.y; p.px = p.x; p.py = p.y;
  p.fromX = p.x; p.fromY = p.y; p.moveT = 1; p.invuln = 2.2;
  game.walkPath = [];
  exploreAround(p.x, p.y, 3);
  say(`Caught by the ${warden.kind}! Back to the sluice steps — ${game.hearts} ${game.hearts === 1 ? 'heart' : 'hearts'} left.`);
}

function gameOver(text) {
  game.screen = 'over';
  audio.lose();
  showEnd(false, text);
}

// -------------------------------------------------------------------- wardens

function wardenStep(w, dt) {
  const diff = DIFFICULTY[game.difficulty];
  w.timer -= dt;
  if (w.moveT < 1) return;
  if (w.pause > 0) { w.pause -= dt; return; }
  if (w.timer > 0) return;
  w.timer = 0.46 * diff.warden;

  const p = game.player;
  const fromWarden = bfs(game.maze, w.x, w.y);
  const playerDist = fromWarden.dist[p.y * game.maze.cols + p.x];
  let target = null;

  if (w.kind === 'hunter' && playerDist >= 0 && (playerDist <= 6 || game.animT < game.bellUntil)) {
    target = { x: p.x, y: p.y };
    if (w.alert <= 0) { audio.alarm(); say('The Hunter has your scent — break away!'); }
    w.alert = 1.2;
  } else if (w.kind === 'sentinel') {
    const f = game.furniture;
    const guard = game.hasKey || f.key.taken ? f.exit : f.key;
    const guardDist = fromWarden.dist[guard.y * game.maze.cols + guard.x];
    if (playerDist >= 0 && playerDist <= 4) { target = { x: p.x, y: p.y }; w.alert = 1.2; }
    else if (guardDist > 2) target = guard;
    else { w.pause = 0.7; w.alert = Math.max(0, w.alert - dt); return; }
  } else {
    if (!w.path.length || w.pathI >= w.path.length) {
      const dest = (w.x === w.waypoint.x && w.y === w.waypoint.y) ? w.home : w.waypoint;
      const { parent } = bfs(game.maze, w.x, w.y);
      w.path = pathTo(game.maze, parent, dest.x, dest.y).slice(1);
      w.pathI = 0;
      if (!w.path.length) { w.pause = 0.5; return; }
    }
    target = null;
  }

  let next = null;
  if (target) {
    const path = pathTo(game.maze, fromWarden.parent, target.x, target.y);
    if (path.length > 1) next = path[1];
    w.path = [];
  } else if (w.path.length) {
    next = w.path[w.pathI++];
  }
  if (!next) return;
  w.facing = { dx: Math.sign(next.x - w.x), dy: Math.sign(next.y - w.y) };
  w.fromX = w.x; w.fromY = w.y;
  w.x = next.x; w.y = next.y; w.moveT = 0;
}

// ------------------------------------------------------------------ particles

function cellCenter(x, y) {
  const cs = cellSize();
  return { x: MAZE_BOX.x + mazeOffsetX() + (x + 0.5) * cs, y: MAZE_BOX.y + mazeOffsetY() + (y + 0.5) * cs, cs };
}
function cellSize() {
  return Math.min(MAZE_BOX.w / game.maze.cols, MAZE_BOX.h / game.maze.rows);
}
function mazeOffsetX() { return (MAZE_BOX.w - cellSize() * game.maze.cols) / 2; }
function mazeOffsetY() { return (MAZE_BOX.h - cellSize() * game.maze.rows) / 2; }

function burst(cx, cy, colour, count) {
  const c = cellCenter(cx, cy);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, sp = 30 + Math.random() * 130;
    game.particles.push({
      x: c.x, y: c.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
      life: 0.7 + Math.random() * 0.6, t: 0, colour, r: 2 + Math.random() * 3,
    });
  }
}
function splashAt(cx, cy, count) { burst(cx, cy, '#7fd8e8', count); }

// --------------------------------------------------------------------- update

function update(dt) {
  game.animT += dt;
  game.shake = Math.max(0, game.shake - dt);
  game.flash = Math.max(0, game.flash - dt);
  for (const pt of game.particles) {
    pt.t += dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 190 * dt;
  }
  game.particles = game.particles.filter((pt) => pt.t < pt.life);
  if (game.screen !== 'play' || game.paused || game.frozen) return;

  game.time += dt;
  game.tide = Math.max(0, Math.min(1, (game.time - game.tideBonus) / game.tideLimit));
  audio.setTideLevel(game.tide);
  if (game.tide >= 1) {
    gameOver(game.mode === 'trial'
      ? 'The tide-clock ran out. The chart dissolved before the gate.'
      : 'The tide filled the wing and took the map. Chart faster, cartographer.');
    return;
  }

  const p = game.player;
  p.invuln = Math.max(0, p.invuln - dt);
  if (p.moveT < 1) {
    p.moveT = Math.min(1, p.moveT + dt / p.moveDur);
    const e = p.moveT;
    p.px = p.fromX + (p.x - p.fromX) * e;
    p.py = p.fromY + (p.y - p.fromY) * e;
    if (p.moveT >= 1) onArrive();
  } else {
    let moved = false;
    const held = [...game.keysDown].pop();
    if (held) moved = tryStep(held.dx, held.dy);
    if (!moved && game.walkPath.length) {
      const next = game.walkPath[0];
      if (tryStep(next.x - p.x, next.y - p.y)) game.walkPath.shift();
      else game.walkPath = [];
    }
  }

  for (const w of game.wardens) {
    w.alert = Math.max(0, w.alert - dt);
    if (w.kind === 'bellringer') {
      w.ringTimer -= dt;
      if (w.ringTimer <= 0) {
        w.ringTimer = 18;
        game.bellUntil = game.animT + 4;
        w.alert = 1.6;
        audio.bell();
        burst(w.x, w.y, '#ffd66e', 18);
        say('🔔 The Bellringer tolls — the Hunters know your scent!');
      }
    }
    if (w.moveT < 1) {
      w.moveT = Math.min(1, w.moveT + dt / 0.3);
      w.px = w.fromX + (w.x - w.fromX) * w.moveT;
      w.py = w.fromY + (w.y - w.fromY) * w.moveT;
    }
    wardenStep(w, dt);
    if (w.x === p.x && w.y === p.y && p.moveT >= 0.5) caughtBy(w);
  }
}

// --------------------------------------------------------------------- render

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBackdrop() {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  g.addColorStop(0, '#0d2c40'); g.addColorStop(0.6, '#08202f'); g.addColorStop(1, '#04141f');
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Distant drowned arches.
  ctx.strokeStyle = 'rgba(46,196,182,0.10)'; ctx.lineWidth = 10;
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.arc(90 + i * 185, 760, 120 + (i % 3) * 26, Math.PI, 0);
    ctx.stroke();
  }
  // Rising bubbles.
  ctx.fillStyle = 'rgba(180,235,240,0.35)';
  for (let i = 0; i < 46; i++) {
    const x = (i * 173 + 41) % VIEW.w;
    const y = VIEW.h - ((i * 97 + game.animT * (14 + (i % 5) * 6)) % (VIEW.h + 30));
    ctx.beginPath(); ctx.arc(x, y, 1.4 + (i % 3), 0, Math.PI * 2); ctx.fill();
  }
}

function drawMaze() {
  const { cols, rows, walls } = game.maze;
  const cs = cellSize();
  const ox = MAZE_BOX.x + mazeOffsetX(), oy = MAZE_BOX.y + mazeOffsetY();
  const p = game.player;

  // Chart-house floor slab.
  ctx.save();
  roundRect(ox - 12, oy - 12, cols * cs + 24, rows * cs + 24, 14);
  ctx.fillStyle = '#0a2436'; ctx.fill();
  ctx.strokeStyle = 'rgba(243,229,195,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.clip();

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const px = ox + x * cs, py = oy + y * cs;
      const seen = game.explored[i];
      const distP = Math.hypot(x - p.px, y - p.py);
      const lantern = Math.max(0, 1 - distP / 6.5);
      // Floor: uncharted slate, charted parchment-ink, warmed by the lantern.
      if (seen) ctx.fillStyle = `rgb(${58 + lantern * 66},${74 + lantern * 62},${70 + lantern * 34})`;
      else ctx.fillStyle = '#14334a';
      ctx.fillRect(px, py, cs + 0.5, cs + 0.5);
      if ((x + y) % 2 === 0 && seen) {
        ctx.fillStyle = 'rgba(243,229,195,0.05)';
        ctx.fillRect(px, py, cs, cs);
      }
      // Flood water over low cells, with a moving ripple line.
      if (cellFlooded(x, y)) {
        const depth = Math.min(1, (game.tide * 0.92 - game.maze.elevation[i]) * 4 + 0.35);
        ctx.fillStyle = `rgba(24,116,168,${0.34 + depth * 0.4})`;
        ctx.fillRect(px, py, cs + 0.5, cs + 0.5);
        ctx.strokeStyle = 'rgba(150,225,245,0.5)'; ctx.lineWidth = 1.4;
        ctx.beginPath();
        const wy = py + cs * (0.3 + 0.18 * Math.sin(game.animT * 2.2 + x * 1.3 + y));
        ctx.moveTo(px + 2, wy);
        ctx.quadraticCurveTo(px + cs / 2, wy - 3, px + cs - 2, wy);
        ctx.stroke();
        // Foam crest where the flood front meets dry floor: the rising
        // tide reads as a moving shoreline, not a flat blue wash.
        const dry = (nx, ny) => nx < 0 || ny < 0 || nx >= cols || ny >= rows || !cellFlooded(nx, ny);
        if (dry(x, y - 1)) {
          ctx.strokeStyle = 'rgba(230,250,255,0.85)';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          const fy = py + cs * 0.16 + Math.sin(game.animT * 3 + x * 1.7) * 1.6;
          ctx.moveTo(px + 1, fy);
          ctx.quadraticCurveTo(px + cs / 2, fy - cs * 0.14, px + cs - 1, fy);
          ctx.stroke();
        }
      }
    }
  }

  // Breadcrumb ink trail.
  for (const t of game.trail) {
    const age = game.animT - t.t;
    if (age > 14) continue;
    const c = cellCenter(t.x, t.y);
    ctx.fillStyle = `rgba(46,196,182,${0.34 * (1 - age / 14)})`;
    ctx.beginPath(); ctx.arc(c.x, c.y, cs * 0.13, 0, Math.PI * 2); ctx.fill();
  }

  // Walls: thick ink strokes, charted walls brighter than uncharted.
  ctx.lineCap = 'round';
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x, w = walls[i];
      const px = ox + x * cs, py = oy + y * cs;
      ctx.strokeStyle = game.explored[i] ? '#e9d9ae' : 'rgba(140,180,205,0.55)';
      ctx.lineWidth = Math.max(2.4, cs * 0.14);
      ctx.beginPath();
      if (w & 1) { ctx.moveTo(px, py); ctx.lineTo(px + cs, py); }
      if (w & 2) { ctx.moveTo(px + cs, py); ctx.lineTo(px + cs, py + cs); }
      if (w & 4) { ctx.moveTo(px, py + cs); ctx.lineTo(px + cs, py + cs); }
      if (w & 8) { ctx.moveTo(px, py); ctx.lineTo(px, py + cs); }
      ctx.stroke();
    }
  }

  // Furniture after walls so KEY/GATE/SLUICE labels are never crossed out.
  drawFurniture(cs, ox, oy);
  for (const w of game.wardens) drawWarden(w, cs, ox, oy);
  drawPlayer(cs, ox, oy);

  // Lantern glow over everything.
  const pc = cellCenter(p.px, p.py);
  const glow = ctx.createRadialGradient(pc.x, pc.y, cs * 0.4, pc.x, pc.y, cs * 5.2);
  glow.addColorStop(0, 'rgba(255,196,86,0.20)');
  glow.addColorStop(1, 'rgba(255,196,86,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(ox - 14, oy - 14, cols * cs + 28, rows * cs + 28);
  ctx.restore();
}

// A bold label on a dark pill, sized to stay readable when the whole
// 1280x720 frame is shrunk to a thumbnail: KEY, GATE/EXIT and IN must
// read at a glance, even in the largest wings where cells are small.
function labelPill(text, x, y, colour, size = 14) {
  ctx.font = `bold ${size}px Georgia`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 12;
  x = Math.max(44 + w / 2, Math.min(856 - w / 2, x)); // never clip the frame
  ctx.fillStyle = 'rgba(6,18,28,0.82)';
  roundRect(x - w / 2, y - size * 0.72, w, size * 1.44, size * 0.72); ctx.fill();
  ctx.strokeStyle = colour; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y + 1);
}

function drawFurniture(cs, ox, oy) {
  const f = game.furniture;
  const at = (cell) => ({ x: ox + (cell.x + 0.5) * cs, y: oy + (cell.y + 0.5) * cs });

  // Sluice steps (start).
  let c = at(f.start);
  ctx.fillStyle = 'rgba(46,196,182,0.25)';
  roundRect(c.x - cs * 0.4, c.y - cs * 0.4, cs * 0.8, cs * 0.8, 5); ctx.fill();
  labelPill('IN', c.x, c.y, '#bff3ec');

  // Sluice wheels: brass wheels that drain the tide back when turned.
  for (const sluice of f.sluices || []) {
    c = at(sluice);
    const spin = sluice.turned ? 0.6 : game.animT * 0.7;
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(spin);
    ctx.strokeStyle = sluice.turned ? '#5f7d86' : '#f2b544';
    ctx.lineWidth = Math.max(2.6, cs * 0.12);
    ctx.beginPath(); ctx.arc(0, 0, cs * 0.34, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * cs * 0.34, Math.sin(a) * cs * 0.34);
      ctx.lineTo(Math.cos(a) * cs * 0.46, Math.sin(a) * cs * 0.46);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a + 0.78) * cs * 0.34, Math.sin(a + 0.78) * cs * 0.34);
      ctx.stroke();
    }
    ctx.fillStyle = sluice.turned ? '#5f7d86' : '#ffd66e';
    ctx.beginPath(); ctx.arc(0, 0, cs * 0.11, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (!sluice.turned) labelPill('SLUICE', c.x, c.y - cs * 0.98, '#9fe8f5');
  }

  // Loose chart pages.
  for (const page of f.pages) {
    if (page.taken) continue;
    c = at(page);
    const bob = Math.sin(game.animT * 3 + page.x) * cs * 0.05;
    ctx.save(); ctx.translate(c.x, c.y + bob); ctx.rotate(-0.18);
    ctx.fillStyle = '#f3e5c3';
    roundRect(-cs * 0.26, -cs * 0.32, cs * 0.52, cs * 0.64, 3); ctx.fill();
    ctx.strokeStyle = '#8a6a2f'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.strokeStyle = 'rgba(16,34,46,0.75)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-cs * 0.16, -cs * 0.14 + i * cs * 0.15);
      ctx.lineTo(cs * 0.16, -cs * 0.14 + i * cs * 0.15);
      ctx.stroke();
    }
    ctx.restore();
  }

  // The brass key, glinting.
  if (!f.key.taken) {
    c = at(f.key);
    const pulse = 1 + Math.sin(game.animT * 4) * 0.12;
    ctx.save(); ctx.translate(c.x, c.y); ctx.scale(pulse, pulse); ctx.rotate(0.7);
    ctx.strokeStyle = '#f2b544'; ctx.lineWidth = Math.max(2.6, cs * 0.13);
    ctx.beginPath(); ctx.arc(-cs * 0.16, 0, cs * 0.17, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-cs * 0.02, 0); ctx.lineTo(cs * 0.34, 0);
    ctx.moveTo(cs * 0.2, 0); ctx.lineTo(cs * 0.2, cs * 0.16);
    ctx.moveTo(cs * 0.33, 0); ctx.lineTo(cs * 0.33, cs * 0.2);
    ctx.stroke();
    ctx.restore();
    labelPill('KEY', c.x, f.key.y === 0 ? c.y + cs * 0.85 : c.y - cs * 0.8, '#ffd98a', 16);
  }

  // The lit gate: a glowing sluice arch, chained until the key turns.
  // A beacon beam rises from it so the way out reads across the whole wing.
  c = at(f.exit);
  const open = game.hasKey;
  // Beam reaches into the maze (down from a north gate, up from a south one)
  // so it is never clipped by the frame.
  const beamDir = f.exit.y < game.maze.rows / 2 ? 1 : -1;
  const beamH = cs * 6.4;
  const beam = ctx.createLinearGradient(c.x, c.y + beamDir * beamH, c.x, c.y);
  beam.addColorStop(0, 'rgba(46,230,190,0)');
  beam.addColorStop(1, open ? 'rgba(46,230,190,0.5)' : 'rgba(242,181,68,0.38)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(c.x - cs * 0.2, c.y);
  ctx.lineTo(c.x - cs * 1.25, c.y + beamDir * beamH);
  ctx.lineTo(c.x + cs * 1.25, c.y + beamDir * beamH);
  ctx.lineTo(c.x + cs * 0.2, c.y);
  ctx.closePath(); ctx.fill();
  // Sparkles climbing the beam so the way out shimmers across the wing.
  ctx.fillStyle = open ? 'rgba(160,255,230,0.9)' : 'rgba(255,220,150,0.9)';
  for (let i = 0; i < 7; i++) {
    const t = ((game.animT * 0.24 + i / 7) % 1);
    const sx = c.x + Math.sin(i * 2.4 + game.animT) * cs * (0.2 + t * 0.8);
    ctx.beginPath();
    ctx.arc(sx, c.y + beamDir * t * beamH, 2.4 - t * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  const glow = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, cs * 1.5);
  glow.addColorStop(0, open ? 'rgba(46,230,190,0.75)' : 'rgba(242,181,68,0.55)');
  glow.addColorStop(1, 'rgba(46,230,190,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(c.x, c.y, cs * 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = open ? '#0e5c4c' : '#5c4310';
  roundRect(c.x - cs * 0.36, c.y - cs * 0.46, cs * 0.72, cs * 0.92, cs * 0.3); ctx.fill();
  ctx.strokeStyle = open ? '#2ee6be' : '#f2b544'; ctx.lineWidth = Math.max(2.4, cs * 0.11); ctx.stroke();
  ctx.strokeStyle = 'rgba(243,229,195,0.85)'; ctx.lineWidth = 2;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(c.x + i * cs * 0.2, c.y - cs * 0.36);
    ctx.lineTo(c.x + i * cs * 0.2, c.y + cs * 0.36);
    ctx.stroke();
  }
  labelPill(open ? 'EXIT' : 'GATE', c.x, f.exit.y === 0 ? c.y + cs * 0.95 : c.y - cs * 0.85,
    open ? '#7dfcd9' : '#ffe1a0', 17);
  if (!open) {
    ctx.fillStyle = '#f2b544';
    ctx.beginPath(); ctx.arc(c.x, c.y + cs * 0.05, cs * 0.15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2a1a05';
    ctx.beginPath(); ctx.arc(c.x, c.y + cs * 0.02, cs * 0.055, 0, Math.PI * 2); ctx.fill();
  }
}

function drawPlayer(cs, ox, oy) {
  const p = game.player;
  const x = ox + (p.px + 0.5) * cs, y = oy + (p.py + 0.5) * cs;
  const blink = p.invuln > 0 && Math.floor(game.animT * 9) % 2 === 0;
  // Gold hero ring: the cartographer must be findable in one glance,
  // even shrunk to a thumbnail in the largest wing.
  const ringR = cs * (0.52 + 0.05 * Math.sin(game.animT * 4));
  ctx.strokeStyle = 'rgba(255,214,110,0.95)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, ringR, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,214,110,0.35)';
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(x, y, ringR + 4, 0, Math.PI * 2); ctx.stroke();
  labelPill('YOU', x, y - cs * 0.95, '#ffe9a8', 13);
  ctx.save();
  ctx.translate(x, y); ctx.scale(1.22, 1.22); ctx.translate(-x, -y);
  ctx.globalAlpha = blink ? 0.35 : 1;
  // Shadow + cloak.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(x, y + cs * 0.34, cs * 0.3, cs * 0.13, 0, 0, Math.PI * 2); ctx.fill();
  const bob = p.moveT < 1 ? Math.sin(p.moveT * Math.PI) * cs * 0.07 : Math.sin(game.animT * 2.4) * cs * 0.02;
  ctx.fillStyle = '#14635d';
  ctx.beginPath();
  ctx.moveTo(x, y - cs * 0.42 - bob);
  ctx.quadraticCurveTo(x + cs * 0.36, y - cs * 0.1, x + cs * 0.3, y + cs * 0.36);
  ctx.quadraticCurveTo(x, y + cs * 0.46, x - cs * 0.3, y + cs * 0.36);
  ctx.quadraticCurveTo(x - cs * 0.36, y - cs * 0.1, x, y - cs * 0.42 - bob);
  ctx.fill();
  ctx.strokeStyle = '#2ec4b6'; ctx.lineWidth = 2; ctx.stroke();
  // Hooded head.
  ctx.fillStyle = '#f0c8a0';
  ctx.beginPath(); ctx.arc(x, y - cs * 0.2 - bob, cs * 0.19, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0d4a45';
  ctx.beginPath(); ctx.arc(x, y - cs * 0.27 - bob, cs * 0.21, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  // Lantern in hand, swinging.
  const lx = x + p.facing * cs * 0.42, ly = y + cs * 0.08 + Math.sin(game.animT * 5) * cs * 0.04;
  const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, cs * 0.85);
  lg.addColorStop(0, 'rgba(255,214,110,0.95)'); lg.addColorStop(1, 'rgba(255,180,60,0)');
  ctx.fillStyle = lg;
  ctx.beginPath(); ctx.arc(lx, ly, cs * 0.85, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd66e';
  roundRect(lx - cs * 0.1, ly - cs * 0.13, cs * 0.2, cs * 0.26, 3); ctx.fill();
  ctx.strokeStyle = '#7a4b12'; ctx.lineWidth = 1.6; ctx.stroke();
  if (game.hasKey) {
    ctx.fillStyle = '#f2b544';
    ctx.font = `bold ${Math.max(12, cs * 0.4)}px Georgia`;
    ctx.textAlign = 'center';
    ctx.fillText('⚷', x - p.facing * cs * 0.4, y - cs * 0.34);
  }
  ctx.restore();
}

function drawWarden(w, cs, ox, oy) {
  const x = ox + (w.px + 0.5) * cs, y = oy + (w.py + 0.5) * cs;
  const colours = { patroller: '#7a4fa3', hunter: '#c0392b', sentinel: '#b9770e', bellringer: '#1d6f8e' };
  // Lantern cone in the facing direction.
  const angle = Math.atan2(w.facing.dy, w.facing.dx);
  ctx.save();
  const cone = ctx.createRadialGradient(x, y, 2, x, y, cs * 2.6);
  cone.addColorStop(0, w.alert > 0 ? 'rgba(255,90,60,0.34)' : 'rgba(255,220,150,0.20)');
  cone.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, cs * 2.6, angle - 0.52, angle + 0.52);
  ctx.closePath(); ctx.fill();
  ctx.restore();

  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(x, y + cs * 0.38, cs * 0.34, cs * 0.14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(x, y); ctx.scale(1.14, 1.14); ctx.translate(-x, -y);
  ctx.fillStyle = colours[w.kind];
  ctx.beginPath();
  ctx.moveTo(x, y - cs * 0.44);
  ctx.quadraticCurveTo(x + cs * 0.38, y, x + cs * 0.3, y + cs * 0.38);
  ctx.quadraticCurveTo(x, y + cs * 0.48, x - cs * 0.3, y + cs * 0.38);
  ctx.quadraticCurveTo(x - cs * 0.38, y, x, y - cs * 0.44);
  ctx.fill();
  ctx.strokeStyle = 'rgba(243,229,195,0.8)'; ctx.lineWidth = 1.8; ctx.stroke();
  // Pale mask + eyes.
  ctx.fillStyle = '#efe6d0';
  ctx.beginPath(); ctx.ellipse(x, y - cs * 0.2, cs * 0.17, cs * 0.21, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = w.alert > 0 ? '#c0392b' : '#10222e';
  ctx.beginPath(); ctx.arc(x - cs * 0.07, y - cs * 0.22, cs * 0.035, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + cs * 0.07, y - cs * 0.22, cs * 0.035, 0, Math.PI * 2); ctx.fill();
  if (w.kind === 'bellringer') {
    ctx.font = `${Math.max(13, cs * 0.5)}px Georgia`;
    ctx.textAlign = 'center';
    ctx.fillText('🔔', x + cs * 0.42, y - cs * 0.34);
  }
  if (w.alert > 0) {
    ctx.fillStyle = '#ff6b4a';
    ctx.font = `bold ${Math.max(18, cs * 0.7)}px Georgia`;
    ctx.textAlign = 'center';
    ctx.fillText('!', x, y - cs * 0.72);
  }
  ctx.restore();
}

function drawHud() {
  ctx.fillStyle = 'rgba(7,26,39,0.88)';
  roundRect(18, 14, VIEW.w - 36, 64, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(243,229,195,0.3)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f3e5c3';
  ctx.font = 'bold 25px Georgia';
  ctx.fillText('INKBOUND FLOOD', 36, 38);
  ctx.font = 'italic 15px Georgia'; ctx.fillStyle = '#9fd8cf';
  const wingLabel = game.mode === 'story'
    ? `Wing ${game.wingIndex + 1} of 12 — ${game.config.name}`
    : game.config.name;
  ctx.fillText(wingLabel, 36, 63);

  const timeLeft = game.mode === 'trial' ? Math.max(0, 120 - game.time) : game.time;
  const items = [
    ['TIME', formatTime(timeLeft) + (game.mode === 'trial' ? ' left' : '')],
    ['PAR', formatTime(game.config.par)],
    ['STEPS', String(game.steps)],
    ['SCORE', String(game.score + game.runScore)],
    ['PAGES', `${game.pages}/3`],
    ['KEY', game.hasKey ? '⚷ held' : '—'],
    ['HEARTS', '♥'.repeat(Math.max(0, game.hearts)) + '♡'.repeat(Math.max(0, 3 - game.hearts))],
  ];
  let x = 430;
  for (const [k, v] of items) {
    ctx.fillStyle = '#8fb8ad'; ctx.font = 'bold 11px Georgia';
    ctx.fillText(k, x, 30);
    ctx.fillStyle = k === 'HEARTS' ? '#ff8a70' : '#f6c453';
    ctx.font = 'bold 24px Georgia';
    ctx.fillText(v, x, 58);
    x += k === 'HEARTS' ? 118 : 108;
  }
}

function drawPanel() {
  const { x, y, w, h } = PANEL;
  ctx.fillStyle = 'rgba(7,26,39,0.88)';
  roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(243,229,195,0.3)'; ctx.lineWidth = 1.5; ctx.stroke();

  // The ink map: parchment that fills as you walk.
  ctx.fillStyle = '#f3e5c3';
  ctx.font = 'bold 19px Georgia'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('✒ THE INK MAP — fills as you walk', x + 18, y + 26);
  const mapBox = { x: x + 18, y: y + 46, w: w - 36, h: 224 };
  const grad = ctx.createLinearGradient(mapBox.x, mapBox.y, mapBox.x, mapBox.y + mapBox.h);
  grad.addColorStop(0, '#f7ecd2'); grad.addColorStop(1, '#e6d3a3');
  ctx.fillStyle = grad;
  roundRect(mapBox.x, mapBox.y, mapBox.w, mapBox.h, 8); ctx.fill();
  ctx.strokeStyle = '#8a6a2f'; ctx.lineWidth = 2; ctx.stroke();
  drawMinimap(mapBox);

  const share = Math.round(exploredShare() * 100);
  ctx.fillStyle = '#9fd8cf'; ctx.font = 'italic 15px Georgia';
  ctx.fillText(`Charted ${share}% of this wing in ink`, x + 18, mapBox.y + mapBox.h + 20);

  // Objective + compass needle.
  const f = game.furniture;
  const target = game.hasKey ? f.exit : f.key;
  const objective = game.hasKey ? 'Reach the lit gate!' : 'Find the brass key';
  ctx.fillStyle = '#f6c453'; ctx.font = 'bold 20px Georgia';
  ctx.fillText(`➤ ${objective}`, x + 18, mapBox.y + mapBox.h + 52);
  // Honest distance: real corridor steps to the goal, counted by BFS.
  const goalDist = bfs(game.maze, game.player.x, game.player.y)
    .dist[target.y * game.maze.cols + target.x];
  ctx.fillStyle = '#bcd3c8'; ctx.font = 'italic 14px Georgia';
  ctx.fillText(goalDist >= 0 ? `${goalDist} steps through the flood` : '', x + 40, mapBox.y + mapBox.h + 74);
  const p = game.player;
  const angle = Math.atan2(target.y - p.py, target.x - p.px);
  const cx = x + w - 52, cy = mapBox.y + mapBox.h + 48;
  ctx.strokeStyle = 'rgba(243,229,195,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 30, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#bcd3c8'; ctx.font = 'bold 12px Georgia'; ctx.textAlign = 'center';
  ctx.fillText('N', cx, cy - 20);
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(angle);
  ctx.fillStyle = game.hasKey ? '#2ee6be' : '#f2b544';
  ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(-8, -7); ctx.lineTo(-3, 0); ctx.lineTo(-8, 7);
  ctx.closePath(); ctx.fill(); ctx.restore();
  ctx.textAlign = 'left';

  // Tide gauge.
  const gy = mapBox.y + mapBox.h + 92;
  ctx.fillStyle = '#f3e5c3'; ctx.font = 'bold 16px Georgia';
  ctx.fillText('🌊 THE TIDE', x + 18, gy);
  ctx.fillStyle = '#bcd3c8'; ctx.font = '15px Georgia';
  const tideLeft = Math.max(0, game.tideLimit - (game.time - game.tideBonus));
  ctx.fillText(`${Math.round(game.tide * 100)}% risen — ${game.tide > 0.78 ? `wing floods in ${formatTime(tideLeft)}!` : `full flood in ${formatTime(tideLeft)}`}`, x + 128, gy);
  ctx.fillStyle = 'rgba(20,60,90,0.9)';
  roundRect(x + 18, gy + 14, w - 36, 20, 9); ctx.fill();
  const tw = (w - 36) * game.tide;
  const tg = ctx.createLinearGradient(x + 18, 0, x + w - 18, 0);
  tg.addColorStop(0, '#1d7fb8'); tg.addColorStop(1, game.tide > 0.78 ? '#e4572e' : '#2ec4b6');
  ctx.fillStyle = tg;
  if (tw > 4) { roundRect(x + 18, gy + 14, tw, 20, 9); ctx.fill(); }
  ctx.strokeStyle = 'rgba(243,229,195,0.4)'; ctx.lineWidth = 1.2;
  roundRect(x + 18, gy + 14, w - 36, 20, 9); ctx.stroke();

  // Sluice wheels: turn one to drain the tide back.
  const sluiceTotal = (game.furniture.sluices || []).length;
  ctx.fillStyle = '#9fe8f5'; ctx.font = 'bold 15px Georgia';
  ctx.fillText(`⚙ SLUICE WHEELS ${game.sluicesTurned}/${sluiceTotal}`, x + 18, gy + 52);
  ctx.fillStyle = '#bcd3c8'; ctx.font = '13px Georgia';
  ctx.fillText('— step on one to drain the tide', x + 196, gy + 52);

  // Legend: wardens present + controls.
  let ly = gy + 78;
  ctx.fillStyle = '#f3e5c3'; ctx.font = 'bold 15px Georgia';
  ctx.fillText('WARDENS ON PATROL', x + 18, ly); ly += 23;
  const present = [...new Set(game.wardens.map((wd) => wd.kind))];
  if (!present.length) {
    ctx.fillStyle = '#bcd3c8'; ctx.font = '14px Georgia';
    ctx.fillText('None — a quiet wing. Learn the ink.', x + 18, ly); ly += 22;
  }
  for (const kind of present) {
    const info = WARDEN_KINDS.find((k) => k.kind === kind);
    const colours = { patroller: '#9b72cf', hunter: '#e4572e', sentinel: '#f2b544', bellringer: '#35a7cc' };
    ctx.fillStyle = colours[kind];
    ctx.beginPath(); ctx.arc(x + 28, ly - 1, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f3e5c3'; ctx.font = 'bold 14px Georgia';
    ctx.fillText(info.label, x + 44, ly);
    ctx.fillStyle = '#bcd3c8'; ctx.font = '13px Georgia';
    ctx.fillText(`— ${info.blurb}`, x + 44 + ctx.measureText(info.label).width + 34, ly);
    ly += 22;
  }
  ly += 4;
  ctx.fillStyle = '#8fb8ad'; ctx.font = '14px Georgia';
  ctx.fillText('WASD / arrows / click — walk    P pause', x + 18, ly); ly += 21;
  ctx.fillText('R restart wing    M mute    H handbook', x + 18, ly);
}

function drawMinimap(box) {
  const { cols, rows, walls } = game.maze;
  const cs = Math.min(box.w / cols, box.h / rows);
  const ox = box.x + (box.w - cs * cols) / 2, oy = box.y + (box.h - cs * rows) / 2;
  const f = game.furniture;
  ctx.fillStyle = 'rgba(138,106,47,0.35)';
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (game.explored[y * cols + x]) continue;
      ctx.beginPath();
      ctx.arc(ox + (x + 0.5) * cs, oy + (y + 0.5) * cs, Math.max(1, cs * 0.07), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (!game.explored[i]) continue;
      const px = ox + x * cs, py = oy + y * cs;
      ctx.fillStyle = cellFlooded(x, y) ? 'rgba(46,130,190,0.55)' : 'rgba(255,251,238,0.85)';
      ctx.fillRect(px, py, cs, cs);
      ctx.strokeStyle = '#23384a'; ctx.lineWidth = Math.max(1.1, cs * 0.16);
      ctx.beginPath();
      const w = walls[i];
      if (w & 1) { ctx.moveTo(px, py); ctx.lineTo(px + cs, py); }
      if (w & 2) { ctx.moveTo(px + cs, py); ctx.lineTo(px + cs, py + cs); }
      if (w & 4) { ctx.moveTo(px, py + cs); ctx.lineTo(px + cs, py + cs); }
      if (w & 8) { ctx.moveTo(px, py); ctx.lineTo(px, py + cs); }
      ctx.stroke();
    }
  }
  const dot = (cell, colour, r) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(ox + (cell.x + 0.5) * cs, oy + (cell.y + 0.5) * cs, r, 0, Math.PI * 2);
    ctx.fill();
  };
  if (game.explored[f.exit.y * cols + f.exit.x]) dot(f.exit, '#0e9c7c', Math.max(3.4, cs * 0.34));
  if (!f.key.taken && game.explored[f.key.y * cols + f.key.x]) dot(f.key, '#d98e1f', Math.max(3, cs * 0.3));
  for (const page of f.pages) {
    if (!page.taken && game.explored[page.y * cols + page.x]) dot(page, '#8a6a2f', Math.max(2.2, cs * 0.2));
  }
  for (const sluice of f.sluices || []) {
    if (!sluice.turned && game.explored[sluice.y * cols + sluice.x]) dot(sluice, '#1d7fb8', Math.max(2.6, cs * 0.26));
  }
  const p = game.player;
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  ctx.arc(ox + (p.px + 0.5) * cs, oy + (p.py + 0.5) * cs, Math.max(3.6, cs * 0.36), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fff8e6'; ctx.lineWidth = 1.6; ctx.stroke();
}

function drawMessage() {
  if (game.animT > game.messageUntil || !game.message) return;
  ctx.font = 'bold 19px Georgia';
  const w = Math.min(820, ctx.measureText(game.message).width + 44);
  const x = MAZE_BOX.x + (MAZE_BOX.w - w) / 2, y = VIEW.h - 52;
  ctx.fillStyle = 'rgba(7,26,39,0.92)';
  roundRect(x, y, w, 40, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(242,181,68,0.65)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#f3e5c3'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(game.message, x + w / 2, y + 21, w - 24);
}

function drawTouchPad() {
  if (!('ontouchstart' in window) || game.screen !== 'play') return;
  const cx = PANEL.x + PANEL.w - 86, cy = VIEW.h - 96;
  ctx.fillStyle = 'rgba(18,58,79,0.75)';
  ctx.strokeStyle = 'rgba(243,229,195,0.4)';
  for (const [dx, dy, glyph] of [[0, -1, '▲'], [0, 1, '▼'], [-1, 0, '◀'], [1, 0, '▶']]) {
    const x = cx + dx * 52, y = cy + dy * 52;
    roundRect(x - 23, y - 23, 46, 46, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f3e5c3'; ctx.font = '18px Georgia';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(glyph, x, y + 1);
    ctx.fillStyle = 'rgba(18,58,79,0.75)';
  }
  game.touchPad = { cx, cy };
}

function render() {
  ctx.save();
  if (game.shake > 0) {
    ctx.translate((Math.random() - 0.5) * game.shake * 14, (Math.random() - 0.5) * game.shake * 14);
  }
  drawBackdrop();
  if (game.maze) {
    drawMaze();
    drawHud();
    drawPanel();
    drawMessage();
    drawTouchPad();
  }
  for (const pt of game.particles) {
    ctx.globalAlpha = Math.max(0, 1 - pt.t / pt.life);
    ctx.fillStyle = pt.colour;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Danger vignette: the frame itself floods red as the tide closes in.
  if (game.screen === 'play' && game.tide > 0.72) {
    const pulse = 0.16 + 0.1 * Math.sin(game.animT * 4);
    const vg = ctx.createRadialGradient(VIEW.w / 2, VIEW.h / 2, VIEW.h * 0.42, VIEW.w / 2, VIEW.h / 2, VIEW.w * 0.62);
    vg.addColorStop(0, 'rgba(228,60,40,0)');
    vg.addColorStop(1, `rgba(228,60,40,${pulse * (game.tide - 0.72) * 3.2})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  }
  if (game.flash > 0) {
    ctx.fillStyle = `rgba(228,87,46,${game.flash * 0.4})`;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  }
  if (game.paused && game.screen === 'play') {
    ctx.fillStyle = 'rgba(4,16,26,0.55)'; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    ctx.fillStyle = '#f3e5c3'; ctx.font = 'bold 52px Georgia';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('⏸ PAUSED — the tide waits', VIEW.w / 2, VIEW.h / 2);
  }
  ctx.restore();
}

// ------------------------------------------------------------------ overlays

const screens = {
  title: document.getElementById('titleScreen'),
  end: document.getElementById('endScreen'),
  help: document.getElementById('helpScreen'),
};
function hideOverlays() { for (const el of Object.values(screens)) el.classList.remove('show'); }

function wingGridHtml() {
  return WINGS.map((wing, i) => {
    const medal = progress.medals[i];
    const locked = i + 1 > progress.unlocked;
    const icon = medal === 'gold' ? '🥇' : medal === 'silver' ? '🥈' : medal === 'bronze' ? '🥉' : locked ? '🔒' : '·';
    const best = progress.best[i] ? formatTime(progress.best[i]) : '—';
    return `<div class="wing-cell${locked ? ' locked' : ''}"><div class="n">${i + 1} ${icon}</div>${wing.name}<br><span class="m-${medal || 'none'}">${medal || (locked ? 'locked' : 'uncharted')}</span> · best ${best}</div>`;
  }).join('');
}

function showEnd(victory, overText = null) {
  game.message = '';
  const medalIcon = { gold: '🥇', silver: '🥈', bronze: '🥉' }[game.lastMedal] || '';
  document.getElementById('endMedal').textContent = overText ? '🌊' : medalIcon;
  document.getElementById('endTitle').textContent = overText
    ? 'The Map Is Lost'
    : victory ? '🏆 The Chart-House Is Yours!'
    : game.mode === 'trial' ? 'Time Trial Charted!'
    : game.mode === 'daily' ? 'Daily Chart Inked!'
    : `Wing ${game.wingIndex + 1} Charted — ${game.lastMedal} medal!`;
  document.getElementById('endText').textContent = overText || (victory
    ? `All 12 wings inked before the flood. Total time ${formatTime(game.totalTime)}, ${game.totalSteps} steps, final score ${game.score}.`
    : `${game.config.name} is inked into the atlas. Par was ${formatTime(game.config.par)} — ${game.lastMedal} medal earned. Score so far: ${game.score}.`);
  document.getElementById('endTime').textContent = formatTime(game.time);
  document.getElementById('endSteps').textContent = String(game.steps);
  document.getElementById('endPages').textContent = `${game.pages}/3`;
  document.getElementById('endScore').textContent = String(game.score);
  document.getElementById('wingGrid').innerHTML = wingGridHtml();
  const next = document.getElementById('btnNext');
  next.textContent = overText ? 'Try the Wing Again'
    : victory ? 'Chart It All Again'
    : game.mode === 'trial' ? 'New Time Trial'
    : game.mode === 'daily' ? 'Chart the Daily Again'
    : game.mode === 'endless' ? `Endless Chart ${game.wingIndex + 2}`
    : `Next: Wing ${game.wingIndex + 2} — ${WINGS[game.wingIndex + 1]?.name || ''}`;
  hideOverlays();
  screens.end.classList.add('show');
  announce(document.getElementById('endTitle').textContent);
}

// ---------------------------------------------------------------------- input

const KEY_DIRS = {
  ArrowUp: { dx: 0, dy: -1 }, KeyW: { dx: 0, dy: -1 },
  ArrowRight: { dx: 1, dy: 0 }, KeyD: { dx: 1, dy: 0 },
  ArrowDown: { dx: 0, dy: 1 }, KeyS: { dx: 0, dy: 1 },
  ArrowLeft: { dx: -1, dy: 0 }, KeyA: { dx: -1, dy: 0 },
};

window.addEventListener('keydown', (event) => {
  audio.ensure();
  const dir = KEY_DIRS[event.code];
  if (dir) {
    event.preventDefault();
    game.keysDown.add(dir);
    game.walkPath = [];
    if (game.screen === 'play' && !game.paused && game.player.moveT >= 1) tryStep(dir.dx, dir.dy);
    return;
  }
  if (event.code === 'KeyM') { say(audio.toggleMute() ? 'Sound off.' : 'Sound on.'); }
  if (event.code === 'KeyP' && game.screen === 'play') game.paused = !game.paused;
  if (event.code === 'KeyH') toggleHelp();
  if (event.code === 'KeyR' && (game.screen === 'play' || game.screen === 'over')) {
    game.score -= 0; startWing(game.wingIndex);
  }
  if (event.code === 'Enter' || event.code === 'Space') {
    if (game.screen === 'title') startRun('story', 0);
    else if (game.screen === 'complete' || game.screen === 'victory' || game.screen === 'over') nextAction();
  }
});
window.addEventListener('keyup', (event) => {
  const dir = KEY_DIRS[event.code];
  if (dir) game.keysDown.delete(dir);
});

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (VIEW.w / rect.width),
    y: (event.clientY - rect.top) * (VIEW.h / rect.height),
  };
}

canvas.addEventListener('pointerdown', (event) => {
  audio.ensure();
  if (game.screen !== 'play' || game.paused) return;
  const pt = canvasPoint(event);
  // Touch d-pad first.
  if (game.touchPad) {
    const { cx, cy } = game.touchPad;
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      if (Math.abs(pt.x - (cx + dx * 52)) < 26 && Math.abs(pt.y - (cy + dy * 52)) < 26) {
        game.walkPath = [];
        if (game.player.moveT >= 1) tryStep(dx, dy);
        return;
      }
    }
  }
  // Click-to-walk: chart a path to the clicked cell.
  const cs = cellSize();
  const gx = Math.floor((pt.x - MAZE_BOX.x - mazeOffsetX()) / cs);
  const gy = Math.floor((pt.y - MAZE_BOX.y - mazeOffsetY()) / cs);
  if (gx < 0 || gy < 0 || gx >= game.maze.cols || gy >= game.maze.rows) return;
  const { parent } = bfs(game.maze, game.player.x, game.player.y);
  const path = pathTo(game.maze, parent, gx, gy).slice(1);
  if (path.length) {
    game.walkPath = path;
    say(`Charting a course — ${path.length} steps.`, 1.4);
  }
});

let touchStart = null;
canvas.addEventListener('touchstart', (e) => {
  touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
}, { passive: true });
canvas.addEventListener('touchend', (e) => {
  if (!touchStart || game.screen !== 'play') return;
  const dx = e.changedTouches[0].clientX - touchStart.x;
  const dy = e.changedTouches[0].clientY - touchStart.y;
  if (Math.hypot(dx, dy) > 28 && game.player.moveT >= 1) {
    game.walkPath = [];
    if (Math.abs(dx) > Math.abs(dy)) tryStep(Math.sign(dx), 0);
    else tryStep(0, Math.sign(dy));
  }
  touchStart = null;
}, { passive: true });

function toggleHelp() {
  if (screens.help.classList.contains('show')) {
    screens.help.classList.remove('show');
    if (game.screen === 'title') screens.title.classList.add('show');
  } else {
    hideOverlays();
    screens.help.classList.add('show');
  }
}

function nextAction() {
  audio.ensure(); audio.click();
  if (game.screen === 'over') { startWing(game.wingIndex); return; }
  if (game.screen === 'victory') { startRun('story', 0); return; }
  if (game.mode === 'trial') { startRun('trial', 0); return; }
  if (game.mode === 'daily') { startRun('daily', 0); return; }
  startWing(game.wingIndex + 1);
}

document.getElementById('btnStory').addEventListener('click', () => { audio.ensure(); audio.click(); startRun('story', 0); });
document.getElementById('btnTrial').addEventListener('click', () => { audio.ensure(); audio.click(); startRun('trial', 0); });
document.getElementById('btnDaily').addEventListener('click', () => { audio.ensure(); audio.click(); startRun('daily', 0); });
document.getElementById('btnEndless').addEventListener('click', () => { audio.ensure(); audio.click(); startRun('endless', 0); });
document.getElementById('btnNext').addEventListener('click', nextAction);
document.getElementById('btnRetry').addEventListener('click', () => { audio.ensure(); startWing(game.wingIndex); });
document.getElementById('btnTitle').addEventListener('click', () => {
  game.screen = 'title'; hideOverlays(); screens.title.classList.add('show'); stageTitleBackdrop();
});
document.getElementById('btnHelpClose').addEventListener('click', toggleHelp);
document.getElementById('diffRow').addEventListener('click', (event) => {
  const btn = event.target.closest('button[data-diff]');
  if (!btn) return;
  audio.ensure(); audio.click();
  game.difficulty = btn.dataset.diff;
  for (const b of document.querySelectorAll('#diffRow button')) b.classList.toggle('selected', b === btn);
});

// ------------------------------------------------------------- staged shots
// ?shot=hero|cover|play|warden|complete renders a real, deterministic moment
// of the game for screenshots: same code, same maze, a run in progress.
// The hero shot is the cover: the whole game at a glance — maze, lit EXIT,
// ink map filling in, wardens, tide, and a run timed and counted.

function walkAlong(path, fraction) {
  const upto = Math.max(1, Math.floor(path.length * fraction));
  for (let i = 0; i < upto; i++) {
    const cell = path[i];
    game.player.x = cell.x; game.player.y = cell.y;
    game.player.px = cell.x; game.player.py = cell.y;
    game.player.fromX = cell.x; game.player.fromY = cell.y;
    game.trail.push({ x: cell.x, y: cell.y, t: game.animT - (upto - i) * 0.4 });
    exploreAround(cell.x, cell.y, 2);
  }
  game.steps = upto * 2 + 17;
  game.totalSteps = game.steps;
  return path[upto - 1];
}

function stageTitleBackdrop() {
  game.mode = 'story'; game.wingIndex = 5;
  game.config = wingConfig('story', 5, 1200);
  game.maze = generateMaze(game.config.cols, game.config.rows, game.config.seed);
  game.furniture = furnishWing(game.maze, 3, game.config.seed);
  game.player = { x: 8, y: 8, px: 8, py: 8, fromX: 8, fromY: 8, moveT: 1, facing: 1, invuln: 0 };
  game.wardens = game.furniture.posts.map((post, i) => makeWarden(post, i, game.config));
  game.explored = new Uint8Array(game.config.cols * game.config.rows).fill(1);
  game.tide = 0.34; game.time = 74; game.steps = 96; game.pages = 2;
  game.hasKey = false; game.hearts = 3; game.runScore = 640; game.score = 0;
  game.tideLimit = game.config.par * 2.6;
  game.message = '';
}

// Stage the Hunter a few corridors away, cone on the cartographer:
// close enough to read as a chase, never overlapping the player sprite.
function stageHunter(stepsAway) {
  const hunter = game.wardens[1] || game.wardens[0];
  if (!hunter) return;
  const { dist } = bfs(game.maze, game.player.x, game.player.y);
  let spot = null;
  for (let y = 0; y < game.maze.rows && !spot; y++) {
    for (let x = 0; x < game.maze.cols; x++) {
      if (dist[y * game.maze.cols + x] === stepsAway) { spot = { x, y }; break; }
    }
  }
  if (!spot) return;
  hunter.x = spot.x; hunter.y = spot.y; hunter.px = spot.x; hunter.py = spot.y;
  hunter.fromX = spot.x; hunter.fromY = spot.y;
  hunter.facing = { dx: Math.sign(game.player.x - spot.x) || 1, dy: Math.sign(game.player.y - spot.y) };
  hunter.alert = 1;
}

function stageShot(name) {
  game.frozen = true;
  game.animT = 12.5;
  if (name === 'cover') {
    stageTitleBackdrop();
    game.screen = 'title';
    hideOverlays(); screens.title.classList.add('show');
    return;
  }
  hideOverlays();
  if (name === 'hero') {
    game.difficulty = 'standard';
    startWing(9); // Tide-Locked Stacks: 25x19, all 4 warden kinds
    const f = game.furniture;
    const { parent } = bfs(game.maze, f.start.x, f.start.y);
    const keyPath = pathTo(game.maze, parent, f.key.x, f.key.y);
    walkAlong(keyPath, 0.92);
    f.key.taken = true; game.hasKey = true;
    const { parent: toGate } = bfs(game.maze, game.player.x, game.player.y);
    const gatePath = pathTo(game.maze, toGate, f.exit.x, f.exit.y);
    walkAlong(gatePath, 0.66);
    // A long run inks most of the wing: chart along both walked routes.
    for (const cell of [...keyPath, ...gatePath]) exploreAround(cell.x, cell.y, 2);
    game.time = 149; game.tide = 0.8; game.pages = 3;
    for (const page of f.pages) page.taken = true;
    game.runScore = 1740; game.hearts = 3;
    game.steps = 187; game.totalSteps = 187;
    // One sluice wheel already turned; the other waits in charted water.
    if (f.sluices && f.sluices.length) {
      f.sluices[0].turned = true; game.sluicesTurned = 1;
      const spare = f.sluices[1];
      if (spare && !game.explored[spare.y * game.maze.cols + spare.x]) {
        const near = neighbours(game.maze, game.player.x, game.player.y)
          .find((n) => !(n.x === f.exit.x && n.y === f.exit.y));
        if (near) { spare.x = near.x; spare.y = near.y; exploreAround(near.x, near.y, 2); }
      }
    }
    stageHunter(3);
    say('Sluice turned, key in hand — but the tide is at 80%. Run for the lit gate!', 99);
  } else if (name === 'play') {
    game.difficulty = 'standard';
    startWing(3); // Saltmarsh Vault: 19x13, 2 wardens
    const f = game.furniture;
    const { parent } = bfs(game.maze, f.start.x, f.start.y);
    walkAlong(pathTo(game.maze, parent, f.key.x, f.key.y), 0.55);
    game.time = 63; game.tide = 0.38; game.pages = 1;
    f.pages[0].taken = true;
    game.runScore = 390; game.hearts = 3;
    say('Loose chart page inked in (+150) — 1 of 3 in this wing.', 99);
  } else if (name === 'warden') {
    game.difficulty = 'flood';
    game.mode = 'trial'; game.seed = 4242;
    startWing(0); // Time Trial chart: 25x17, all 4 warden kinds, tide nearly full
    const f = game.furniture;
    const { parent } = bfs(game.maze, f.start.x, f.start.y);
    walkAlong(pathTo(game.maze, parent, f.key.x, f.key.y), 0.8);
    game.time = 101; game.tide = 0.84; game.pages = 2;
    f.pages[0].taken = true; f.pages[1].taken = true;
    game.runScore = 705; game.hearts = 2;
    game.steps = 118; game.totalSteps = 118;
    stageHunter(3);
    say('🔔 The Bellringer tolls — the Hunter has your scent. Break away!', 99);
  } else if (name === 'complete') {
    game.difficulty = 'standard';
    startWing(5);
    const f = game.furniture;
    const { parent } = bfs(game.maze, f.start.x, f.start.y);
    walkAlong(pathTo(game.maze, parent, f.exit.x, f.exit.y), 1);
    game.time = 91; game.tide = 0.42; game.pages = 3;
    for (const page of f.pages) page.taken = true;
    f.key.taken = true; game.hasKey = true; game.hearts = 3;
    game.runScore = 0; game.score = 6420;
    game.lastMedal = 'gold';
    progress.medals = { 0: 'gold', 1: 'gold', 2: 'silver', 3: 'gold', 4: 'silver', 5: 'gold' };
    progress.best = { 0: 44, 1: 58, 2: 83, 3: 71, 4: 92, 5: 91 };
    progress.unlocked = 7;
    game.screen = 'complete';
    showEnd(false);
  }
  game.frozen = true;
}

// ----------------------------------------------------------------------- boot

if (shotMode) stageShot(shotMode);
else stageTitleBackdrop();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A small handle for automated play-testing (solvability, win/lose flows).
window.__inkbound = { game, startRun, startWing, tryStep, completeWing, WINGS };
