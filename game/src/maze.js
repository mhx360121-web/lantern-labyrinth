// maze.js — procedural floors for Lantern Labyrinth.
//
// A floor is a rectangular lattice of cells. Each cell remembers which of
// its four edges still carry a wall; carving a passage clears the edge on
// both neighbours, so movement checks stay symmetric and cheap.
//
// Generation is the classic recursive-backtracker (an explicit stack, so
// the biggest floor cannot blow the call stack), followed by a "braid"
// pass that knocks out a share of the remaining interior walls. Pure
// backtracker mazes are trees — one route everywhere, lots of dead ends.
// Braiding adds loops, which is what makes sentinel chases escapable and
// click-to-pathfind routes interesting instead of forced.

export const DIRS = [
  { name: 'north', dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { name: 'east', dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { name: 'south', dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { name: 'west', dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

/** The five floors: size, keys, sentinels, lantern reach and par time. */
export const FLOORS = [
  { cols: 15, rows: 11, keys: 1, sentinels: 1, gems: 8, light: 4.6, par: 55, braid: 0.16, title: 'The Gatehouse Yard' },
  { cols: 19, rows: 13, keys: 1, sentinels: 2, gems: 11, light: 4.2, par: 75, braid: 0.15, title: 'The Cistern Rows' },
  { cols: 23, rows: 15, keys: 2, sentinels: 3, gems: 14, light: 3.9, par: 100, braid: 0.14, title: 'The Bell Foundry' },
  { cols: 27, rows: 17, keys: 2, sentinels: 4, gems: 17, light: 3.6, par: 130, braid: 0.13, title: 'The Widow\'s Arcade' },
  { cols: 31, rows: 21, keys: 3, sentinels: 5, gems: 22, light: 3.3, par: 170, braid: 0.12, title: 'The Lantern Deep' },
];

export const cellKey = (x, y) => `${x},${y}`;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const inBounds = (maze, x, y) => x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
export const cellAt = (maze, x, y) => maze.cells[y * maze.cols + x];

/** Open neighbours of a cell: [{x, y, dir}] for every wall-free edge. */
export function openNeighbours(maze, x, y) {
  const cell = cellAt(maze, x, y);
  const out = [];
  for (const dir of DIRS) {
    if (cell.walls[dir.wall]) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (inBounds(maze, nx, ny)) out.push({ x: nx, y: ny, dir });
  }
  return out;
}

function blankCells(cols, rows) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, visited: false });
    }
  }
  return cells;
}

function carve(maze, x, y, dir) {
  cellAt(maze, x, y).walls[dir.wall] = false;
  cellAt(maze, x + dir.dx, y + dir.dy).walls[dir.opposite] = false;
}

/** Recursive-backtracker carve, iterative so depth is never a concern. */
function carvePassages(maze, rng) {
  const start = { x: 0, y: maze.rows - 1 };
  const stack = [start];
  cellAt(maze, start.x, start.y).visited = true;
  while (stack.length > 0) {
    const here = stack[stack.length - 1];
    const options = DIRS.filter((dir) => {
      const nx = here.x + dir.dx;
      const ny = here.y + dir.dy;
      return inBounds(maze, nx, ny) && !cellAt(maze, nx, ny).visited;
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = rng.pick(options);
    carve(maze, here.x, here.y, dir);
    const next = { x: here.x + dir.dx, y: here.y + dir.dy };
    cellAt(maze, next.x, next.y).visited = true;
    stack.push(next);
  }
}

/**
 * Braid pass: remove a share of interior walls to create loops.
 * Dead ends are preferred targets — opening one turns a trap into a
 * through-route, which keeps chases fair on the bigger floors.
 */
function braid(maze, rng, share) {
  const candidates = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const cell = cellAt(maze, x, y);
      const degree = DIRS.filter((d) => !cell.walls[d.wall]).length;
      for (const dir of [DIRS[1], DIRS[2]]) { // east & south: each wall once
        const nx = x + dir.dx;
        const ny = y + dir.dy;
        if (!inBounds(maze, nx, ny) || !cell.walls[dir.wall]) continue;
        candidates.push({ x, y, dir, deadEnd: degree === 1 });
      }
    }
  }
  const shuffled = rng.shuffle(candidates);
  shuffled.sort((a, b) => Number(b.deadEnd) - Number(a.deadEnd));
  const budget = Math.floor(candidates.length * share);
  for (let i = 0; i < budget && i < shuffled.length; i++) {
    const { x, y, dir } = shuffled[i];
    carve(maze, x, y, dir);
  }
}

/** Breadth-first distances from (sx, sy); -1 where unreachable. */
export function distanceField(maze, sx, sy) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [{ x: sx, y: sy }];
  dist[sy * maze.cols + sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const here = queue[head];
    const d = dist[here.y * maze.cols + here.x];
    for (const next of openNeighbours(maze, here.x, here.y)) {
      const idx = next.y * maze.cols + next.x;
      if (dist[idx] === -1) {
        dist[idx] = d + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

/**
 * Shortest open route from (sx, sy) to (tx, ty) as a list of cells
 * (start excluded, target included), or null when there is none.
 * Used for click-to-walk, the dashed preview and sentinel hunting.
 */
export function findPath(maze, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [];
  const prev = new Map();
  const seen = new Set([cellKey(sx, sy)]);
  const queue = [{ x: sx, y: sy }];
  for (let head = 0; head < queue.length; head++) {
    const here = queue[head];
    for (const next of openNeighbours(maze, here.x, here.y)) {
      const key = cellKey(next.x, next.y);
      if (seen.has(key)) continue;
      seen.add(key);
      prev.set(key, here);
      if (next.x === tx && next.y === ty) {
        const path = [{ x: tx, y: ty }];
        let cursor = here;
        while (!(cursor.x === sx && cursor.y === sy)) {
          path.unshift(cursor);
          cursor = prev.get(cellKey(cursor.x, cursor.y));
        }
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

/** Cells sorted farthest-first from a point, with a little seeded jitter. */
function farCells(maze, rng, from, jitter = 6) {
  const dist = distanceField(maze, from.x, from.y);
  const cells = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      cells.push({ x, y, score: dist[y * maze.cols + x] + rng.float(0, jitter) });
    }
  }
  cells.sort((a, b) => b.score - a.score);
  return cells;
}

/**
 * Build one complete floor: maze, spawn, exit gate, keys, gems and the
 * sentinel posts. The gate sits far from spawn; keys are spread into
 * far corners away from each other; sentinels post at mid-range cells so
 * the player meets them en route rather than at the door.
 */
export function buildFloor(spec, rng) {
  const maze = { cols: spec.cols, rows: spec.rows, cells: blankCells(spec.cols, spec.rows) };
  carvePassages(maze, rng);
  braid(maze, rng, spec.braid);

  const spawn = { x: 0, y: spec.rows - 1 };
  const taken = new Set([cellKey(spawn.x, spawn.y)]);
  const claim = (cell) => {
    taken.add(cellKey(cell.x, cell.y));
    return { x: cell.x, y: cell.y };
  };

  const far = farCells(maze, rng, spawn);
  const exit = claim(far.find((c) => !taken.has(cellKey(c.x, c.y))));

  // Keys: greedily far from spawn AND from keys already placed.
  const keys = [];
  for (let i = 0; i < spec.keys; i++) {
    let best = null;
    let bestScore = -Infinity;
    for (const cell of far) {
      if (taken.has(cellKey(cell.x, cell.y))) continue;
      const spread = keys.length
        ? Math.min(...keys.map((k) => Math.abs(k.x - cell.x) + Math.abs(k.y - cell.y)))
        : 12;
      const score = cell.score + spread * 1.6;
      if (score > bestScore) {
        bestScore = score;
        best = cell;
      }
    }
    keys.push({ ...claim(best), taken: false, id: i });
  }

  // Gems: a scatter biased toward dead ends, where detours feel rewarded.
  const gemSpots = [];
  for (let y = 0; y < spec.rows; y++) {
    for (let x = 0; x < spec.cols; x++) {
      if (taken.has(cellKey(x, y))) continue;
      const degree = openNeighbours(maze, x, y).length;
      gemSpots.push({ x, y, weight: (degree === 1 ? 3 : 1) * rng.float(0.4, 1.6) });
    }
  }
  gemSpots.sort((a, b) => b.weight - a.weight);
  const gems = gemSpots.slice(0, spec.gems).map((spot, i) => ({ ...claim(spot), taken: false, id: i }));

  // Sentinel posts: mid-to-far cells, spaced apart from one another.
  const posts = [];
  for (const cell of far) {
    if (posts.length >= spec.sentinels) break;
    if (taken.has(cellKey(cell.x, cell.y))) continue;
    if (posts.some((p) => Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) < 6)) continue;
    posts.push(claim(cell));
  }
  while (posts.length < spec.sentinels) { // tiny floors: relax the spacing
    const cell = far.find((c) => !taken.has(cellKey(c.x, c.y)));
    if (!cell) break;
    posts.push(claim(cell));
  }

  return { spec, maze, spawn, exit, keys, gems, posts };
}
