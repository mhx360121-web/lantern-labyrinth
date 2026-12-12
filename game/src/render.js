// render.js — all drawing for Lantern Labyrinth.
//
// The board is a fixed 960x640 stage: a top HUD strip, the maze itself on
// the left, and a parchment side panel on the right carrying the filling
// minimap, the run's counters and a legend. Everything is vector shapes
// drawn per frame — no images — so the game ships as pure code and the
// lantern light can breathe with a sine flicker.

export const VIEW = {
  width: 960,
  height: 640,
  mazeX: 22,
  mazeY: 86,
  mazeW: 648,
  mazeH: 530,
  panelX: 686,
  panelW: 252,
};

const INK = '#e8ddc0';
const GOLD = '#e8c87a';
const DIM = '#9d9377';

/** Pixel size of one cell on the current floor, and the maze's origin. */
export function geometry(state) {
  const { cols, rows } = state.floor.maze;
  const tile = Math.floor(Math.min(VIEW.mazeW / cols, VIEW.mazeH / rows));
  const w = tile * cols;
  const h = tile * rows;
  return {
    tile,
    ox: VIEW.mazeX + Math.floor((VIEW.mazeW - w) / 2),
    oy: VIEW.mazeY + Math.floor((VIEW.mazeH - h) / 2),
    w,
    h,
  };
}

export const cellCenter = (geo, x, y) => ({
  px: geo.ox + (x + 0.5) * geo.tile,
  py: geo.oy + (y + 0.5) * geo.tile,
});

/** Which maze cell a canvas point falls in (null outside the maze). */
export function pointToCell(state, px, py) {
  const geo = geometry(state);
  const x = Math.floor((px - geo.ox) / geo.tile);
  const y = Math.floor((py - geo.oy) / geo.tile);
  const { cols, rows } = state.floor.maze;
  return x >= 0 && y >= 0 && x < cols && y < rows ? { x, y } : null;
}

export const fmtTime = (seconds) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, { size = 15, color = INK, align = 'left', weight = '', font = 'Georgia, serif' } = {}) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${font}`.trim();
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

// ---------------------------------------------------------------- backdrop

function drawBackdrop(ctx) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  grad.addColorStop(0, '#101a30');
  grad.addColorStop(0.55, '#0a1020');
  grad.addColorStop(1, '#060a15');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Faint stars in the strip above the maze, fixed pseudo-random spots.
  ctx.fillStyle = 'rgba(232,221,192,0.5)';
  for (let i = 0; i < 70; i++) {
    const x = (i * 137.5) % VIEW.width;
    const y = (i * 53.3) % 78;
    ctx.globalAlpha = 0.25 + ((i * 29) % 10) / 18;
    ctx.fillRect(x, y, 1.6, 1.6);
  }
  ctx.globalAlpha = 1;
}

// --------------------------------------------------------------------- HUD

function drawHeart(ctx, cx, cy, r, filled) {
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.85);
  ctx.bezierCurveTo(cx - r * 1.5, cy - r * 0.1, cx - r * 0.7, cy - r * 1.25, cx, cy - r * 0.35);
  ctx.bezierCurveTo(cx + r * 0.7, cy - r * 1.25, cx + r * 1.5, cy - r * 0.1, cx, cy + r * 0.85);
  ctx.closePath();
  if (filled) {
    ctx.fillStyle = '#e5484d';
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(cx - r * 0.38, cy - r * 0.42, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = 'rgba(232,221,192,0.35)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
}

function drawKeyIcon(ctx, cx, cy, r, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.34);
  ctx.beginPath();
  ctx.arc(cx - r * 0.45, cy, r * 0.55, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + r * 0.05, cy);
  ctx.lineTo(cx + r * 1.15, cy);
  ctx.moveTo(cx + r * 0.8, cy);
  ctx.lineTo(cx + r * 0.8, cy + r * 0.55);
  ctx.moveTo(cx + r * 1.15, cy);
  ctx.lineTo(cx + r * 1.15, cy + r * 0.7);
  ctx.stroke();
}

function drawGemIcon(ctx, cx, cy, r, color) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.72, cy - r * 0.15);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r * 0.72, cy - r * 0.15);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.72, cy - r * 0.15);
  ctx.lineTo(cx - r * 0.72, cy - r * 0.15);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.fill();
}

function drawHud(ctx, state) {
  const spec = state.floor.spec;
  text(ctx, 'LANTERN LABYRINTH', 24, 26, { size: 21, color: GOLD, weight: 'bold' });
  text(ctx, `Floor ${state.floorIdx + 1} of 5 · ${spec.title}`, 24, 52, { size: 14, color: DIM });

  const stats = [
    ['TIME', fmtTime(state.time)],
    ['SCORE', String(state.score)],
    ['STEPS', String(state.steps)],
  ];
  stats.forEach(([label, value], i) => {
    const x = 400 + i * 92;
    text(ctx, label, x, 20, { size: 10, color: DIM, align: 'center' });
    text(ctx, value, x, 42, { size: 21, color: INK, align: 'center', weight: 'bold' });
  });

  // Hearts, then key and gem tallies with their icons.
  for (let i = 0; i < 3; i++) drawHeart(ctx, 692 + i * 26, 34, 9, i < state.hearts);
  drawKeyIcon(ctx, 786, 34, 9, state.gateOpen ? '#57d977' : GOLD);
  text(ctx, `${state.keysHeld}/${spec.keys}`, 812, 35, { size: 18, weight: 'bold' });
  drawGemIcon(ctx, 862, 34, 9, '#3fd6c5');
  text(ctx, `${state.gemsGot}/${spec.gems}`, 880, 35, { size: 18, weight: 'bold' });
  if (state.muted) text(ctx, 'muted (M)', 936, 60, { size: 11, color: DIM, align: 'right' });

  ctx.strokeStyle = 'rgba(232,200,122,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(22, 72);
  ctx.lineTo(VIEW.width - 22, 72);
  ctx.stroke();
}

// -------------------------------------------------------------------- maze

/** 0 = unseen, 1 = remembered, 2 = inside the lantern light right now. */
function visibility(state, x, y) {
  const key = `${x},${y}`;
  if (state.visible.has(key)) return 2;
  if (state.explored.has(key)) return 1;
  return 0;
}

function drawMazeFloor(ctx, state, geo) {
  const { maze } = state.floor;
  const { tile, ox, oy } = geo;
  // The pit the maze sits in.
  ctx.fillStyle = '#04060d';
  roundRect(ctx, ox - 8, oy - 8, geo.w + 16, geo.h + 16, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(107,88,54,0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();

  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const vis = visibility(state, x, y);
      if (vis === 0) continue;
      const px = ox + x * tile;
      const py = oy + y * tile;
      const checker = (x + y) % 2 === 0;
      if (vis === 2) {
        // Warm flagstones inside the light.
        ctx.fillStyle = checker ? '#413723' : '#4a3f2a';
      } else {
        // Remembered corridors: cold blue-grey, clearly dimmer.
        ctx.fillStyle = checker ? '#263354' : '#2c3c63';
      }
      ctx.fillRect(px, py, tile, tile);
      if (vis === 2 && tile >= 18) {
        ctx.fillStyle = 'rgba(255,214,140,0.07)';
        ctx.fillRect(px + 2, py + 2, tile - 4, 2);
      }
    }
  }
}

function drawMazeWalls(ctx, state, geo) {
  const { maze } = state.floor;
  const { tile, ox, oy } = geo;
  const thick = Math.max(3, Math.round(tile * 0.22));
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const vis = visibility(state, x, y);
      if (vis === 0) continue;
      const cell = maze.cells[y * maze.cols + x];
      const px = ox + x * tile;
      const py = oy + y * tile;
      ctx.fillStyle = vis === 2 ? '#8a744a' : '#4a5f8f';
      // Each wall drawn from its owning cell; east/south also cover the
      // neighbour's west/north, so shared edges are painted once or twice
      // in the same colour — harmless.
      if (cell.walls.n) ctx.fillRect(px - thick / 2, py - thick / 2, tile + thick, thick);
      if (cell.walls.s) ctx.fillRect(px - thick / 2, py + tile - thick / 2, tile + thick, thick);
      if (cell.walls.w) ctx.fillRect(px - thick / 2, py - thick / 2, thick, tile + thick);
      if (cell.walls.e) ctx.fillRect(px + tile - thick / 2, py - thick / 2, thick, tile + thick);
      if (vis === 2) {
        // A lit top edge so walls read as raised stone, not lines.
        ctx.fillStyle = 'rgba(255,220,150,0.5)';
        if (cell.walls.n) ctx.fillRect(px - thick / 2, py - thick / 2, tile + thick, 1.6);
        if (cell.walls.s) ctx.fillRect(px - thick / 2, py + tile - thick / 2, tile + thick, 1.6);
      }
    }
  }
}

function drawGate(ctx, state, geo, now) {
  const { exit } = state.floor;
  const vis = visibility(state, exit.x, exit.y);
  if (vis === 0) return;
  const { px, py } = cellCenter(geo, exit.x, exit.y);
  const r = geo.tile * 0.46;
  const open = state.gateOpen;

  if (open) {
    // A column of green light: the way out announces itself.
    const beam = ctx.createLinearGradient(px, py - geo.tile * 2.4, px, py);
    beam.addColorStop(0, 'rgba(87,217,119,0)');
    beam.addColorStop(1, 'rgba(87,217,119,0.4)');
    ctx.fillStyle = beam;
    ctx.fillRect(px - r * 0.7, py - geo.tile * 2.4, r * 1.4, geo.tile * 2.4);
  }
  // Stone arch.
  ctx.strokeStyle = vis === 2 ? '#a68d57' : '#46587c';
  ctx.lineWidth = Math.max(3, geo.tile * 0.16);
  ctx.beginPath();
  ctx.arc(px, py + r * 0.35, r, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(px - r, py + r * 0.35);
  ctx.lineTo(px - r, py + r * 1.05);
  ctx.moveTo(px + r, py + r * 0.35);
  ctx.lineTo(px + r, py + r * 1.05);
  ctx.stroke();
  // Portal surface, swirling when open, dark glass when chained.
  const pulse = 0.75 + Math.sin(now / 320) * 0.25;
  const grad = ctx.createRadialGradient(px, py, 1, px, py, r);
  if (open) {
    grad.addColorStop(0, `rgba(190,255,205,${0.95 * pulse})`);
    grad.addColorStop(0.6, 'rgba(64,199,106,0.85)');
    grad.addColorStop(1, 'rgba(18,90,48,0.9)');
  } else {
    grad.addColorStop(0, '#2c3a5c');
    grad.addColorStop(1, '#101a30');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(px, py + r * 0.1, r * 0.82, Math.PI, 0);
  ctx.lineTo(px + r * 0.82, py + r * 1.05);
  ctx.lineTo(px - r * 0.82, py + r * 1.05);
  ctx.closePath();
  ctx.fill();
  if (!open) {
    // Crossed chains and a padlock: keys first, then glory.
    ctx.strokeStyle = '#c9ced9';
    ctx.lineWidth = Math.max(2, geo.tile * 0.09);
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(px - r * 0.8, py - r * 0.55);
    ctx.lineTo(px + r * 0.8, py + r * 0.85);
    ctx.moveTo(px + r * 0.8, py - r * 0.55);
    ctx.lineTo(px - r * 0.8, py + r * 0.85);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = GOLD;
    roundRect(ctx, px - r * 0.3, py + r * 0.05, r * 0.6, r * 0.52, 3);
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = Math.max(2, geo.tile * 0.1);
    ctx.beginPath();
    ctx.arc(px, py + r * 0.05, r * 0.24, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#3a2c10';
    ctx.beginPath();
    ctx.arc(px, py + r * 0.3, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else {
    text(ctx, '✦', px, py + r * 0.15, { size: geo.tile * 0.8, color: '#eaffef', align: 'center' });
  }
}

function drawPickups(ctx, state, geo, now) {
  const bob = Math.sin(now / 280) * geo.tile * 0.05;
  for (const gem of state.floor.gems) {
    if (gem.taken || visibility(state, gem.x, gem.y) === 0) continue;
    const { px, py } = cellCenter(geo, gem.x, gem.y);
    const glow = ctx.createRadialGradient(px, py, 0, px, py, geo.tile * 0.55);
    glow.addColorStop(0, 'rgba(63,214,197,0.35)');
    glow.addColorStop(1, 'rgba(63,214,197,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(px, py, geo.tile * 0.55, 0, Math.PI * 2);
    ctx.fill();
    drawGemIcon(ctx, px, py + bob, geo.tile * 0.3, '#3fd6c5');
  }
  for (const key of state.floor.keys) {
    if (key.taken || visibility(state, key.x, key.y) === 0) continue;
    const { px, py } = cellCenter(geo, key.x, key.y);
    const glow = ctx.createRadialGradient(px, py, 0, px, py, geo.tile * 0.8);
    glow.addColorStop(0, 'rgba(255,200,80,0.5)');
    glow.addColorStop(1, 'rgba(255,200,80,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(px, py, geo.tile * 0.8, 0, Math.PI * 2);
    ctx.fill();
    drawKeyIcon(ctx, px - geo.tile * 0.08, py + bob, geo.tile * 0.34, '#ffd34d');
  }
}

function drawSentinel(ctx, state, geo, s, now) {
  if (visibility(state, Math.round(s.px), Math.round(s.py)) === 0) return;
  const { px, py } = cellCenter(geo, s.px, s.py);
  const r = geo.tile * 0.42;
  const sway = Math.sin(now / 240 + s.phase) * r * 0.08;
  // Tattered cloak.
  ctx.fillStyle = s.mode === 'hunt' ? '#4a1630' : '#2b2140';
  ctx.beginPath();
  ctx.moveTo(px + sway, py - r * 1.05);
  ctx.quadraticCurveTo(px + r * 0.95, py - r * 0.5, px + r * 0.8, py + r * 0.95);
  ctx.lineTo(px + r * 0.4, py + r * 0.68);
  ctx.lineTo(px, py + r * 0.98);
  ctx.lineTo(px - r * 0.4, py + r * 0.68);
  ctx.lineTo(px - r * 0.8, py + r * 0.95);
  ctx.quadraticCurveTo(px - r * 0.95, py - r * 0.5, px + sway, py - r * 1.05);
  ctx.fill();
  // Hood shadow and burning eyes; hunters flare brighter.
  ctx.fillStyle = '#0c0817';
  ctx.beginPath();
  ctx.ellipse(px + sway, py - r * 0.42, r * 0.52, r * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  const eye = s.mode === 'hunt' ? '#ff5a4d' : '#e5484d';
  ctx.fillStyle = eye;
  ctx.shadowColor = eye;
  ctx.shadowBlur = s.mode === 'hunt' ? 12 : 6;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(px + sway + side * r * 0.24, py - r * 0.42, Math.max(1.8, r * 0.13), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
  if (s.mode === 'hunt') {
    text(ctx, '!', px + r * 0.75, py - r * 1.15, { size: geo.tile * 0.62, color: '#ff7a6b', align: 'center', weight: 'bold' });
  }
}

function drawPlayer(ctx, state, geo, now) {
  const p = state.player;
  const { px, py } = cellCenter(geo, p.px, p.py);
  const r = geo.tile * 0.42;
  const bob = p.moving ? Math.abs(Math.sin(now / 90)) * r * 0.12 : Math.sin(now / 600) * r * 0.04;
  const hurtFlash = state.invuln > 0 && Math.floor(now / 110) % 2 === 0;

  // Cloak: deep teal with a gold clasp.
  ctx.fillStyle = hurtFlash ? '#8a4a52' : '#175263';
  ctx.beginPath();
  ctx.moveTo(px, py - r * 1.02 - bob);
  ctx.quadraticCurveTo(px + r * 0.92, py - r * 0.4, px + r * 0.78, py + r * 0.95);
  ctx.quadraticCurveTo(px, py + r * 1.12, px - r * 0.78, py + r * 0.95);
  ctx.quadraticCurveTo(px - r * 0.92, py - r * 0.4, px, py - r * 1.02 - bob);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,200,122,0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(px, py - r * 0.55 - bob);
  ctx.lineTo(px, py + r * 0.95);
  ctx.stroke();
  // Face in the hood.
  ctx.fillStyle = '#f2d7b6';
  ctx.beginPath();
  ctx.ellipse(px, py - r * 0.48 - bob, r * 0.44, r * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#24304a';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(px + side * r * 0.18 + p.faceX * r * 0.1, py - r * 0.5 - bob, Math.max(1.4, r * 0.09), 0, Math.PI * 2);
    ctx.fill();
  }
  // The lantern itself, swung toward the facing side.
  const lx = px + (p.faceX || 1) * r * 0.95;
  const ly = py + r * 0.28 - bob;
  const flame = ctx.createRadialGradient(lx, ly, 0, lx, ly, r * 1.5);
  flame.addColorStop(0, 'rgba(255,214,120,0.85)');
  flame.addColorStop(0.4, 'rgba(255,170,60,0.35)');
  flame.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.arc(lx, ly, r * 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2c2110';
  ctx.lineWidth = Math.max(1.6, r * 0.12);
  roundRect(ctx, lx - r * 0.26, ly - r * 0.34, r * 0.52, r * 0.68, 3);
  ctx.stroke();
  ctx.fillStyle = '#ffd873';
  ctx.beginPath();
  ctx.ellipse(lx, ly, r * 0.15, r * 0.24 + Math.sin(now / 90) * r * 0.03, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawLightAndFog(ctx, state, geo, now) {
  const p = state.player;
  const { px, py } = cellCenter(geo, p.px, p.py);
  const flicker = 1 + Math.sin(now / 130) * 0.02 + Math.sin(now / 47) * 0.015;
  const radius = state.floor.spec.light * geo.tile * flicker;
  // Warm pool of light.
  const warm = ctx.createRadialGradient(px, py, 0, px, py, radius);
  warm.addColorStop(0, 'rgba(255,190,90,0.20)');
  warm.addColorStop(0.7, 'rgba(255,170,70,0.07)');
  warm.addColorStop(1, 'rgba(255,170,70,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(geo.ox - 8, geo.oy - 8, geo.w + 16, geo.h + 16);
  // Darkness pressing in beyond the light, clipped to the maze pit.
  ctx.save();
  roundRect(ctx, geo.ox - 8, geo.oy - 8, geo.w + 16, geo.h + 16, 10);
  ctx.clip();
  // On the title and victory screens the whole floor is on show, so the
  // pressing darkness lifts and only the warm pool remains.
  const lift = state.screen === 'title' || state.screen === 'victory';
  const dark = ctx.createRadialGradient(px, py, radius * 0.55, px, py, radius * 1.45);
  dark.addColorStop(0, 'rgba(2,4,10,0)');
  dark.addColorStop(1, lift ? 'rgba(2,4,10,0.08)' : 'rgba(2,4,10,0.42)');
  ctx.fillStyle = dark;
  ctx.fillRect(geo.ox - 8, geo.oy - 8, geo.w + 16, geo.h + 16);
  ctx.restore();
}

function drawPathPreview(ctx, state, geo) {
  if (!state.pathPreview || state.pathPreview.length === 0) return;
  const pts = [{ x: state.player.cx, y: state.player.cy }, ...state.pathPreview];
  ctx.strokeStyle = 'rgba(255,211,77,0.9)';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  pts.forEach((cell, i) => {
    const { px, py } = cellCenter(geo, cell.x, cell.y);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();
  ctx.setLineDash([]);
  const last = pts[pts.length - 1];
  const { px, py } = cellCenter(geo, last.x, last.y);
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px, py, geo.tile * 0.3, 0, Math.PI * 2);
  ctx.stroke();
}

function drawParticles(ctx, state) {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of state.floaters) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life / 0.5));
    text(ctx, f.str, f.x, f.y, { size: 16, color: f.color, align: 'center', weight: 'bold' });
  }
  ctx.globalAlpha = 1;
}

// --------------------------------------------------------------- side panel

function drawMinimap(ctx, state) {
  const { maze, exit, keys } = state.floor;
  const boxX = VIEW.panelX;
  const boxY = 118;
  const boxW = VIEW.panelW;
  const boxH = 196;
  text(ctx, 'NIGHT MAP', boxX + boxW / 2, 100, { size: 13, color: GOLD, align: 'center', weight: 'bold' });
  ctx.fillStyle = '#0d1526';
  roundRect(ctx, boxX, boxY, boxW, boxH, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,200,122,0.4)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  const cell = Math.min((boxW - 16) / maze.cols, (boxH - 16) / maze.rows);
  const ox = boxX + (boxW - cell * maze.cols) / 2;
  const oy = boxY + (boxH - cell * maze.rows) / 2;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const vis = visibility(state, x, y);
      if (vis === 0) continue;
      ctx.fillStyle = vis === 2 ? '#8a744a' : '#3c4c70';
      ctx.fillRect(ox + x * cell + 0.5, oy + y * cell + 0.5, cell - 1, cell - 1);
    }
  }
  const dot = (x, y, color, r = 3.4) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const key of keys) {
    if (!key.taken && state.explored.has(`${key.x},${key.y}`)) dot(key.x, key.y, '#ffd34d', 3.8);
  }
  if (state.explored.has(`${exit.x},${exit.y}`)) {
    text(ctx, '✦', ox + (exit.x + 0.5) * cell, oy + (exit.y + 0.5) * cell, {
      size: 15, color: state.gateOpen ? '#57d977' : '#9fe8ae', align: 'center', weight: 'bold',
    });
  }
  for (const s of state.sentinels) {
    if (state.visible.has(`${Math.round(s.px)},${Math.round(s.py)}`)) dot(s.px, s.py, '#ff5a4d', 3);
  }
  // Player: white core with a gold ring, impossible to lose.
  const px = ox + (state.player.px + 0.5) * cell;
  const py = oy + (state.player.py + 0.5) * cell;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(px, py, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(px, py, 5.6, 0, Math.PI * 2);
  ctx.stroke();

  const pct = Math.round((state.explored.size / (maze.cols * maze.rows)) * 100);
  text(ctx, `explored ${pct}%`, boxX + boxW / 2, boxY + boxH + 16, { size: 13, color: DIM, align: 'center' });
  // Exploration bar.
  ctx.fillStyle = '#1a2338';
  roundRect(ctx, boxX + 26, boxY + boxH + 28, boxW - 52, 7, 3.5);
  ctx.fill();
  ctx.fillStyle = GOLD;
  if (pct > 0) {
    roundRect(ctx, boxX + 26, boxY + boxH + 28, ((boxW - 52) * pct) / 100, 7, 3.5);
    ctx.fill();
  }
}

function drawPanel(ctx, state) {
  const x = VIEW.panelX;
  ctx.fillStyle = 'rgba(16,24,44,0.72)';
  roundRect(ctx, x - 8, 84, VIEW.panelW + 16, 532, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(107,88,54,0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  drawMinimap(ctx, state);

  const rows = [
    ['Floor time', fmtTime(state.floorTime)],
    ['Par', fmtTime(state.floor.spec.par)],
    ['Best score', String(Math.max(state.best, state.score))],
    ['Gate', state.gateOpen ? 'OPEN — go!' : `locked · ${state.floor.spec.keys - state.keysHeld} key${state.floor.spec.keys - state.keysHeld === 1 ? '' : 's'} to find`],
  ];
  rows.forEach(([label, value], i) => {
    const y = 386 + i * 27;
    text(ctx, label, x + 6, y, { size: 13.5, color: DIM });
    text(ctx, value, x + VIEW.panelW - 6, y, {
      size: 13.5, align: 'right', weight: 'bold',
      color: label === 'Gate' && state.gateOpen ? '#57d977' : INK,
    });
  });

  ctx.strokeStyle = 'rgba(232,200,122,0.25)';
  ctx.beginPath();
  ctx.moveTo(x + 6, 492);
  ctx.lineTo(x + VIEW.panelW - 6, 492);
  ctx.stroke();
  const legend = [
    ['#ffd34d', 'key — opens the gate'],
    ['#3fd6c5', 'gem — +50 points'],
    ['#ff5a4d', 'sentinel — keep away'],
    ['#57d977', '✦ the way out'],
  ];
  legend.forEach(([color, label], i) => {
    const y = 512 + i * 24;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x + 14, y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, label, x + 28, y, { size: 13, color: INK });
  });
}

// ----------------------------------------------------------------- overlays

function overlayPanel(ctx, w, h) {
  const x = (VIEW.width - w) / 2 - 60;
  const y = (VIEW.height - h) / 2 + 18;
  ctx.fillStyle = 'rgba(4,7,15,0.26)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = 'rgba(13,20,38,0.94)';
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  return { x, y, cx: x + w / 2 };
}

function drawTitle(ctx, state, now) {
  const { cx, y } = overlayPanel(ctx, 560, 330);
  const glow = 0.75 + Math.sin(now / 420) * 0.25;
  text(ctx, '🏮', cx, y + 52, { size: 40, align: 'center' });
  ctx.shadowColor = `rgba(255,180,70,${0.65 * glow})`;
  ctx.shadowBlur = 22;
  text(ctx, 'Lantern Labyrinth', cx, y + 102, { size: 42, color: GOLD, align: 'center', weight: 'bold' });
  ctx.shadowBlur = 0;
  text(ctx, 'Five floors of night maze. One lantern. Every key, then the gate.', cx, y + 138, { size: 15, color: INK, align: 'center' });
  const lines = [
    'WASD / arrow keys — walk the corridors',
    'Click a corridor — lantern-light pathfinding',
    'Sentinels hunt within 6 cells · a touch costs a heart + 10s',
    'Gems +50 · keys +150 · floor +500 · beat par for bonus',
  ];
  lines.forEach((line, i) => text(ctx, line, cx, y + 172 + i * 25, { size: 14.5, color: DIM, align: 'center' }));
  const blink = Math.floor(now / 550) % 2 === 0;
  text(ctx, blink ? 'Press ENTER to light the lantern' : 'Press ENTER to light the lantern', cx, y + 298, {
    size: 17, color: blink ? '#ffd873' : GOLD, align: 'center', weight: 'bold',
  });
  if (state.best > 0) text(ctx, `best score ${state.best}`, cx, y + 322, { size: 12.5, color: DIM, align: 'center' });
}

function drawFloorClear(ctx, state) {
  const { cx, y } = overlayPanel(ctx, 480, 250);
  text(ctx, `Floor ${state.floorIdx + 1} cleared!`, cx, y + 52, { size: 32, color: '#57d977', align: 'center', weight: 'bold' });
  const r = state.lastReward;
  if (r) {
    text(ctx, `floor bonus +${r.base}`, cx, y + 96, { size: 16, align: 'center' });
    text(ctx, r.parBonus > 0 ? `beat par ${fmtTime(r.par)} — time bonus +${r.parBonus}` : `par ${fmtTime(r.par)} — no time bonus`, cx, y + 124, { size: 16, color: r.parBonus > 0 ? GOLD : DIM, align: 'center' });
    text(ctx, `score ${state.score} · time ${fmtTime(state.time)} · steps ${state.steps}`, cx, y + 156, { size: 15, color: DIM, align: 'center' });
  }
  text(ctx, `Next: ${state.nextTitle ?? ''}`, cx, y + 190, { size: 16, color: INK, align: 'center' });
  text(ctx, 'Press ENTER to descend', cx, y + 222, { size: 16, color: '#ffd873', align: 'center', weight: 'bold' });
}

function drawPause(ctx) {
  const { cx, y } = overlayPanel(ctx, 400, 190);
  text(ctx, 'Paused', cx, y + 58, { size: 34, color: GOLD, align: 'center', weight: 'bold' });
  text(ctx, 'The lantern waits. So do the sentinels.', cx, y + 98, { size: 14.5, color: DIM, align: 'center' });
  text(ctx, 'P / Esc / Enter — resume · M — mute', cx, y + 138, { size: 14.5, align: 'center' });
}

function drawDefeat(ctx, state) {
  const { cx, y } = overlayPanel(ctx, 500, 270);
  text(ctx, 'The lantern goes out', cx, y + 56, { size: 34, color: '#ff7a6b', align: 'center', weight: 'bold' });
  text(ctx, `You fell on floor ${state.floorIdx + 1} · ${state.floor.spec.title}`, cx, y + 98, { size: 15.5, align: 'center' });
  text(ctx, `score ${state.score} · time ${fmtTime(state.time)} · steps ${state.steps}`, cx, y + 130, { size: 15, color: DIM, align: 'center' });
  text(ctx, `best score ${Math.max(state.best, state.score)}`, cx, y + 158, { size: 15, color: GOLD, align: 'center' });
  text(ctx, 'Press ENTER to light it again', cx, y + 212, { size: 17, color: '#ffd873', align: 'center', weight: 'bold' });
}

function drawVictory(ctx, state, now) {
  const { cx, y } = overlayPanel(ctx, 540, 310);
  text(ctx, '✦', cx, y + 48, { size: 36, color: '#57d977', align: 'center' });
  ctx.shadowColor = 'rgba(87,217,119,0.7)';
  ctx.shadowBlur = 20;
  text(ctx, 'Dawn over the Labyrinth', cx, y + 94, { size: 36, color: '#8ff0a8', align: 'center', weight: 'bold' });
  ctx.shadowBlur = 0;
  text(ctx, 'All five floors walked, every gate opened.', cx, y + 128, { size: 15.5, align: 'center' });
  const rows = [
    ['final score', String(state.score)],
    ['total time', fmtTime(state.time)],
    ['steps taken', String(state.steps)],
    ['hearts remaining', '♥'.repeat(state.hearts) || '—'],
    ['best score', String(Math.max(state.best, state.score))],
  ];
  rows.forEach(([label, value], i) => {
    text(ctx, label, cx - 130, y + 162 + i * 26, { size: 15, color: DIM });
    text(ctx, value, cx + 130, y + 162 + i * 26, { size: 15, align: 'right', weight: 'bold' });
  });
  const blink = Math.floor(now / 550) % 2 === 0;
  text(ctx, 'Press ENTER for another night', cx, y + 162 + rows.length * 26 + 8, {
    size: 16, color: blink ? '#ffd873' : GOLD, align: 'center', weight: 'bold',
  });
}

function drawMessage(ctx, state) {
  if (!state.message || state.messageT <= 0) return;
  const alpha = Math.min(1, state.messageT / 0.4);
  ctx.globalAlpha = alpha;
  const w = Math.max(300, state.message.length * 9.5 + 44);
  const x = VIEW.mazeX + (VIEW.mazeW - w) / 2;
  ctx.fillStyle = 'rgba(10,16,30,0.88)';
  roundRect(ctx, x, 96, w, 36, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,200,122,0.6)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  text(ctx, state.message, x + w / 2, 114, { size: 15.5, color: '#ffd873', align: 'center', weight: 'bold' });
  ctx.globalAlpha = 1;
}

// -------------------------------------------------------------------- scene

export function drawScene(ctx, state, now) {
  drawBackdrop(ctx);
  const geo = geometry(state);
  ctx.save();
  if (state.shake > 0) {
    const s = state.shake * 7;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  drawMazeFloor(ctx, state, geo);
  drawPickups(ctx, state, geo, now);
  drawGate(ctx, state, geo, now);
  drawPathPreview(ctx, state, geo);
  for (const s of state.sentinels) drawSentinel(ctx, state, geo, s, now);
  drawPlayer(ctx, state, geo, now);
  drawMazeWalls(ctx, state, geo);
  drawLightAndFog(ctx, state, geo, now);
  drawParticles(ctx, state);
  ctx.restore();

  drawHud(ctx, state);
  drawPanel(ctx, state);
  drawMessage(ctx, state);

  if (state.screen === 'title') drawTitle(ctx, state, now);
  else if (state.screen === 'floorClear') drawFloorClear(ctx, state);
  else if (state.screen === 'pause') drawPause(ctx);
  else if (state.screen === 'defeat') drawDefeat(ctx, state);
  else if (state.screen === 'victory') drawVictory(ctx, state, now);
}
