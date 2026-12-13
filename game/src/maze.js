// INKBOUND FLOOD — seeded maze generation, pathfinding and wing definitions.
// Everything here is deterministic: the same seed always charts the same wing,
// which is what lets the tide, the wardens and the ink map agree with each other.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DIRS = [
  { dx: 0, dy: -1, bit: 1, opp: 4, name: 'north' },
  { dx: 1, dy: 0, bit: 2, opp: 8, name: 'east' },
  { dx: 0, dy: 1, bit: 4, opp: 1, name: 'south' },
  { dx: -1, dy: 0, bit: 8, opp: 2, name: 'west' },
];

// The twelve flooded wings of the chart-house, in story order. Sizes, warden
// counts and par times all climb; the tide gets less patient as you descend.
export const WINGS = [
  { name: 'The Sluice Steps', cols: 15, rows: 11, wardens: 0, par: 55 },
  { name: 'Inkwell Gallery', cols: 17, rows: 11, wardens: 1, par: 65 },
  { name: 'The Drowned Index', cols: 17, rows: 13, wardens: 1, par: 75 },
  { name: 'Saltmarsh Vault', cols: 19, rows: 13, wardens: 2, par: 85 },
  { name: 'The Cartographers\u2019 Crypt', cols: 19, rows: 15, wardens: 2, par: 95 },
  { name: 'Bell Chamber', cols: 21, rows: 15, wardens: 2, par: 105 },
  { name: 'The Sunken Meridian', cols: 21, rows: 17, wardens: 3, par: 115 },
  { name: 'Warden\u2019s Causeway', cols: 23, rows: 17, wardens: 3, par: 125 },
  { name: 'The Flooded Athenaeum', cols: 25, rows: 17, wardens: 3, par: 135 },
  { name: 'Tide-Locked Stacks', cols: 25, rows: 19, wardens: 4, par: 150 },
  { name: 'The Last Dry Room', cols: 27, rows: 19, wardens: 4, par: 165 },
  { name: 'Heart of the Flood', cols: 29, rows: 19, wardens: 4, par: 185 },
];

export const WARDEN_KINDS = [
  { kind: 'patroller', label: 'Patroller', blurb: 'fixed round — learn it' },
  { kind: 'hunter', label: 'Hunter', blurb: 'chases when you are near' },
  { kind: 'sentinel', label: 'Sentinel', blurb: 'guards key + gate' },
  { kind: 'bellringer', label: 'Bellringer', blurb: 'tolls — wakes the Hunters' },
];

export function wingConfig(mode, wingIndex, seed) {
  if (mode === 'trial') {
    return { name: 'Time Trial — One Chart, One Tide', cols: 25, rows: 17, wardens: 4, par: 120, seed };
  }
  if (mode === 'daily') {
    return { name: 'Daily Chart — One Wing for Everyone', cols: 23, rows: 17, wardens: 3, par: 150, seed };
  }
  if (mode === 'endless') {
    const n = wingIndex;
    return {
      name: `Endless Chart ${n + 1}`,
      cols: Math.min(31, 15 + n * 2), rows: Math.min(21, 11 + n),
      wardens: Math.min(4, Math.floor(n / 2) + (n > 0 ? 1 : 0)),
      par: 60 + n * 18, seed: seed + n * 7919,
    };
  }
  const w = WINGS[Math.min(wingIndex, WINGS.length - 1)];
  return { ...w, seed: 1200 + wingIndex * 104729 };
}

// Recursive-backtracker maze with a light braid (a few walls knocked through)
// so a warden round never seals the only way home. Walls are a bitmask per
// cell: 1 north, 2 east, 4 south, 8 west.
export function generateMaze(cols, rows, seed) {
  const rand = mulberry32(seed);
  const walls = new Uint8Array(cols * rows).fill(15);
  const seen = new Uint8Array(cols * rows);
  const stack = [0];
  seen[0] = 1;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const cx = cur % cols, cy = (cur / cols) | 0;
    const options = [];
    for (const d of DIRS) {
      const nx = cx + d.dx, ny = cy + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!seen[ny * cols + nx]) options.push(d);
    }
    if (!options.length) { stack.pop(); continue; }
    const d = options[(rand() * options.length) | 0];
    const nx = cx + d.dx, ny = cy + d.dy, ni = ny * cols + nx;
    walls[cur] &= ~d.bit;
    walls[ni] &= ~d.opp;
    seen[ni] = 1;
    stack.push(ni);
  }
  // Braid: open roughly one interior wall in twelve for escape loops.
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (rand() > 0.085) continue;
      const d = DIRS[(rand() * 4) | 0];
      const nx = x + d.dx, ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      walls[y * cols + x] &= ~d.bit;
      walls[ny * cols + nx] &= ~d.opp;
    }
  }
  // Elevation drives the flood: low near the south sluices, high by the gate,
  // with seeded noise so the waterline creeps in unevenly.
  const elevation = new Float32Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      elevation[y * cols + x] = (1 - y / Math.max(1, rows - 1)) * 0.72 + rand() * 0.28;
    }
  }
  return { cols, rows, walls, elevation, rand };
}

export function neighbours(maze, x, y) {
  const out = [];
  const w = maze.walls[y * maze.cols + x];
  for (const d of DIRS) {
    if (w & d.bit) continue;
    const nx = x + d.dx, ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) continue;
    out.push({ x: nx, y: ny, dir: d });
  }
  return out;
}

// Breadth-first distances + parent map from a source cell. Used for placing
// the key and pages, for click-to-walk, for warden rounds and for proving
// every generated wing is solvable before it is ever shown.
export function bfs(maze, sx, sy) {
  const { cols, rows } = maze;
  const dist = new Int32Array(cols * rows).fill(-1);
  const parent = new Int32Array(cols * rows).fill(-1);
  const queue = [sy * cols + sx];
  dist[sy * cols + sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const cx = cur % cols, cy = (cur / cols) | 0;
    for (const n of neighbours(maze, cx, cy)) {
      const ni = n.y * cols + n.x;
      if (dist[ni] !== -1) continue;
      dist[ni] = dist[cur] + 1;
      parent[ni] = cur;
      queue.push(ni);
    }
  }
  return { dist, parent };
}

export function pathTo(maze, parent, tx, ty) {
  const { cols } = maze;
  const path = [];
  let cur = ty * cols + tx;
  if (parent[cur] === -1 && cur !== 0) {
    // Source cell itself has no parent; anything else unreachable is empty.
    const isSource = path.length === 0 && parent[cur] === -1;
    if (!isSource) return path;
  }
  while (cur !== -1) {
    path.push({ x: cur % cols, y: (cur / cols) | 0 });
    cur = parent[cur];
  }
  path.reverse();
  return path;
}

export function deadEnds(maze) {
  const out = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (neighbours(maze, x, y).length === 1) out.push({ x, y });
    }
  }
  return out;
}

// Place the run's furniture: start south-west, lit gate north-east, the brass
// key in a far dead end, three loose chart pages in other dead ends, and
// warden posts spread through the middle distance. All placements are
// checked against BFS distance so nothing spawns on top of the player and
// the key is always reachable without passing the locked gate.
export function furnishWing(maze, wardenCount, seed) {
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const start = { x: 0, y: maze.rows - 1 };
  const exit = { x: maze.cols - 1, y: 0 };
  const { dist } = bfs(maze, start.x, start.y);
  const at = (p) => dist[p.y * maze.cols + p.x];
  const ends = deadEnds(maze)
    .filter((p) => !(p.x === start.x && p.y === start.y) && !(p.x === exit.x && p.y === exit.y))
    .sort((a, b) => at(b) - at(a));
  const key = ends.length ? ends[Math.min(1, ends.length - 1)] : { x: maze.cols - 1, y: maze.rows - 1 };
  const pages = [];
  for (const end of ends) {
    if (pages.length >= 3) break;
    if (end.x === key.x && end.y === key.y) continue;
    if (pages.some((p) => Math.abs(p.x - end.x) + Math.abs(p.y - end.y) < 5)) continue;
    pages.push({ x: end.x, y: end.y, taken: false });
  }
  while (pages.length < 3) {
    const x = (rand() * maze.cols) | 0, y = (rand() * maze.rows) | 0;
    if ((x === start.x && y === start.y) || (x === exit.x && y === exit.y)) continue;
    if (pages.some((p) => p.x === x && p.y === y)) continue;
    pages.push({ x, y, taken: false });
  }
  const posts = [];
  const maxDist = Math.max(...dist);
  for (let i = 0; i < wardenCount; i++) {
    let best = null, bestScore = -1;
    for (let tries = 0; tries < 60; tries++) {
      const x = (rand() * maze.cols) | 0, y = (rand() * maze.rows) | 0;
      const d = dist[y * maze.cols + x];
      if (d < maxDist * 0.3) continue;
      if (posts.some((p) => Math.abs(p.x - x) + Math.abs(p.y - y) < 6)) continue;
      const score = d + rand() * 10;
      if (score > bestScore) { bestScore = score; best = { x, y }; }
    }
    if (best) posts.push(best);
  }
  // Two sluice wheels per wing: brass wheels on the mid-distance corridors.
  // Turning one drains the tide back — a detour worth charting when the
  // water is winning. Placed away from start, key, pages and gate.
  const sluices = [];
  for (let i = 0; i < 2; i++) {
    let best = null, bestScore = -1;
    for (let tries = 0; tries < 80; tries++) {
      const x = (rand() * maze.cols) | 0, y = (rand() * maze.rows) | 0;
      const d = dist[y * maze.cols + x];
      if (d < maxDist * 0.25 || d > maxDist * 0.8) continue;
      if ((x === start.x && y === start.y) || (x === exit.x && y === exit.y)) continue;
      if (x === key.x && y === key.y) continue;
      if (pages.some((p) => p.x === x && p.y === y)) continue;
      if (sluices.some((s) => Math.abs(s.x - x) + Math.abs(s.y - y) < 7)) continue;
      const score = rand() * 10 - Math.abs(d / maxDist - 0.5) * 8;
      if (score > bestScore) { bestScore = score; best = { x, y, turned: false }; }
    }
    if (best) sluices.push(best);
  }
  return { start, exit, key: { ...key, taken: false }, pages, posts, sluices, solutionLength: at(exit), keyDistance: at(key) };
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String((s / 60) | 0).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function medalFor(time, par) {
  if (time <= par) return 'gold';
  if (time <= par * 1.6) return 'silver';
  return 'bronze';
}
