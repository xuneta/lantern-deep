// Lantern Deep — canvas rendering.
// Stone floor with per-tile variation, block walls with a lit top face,
// a darkness layer cut by the lantern's light (explored ground stays dimly
// remembered), the ember gate, floating shards, and the keeper himself.

import { hash2, isWall } from './maze.js';

export const TILE = 56;

// Each depth has its own cavern mood: drowned blue, moss green,
// ember red, violet deep. The lantern and ember stay warm throughout,
// so the keeper always reads against the stone.
export const THEMES = [
  { name: 'the Drowned Halls', floorA: '#2e3648', floorB: '#283041', floorEdge: '#1a2130',
    puddle: '#3d6a8c', moss: '#38604a', wallTop: '#55688c', wallTopLit: '#6d84ad',
    wallFace: '#2b3549', wallEdge: '#10151f', crack: '#171e2c', crystal: '#8fd0e8' },
  { name: 'the Mossroot Warrens', floorA: '#2c3a34', floorB: '#25322c', floorEdge: '#16211c',
    puddle: '#33655c', moss: '#4a7d4f', wallTop: '#4f6e5c', wallTopLit: '#648a72',
    wallFace: '#27392f', wallEdge: '#0e1712', crack: '#14231a', crystal: '#a8e6a1' },
  { name: 'the Ember Vaults', floorA: '#3d2f33', floorB: '#34282c', floorEdge: '#211619',
    puddle: '#7a4a34', moss: '#5c4a34', wallTop: '#7d5a52', wallTopLit: '#99705f',
    wallFace: '#3c2a2c', wallEdge: '#1a0f10', crack: '#241315', crystal: '#ffb347' },
  { name: 'the Violet Deep', floorA: '#322e48', floorB: '#2a2740', floorEdge: '#191630',
    puddle: '#4a4a8c', moss: '#3d3866', wallTop: '#605a8c', wallTopLit: '#786fa8',
    wallFace: '#2f2b49', wallEdge: '#120f24', crack: '#1a1733', crystal: '#c9a8ff' },
];
let PALETTE = { ...THEMES[0],
  ember: '#ffb347', emberCore: '#fff3d6', gateGlow: '#ffd98a',
  cloak: '#7a3b4f', cloakDark: '#5c2a3b', skin: '#e8c39a' };
export function setTheme(depth) {
  const t = THEMES[(depth - 1) % THEMES.length];
  PALETTE = { ...t, ember: '#ffb347', emberCore: '#fff3d6', gateGlow: '#ffd98a',
    cloak: '#7a3b4f', cloakDark: '#5c2a3b', skin: '#e8c39a' };
  return t.name;
}
// Wall torches: a fixed hash decides which south faces carry a brazier,
// so render and darkness agree without storing state.
export function hasTorch(tx, ty) { return hash2(tx, ty, 91) > 0.93; }

export class Particles {
  constructor() { this.list = []; }
  spawn(x, y, opts = {}) {
    const n = opts.count || 10;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (opts.speed || 60) * (0.3 + Math.random() * 0.9);
      this.list.push({
        x, y,
        vx: Math.cos(a) * sp + (opts.vx || 0),
        vy: Math.sin(a) * sp + (opts.vy || 0) - (opts.rise || 0),
        life: 0, maxLife: (opts.life || 0.8) * (0.5 + Math.random()),
        size: (opts.size || 2.4) * (0.5 + Math.random()),
        color: opts.color || '#ffb347',
        gravity: opts.gravity ?? 30,
        drag: opts.drag ?? 1.6,
      });
    }
  }
  update(dt) {
    for (const p of this.list) {
      p.life += dt;
      p.vy += p.gravity * dt;
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d; p.vy *= d;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    this.list = this.list.filter((p) => p.life < p.maxLife);
  }
  draw(ctx, cam) {
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.list) {
      const t = 1 - p.life / p.maxLife;
      ctx.globalAlpha = t * 0.9;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x - cam.x, p.y - cam.y, p.size * t + 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = t * 0.5;
      ctx.beginPath();
      ctx.arc(p.x - cam.x, p.y - cam.y, (p.size * t + 0.4) * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}

function tileRect(ctx, tx, ty, cam) {
  return [tx * TILE - cam.x, ty * TILE - cam.y];
}

export function drawFloorTile(ctx, tx, ty, cam, time) {
  const [x, y] = tileRect(ctx, tx, ty, cam);
  const v = hash2(tx, ty, 7);
  const fg = ctx.createLinearGradient(x, y, x + TILE, y + TILE);
  fg.addColorStop(0, v > 0.5 ? PALETTE.floorA : PALETTE.floorB);
  fg.addColorStop(1, v > 0.5 ? PALETTE.floorB : PALETTE.floorEdge);
  ctx.fillStyle = fg;
  ctx.fillRect(x, y, TILE, TILE);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fillRect(x, y, TILE, 2);
  ctx.fillRect(x, y, 2, TILE);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(x, y + TILE - 3, TILE, 3);
  for (let i = 0; i < 5; i++) {
    const sx = x + 5 + hash2(tx, ty, 70 + i) * (TILE - 10);
    const sy = y + 5 + hash2(tx, ty, 80 + i) * (TILE - 10);
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.arc(sx, sy, 1 + hash2(tx, ty, 90 + i) * 1.8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = PALETTE.floorEdge;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
  // Flagstone seams, offset per tile so the floor does not look stamped.
  ctx.strokeStyle = 'rgba(10,14,22,0.35)';
  ctx.beginPath();
  const seam = 12 + v * 22;
  ctx.moveTo(x + seam, y + 2); ctx.lineTo(x + seam, y + TILE - 2);
  ctx.stroke();
  if (v > 0.86) {
    // A still puddle catching the light.
    ctx.fillStyle = PALETTE.puddle;
    ctx.globalAlpha = 0.55 + 0.15 * Math.sin(time * 1.6 + tx * 3 + ty);
    ctx.beginPath();
    ctx.ellipse(x + TILE / 2, y + TILE / 2 + 4, TILE * 0.34, TILE * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    // Rain rings spreading across the puddle, and a lantern sparkle.
    ctx.strokeStyle = 'rgba(210,235,255,0.5)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 2; i++) {
      const phase = (time * 0.55 + v * 7 + i * 0.5) % 1;
      ctx.globalAlpha = 0.5 * (1 - phase);
      ctx.beginPath();
      ctx.ellipse(x + TILE / 2, y + TILE / 2 + 4, 3 + phase * TILE * 0.3,
        2 + phase * TILE * 0.17, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.35 + 0.3 * Math.sin(time * 3.1 + tx * 5 + ty * 2);
    ctx.fillStyle = '#eaf6ff';
    ctx.beginPath();
    ctx.ellipse(x + TILE * 0.4, y + TILE * 0.52, 5, 1.6, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else if (v < 0.1) {
    ctx.fillStyle = PALETTE.moss;
    ctx.globalAlpha = 0.5;
    for (let i = 0; i < 4; i++) {
      const mx = x + 6 + hash2(tx, ty, 20 + i) * (TILE - 12);
      const my = y + 6 + hash2(tx, ty, 30 + i) * (TILE - 12);
      ctx.beginPath();
      ctx.arc(mx, my, 2.5 + hash2(tx, ty, 40 + i) * 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

export function drawWallTile(ctx, maze, tx, ty, cam) {
  const [x, y] = tileRect(ctx, tx, ty, cam);
  const v = hash2(tx, ty, 11);
  const belowOpen = !isWall(maze, tx, ty + 1);
  // Face first (the south side you walk against), then the top slab.
  ctx.fillStyle = PALETTE.wallFace;
  ctx.fillRect(x, y, TILE, TILE);
  if (belowOpen) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x, y + TILE - 7, TILE, 7);
    ctx.strokeStyle = 'rgba(8,11,18,0.6)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(x + (TILE / 3) * i + (v - 0.5) * 6, y + TILE - 16);
      ctx.lineTo(x + (TILE / 3) * i + (v - 0.5) * 6, y + TILE - 7);
      ctx.stroke();
    }
  }
  // The top slab only insets where it meets open floor, so adjoining
  // walls read as one rock mass instead of a grid of floating tiles.
  const il = isWall(maze, tx - 1, ty) ? 0 : 3;
  const ir = isWall(maze, tx + 1, ty) ? 0 : 3;
  const it = isWall(maze, tx, ty - 1) ? 0 : 3;
  const ib = belowOpen ? 12 : 0;
  const wg = ctx.createLinearGradient(x, y + it, x, y + TILE - ib);
  wg.addColorStop(0, PALETTE.wallTopLit);
  wg.addColorStop(0.45, v > 0.6 ? PALETTE.wallTopLit : PALETTE.wallTop);
  wg.addColorStop(1, PALETTE.wallFace);
  ctx.fillStyle = wg;
  ctx.fillRect(x + il, y + it, TILE - il - ir, TILE - it - ib);
  if (belowOpen) {
    const sh = ctx.createLinearGradient(0, y + TILE - ib, 0, y + TILE + 14);
    sh.addColorStop(0, 'rgba(0,0,0,0.42)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh;
    ctx.fillRect(x, y + TILE - ib, TILE, ib + 14);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  if (it) ctx.fillRect(x + il, y + it, TILE - il - ir, 3);
  if (il) ctx.fillRect(x + il, y + it, 3, TILE - it - ib);
  ctx.strokeStyle = PALETTE.wallEdge;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (it) { ctx.moveTo(x + il, y + it); ctx.lineTo(x + TILE - ir, y + it); }
  if (il) { ctx.moveTo(x + il, y + it); ctx.lineTo(x + il, y + TILE - ib); }
  if (ir) { ctx.moveTo(x + TILE - ir, y + it); ctx.lineTo(x + TILE - ir, y + TILE - ib); }
  if (belowOpen) { ctx.moveTo(x + il, y + TILE - ib); ctx.lineTo(x + TILE - ir, y + TILE - ib); }
  ctx.stroke();
  if (v > 0.78) {
    // A crack wandering across the slab.
    ctx.strokeStyle = PALETTE.crack;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    let cx = x + 8 + v * 10, cy = y + 7;
    ctx.moveTo(cx, cy);
    for (let i = 0; i < 3; i++) {
      cx += (hash2(tx, ty, 50 + i) - 0.3) * 16;
      cy += 8 + hash2(tx, ty, 60 + i) * 6;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }
  if (v < 0.14) {
    ctx.fillStyle = PALETTE.moss;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.ellipse(x + TILE * (0.3 + v), y + 9, 9, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (v > 0.9) {
    // A crystal cluster growing out of the slab, catching the light.
    const cx = x + TILE * (0.3 + v * 0.4), cy = y + TILE * 0.42;
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, 20);
    glow.addColorStop(0, PALETTE.crystal + '55');
    glow.addColorStop(1, PALETTE.crystal + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 20, cy - 20, 40, 40);
    ctx.fillStyle = PALETTE.crystal;
    ctx.strokeStyle = 'rgba(10,14,22,0.55)';
    ctx.lineWidth = 1;
    for (const [dx, h, w] of [[-5, 11, 4.4], [1, 16, 5.4], [6.5, 9, 3.8]]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx - w / 2, cy + 5);
      ctx.lineTo(cx + dx, cy + 5 - h);
      ctx.lineTo(cx + dx + w / 2, cy + 5);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.arc(cx + 1, cy - 9, 1.5, 0, Math.PI * 2); ctx.fill();
  }
}

// A brazier bolted to a south wall face, flame dancing. Drawn after the
// walls so it sits in front of the stone; its light is cut into the
// darkness layer separately.
export function drawTorch(ctx, tx, ty, cam, time) {
  const x = tx * TILE + TILE / 2 - cam.x;
  const y = ty * TILE + TILE - 12 - cam.y;
  const flick = 0.82 + 0.18 * Math.sin(time * 13 + tx * 7 + ty * 3) * Math.sin(time * 5.7 + tx);
  const glow = ctx.createRadialGradient(x, y - 8, 2, x, y - 8, 58 * flick);
  glow.addColorStop(0, 'rgba(255,196,100,0.55)');
  glow.addColorStop(0.5, 'rgba(255,150,60,0.18)');
  glow.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - 60, y - 68, 120, 120);
  ctx.strokeStyle = '#241a10';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x, y + 9); ctx.lineTo(x, y - 2); ctx.stroke();
  ctx.fillStyle = '#4a3620';
  ctx.strokeStyle = '#caa15a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x - 8, y - 4); ctx.lineTo(x + 8, y - 4);
  ctx.lineTo(x + 4.5, y + 3); ctx.lineTo(x - 4.5, y + 3);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  const fh = 15 * flick;
  const flame = ctx.createLinearGradient(x, y - 4 - fh, x, y - 3);
  flame.addColorStop(0, 'rgba(255,240,190,0.95)');
  flame.addColorStop(0.55, '#ffb347');
  flame.addColorStop(1, '#d96f26');
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.moveTo(x - 5, y - 4);
  ctx.quadraticCurveTo(x - 5.5, y - 4 - fh * 0.6, x + Math.sin(time * 9 + tx) * 2.2, y - 4 - fh);
  ctx.quadraticCurveTo(x + 5.5, y - 4 - fh * 0.6, x + 5, y - 4);
  ctx.closePath(); ctx.fill();
}

// A drowned wisp: a drifting shade with two cold eyes. It wants your
// light; touching it costs time and throws you back.
export function drawWisp(ctx, wisp, cam, time) {
  const x = wisp.x - cam.x;
  const y = wisp.y - cam.y + Math.sin(time * 2.3 + wisp.phase) * 4;
  const halo = ctx.createRadialGradient(x, y, 2, x, y, 44);
  halo.addColorStop(0, 'rgba(150,220,255,0.4)');
  halo.addColorStop(1, 'rgba(150,220,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(x - 44, y - 44, 88, 88);
  ctx.fillStyle = 'rgba(190,228,250,0.82)';
  ctx.strokeStyle = 'rgba(90,140,190,0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x - 13, y + 14);
  ctx.quadraticCurveTo(x - 16, y - 12, x, y - 17);
  ctx.quadraticCurveTo(x + 16, y - 12, x + 13, y + 14);
  for (let i = 0; i < 4; i++) {
    const wx = x + 13 - (i + 0.5) * 6.5;
    ctx.quadraticCurveTo(wx, y + 9 + Math.sin(time * 6 + wisp.phase + i * 1.6) * 3.4,
      x + 13 - (i + 1) * 6.5, y + 14);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  const look = wisp.faceX >= 0 ? 2.4 : -2.4;
  ctx.fillStyle = '#0d2233';
  for (const ex of [-5, 5]) {
    ctx.beginPath();
    ctx.ellipse(x + ex + look, y - 5, 2.5, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(160,230,255,0.95)';
  for (const ex of [-5, 5]) {
    ctx.beginPath(); ctx.arc(x + ex + look, y - 6, 1.05, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(13,34,51,0.75)';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.arc(x + look, y + 4.5, 3, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
}

export function drawGate(ctx, gx, gy, cam, time, unlocked, shardsLeft) {
  const cx = gx * TILE + TILE / 2 - cam.x;
  const cy = gy * TILE + TILE / 2 - cam.y;
  const pulse = 0.75 + 0.25 * Math.sin(time * 2.4);
  // Halo so the way out reads from down a corridor.
  const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, TILE * 2.1);
  halo.addColorStop(0, unlocked ? `rgba(255,205,110,${0.5 * pulse})` : 'rgba(120,140,190,0.28)');
  halo.addColorStop(1, 'rgba(255,205,110,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(cx - TILE * 2.1, cy - TILE * 2.1, TILE * 4.2, TILE * 4.2);
  // Stone arch.
  ctx.fillStyle = '#46536e';
  ctx.strokeStyle = '#121826';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 19, cy + 21);
  ctx.lineTo(cx - 19, cy - 6);
  ctx.quadraticCurveTo(cx - 19, cy - 24, cx, cy - 24);
  ctx.quadraticCurveTo(cx + 19, cy - 24, cx + 19, cy - 6);
  ctx.lineTo(cx + 19, cy + 21);
  ctx.lineTo(cx + 11, cy + 21);
  ctx.lineTo(cx + 11, cy - 4);
  ctx.quadraticCurveTo(cx + 11, cy - 16, cx, cy - 16);
  ctx.quadraticCurveTo(cx - 11, cy - 16, cx - 11, cy - 4);
  ctx.lineTo(cx - 11, cy + 21);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // The doorway itself: warm light when open, barred gloom when locked.
  const door = ctx.createLinearGradient(cx, cy - 16, cx, cy + 21);
  if (unlocked) {
    door.addColorStop(0, '#fff6da');
    door.addColorStop(0.6, PALETTE.gateGlow);
    door.addColorStop(1, '#e08a3c');
  } else {
    door.addColorStop(0, '#1a2233');
    door.addColorStop(1, '#0d1220');
  }
  ctx.fillStyle = door;
  ctx.beginPath();
  ctx.moveTo(cx - 11, cy + 21);
  ctx.lineTo(cx - 11, cy - 4);
  ctx.quadraticCurveTo(cx - 11, cy - 16, cx, cy - 16);
  ctx.quadraticCurveTo(cx + 11, cy - 16, cx + 11, cy - 4);
  ctx.lineTo(cx + 11, cy + 21);
  ctx.closePath();
  ctx.fill();
  if (!unlocked) {
    ctx.strokeStyle = '#5a6a8c';
    ctx.lineWidth = 3;
    for (const bx of [-6, 0, 6]) {
      ctx.beginPath();
      ctx.moveTo(cx + bx, cy - 13);
      ctx.lineTo(cx + bx, cy + 21);
      ctx.stroke();
    }
    // One rune slot per missing shard, so the lock explains itself.
    for (let i = 0; i < shardsLeft; i++) {
      const rx = cx + (i - (shardsLeft - 1) / 2) * 11;
      ctx.fillStyle = 'rgba(255,179,71,0.9)';
      ctx.save();
      ctx.translate(rx, cy - 27);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-3.4, -3.4, 6.8, 6.8);
      ctx.restore();
    }
  }
}

export function drawShard(ctx, sx, sy, cam, time, index) {
  const bob = Math.sin(time * 2.2 + index * 1.7) * 4;
  const cx = sx * TILE + TILE / 2 - cam.x;
  const cy = sy * TILE + TILE / 2 - cam.y + bob;
  const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, 34);
  halo.addColorStop(0, 'rgba(255,179,71,0.55)');
  halo.addColorStop(1, 'rgba(255,179,71,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(cx - 34, cy - 34, 68, 68);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.sin(time * 1.4 + index) * 0.35);
  const grad = ctx.createLinearGradient(0, -13, 0, 13);
  grad.addColorStop(0, PALETTE.emberCore);
  grad.addColorStop(0.5, PALETTE.ember);
  grad.addColorStop(1, '#d96f26');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#8a4416';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(8, -2);
  ctx.lineTo(4.5, 13);
  ctx.lineTo(-4.5, 13);
  ctx.lineTo(-8, -2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -14); ctx.lineTo(0, 13);
  ctx.stroke();
  ctx.restore();
  // Soft shadow on the floor beneath the floating shard.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, sy * TILE + TILE / 2 + 13 - cam.y, 9, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function drawKeeper(ctx, player, cam, time) {
  const x = player.x - cam.x;
  const y = player.y - cam.y;
  const moving = player.speedNow > 12;
  const bob = moving ? Math.abs(Math.sin(time * (player.sprinting ? 13 : 9.5))) * 2.6 : Math.sin(time * 2) * 0.8;
  const face = player.faceX >= 0 ? 1 : -1;
  // Ground shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(x, y + 15, 13, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(x, y - bob);
  ctx.scale(face, 1);
  // Cloak: a bell shape that sways against the stride.
  const sway = moving ? Math.sin(time * 9.5) * 2.2 : 0;
  ctx.fillStyle = PALETTE.cloak;
  ctx.strokeStyle = '#38141f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.quadraticCurveTo(11, -14, 12.5, 2);
  ctx.quadraticCurveTo(13.5, 12, 10 + sway, 16);
  ctx.quadraticCurveTo(0, 19, -10 - sway, 16);
  ctx.quadraticCurveTo(-13.5, 12, -12.5, 2);
  ctx.quadraticCurveTo(-11, -14, 0, -17);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = PALETTE.cloakDark;
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.quadraticCurveTo(-11, -14, -12.5, 2);
  ctx.quadraticCurveTo(-13, 11, -10 - sway, 16);
  ctx.quadraticCurveTo(-4, 17.5, -3, 4);
  ctx.quadraticCurveTo(-3.5, -8, 0, -17);
  ctx.fill();
  // Hood and face in shadow, lit from the lantern side.
  ctx.fillStyle = '#4a2432';
  ctx.beginPath();
  ctx.arc(1.5, -13, 8.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = PALETTE.skin;
  ctx.beginPath();
  ctx.arc(3.4, -12.4, 5.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b1a20';
  ctx.beginPath();
  ctx.arc(5.6, -13, 1.25, 0, Math.PI * 2);
  ctx.fill();
  // Scarf knot.
  ctx.fillStyle = '#d9a441';
  ctx.beginPath();
  ctx.arc(2, -5.5, 3.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // The lantern, swinging from the leading hand.
  const swing = moving ? Math.sin(time * (player.sprinting ? 13 : 9.5)) * 0.38 : Math.sin(time * 1.8) * 0.09;
  const handX = x + face * 13;
  const handY = y - bob + 1;
  const lx = handX + Math.sin(swing) * 15;
  const ly = handY + Math.cos(swing) * 15;
  ctx.strokeStyle = '#caa15a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(handX, handY);
  ctx.lineTo(lx, ly - 7);
  ctx.stroke();
  const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 46);
  glow.addColorStop(0, 'rgba(255,214,140,0.85)');
  glow.addColorStop(0.35, 'rgba(255,179,71,0.35)');
  glow.addColorStop(1, 'rgba(255,179,71,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(lx - 46, ly - 46, 92, 92);
  ctx.fillStyle = '#3a2c18';
  ctx.strokeStyle = '#caa15a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(lx - 5.5, ly - 7, 11, 14, 2.5);
  ctx.fill();
  ctx.stroke();
  const flame = 0.8 + 0.2 * Math.sin(time * 11) * Math.sin(time * 5.3);
  ctx.fillStyle = '#ffe9b0';
  ctx.beginPath();
  ctx.ellipse(lx, ly + 0.5, 3 * flame, 4.6 * flame, 0, 0, Math.PI * 2);
  ctx.fill();
  return { lanternX: lx + cam.x, lanternY: ly + cam.y };
}

// Darkness with the lantern cut out of it. Explored tiles stay faintly
// visible (memory), the echo pulse briefly reveals a wide ring, and the
// gate/shards glimmer through the dark once found.
export function drawDarkness(fog, fctx, game, cam, view, lantern, time) {
  if (fog.width !== view.w || fog.height !== view.h) {
    fog.width = view.w;
    fog.height = view.h;
  }
  fctx.globalCompositeOperation = 'source-over';
  fctx.clearRect(0, 0, view.w, view.h);
  fctx.fillStyle = 'rgba(3,5,12,0.965)';
  fctx.fillRect(0, 0, view.w, view.h);
  fctx.globalCompositeOperation = 'destination-out';
  // Remembered ground.
  const x0 = Math.max(0, Math.floor(cam.x / TILE));
  const y0 = Math.max(0, Math.floor(cam.y / TILE));
  const x1 = Math.min(game.maze.cols - 1, Math.ceil((cam.x + view.w) / TILE));
  const y1 = Math.min(game.maze.rows - 1, Math.ceil((cam.y + view.h) / TILE));
  fctx.fillStyle = 'rgba(0,0,0,0.47)';
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (!game.explored[ty * game.maze.cols + tx]) continue;
      fctx.fillRect(tx * TILE - cam.x - 1, ty * TILE - cam.y - 1, TILE + 2, TILE + 2);
    }
  }
  // Lantern light, flickering a little.
  const flicker = 1 + 0.035 * Math.sin(time * 9.1) + 0.025 * Math.sin(time * 23.7);
  const radius = game.lightRadius * flicker;
  const lx = lantern.x - cam.x, ly = lantern.y - cam.y;
  const light = fctx.createRadialGradient(lx, ly, radius * 0.12, lx, ly, radius);
  light.addColorStop(0, 'rgba(0,0,0,1)');
  light.addColorStop(0.5, 'rgba(0,0,0,0.94)');
  light.addColorStop(0.78, 'rgba(0,0,0,0.62)');
  light.addColorStop(0.93, 'rgba(0,0,0,0.22)');
  light.addColorStop(1, 'rgba(0,0,0,0)');
  fctx.fillStyle = light;
  fctx.fillRect(lx - radius, ly - radius, radius * 2, radius * 2);
  // Echo pulse ring.
  if (game.echo > 0) {
    const t = 1 - game.echo / game.echoMax;
    const r = 40 + t * TILE * 9;
    const ring = fctx.createRadialGradient(game.player.x - cam.x, game.player.y - cam.y, Math.max(0, r - 90), game.player.x - cam.x, game.player.y - cam.y, r);
    ring.addColorStop(0, 'rgba(0,0,0,0)');
    ring.addColorStop(0.75, `rgba(0,0,0,${0.75 * (1 - t)})`);
    ring.addColorStop(1, 'rgba(0,0,0,0)');
    fctx.fillStyle = ring;
    fctx.fillRect(game.player.x - cam.x - r, game.player.y - cam.y - r, r * 2, r * 2);
  }
  // Found objectives glimmer.
  const glimmer = (tx, ty, r, a) => {
    const gx = tx * TILE + TILE / 2 - cam.x;
    const gy = ty * TILE + TILE / 2 - cam.y;
    const g = fctx.createRadialGradient(gx, gy, 2, gx, gy, r);
    g.addColorStop(0, `rgba(0,0,0,${a})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    fctx.fillStyle = g;
    fctx.fillRect(gx - r, gy - r, r * 2, r * 2);
  };
  if (game.explored[game.exit.y * game.maze.cols + game.exit.x]) {
    glimmer(game.exit.x, game.exit.y, TILE * 1.7, 0.8);
  }
  for (const s of game.shards) {
    if (!s.taken && game.explored[s.y * game.maze.cols + s.x]) glimmer(s.x, s.y, TILE * 1.1, 0.65);
  }
  // Brazier light pools on explored south faces.
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (!isWall(game.maze, tx, ty) || isWall(game.maze, tx, ty + 1)) continue;
      if (!hasTorch(tx, ty)) continue;
      const gx = tx * TILE + TILE / 2 - cam.x;
      const gy = ty * TILE + TILE - 16 - cam.y;
      const fl = 0.9 + 0.1 * Math.sin(time * 12 + tx * 7);
      const g = fctx.createRadialGradient(gx, gy, 4, gx, gy, TILE * 2.3 * fl);
      g.addColorStop(0, 'rgba(0,0,0,0.95)');
      g.addColorStop(0.6, 'rgba(0,0,0,0.55)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      fctx.fillStyle = g;
      fctx.fillRect(gx - TILE * 2.4, gy - TILE * 2.4, TILE * 4.8, TILE * 4.8);
    }
  }
  // Wisps carry their own cold glow through the dark.
  for (const w of game.wisps || []) {
    const gx = w.x - cam.x, gy = w.y - cam.y;
    const g = fctx.createRadialGradient(gx, gy, 3, gx, gy, TILE * 1.5);
    g.addColorStop(0, 'rgba(0,0,0,0.85)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    fctx.fillStyle = g;
    fctx.fillRect(gx - TILE * 1.6, gy - TILE * 1.6, TILE * 3.2, TILE * 3.2);
  }
  fctx.globalCompositeOperation = 'source-over';
}

// The map that fills as you explore: only visited tiles are drawn,
// walls as pale blocks, floor as dark cells, you and the gate marked.
export function drawMinimap(ctx, game, box, time) {
  const { maze } = game;
  ctx.save();
  const mg = ctx.createLinearGradient(box.x, box.y, box.x, box.y + box.h);
  mg.addColorStop(0, 'rgba(16,22,38,0.92)');
  mg.addColorStop(1, 'rgba(6,9,17,0.92)');
  ctx.fillStyle = mg;
  ctx.strokeStyle = 'rgba(202,161,90,0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.w, box.h, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#caa15a';
  ctx.font = '600 10px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('M A P', box.x + 10, box.y + 15);
  const pad = 8, top = 20;
  const cell = Math.min((box.w - pad * 2) / maze.cols, (box.h - top - pad) / maze.rows);
  const ox = box.x + (box.w - cell * maze.cols) / 2;
  const oy = box.y + top + (box.h - top - pad - cell * maze.rows) / 2;
  for (let ty = 0; ty < maze.rows; ty++) {
    for (let tx = 0; tx < maze.cols; tx++) {
      if (!game.explored[ty * maze.cols + tx]) continue;
      ctx.fillStyle = maze.grid[ty * maze.cols + tx] === 1 ? '#54648a' : '#1c2639';
      ctx.fillRect(ox + tx * cell, oy + ty * cell, Math.ceil(cell), Math.ceil(cell));
    }
  }
  for (const s of game.shards) {
    if (s.taken || !game.explored[s.y * maze.cols + s.x]) continue;
    ctx.fillStyle = PALETTE.ember;
    ctx.beginPath();
    ctx.arc(ox + (s.x + 0.5) * cell, oy + (s.y + 0.5) * cell, Math.max(2, cell * 0.42), 0, Math.PI * 2);
    ctx.fill();
  }
  if (game.explored[game.exit.y * maze.cols + game.exit.x]) {
    const gx = ox + (game.exit.x + 0.5) * cell;
    const gy = oy + (game.exit.y + 0.5) * cell;
    ctx.fillStyle = game.unlocked ? '#ffe9b0' : '#8fa3cc';
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(Math.PI / 4);
    const r = Math.max(2.6, cell * 0.55) * (1 + 0.18 * Math.sin(time * 3));
    ctx.fillRect(-r / 1.4, -r / 1.4, r * 1.42, r * 1.42);
    ctx.restore();
  }
  for (const w of game.wisps || []) {
    const wtx = Math.floor(w.x / TILE), wty = Math.floor(w.y / TILE);
    if (!game.explored[wty * maze.cols + wtx]) continue;
    ctx.fillStyle = '#a8dcff';
    ctx.beginPath();
    ctx.arc(ox + (w.x / TILE) * cell, oy + (w.y / TILE) * cell, Math.max(1.8, cell * 0.34), 0, Math.PI * 2);
    ctx.fill();
  }
  // Keeper dot with a soft pulse ring.
  const px = ox + (game.player.x / TILE) * cell;
  const py = oy + (game.player.y / TILE) * cell;
  ctx.strokeStyle = 'rgba(255,214,140,0.8)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(px, py, 4.5 + 1.6 * Math.sin(time * 3.4), 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath();
  ctx.arc(px, py, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
