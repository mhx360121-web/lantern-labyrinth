// main.js — game state and rules for Lantern Labyrinth.
//
// You are the night-watch keeper of a five-floor labyrinth. Each floor
// hides its keys in far corners and chains the exit gate until every key
// is in hand; sentinels patrol the corridors and hunt by scent when you
// come within six cells. The lantern reveals a shrinking circle of light
// as you descend, while the night map remembers everywhere you have been.
//
// Controls: WASD / arrows to walk, click any corridor to pathfind there
// (a dashed gold route previews the walk), P or Esc pauses, M mutes,
// Enter starts, descends and restarts.

import { FLOORS, buildFloor, findPath, distanceField, openNeighbours, cellKey } from './maze.js';
import { floorRng, makeRng } from './rng.js';
import { SoundBank } from './audio.js';
import { drawScene, geometry, cellCenter, pointToCell, fmtTime } from './render.js';

const BEST_KEY = 'lantern-labyrinth-best';
const STEP_SECONDS = 0.125; // one cell of player travel
const SENTINEL_SECONDS = 0.46; // one cell of sentinel travel (a touch slower)
const HUNT_RADIUS = 6; // cells at which a sentinel catches your scent

const params = new URLSearchParams(location.search);
const shot = params.get('shot'); // start | play | end — deterministic renders
const runSeed = params.get('seed') ?? String(Date.now() % 100000);

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const sound = new SoundBank();

const state = {
  screen: 'title',
  floorIdx: 0,
  floor: null,
  player: { cx: 0, cy: 0, px: 0, py: 0, faceX: 1, moving: false },
  sentinels: [],
  explored: new Set(),
  visible: new Set(),
  keysHeld: 0,
  gemsGot: 0,
  gateOpen: false,
  hearts: 3,
  score: 0,
  steps: 0,
  time: 0,
  floorTime: 0,
  best: Number(localStorage.getItem(BEST_KEY) || 0),
  muted: false,
  invuln: 0,
  shake: 0,
  message: '',
  messageT: 0,
  pathPreview: [],
  particles: [],
  floaters: [],
  lastReward: null,
  nextTitle: '',
};

let walkQueue = []; // cells the player is auto-walking through
let stepFrom = null; // tween bookkeeping for the current player step
let stepTo = null;
let stepT = 0;
const held = new Set(); // currently-held direction names
let hoverCell = null;
let patrolRng = makeRng(`${runSeed}#patrol`);

const DIR_KEYS = {
  KeyW: 'north', ArrowUp: 'north',
  KeyS: 'south', ArrowDown: 'south',
  KeyA: 'west', ArrowLeft: 'west',
  KeyD: 'east', ArrowRight: 'east',
};
const DIR_DELTA = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };

// ------------------------------------------------------------ floor setup

function say(message, seconds = 2.6) {
  state.message = message;
  state.messageT = seconds;
}

function refreshVisibility() {
  const { maze, spec } = state.floor;
  const p = state.player;
  state.visible.clear();
  const reach = Math.ceil(spec.light + 0.4);
  for (let y = p.cy - reach; y <= p.cy + reach; y++) {
    for (let x = p.cx - reach; x <= p.cx + reach; x++) {
      if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) continue;
      const d = Math.hypot(x - p.cx, y - p.cy);
      if (d <= spec.light + 0.35) {
        state.visible.add(cellKey(x, y));
        state.explored.add(cellKey(x, y));
      }
    }
  }
}

function loadFloor(index) {
  state.floorIdx = index;
  state.floor = buildFloor(FLOORS[index], floorRng(runSeed, index));
  const { spawn, posts } = state.floor;
  state.player = { cx: spawn.x, cy: spawn.y, px: spawn.x, py: spawn.y, faceX: 1, moving: false };
  state.sentinels = posts.map((post, i) => ({
    cx: post.x, cy: post.y, px: post.x, py: post.y,
    post: { ...post }, mode: 'patrol', timer: i * 0.13, phase: i * 1.7, last: null,
  }));
  state.explored = new Set();
  state.keysHeld = 0;
  state.gemsGot = 0;
  state.gateOpen = false;
  state.floorTime = 0;
  state.invuln = 0;
  state.pathPreview = [];
  walkQueue = [];
  stepFrom = stepTo = null;
  refreshVisibility();
}

function startRun() {
  state.score = 0;
  state.steps = 0;
  state.time = 0;
  state.hearts = 3;
  state.particles = [];
  state.floaters = [];
  patrolRng = makeRng(`${runSeed}#patrol`);
  loadFloor(0);
  state.screen = 'play';
  sound.unlock();
  sound.startPad();
  say(`Floor 1 · ${FLOORS[0].title} — find ${FLOORS[0].keys} key${FLOORS[0].keys > 1 ? 's' : ''}`);
}

function saveBest() {
  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem(BEST_KEY, String(state.best));
  }
}

// ----------------------------------------------------------------- effects

function burst(cellX, cellY, color, count = 16) {
  const geo = geometry(state);
  const { px, py } = cellCenter(geo, cellX, cellY);
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 26 + Math.random() * 78;
    state.particles.push({
      x: px, y: py,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 34,
      r: 1.6 + Math.random() * 2.6,
      color,
      life: 0.55 + Math.random() * 0.5,
      maxLife: 1.05,
    });
  }
}

function floater(cellX, cellY, str, color) {
  const geo = geometry(state);
  const { px, py } = cellCenter(geo, cellX, cellY);
  state.floaters.push({ x: px, y: py - geo.tile * 0.6, str, color, life: 1.15 });
}

function updateEffects(dt) {
  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 130 * dt; // sparks settle like ash
    p.vx *= 0.94;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const f of state.floaters) {
    f.life -= dt;
    f.y -= 30 * dt;
  }
  state.floaters = state.floaters.filter((f) => f.life > 0);
  if (state.messageT > 0) state.messageT -= dt;
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 2.6);
  if (state.invuln > 0) state.invuln -= dt;
}

// ---------------------------------------------------------------- movement

function canStep(fromX, fromY, toX, toY) {
  return openNeighbours(state.floor.maze, fromX, fromY).some((n) => n.x === toX && n.y === toY);
}

function beginStep(toX, toY) {
  const p = state.player;
  stepFrom = { x: p.cx, y: p.cy };
  stepTo = { x: toX, y: toY };
  stepT = 0;
  p.faceX = toX > p.cx ? 1 : toX < p.cx ? -1 : p.faceX;
  p.moving = true;
}

function arriveAtCell() {
  const p = state.player;
  state.steps++;
  refreshVisibility();
  sound.step();

  for (const gem of state.floor.gems) {
    if (!gem.taken && gem.x === p.cx && gem.y === p.cy) {
      gem.taken = true;
      state.gemsGot++;
      state.score += 50;
      sound.gem();
      burst(p.cx, p.cy, '#3fd6c5', 12);
      floater(p.cx, p.cy, '+50', '#3fd6c5');
    }
  }
  for (const key of state.floor.keys) {
    if (!key.taken && key.x === p.cx && key.y === p.cy) {
      key.taken = true;
      state.keysHeld++;
      state.score += 150;
      sound.key();
      burst(p.cx, p.cy, '#ffd34d', 20);
      floater(p.cx, p.cy, '+150 KEY', '#ffd34d');
      if (state.keysHeld >= state.floor.spec.keys) {
        state.gateOpen = true;
        sound.unlockGate();
        say('The chains fall — the gate is OPEN ✦', 3.4);
        burst(state.floor.exit.x, state.floor.exit.y, '#57d977', 26);
      } else {
        say(`Key ${state.keysHeld} of ${state.floor.spec.keys} — ${state.floor.spec.keys - state.keysHeld} to go`);
      }
    }
  }

  const { exit } = state.floor;
  if (p.cx === exit.x && p.cy === exit.y) {
    if (state.gateOpen) clearFloor();
    else say(`Chained shut — ${state.floor.spec.keys - state.keysHeld} key${state.floor.spec.keys - state.keysHeld > 1 ? 's' : ''} still missing`);
  }
  checkSentinelTouch();
}

function clearFloor() {
  const spec = state.floor.spec;
  const parBonus = state.floorTime <= spec.par ? Math.round((spec.par - state.floorTime) * 10) : 0;
  state.score += 500 + parBonus;
  state.lastReward = { base: 500, parBonus, par: spec.par };
  burst(state.floor.exit.x, state.floor.exit.y, '#57d977', 34);
  walkQueue = [];
  state.pathPreview = [];
  saveBest();
  if (state.floorIdx >= FLOORS.length - 1) {
    state.screen = 'victory';
    sound.victory();
    sound.stopPad();
  } else {
    state.nextTitle = FLOORS[state.floorIdx + 1].title;
    state.screen = 'floorClear';
    sound.floorClear();
  }
}

function updatePlayer(dt) {
  const p = state.player;
  if (stepTo) {
    stepT += dt / STEP_SECONDS;
    const t = Math.min(1, stepT);
    const ease = t * t * (3 - 2 * t); // smoothstep: soft start and landing
    p.px = stepFrom.x + (stepTo.x - stepFrom.x) * ease;
    p.py = stepFrom.y + (stepTo.y - stepFrom.y) * ease;
    if (t >= 1) {
      p.cx = stepTo.x;
      p.cy = stepTo.y;
      p.px = p.cx;
      p.py = p.cy;
      stepFrom = stepTo = null;
      p.moving = false;
      arriveAtCell();
    }
    return;
  }
  // Idle: queued click-path first, then any held direction.
  while (walkQueue.length > 0) {
    const next = walkQueue.shift();
    if (canStep(p.cx, p.cy, next.x, next.y)) {
      state.pathPreview = walkQueue.slice();
      beginStep(next.x, next.y);
      return;
    }
  }
  state.pathPreview = hoverPath();
  for (const name of held) {
    const [dx, dy] = DIR_DELTA[name];
    if (canStep(p.cx, p.cy, p.cx + dx, p.cy + dy)) {
      beginStep(p.cx + dx, p.cy + dy);
      return;
    }
  }
}

function hoverPath() {
  if (state.screen !== 'play' || !hoverCell) return [];
  if (hoverCell.x === state.player.cx && hoverCell.y === state.player.cy) return [];
  return findPath(state.floor.maze, state.player.cx, state.player.cy, hoverCell.x, hoverCell.y) ?? [];
}

// --------------------------------------------------------------- sentinels

function sentinelNextCell(s) {
  const { maze } = state.floor;
  const dist = distanceField(maze, state.player.cx, state.player.cy);
  const myDist = dist[s.cy * maze.cols + s.cx];
  const wasHunting = s.mode === 'hunt';
  s.mode = myDist >= 0 && myDist <= HUNT_RADIUS ? 'hunt' : 'patrol';
  if (s.mode === 'hunt' && !wasHunting) sound.alarm();

  if (s.mode === 'hunt') {
    const path = findPath(maze, s.cx, s.cy, state.player.cx, state.player.cy);
    if (path && path.length > 0) return path[0];
  }
  // Patrol: wander, but avoid doubling back unless it is a dead end.
  const options = openNeighbours(maze, s.cx, s.cy);
  const forward = options.filter((n) => !(s.last && n.x === s.last.x && n.y === s.last.y));
  const pool = forward.length > 0 ? forward : options;
  return pool.length > 0 ? patrolRng.pick(pool) : null;
}

function updateSentinels(dt) {
  for (const s of state.sentinels) {
    // Glide the rendered position toward the logical cell.
    const speed = dt / SENTINEL_SECONDS;
    s.px += Math.sign(s.cx - s.px) * Math.min(Math.abs(s.cx - s.px), speed);
    s.py += Math.sign(s.cy - s.py) * Math.min(Math.abs(s.cy - s.py), speed);
    s.timer -= dt;
    if (s.timer > 0) continue;
    s.timer = SENTINEL_SECONDS;
    const next = sentinelNextCell(s);
    if (next) {
      s.last = { x: s.cx, y: s.cy };
      s.cx = next.x;
      s.cy = next.y;
    }
  }
  checkSentinelTouch();
}

function checkSentinelTouch() {
  if (state.screen !== 'play' || state.invuln > 0) return;
  const p = state.player;
  const touched = state.sentinels.some((s) => s.cx === p.cx && s.cy === p.cy);
  if (!touched) return;
  state.hearts--;
  state.time += 10;
  state.floorTime += 10;
  state.shake = 1;
  state.invuln = 2;
  walkQueue = [];
  sound.hurt();
  burst(p.cx, p.cy, '#ff5a4d', 22);
  floater(p.cx, p.cy, '-1 ♥  +10s', '#ff7a6b');
  // The watch resets: sentinels return to their posts, giving you air.
  for (const s of state.sentinels) {
    s.cx = s.post.x;
    s.cy = s.post.y;
    s.px = s.post.x;
    s.py = s.post.y;
    s.mode = 'patrol';
    s.timer = 0.7;
  }
  if (state.hearts <= 0) {
    state.screen = 'defeat';
    saveBest();
    sound.defeat();
    sound.stopPad();
  } else {
    say(`A sentinel strikes! ${state.hearts} heart${state.hearts > 1 ? 's' : ''} left`);
  }
}

// -------------------------------------------------------------------- input

function primaryAction() {
  sound.unlock();
  sound.confirm();
  if (state.screen === 'title' || state.screen === 'defeat' || state.screen === 'victory') {
    startRun();
  } else if (state.screen === 'floorClear') {
    loadFloor(state.floorIdx + 1);
    state.screen = 'play';
    say(`Floor ${state.floorIdx + 1} · ${state.floor.spec.title} — ${state.floor.spec.keys} keys, ${state.floor.spec.sentinels} sentinels`);
  } else if (state.screen === 'pause') {
    state.screen = 'play';
  }
}

window.addEventListener('keydown', (event) => {
  if (DIR_KEYS[event.code]) {
    held.add(DIR_KEYS[event.code]);
    if (state.screen === 'play') walkQueue = []; // manual control wins
    event.preventDefault();
    return;
  }
  if (event.code === 'Enter' || event.code === 'Space') {
    event.preventDefault();
    primaryAction();
  } else if (event.code === 'KeyP' || event.code === 'Escape') {
    if (state.screen === 'play') state.screen = 'pause';
    else if (state.screen === 'pause') state.screen = 'play';
  } else if (event.code === 'KeyM') {
    state.muted = sound.setMuted(!state.muted);
    say(state.muted ? 'Sound off' : 'Sound on', 1.4);
  }
});
window.addEventListener('keyup', (event) => {
  if (DIR_KEYS[event.code]) held.delete(DIR_KEYS[event.code]);
});

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height,
  };
}

canvas.addEventListener('mousemove', (event) => {
  const pt = canvasPoint(event);
  hoverCell = pointToCell(state, pt.x, pt.y);
});
canvas.addEventListener('mouseleave', () => {
  hoverCell = null;
  if (walkQueue.length === 0) state.pathPreview = [];
});
canvas.addEventListener('click', (event) => {
  sound.unlock();
  if (state.screen !== 'play') {
    primaryAction();
    return;
  }
  const pt = canvasPoint(event);
  const cell = pointToCell(state, pt.x, pt.y);
  if (!cell) return;
  const path = findPath(state.floor.maze, state.player.cx, state.player.cy, cell.x, cell.y);
  if (path && path.length > 0) {
    walkQueue = path;
    state.pathPreview = path.slice();
  } else if (path && path.length === 0) {
    walkQueue = [];
  } else {
    sound.bump();
    say('No corridor leads there', 1.6);
  }
});

// ------------------------------------------------------- screenshot states
// ?shot=start|play|end&seed=N renders a fixed, legible moment of the game
// so screenshots always show the maze, the goal, the filling map and the
// counters. These states are staged from the same rules as real play.

function revealAll() {
  const { maze } = state.floor;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      state.explored.add(cellKey(x, y));
      state.visible.add(cellKey(x, y));
    }
  }
}

/** Mark the nearest `share` of cells (by corridor distance) as explored. */
function revealShare(from, share) {
  const { maze } = state.floor;
  const dist = distanceField(maze, from.x, from.y);
  const cells = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) cells.push({ x, y, d: dist[y * maze.cols + x] });
  }
  cells.sort((a, b) => a.d - b.d);
  const count = Math.floor(cells.length * share);
  for (let i = 0; i < count; i++) state.explored.add(cellKey(cells[i].x, cells[i].y));
}

function placePlayer(x, y) {
  state.player = { cx: x, cy: y, px: x, py: y, faceX: 1, moving: false };
}

function stageShot(kind) {
  if (kind === 'start') {
    loadFloor(0);
    revealAll(); // title over a fully revealed first floor
    state.screen = 'title';
    state.time = 0;
    state.score = 0;
    state.steps = 0;
    return;
  }
  if (kind === 'play') {
    loadFloor(2); // floor 3: two keys, three sentinels
    const { spawn, exit, keys, gems } = state.floor;
    const route = findPath(state.floor.maze, spawn.x, spawn.y, exit.x, exit.y) ?? [];
    const midway = route[Math.floor(route.length * 0.52)] ?? spawn;
    placePlayer(midway.x, midway.y);
    revealShare(spawn, 0.58);
    refreshVisibility();
    // One key already in hand, the second still out in the dark.
    keys[0].taken = true;
    state.keysHeld = 1;
    gems.slice(0, 6).forEach((g) => { g.taken = true; });
    state.gemsGot = 6;
    state.score = 1840;
    state.time = 137;
    state.floorTime = 48;
    state.steps = 164;
    state.hearts = 3;
    // A sentinel two corridors away, already hunting.
    const near = route[Math.min(route.length - 1, Math.floor(route.length * 0.52) + 3)] ?? midway;
    if (state.sentinels[0]) {
      Object.assign(state.sentinels[0], { cx: near.x, cy: near.y, px: near.x, py: near.y, mode: 'hunt' });
    }
    state.pathPreview = findPath(state.floor.maze, midway.x, midway.y, keys[1].x, keys[1].y) ?? [];
    state.screen = 'play';
    say('1 key to go — the gate is still chained', 99);
    return;
  }
  if (kind === 'end') {
    loadFloor(4); // the Lantern Deep, gate open, keeper on the threshold
    const { spawn, exit, keys, gems } = state.floor;
    placePlayer(exit.x, exit.y);
    revealShare(spawn, 0.86);
    refreshVisibility();
    keys.forEach((k) => { k.taken = true; });
    state.keysHeld = keys.length;
    state.gateOpen = true;
    gems.slice(0, 17).forEach((g) => { g.taken = true; });
    state.gemsGot = 17;
    state.score = 6275;
    state.time = 486;
    state.floorTime = 141;
    state.steps = 912;
    state.hearts = 2;
    state.best = Math.max(state.best, 6275);
    state.screen = 'victory';
  }
}

// ---------------------------------------------------------------- main loop

loadFloor(0);
if (shot) stageShot(shot);

let lastStamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastStamp) / 1000);
  lastStamp = now;
  if (state.screen === 'play' && !shot) {
    state.time += dt;
    state.floorTime += dt;
    updatePlayer(dt);
    updateSentinels(dt);
  }
  updateEffects(dt);
  drawScene(ctx, state, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A tiny handle for debugging in the console; harmless in production.
window.__lantern = { state, fmtTime };
