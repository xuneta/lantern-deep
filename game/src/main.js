// Lantern Deep — game state, input, HUD and screens.
// You are the keeper of a drowned cavern: find the ember shards, wake the
// gate, and walk out before your nerve goes. The dark hides everything
// your lantern has not touched; the map remembers where you have been.

import { generateMaze, placeObjectives, findPath, isWall } from './maze.js';
import {
  TILE, Particles, drawFloorTile, drawWallTile, drawGate, drawShard,
  drawKeeper, drawDarkness, drawMinimap,
} from './render.js';
import { SoundBank } from './audio.js';

const VIEW = { w: 1280, h: 800 };
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const fog = document.createElement('canvas');
const fctx = fog.getContext('2d');
const sound = new SoundBank();
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SHOT_SEED = Number(params.get('seed') || 20261212);

const DIFFICULTIES = [
  { name: 'Wanderer', light: 352, shardDelta: -1, parScale: 1.5, blurb: 'a bright lantern, fewer shards' },
  { name: 'Keeper', light: 304, shardDelta: 0, parScale: 1.15, blurb: 'the way it was meant to be walked' },
  { name: 'Deepdark', light: 238, shardDelta: 1, parScale: 0.95, blurb: 'a small flame and one shard more' },
];

const game = {
  screen: 'title', // title | play | help | pause | win
  difficulty: 1,
  depth: 1,
  maze: null, explored: null, exit: null, shards: [],
  player: { x: 0, y: 0, vx: 0, vy: 0, faceX: 1, speedNow: 0, sprinting: false },
  cam: { x: 0, y: 0 },
  time: 0, moves: 0, lastTile: '', steps: 0,
  lightRadius: 252, unlocked: false, gateWarned: false,
  echo: 0, echoMax: 1.15, echoCooldown: 0,
  stamina: 1, path: null, pathTarget: null, hoverTile: null,
  particles: new Particles(), motes: [],
  message: '', messageUntil: 0, shake: 0, winStats: null,
  best: loadBest(), muted: false, startedAt: 0,
};

function loadBest() {
  try { return JSON.parse(localStorage.getItem('lantern-deep-best') || '{}'); }
  catch { return {}; }
}
function saveBest() {
  try { localStorage.setItem('lantern-deep-best', JSON.stringify(game.best)); } catch { /* private mode */ }
}

export function levelSpec(depth, difficulty) {
  const size = 21 + Math.min(depth - 1, 7) * 2;
  const shards = Math.max(1, Math.min(5, 3 + Math.floor((depth - 1) / 3) + DIFFICULTIES[difficulty].shardDelta));
  return {
    cols: size, rows: size - 4, shards,
    loopChance: Math.max(0.035, 0.1 - depth * 0.008),
    light: DIFFICULTIES[difficulty].light - Math.min(38, (depth - 1) * 6),
  };
}

function startLevel(depth, seed) {
  const spec = levelSpec(depth, game.difficulty);
  const maze = generateMaze(spec.cols, spec.rows, seed, spec.loopChance);
  const start = { x: 1, y: 1 };
  const { exit, shards, solutionLength } = placeObjectives(maze, start, spec.shards, seed);
  game.depth = depth;
  game.maze = maze;
  game.exit = exit;
  game.shards = shards;
  game.explored = new Uint8Array(maze.cols * maze.rows);
  game.player.x = (start.x + 0.5) * TILE;
  game.player.y = (start.y + 0.5) * TILE;
  game.player.vx = 0; game.player.vy = 0; game.player.faceX = 1;
  game.time = 0; game.moves = 0; game.lastTile = '1,1'; game.steps = 0;
  game.lightRadius = spec.light;
  game.unlocked = shards.length === 0;
  game.gateWarned = false;
  game.echo = 0; game.echoCooldown = 0; game.stamina = 1;
  game.path = null; game.pathTarget = null;
  game.parTime = Math.round(solutionLength * 0.62 * DIFFICULTIES[game.difficulty].parScale + shards.length * 14);
  game.solutionLength = solutionLength;
  game.seed = seed;
  revealAround(game.player.x, game.player.y, 3);
  snapCamera();
  say(depth === 1 ? 'Find the ember shards. Wake the gate.' : `Depth ${depth}. The dark is thicker here.`, 3.4);
}

function say(text, seconds = 2.6) {
  game.message = text;
  game.messageUntil = performance.now() / 1000 + seconds;
}

function revealAround(px, py, radiusTiles) {
  const cx = Math.floor(px / TILE), cy = Math.floor(py / TILE);
  const r = Math.ceil(radiusTiles);
  for (let ty = cy - r; ty <= cy + r; ty++) {
    for (let tx = cx - r; tx <= cx + r; tx++) {
      if (tx < 0 || ty < 0 || tx >= game.maze.cols || ty >= game.maze.rows) continue;
      const dx = tx - cx, dy = ty - cy;
      if (dx * dx + dy * dy <= radiusTiles * radiusTiles + 0.5) {
        game.explored[ty * game.maze.cols + tx] = 1;
      }
    }
  }
}

function snapCamera() {
  game.cam.x = clamp(game.player.x - VIEW.w / 2, 0, Math.max(0, game.maze.cols * TILE - VIEW.w));
  game.cam.y = clamp(game.player.y - VIEW.h / 2, 0, Math.max(0, game.maze.rows * TILE - VIEW.h));
  if (game.maze.cols * TILE < VIEW.w) game.cam.x = (game.maze.cols * TILE - VIEW.w) / 2;
  if (game.maze.rows * TILE < VIEW.h) game.cam.y = (game.maze.rows * TILE - VIEW.h) / 2;
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function collides(x, y) {
  const r = 13;
  for (const [ox, oy] of [[-r, -r], [r, -r], [-r, r], [r, r], [0, -r], [0, r], [-r, 0], [r, 0]]) {
    if (isWall(game.maze, Math.floor((x + ox) / TILE), Math.floor((y + oy) / TILE))) return true;
  }
  return false;
}

const keys = new Set();
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  sound.ensure();
  if (game.screen === 'title') {
    if (k === 'enter' || k === ' ') beginRun();
    if (k === '1' || k === '2' || k === '3') game.difficulty = Number(k) - 1;
    if (k === 'h') game.screen = 'help';
    return;
  }
  if (game.screen === 'help') { game.screen = 'title'; return; }
  if (game.screen === 'win') {
    if (k === 'enter' || k === ' ') { startLevel(game.depth + 1, nextSeed()); game.screen = 'play'; }
    if (k === 'r') { startLevel(game.depth, game.seed); game.screen = 'play'; }
    return;
  }
  if (k === 'p' || k === 'escape') {
    game.screen = game.screen === 'pause' ? 'play' : 'pause';
    return;
  }
  if (k === 'm') { game.muted = !game.muted; sound.setMuted(game.muted); return; }
  if (k === 'r' && game.screen === 'play') { startLevel(game.depth, game.seed); return; }
  if (k === ' ' && game.screen === 'play') fireEcho();
  keys.add(k);
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function nextSeed() { return (Math.random() * 0xffffffff) >>> 0; }
function beginRun() {
  sound.ensure();
  sound.click();
  startLevel(1, SHOT ? SHOT_SEED : nextSeed());
  game.screen = 'play';
}

function fireEcho() {
  if (game.echoCooldown > 0) return;
  game.echo = game.echoMax;
  game.echoCooldown = 6;
  game.time += 3; // the echo costs time: the cavern hears you back
  revealAround(game.player.x, game.player.y, 7.5);
  sound.echoPing();
  say('Echo… (+3s)', 1.4);
}

const buttons = [];
function button(id, x, y, w, h, label, sub) {
  buttons.push({ id, x, y, w, h });
  const hover = mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
  ctx.fillStyle = hover ? 'rgba(122,59,79,0.92)' : 'rgba(24,30,46,0.9)';
  ctx.strokeStyle = hover ? '#ffd98a' : 'rgba(202,161,90,0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f3e7cf';
  ctx.font = '600 19px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + (sub ? 26 : h / 2 + 7));
  if (sub) {
    ctx.fillStyle = 'rgba(243,231,207,0.65)';
    ctx.font = '13px Georgia, serif';
    ctx.fillText(sub, x + w / 2, y + 46);
  }
}

const mouse = { x: -1, y: -1 };
function toView(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (VIEW.w / rect.width),
    y: (e.clientY - rect.top) * (VIEW.h / rect.height),
  };
}
canvas.addEventListener('mousemove', (e) => {
  const p = toView(e);
  mouse.x = p.x; mouse.y = p.y;
  if (game.screen === 'play' && game.maze) {
    game.hoverTile = {
      x: Math.floor((p.x + game.cam.x) / TILE),
      y: Math.floor((p.y + game.cam.y) / TILE),
    };
  }
});
canvas.addEventListener('click', (e) => {
  sound.ensure();
  const p = toView(e);
  for (const b of buttons) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      pressButton(b.id);
      return;
    }
  }
  if (game.screen !== 'play') return;
  // Click a corridor and the keeper walks the shortest known way there.
  const tx = Math.floor((p.x + game.cam.x) / TILE);
  const ty = Math.floor((p.y + game.cam.y) / TILE);
  if (isWall(game.maze, tx, ty)) return;
  const sx = Math.floor(game.player.x / TILE), sy = Math.floor(game.player.y / TILE);
  const path = findPath(game.maze, sx, sy, tx, ty);
  if (path && path.length > 1) {
    game.path = path.slice(1);
    game.pathTarget = { x: tx, y: ty };
    sound.click();
  }
});

function pressButton(id) {
  sound.click();
  if (id === 'begin') beginRun();
  else if (id === 'help') game.screen = 'help';
  else if (id === 'back') game.screen = 'title';
  else if (id === 'resume') game.screen = 'play';
  else if (id === 'next') { startLevel(game.depth + 1, nextSeed()); game.screen = 'play'; }
  else if (id === 'retry') { startLevel(game.depth, game.seed); game.screen = 'play'; }
  else if (id.startsWith('diff')) game.difficulty = Number(id.slice(4));
}

function update(dt, now) {
  game.particles.update(dt);
  if (game.screen !== 'play') return;
  game.time += dt;
  game.echo = Math.max(0, game.echo - dt);
  game.echoCooldown = Math.max(0, game.echoCooldown - dt);
  game.shake = Math.max(0, game.shake - dt * 26);

  const p = game.player;
  let ax = 0, ay = 0;
  if (keys.has('a') || keys.has('arrowleft')) ax -= 1;
  if (keys.has('d') || keys.has('arrowright')) ax += 1;
  if (keys.has('w') || keys.has('arrowup')) ay -= 1;
  if (keys.has('s') || keys.has('arrowdown')) ay += 1;
  if (ax || ay) game.path = null; // hands on keys override the clicked route

  const wantSprint = keys.has('shift') && game.stamina > 0.02;
  p.sprinting = wantSprint && (ax || ay || game.path);
  game.stamina = clamp(game.stamina + (p.sprinting ? -dt * 0.42 : dt * 0.3), 0, 1);
  const speed = p.sprinting ? 268 : 178;

  if (!ax && !ay && game.path && game.path.length) {
    const [tx, ty] = game.path[0];
    const gx = (tx + 0.5) * TILE, gy = (ty + 0.5) * TILE;
    const dx = gx - p.x, dy = gy - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 7) game.path.shift();
    else { ax = dx / d; ay = dy / d; }
    if (!game.path.length) game.path = null;
  }

  const mag = Math.hypot(ax, ay) || 1;
  const tvx = (ax / mag) * speed * (ax || ay ? 1 : 0);
  const tvy = (ay / mag) * speed * (ax || ay ? 1 : 0);
  const blend = 1 - Math.exp(-dt * 14); // answers at once, settles softly
  p.vx += (tvx - p.vx) * blend;
  p.vy += (tvy - p.vy) * blend;
  if (Math.abs(p.vx) > 14) p.faceX = Math.sign(p.vx);
  p.speedNow = Math.hypot(p.vx, p.vy);

  const nx = p.x + p.vx * dt;
  const ny = p.y + p.vy * dt;
  let bumped = false;
  if (!collides(nx, p.y)) p.x = nx; else if (Math.abs(p.vx) > 120) bumped = true;
  if (!collides(p.x, ny)) p.y = ny; else if (Math.abs(p.vy) > 120) bumped = true;
  if (bumped && now - (game.lastBump || 0) > 0.35) {
    game.lastBump = now;
    game.shake = Math.min(4, game.shake + 2.2);
    sound.bump();
  }

  // Footsteps, counted moves, dust.
  game.steps += p.speedNow * dt;
  if (game.steps > TILE * 0.92) {
    game.steps = 0;
    if (p.speedNow > 30) {
      sound.footstep(p.sprinting);
      game.particles.spawn(p.x, p.y + 14, { count: 2, speed: 22, life: 0.5, size: 1.8, color: '#8a94ad', gravity: -8 });
    }
  }
  const tileKey = `${Math.floor(p.x / TILE)},${Math.floor(p.y / TILE)}`;
  if (tileKey !== game.lastTile) { game.lastTile = tileKey; game.moves++; }
  revealAround(p.x, p.y, 3.1);

  // Camera follows with a little look-ahead toward the facing.
  const lookX = p.x + p.faceX * 42 - VIEW.w / 2;
  const lookY = p.y - VIEW.h / 2;
  const camBlend = 1 - Math.exp(-dt * 5.5);
  game.cam.x += (clamp(lookX, 0, Math.max(0, game.maze.cols * TILE - VIEW.w)) - game.cam.x) * camBlend;
  game.cam.y += (clamp(lookY, 0, Math.max(0, game.maze.rows * TILE - VIEW.h)) - game.cam.y) * camBlend;
  if (game.maze.cols * TILE < VIEW.w) game.cam.x = (game.maze.cols * TILE - VIEW.w) / 2;
  if (game.maze.rows * TILE < VIEW.h) game.cam.y = (game.maze.rows * TILE - VIEW.h) / 2;

  // Shards.
  game.shards.forEach((s, i) => {
    if (s.taken) return;
    const dx = p.x - (s.x + 0.5) * TILE, dy = p.y - (s.y + 0.5) * TILE;
    if (dx * dx + dy * dy < 30 * 30) {
      s.taken = true;
      const got = game.shards.filter((q) => q.taken).length;
      sound.shard(got - 1);
      game.particles.spawn((s.x + 0.5) * TILE, (s.y + 0.5) * TILE,
        { count: 26, speed: 110, life: 0.9, size: 3, color: '#ffb347', rise: 40 });
      if (got === game.shards.length) {
        game.unlocked = true;
        sound.gateOpens();
        say('The gate wakes. Follow the gold diamond on your map.', 3.6);
      } else {
        say(`Ember shard ${got} of ${game.shards.length}.`, 2.2);
      }
    }
  });

  // The gate.
  const gdx = p.x - (game.exit.x + 0.5) * TILE;
  const gdy = p.y - (game.exit.y + 0.5) * TILE;
  if (gdx * gdx + gdy * gdy < 30 * 30) {
    if (game.unlocked) winLevel();
    else if (!game.gateWarned) {
      game.gateWarned = true;
      sound.gateLocked();
      const left = game.shards.filter((s) => !s.taken).length;
      say(`Barred. ${left} ember shard${left === 1 ? '' : 's'} still burn${left === 1 ? 's' : ''} in the dark.`, 3.2);
    }
  } else if (gdx * gdx + gdy * gdy > 90 * 90) {
    game.gateWarned = false;
  }

  // Ambient motes drifting in the lantern light.
  if (Math.random() < dt * 7) {
    game.particles.spawn(p.x + (Math.random() - 0.5) * 340, p.y + (Math.random() - 0.5) * 260,
      { count: 1, speed: 7, life: 2.6, size: 1.5, color: '#cbb98a', gravity: -3, drag: 0.2 });
  }
}

function winLevel() {
  const exploredCount = game.explored.reduce((a, b) => a + b, 0);
  const exploredPct = Math.round(100 * exploredCount / (game.maze.cols * game.maze.rows));
  const timeRatio = game.parTime / Math.max(1, game.time);
  const stars = timeRatio >= 1.15 ? 3 : timeRatio >= 0.8 ? 2 : 1;
  game.winStats = {
    depth: game.depth, time: game.time, moves: game.moves,
    par: game.parTime, stars, exploredPct,
    shards: game.shards.length,
  };
  const key = `${game.difficulty}-${game.depth}`;
  if (!game.best[key] || game.time < game.best[key]) {
    game.best[key] = Math.round(game.time * 10) / 10;
    saveBest();
  }
  game.screen = 'win';
  sound.win();
  game.particles.spawn(game.player.x, game.player.y - 10,
    { count: 70, speed: 190, life: 1.5, size: 3.4, color: '#ffd98a', rise: 90 });
}

function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function drawWorld(now) {
  const cam = { x: game.cam.x, y: game.cam.y };
  if (game.shake > 0.1) {
    cam.x += (Math.random() - 0.5) * game.shake;
    cam.y += (Math.random() - 0.5) * game.shake;
  }
  ctx.fillStyle = '#070a12';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const x0 = Math.max(0, Math.floor(cam.x / TILE) - 1);
  const y0 = Math.max(0, Math.floor(cam.y / TILE) - 1);
  const x1 = Math.min(game.maze.cols - 1, Math.ceil((cam.x + VIEW.w) / TILE) + 1);
  const y1 = Math.min(game.maze.rows - 1, Math.ceil((cam.y + VIEW.h) / TILE) + 1);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (!isWall(game.maze, tx, ty)) drawFloorTile(ctx, tx, ty, cam, now);
    }
  }
  // Clicked-route marker.
  if (game.pathTarget && game.path) {
    const mx = (game.pathTarget.x + 0.5) * TILE - cam.x;
    const my = (game.pathTarget.y + 0.5) * TILE - cam.y;
    ctx.strokeStyle = 'rgba(255,217,138,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mx, my, 9 + 2.5 * Math.sin(now * 5), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,217,138,0.9)';
    ctx.beginPath();
    ctx.arc(mx, my, 2.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (game.hoverTile && game.screen === 'play' && !isWall(game.maze, game.hoverTile.x, game.hoverTile.y)) {
    ctx.strokeStyle = 'rgba(255,243,214,0.28)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(game.hoverTile.x * TILE - cam.x + 3, game.hoverTile.y * TILE - cam.y + 3, TILE - 6, TILE - 6);
  }
  const shardsLeft = game.shards.filter((s) => !s.taken).length;
  drawGate(ctx, game.exit.x, game.exit.y, cam, now, game.unlocked, shardsLeft);
  game.shards.forEach((s, i) => { if (!s.taken) drawShard(ctx, s.x, s.y, cam, now, i); });
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (isWall(game.maze, tx, ty)) drawWallTile(ctx, game.maze, tx, ty, cam);
    }
  }
  const lantern = drawKeeper(ctx, game.player, cam, now);
  game.particles.draw(ctx, cam);
  drawDarkness(fog, fctx, game, cam, VIEW, { x: lantern.lanternX, y: lantern.lanternY }, now);
  ctx.drawImage(fog, 0, 0);
  // Warm tint inside the light, cold vignette at the edges.
  const warm = ctx.createRadialGradient(
    game.player.x - cam.x, game.player.y - cam.y, 30,
    game.player.x - cam.x, game.player.y - cam.y, game.lightRadius);
  warm.addColorStop(0, 'rgba(255,190,100,0.13)');
  warm.addColorStop(1, 'rgba(255,190,100,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const vig = ctx.createRadialGradient(VIEW.w / 2, VIEW.h / 2, VIEW.h * 0.42, VIEW.w / 2, VIEW.h / 2, VIEW.h * 0.95);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
}

function drawHud(now) {
  // Top bar: depth, clock against par, moves, shards, echo, stamina.
  ctx.fillStyle = 'rgba(8,11,20,0.78)';
  ctx.fillRect(0, 0, VIEW.w, 54);
  ctx.fillStyle = 'rgba(202,161,90,0.5)';
  ctx.fillRect(0, 54, VIEW.w, 1.5);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#caa15a';
  ctx.font = '600 12px Georgia, serif';
  ctx.fillText('L A N T E R N   D E E P', 22, 22);
  ctx.fillStyle = '#f3e7cf';
  ctx.font = '600 19px Georgia, serif';
  ctx.fillText(`Depth ${game.depth} · ${DIFFICULTIES[game.difficulty].name}`, 22, 45);

  const stat = (x, label, value, color = '#f3e7cf') => {
    ctx.fillStyle = 'rgba(243,231,207,0.55)';
    ctx.font = '600 10.5px Georgia, serif';
    ctx.fillText(label, x, 20);
    ctx.fillStyle = color;
    ctx.font = '600 21px Georgia, serif';
    ctx.fillText(value, x, 45);
  };
  const overPar = game.time > game.parTime;
  stat(330, 'TIME', fmtTime(game.time), overPar ? '#e08a7a' : '#f3e7cf');
  ctx.fillStyle = 'rgba(243,231,207,0.5)';
  ctx.font = '13px Georgia, serif';
  ctx.fillText(`par ${fmtTime(game.parTime)}`, 408, 45);
  stat(492, 'MOVES', String(game.moves));
  stat(600, 'SHARDS', '');
  game.shards.forEach((s, i) => {
    const x = 606 + i * 26, y = 36;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = s.taken ? '#ffb347' : 'rgba(255,179,71,0.18)';
    ctx.strokeStyle = 'rgba(255,179,71,0.75)';
    ctx.lineWidth = 1.4;
    ctx.fillRect(-7, -7, 14, 14);
    ctx.strokeRect(-7, -7, 14, 14);
    ctx.restore();
  });
  // Echo cooldown + stamina as slim bars.
  const bar = (x, label, frac, color) => {
    ctx.fillStyle = 'rgba(243,231,207,0.55)';
    ctx.font = '600 10.5px Georgia, serif';
    ctx.fillText(label, x, 20);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.roundRect(x, 30, 92, 9, 4.5); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(x, 30, 92 * clamp(frac, 0, 1), 9, 4.5); ctx.fill();
  };
  bar(748, game.echoCooldown > 0 ? 'ECHO …' : 'ECHO [SPACE]', 1 - game.echoCooldown / 6, '#8fd0e8');
  bar(862, 'SPRINT [SHIFT]', game.stamina, '#d9a441');
  ctx.fillStyle = 'rgba(243,231,207,0.55)';
  ctx.font = '12.5px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText(game.unlocked ? 'GATE OPEN — go!' : 'gate barred', VIEW.w - 22, 24);
  ctx.fillText(game.muted ? 'muted [M]' : 'sound on [M]', VIEW.w - 22, 44);
  ctx.textAlign = 'left';

  drawMinimap(ctx, game, { x: VIEW.w - 232, y: 68, w: 212, h: 196 }, now);

  if (game.message && performance.now() / 1000 < game.messageUntil) {
    ctx.font = 'italic 600 21px Georgia, serif';
    const w = ctx.measureText(game.message).width + 44;
    ctx.fillStyle = 'rgba(8,11,20,0.82)';
    ctx.strokeStyle = 'rgba(202,161,90,0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect((VIEW.w - w) / 2, VIEW.h - 74, w, 42, 12);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f3e7cf';
    ctx.textAlign = 'center';
    ctx.fillText(game.message, VIEW.w / 2, VIEW.h - 47);
    ctx.textAlign = 'left';
  }
  ctx.fillStyle = 'rgba(243,231,207,0.42)';
  ctx.font = '12.5px Georgia, serif';
  ctx.fillText('WASD / arrows walk · click a corridor to path there · Space echo · P pause · R restart', 22, VIEW.h - 16);
}

function panel(w, h) {
  const x = (VIEW.w - w) / 2, y = (VIEW.h - h) / 2;
  ctx.fillStyle = 'rgba(7,10,18,0.88)';
  ctx.strokeStyle = 'rgba(202,161,90,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 18);
  ctx.fill(); ctx.stroke();
  return { x, y };
}

function drawTitle(now) {
  drawWorld(now);
  ctx.fillStyle = 'rgba(4,6,12,0.45)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const { x, y } = panel(640, 560);
  ctx.textAlign = 'center';
  // Little lantern emblem.
  const lx = VIEW.w / 2, ly = y + 66 + Math.sin(now * 1.7) * 3;
  const glow = ctx.createRadialGradient(lx, ly, 4, lx, ly, 74);
  glow.addColorStop(0, 'rgba(255,205,110,0.8)');
  glow.addColorStop(1, 'rgba(255,205,110,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(lx - 74, ly - 74, 148, 148);
  ctx.fillStyle = '#3a2c18';
  ctx.strokeStyle = '#caa15a';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.roundRect(lx - 13, ly - 17, 26, 34, 5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffe9b0';
  ctx.beginPath(); ctx.ellipse(lx, ly + 1, 6.5, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f3e7cf';
  ctx.font = '700 58px Georgia, serif';
  ctx.fillText('LANTERN DEEP', VIEW.w / 2, y + 152);
  ctx.fillStyle = '#caa15a';
  ctx.font = 'italic 19px Georgia, serif';
  ctx.fillText('a maze in the drowned dark', VIEW.w / 2, y + 184);
  ctx.fillStyle = 'rgba(243,231,207,0.85)';
  ctx.font = '16.5px Georgia, serif';
  ctx.fillText('Gather the ember shards hidden in the side passages,', VIEW.w / 2, y + 222);
  ctx.fillText('wake the barred gate, and walk out. Your lantern shows', VIEW.w / 2, y + 246);
  ctx.fillText('only what is near — but the map remembers everywhere.', VIEW.w / 2, y + 270);
  DIFFICULTIES.forEach((d, i) => {
    const bx = x + 44 + i * 188;
    const selected = game.difficulty === i;
    buttons.push({ id: `diff${i}`, x: bx, y: y + 300, w: 176, h: 62 });
    ctx.fillStyle = selected ? 'rgba(122,59,79,0.95)' : 'rgba(24,30,46,0.9)';
    ctx.strokeStyle = selected ? '#ffd98a' : 'rgba(202,161,90,0.5)';
    ctx.lineWidth = selected ? 2.2 : 1.4;
    ctx.beginPath(); ctx.roundRect(bx, y + 300, 176, 62, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f3e7cf';
    ctx.font = '600 18px Georgia, serif';
    ctx.fillText(`${i + 1} · ${d.name}`, bx + 88, y + 328);
    ctx.fillStyle = 'rgba(243,231,207,0.62)';
    ctx.font = '11.5px Georgia, serif';
    ctx.fillText(d.blurb, bx + 88, y + 349);
  });
  button('begin', VIEW.w / 2 - 150, y + 388, 300, 58, 'Begin the descent', 'or press Enter');
  button('help', VIEW.w / 2 - 150, y + 460, 300, 46, 'How to play  [H]');
  ctx.fillStyle = 'rgba(243,231,207,0.5)';
  ctx.font = '13px Georgia, serif';
  ctx.fillText('WASD / arrows · mouse click-to-walk · Space echo · Shift sprint', VIEW.w / 2, y + 536);
  ctx.textAlign = 'left';
}

function drawHelp() {
  drawWorld(performance.now() / 1000);
  ctx.fillStyle = 'rgba(4,6,12,0.55)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const { x, y } = panel(680, 520);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f3e7cf';
  ctx.font = '700 36px Georgia, serif';
  ctx.fillText('How to play', VIEW.w / 2, y + 62);
  ctx.textAlign = 'left';
  const lines = [
    ['Walk', 'WASD or arrow keys — or click any corridor and the keeper'],
    ['', 'takes the shortest way there. Keys always override a click.'],
    ['Sprint', 'Hold Shift. Your breath (the gold bar) runs out.'],
    ['Echo', 'Space sends a ping that reveals the map around you —'],
    ['', 'but the cavern hears it too: +3 seconds on the clock.'],
    ['Shards', 'Ember shards hide in dead ends and side passages.'],
    ['', 'The gate stays barred until every shard is yours.'],
    ['Map', 'Top right. It fills in as you explore; gold diamonds'],
    ['', 'are shards you have seen, the pale one is the gate.'],
    ['Score', 'Beat par time for three stars. Deeper levels are bigger,'],
    ['', 'darker, and hold more shards. Wrong turns cost you time.'],
  ];
  ctx.font = '16px Georgia, serif';
  lines.forEach(([head, text], i) => {
    const ly = y + 112 + i * 29;
    ctx.fillStyle = '#caa15a';
    ctx.font = '600 16px Georgia, serif';
    ctx.fillText(head, x + 56, ly);
    ctx.fillStyle = 'rgba(243,231,207,0.9)';
    ctx.font = '16px Georgia, serif';
    ctx.fillText(text, x + 150, ly);
  });
  button('back', VIEW.w / 2 - 110, y + 448, 220, 48, 'Back');
  ctx.textAlign = 'left';
}

function drawPause() {
  ctx.fillStyle = 'rgba(4,6,12,0.6)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const { y } = panel(420, 300);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f3e7cf';
  ctx.font = '700 38px Georgia, serif';
  ctx.fillText('Paused', VIEW.w / 2, y + 74);
  ctx.fillStyle = 'rgba(243,231,207,0.75)';
  ctx.font = '16px Georgia, serif';
  ctx.fillText(`Depth ${game.depth} · ${fmtTime(game.time)} · ${game.moves} moves`, VIEW.w / 2, y + 108);
  button('resume', VIEW.w / 2 - 120, y + 138, 240, 52, 'Keep walking');
  button('retry', VIEW.w / 2 - 120, y + 204, 240, 52, 'Restart depth  [R]');
  ctx.textAlign = 'left';
}

function drawWin(now) {
  const s = game.winStats;
  ctx.fillStyle = 'rgba(4,6,12,0.5)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const { y } = panel(560, 470);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#caa15a';
  ctx.font = '600 14px Georgia, serif';
  ctx.fillText(`D E P T H   ${s.depth}   C L E A R E D`, VIEW.w / 2, y + 52);
  ctx.fillStyle = '#f3e7cf';
  ctx.font = '700 46px Georgia, serif';
  ctx.fillText('Out of the dark', VIEW.w / 2, y + 104);
  for (let i = 0; i < 3; i++) {
    const sx = VIEW.w / 2 + (i - 1) * 64, sy = y + 152;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.PI / 4);
    const r = i < s.stars ? 17 : 13;
    ctx.fillStyle = i < s.stars ? '#ffb347' : 'rgba(255,179,71,0.15)';
    ctx.strokeStyle = 'rgba(255,179,71,0.8)';
    ctx.lineWidth = 1.8;
    ctx.fillRect(-r / 1.4, -r / 1.4, r * 1.42, r * 1.42);
    ctx.strokeRect(-r / 1.4, -r / 1.4, r * 1.42, r * 1.42);
    ctx.restore();
  }
  const rows = [
    ['Time', `${fmtTime(s.time)}  (par ${fmtTime(s.par)})`],
    ['Moves', String(s.moves)],
    ['Ember shards', String(s.shards)],
    ['Map explored', `${s.exploredPct}%`],
  ];
  ctx.font = '18px Georgia, serif';
  rows.forEach(([k, v], i) => {
    const ry = y + 214 + i * 36;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(243,231,207,0.65)';
    ctx.fillText(k, VIEW.w / 2 - 170, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f3e7cf';
    ctx.fillText(v, VIEW.w / 2 + 170, ry);
  });
  const best = game.best[`${game.difficulty}-${s.depth}`];
  if (best) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#caa15a';
    ctx.font = 'italic 15px Georgia, serif';
    ctx.fillText(`best on this depth: ${fmtTime(best)}`, VIEW.w / 2, y + 366);
  }
  button('next', VIEW.w / 2 - 230, y + 386, 220, 54, `Descend to depth ${s.depth + 1}`, 'Enter');
  button('retry', VIEW.w / 2 + 10, y + 386, 220, 54, 'Walk it again', 'R');
  ctx.textAlign = 'left';
}

// Screenshot staging: ?shot=title|play|gate|win&seed=N builds a real,
// deterministic mid-run state so the maker's screenshots show the game
// as it actually renders — explored map, shards, HUD and all.
function stageShot(kind) {
  game.difficulty = 1;
  startLevel(kind === 'gate' ? 2 : 1, SHOT_SEED);
  const path = findPath(game.maze, 1, 1, game.exit.x, game.exit.y) || [];
  const walkTo = (frac) => {
    const upto = Math.floor(path.length * frac);
    for (let i = 0; i <= upto && i < path.length; i++) {
      revealAround((path[i][0] + 0.5) * TILE, (path[i][1] + 0.5) * TILE, 3.1);
    }
    const [tx, ty] = path[Math.min(upto, path.length - 1)];
    game.player.x = (tx + 0.5) * TILE;
    game.player.y = (ty + 0.5) * TILE;
    game.moves = upto;
    return upto;
  };
  if (kind === 'title') {
    walkTo(0.3);
    game.screen = 'title';
  } else if (kind === 'play') {
    const steps = walkTo(0.46);
    game.time = steps * 0.85 + 9;
    if (game.shards[0]) { game.shards[0].taken = true; revealAround((game.shards[0].x + 0.5) * TILE, (game.shards[0].y + 0.5) * TILE, 2.5); }
    for (const s of game.shards) revealAround((s.x + 0.5) * TILE, (s.y + 0.5) * TILE, 1.6);
    revealAround((game.exit.x + 0.5) * TILE, (game.exit.y + 0.5) * TILE, 1.6);
    game.echo = 0.62;
    game.echoCooldown = 3.4;
    game.stamina = 0.72;
    game.screen = 'play';
    say('Ember shard 1 of 3.', 999);
  } else if (kind === 'gate') {
    const steps = walkTo(0.97);
    game.time = steps * 0.8 + 21;
    for (const s of game.shards) {
      s.taken = true;
      revealAround((s.x + 0.5) * TILE, (s.y + 0.5) * TILE, 2.6);
    }
    game.unlocked = true;
    const near = path[Math.max(0, path.length - 4)];
    game.player.x = (near[0] + 0.5) * TILE;
    game.player.y = (near[1] + 0.5) * TILE;
    game.player.faceX = Math.sign(game.exit.x - near[0]) || 1;
    revealAround(game.player.x, game.player.y, 3.4);
    game.screen = 'play';
    say('The gate wakes. Follow the gold diamond on your map.', 999);
  } else if (kind === 'win') {
    const steps = walkTo(1);
    game.time = steps * 0.72 + 16;
    for (const s of game.shards) s.taken = true;
    game.unlocked = true;
    game.player.x = (game.exit.x + 0.5) * TILE;
    game.player.y = (game.exit.y + 0.5) * TILE;
    winLevel();
  }
  game.particles.spawn(game.player.x, game.player.y - 6,
    { count: 26, speed: 60, life: 2.2, size: 2.2, color: '#ffd98a', rise: 26 });
  snapCamera();
  game.cam.x = clamp(game.player.x - VIEW.w / 2, 0, Math.max(0, game.maze.cols * TILE - VIEW.w));
  game.cam.y = clamp(game.player.y - VIEW.h / 2, 0, Math.max(0, game.maze.rows * TILE - VIEW.h));
  if (kind === 'gate') {
    // Frame keeper and gate together, even at the maze's edge.
    game.cam.x = (game.exit.x + 0.5) * TILE - VIEW.w * 0.42;
    game.cam.y = (game.exit.y + 0.5) * TILE - VIEW.h * 0.66;
  }
  if (kind === 'win') game.messageUntil = 0;
}

let last = performance.now();
function frame(nowMs) {
  const now = nowMs / 1000;
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  buttons.length = 0;
  if (!SHOT) update(dt, now);
  else game.particles.update(dt);
  if (game.screen === 'title') drawTitle(now);
  else if (game.screen === 'help') drawHelp();
  else {
    drawWorld(now);
    drawHud(now);
    if (game.screen === 'pause') drawPause();
    if (game.screen === 'win') drawWin(now);
  }
  requestAnimationFrame(frame);
}

if (SHOT) stageShot(SHOT);
else {
  startLevel(1, nextSeed());
  game.screen = 'title';
  // A lived-in backdrop behind the title: part of the map already known.
  const path = findPath(game.maze, 1, 1, game.exit.x, game.exit.y) || [];
  for (let i = 0; i < path.length * 0.3; i++) {
    revealAround((path[i][0] + 0.5) * TILE, (path[i][1] + 0.5) * TILE, 3.1);
  }
  const mid = path[Math.floor(path.length * 0.3)] || [1, 1];
  game.player.x = (mid[0] + 0.5) * TILE;
  game.player.y = (mid[1] + 0.5) * TILE;
  snapCamera();
}
requestAnimationFrame(frame);
