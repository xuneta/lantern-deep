// Lantern Deep — maze generation.
// A recursive-backtracker carve over a cell grid, then a few walls are
// knocked through to make loops (a maze with no loops is a tree: every
// wrong turn is a dead end you must fully retrace, which stops being fun).
// Everything is seeded so a level can be replayed and screenshotted.

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function rng() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function hash2(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

// Grid values: 1 = wall, 0 = floor. Cells live on odd coordinates.
export function generateMaze(cols, rows, seed, loopChance = 0.09) {
  const rng = makeRng(seed);
  const grid = new Uint8Array(cols * rows).fill(1);
  const at = (x, y) => y * cols + x;
  const stack = [[1, 1]];
  grid[at(1, 1)] = 0;
  const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const options = dirs.filter(([dx, dy]) => {
      const nx = cx + dx, ny = cy + dy;
      return nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && grid[at(nx, ny)] === 1;
    });
    if (!options.length) { stack.pop(); continue; }
    const [dx, dy] = options[Math.floor(rng() * options.length)];
    grid[at(cx + dx / 2, cy + dy / 2)] = 0;
    grid[at(cx + dx, cy + dy)] = 0;
    stack.push([cx + dx, cy + dy]);
  }
  // Knock through some interior walls to create loops and shortcuts.
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[at(x, y)] !== 1) continue;
      const horiz = grid[at(x - 1, y)] === 0 && grid[at(x + 1, y)] === 0;
      const vert = grid[at(x, y - 1)] === 0 && grid[at(x, y + 1)] === 0;
      if ((horiz || vert) && rng() < loopChance) grid[at(x, y)] = 0;
    }
  }
  return { grid, cols, rows, seed };
}

export function isWall(maze, x, y) {
  if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) return true;
  return maze.grid[y * maze.cols + x] === 1;
}

// Breadth-first distances over floor tiles from (sx, sy); -1 = unreachable.
export function distanceField(maze, sx, sy) {
  const { cols, rows, grid } = maze;
  const dist = new Int32Array(cols * rows).fill(-1);
  const queue = [sy * cols + sx];
  dist[sy * cols + sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const cx = cur % cols, cy = (cur / cols) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const ni = ny * cols + nx;
      if (grid[ni] === 1 || dist[ni] !== -1) continue;
      dist[ni] = dist[cur] + 1;
      queue.push(ni);
    }
  }
  return dist;
}

// Shortest tile path from A to B (inclusive), or null. Used for click-to-walk
// and for placing the exit at the far end of the maze.
export function findPath(maze, sx, sy, tx, ty, passable = null) {
  const { cols, rows, grid } = maze;
  if (isWall(maze, tx, ty)) return null;
  const prev = new Int32Array(cols * rows).fill(-2);
  const queue = [sy * cols + sx];
  prev[sy * cols + sx] = -1;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur === ty * cols + tx) break;
    const cx = cur % cols, cy = (cur / cols) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const ni = ny * cols + nx;
      if (grid[ni] === 1 || prev[ni] !== -2) continue;
      if (passable && !passable(nx, ny)) continue;
      prev[ni] = cur;
      queue.push(ni);
    }
  }
  let cur = ty * cols + tx;
  if (prev[cur] === -2) return null;
  const path = [];
  while (cur !== -1) {
    path.push([cur % cols, (cur / cols) | 0]);
    cur = prev[cur];
  }
  return path.reverse();
}

// Pick the exit (farthest reachable tile from start) and shard spots:
// far apart from each other, off the direct solution path where possible,
// so collecting them means genuinely exploring side passages.
export function placeObjectives(maze, start, shardCount, seed) {
  const rng = makeRng(seed ^ 0x9e3779b9);
  const dist = distanceField(maze, start.x, start.y);
  let exit = start, best = -1;
  for (let y = 1; y < maze.rows - 1; y++) {
    for (let x = 1; x < maze.cols - 1; x++) {
      const d = dist[y * maze.cols + x];
      if (d > best) { best = d; exit = { x, y }; }
    }
  }
  const solution = new Set((findPath(maze, start.x, start.y, exit.x, exit.y) || [])
    .map(([x, y]) => y * maze.cols + x));
  const candidates = [];
  for (let y = 1; y < maze.rows - 1; y++) {
    for (let x = 1; x < maze.cols - 1; x++) {
      const i = y * maze.cols + x;
      if (maze.grid[i] === 1 || dist[i] < 8) continue;
      if (x === exit.x && y === exit.y) continue;
      // Dead ends and off-path tiles make the best hiding spots.
      let open = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!isWall(maze, x + dx, y + dy)) open++;
      }
      const score = dist[i] + (solution.has(i) ? 0 : 14) + (open === 1 ? 10 : 0) + rng() * 6;
      candidates.push({ x, y, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const shards = [];
  for (const c of candidates) {
    if (shards.length >= shardCount) break;
    if (shards.some((s) => Math.abs(s.x - c.x) + Math.abs(s.y - c.y) < 9)) continue;
    shards.push({ x: c.x, y: c.y, taken: false });
  }
  return { exit, shards, solutionLength: best };
}
