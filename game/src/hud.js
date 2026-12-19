// The 2D flight HUD and screens, drawn over the WebGL scene on a fitted canvas: speed and
// altitude tapes, heading ribbon, throttle and boost bars, target diamond with distance,
// minimap, mission slate, title card with controls, and the crash / landed debrief.
import * as THREE from '../vendor/three.module.min.js';
import { clamp, pad, headingOf, TAU } from './util.js';
import { RWY, RING_POINTS } from './world.js';

const C = {
  ink: 'rgba(232,244,255,0.95)',
  dim: 'rgba(190,215,235,0.62)',
  cyan: '#5fe6ff',
  amber: '#ffc24a',
  red: '#ff5a48',
  green: '#59ff9a',
  white: '#ffffff',
};

const _fwd = new THREE.Vector3();
const _proj = new THREE.Vector3();

let W = 1280, H = 720, S = 1;

export function createHud(canvas) {
  const g = canvas.getContext('2d');

  const hud = {
    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth, h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      S = Math.min(w / 1280, h / 720) * dpr;
      W = w * dpr / S;
      H = Math.min(h, w * 9 / 16) * dpr / S;
      g.setTransform(S, 0, 0, S, 0, 0);
    },
    /** Draw one frame. screen is title | flying | crashed | landed (or pause overlay). */
    draw(game, camera, screen, opts = {}) {
      g.clearRect(0, 0, W, H);
      if (screen === 'title') {
        drawTitle(g, game, opts.ready ?? 0);
        return;
      }
      drawVignette(g);
      if (screen === 'flying' || screen === 'crashed' || screen === 'landed') {
        drawHud(g, game, camera, screen);
      }
      if (screen === 'crashed') drawCrash(g, game, opts);
      if (screen === 'landed') drawLanded(g, game, opts);
      if (opts.paused) drawPaused(g);
    },
  };
  hud.resize();
  return hud;
}

function font(size, weight = '600') {
  return `${weight} ${size}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
}

function panel(g, x, y, w, h, r = 8, fill = 'rgba(8,18,28,0.55)', stroke = 'rgba(150,220,255,0.25)') {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); }
}

function drawVignette(g) {
  const grad = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.36, W / 2, H / 2, Math.max(W, H) * 0.72);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(4,10,18,0.36)');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- HUD

function drawHud(g, game, camera, screen) {
  const f = game.flight;
  const cx = W / 2, cy = H / 2;

  // horizon-referenced pitch ladder (subtle) clipped to the centre
  g.save();
  g.beginPath(); g.rect(cx - 250, cy - 190, 500, 360); g.clip();
  drawLadder(g, camera, cx, cy);
  g.restore();

  // ---- speed tape (left) ----
  const kmh = f.speed * 3.6;
  drawTape(g, 78, H / 2, 268, kmh, 20, 5, 'KM/H', (v) => pad(v, 3), {
    lo: 20, hi: 380,
    marks: [{ v: 103, label: 'V1', color: C.amber }, { v: 130, label: 'R', color: C.green }, { v: 168, label: 'VY', color: C.cyan }],
  });
  // ---- altitude tape (right) ----
  const alt = Math.max(0, f.pos.y - 14);
  drawTape(g, W - 78, H / 2, 268, alt * 3.28, 20, 4, 'FT', (v) => pad(v, 4), {
    lo: 0, hi: 5200,
    radarAlt: Math.max(0, Math.round(f.pos.y - 14 - Math.max(0, groundY(f)) * 0 ? 0 : 0)),
  });

  // ---- heading ribbon (top) ----
  drawHeading(g, W / 2, 46, 440, headingOf({ x: Math.sin(f.hdg), z: -Math.cos(f.hdg) }));

  // ---- throttle + boost (bottom left) ----
  drawPower(g, 46, H - 196, f);

  // ---- minimap (bottom right) ----
  drawMap(g, W - 176, H - 176, 140, game, f);

  // ---- mission slate (top left) ----
  drawSlate(g, game);

  // ---- target caret ----
  const target = game.world.rings[game.nextRing];
  if (target && game.phase === 'flying') {
    drawTarget(g, camera, target.pos, 'RING ' + (game.nextRing + 1), C.cyan, cx, cy);
  } else if (game.phase === 'flying' && game.nextRing >= game.world.rings.length) {
    const thr = new THREE.Vector3(RWY.x, RWY.y + 4, RWY.z + RWY.halfLen - 40);
    drawTarget(g, camera, thr, 'RWY 36', C.green, cx, cy);
  }

  // ---- message banner + ring flash ----
  if (game.ringFlash > 0) {
    g.save();
    g.strokeStyle = `rgba(120,235,255,${Math.min(0.5, game.ringFlash)})`;
    g.lineWidth = 10;
    g.strokeRect(5, 5, W - 10, H - 10);
    g.restore();
  }
  if (game.msg && game.msgTime > 0 && screen === 'flying') {
    const a = Math.min(1, game.msgTime / 0.35);
    const color = game.msgKind === 'warn' ? C.red : game.msgKind === 'good' ? C.green : C.cyan;
    g.save();
    g.globalAlpha = a;
    g.font = font(19, '700');
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const tw = g.measureText(game.msg).width;
    panel(g, cx - tw / 2 - 22, 98, tw + 44, 34, 8, 'rgba(6,16,26,0.5)', null);
    g.fillStyle = color;
    g.fillText(game.msg, cx, 116);
    g.restore();
  }

  // ---- flight state caption under the ribbon ----
  if (f.onGround && screen === 'flying') {
    caption(g, cx, H - 64, 'ON RUNWAY 36 · ' + (f.speed > 26 ? 'ROTATE' : 'ACCELERATE'), C.amber);
  } else if (f.boostOn) {
    caption(g, cx, H - 64, 'BOOST', C.cyan);
  }

  // timer ring centre-bottom when low on time
  const t = Math.max(0, game.clock);
  if (screen === 'flying' && t < 15) {
    g.save();
    g.font = font(30, '700');
    g.textAlign = 'center';
    g.fillStyle = t < 6 ? C.red : C.amber;
    g.fillText(pad(t, 2) + '.' + Math.floor((t % 1) * 10), cx, H - 100);
    g.restore();
  }
}

function groundY(f) {
  return 0;
}

function caption(g, x, y, text, color) {
  g.save();
  g.font = font(13, '700');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const tw = g.measureText(text).width;
  panel(g, x - tw / 2 - 14, y - 13, tw + 28, 26, 6, 'rgba(6,16,26,0.5)', null);
  g.fillStyle = color;
  g.fillText(text, x, y + 1);
  g.restore();
}

function drawLadder(g, camera, cx, cy) {
  // project a ring of pitch references: project world points 1 km ahead of the camera
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, dir).normalize();
  const basePitch = Math.asin(clamp(dir.y, -1, 1)) * 57.29578;
  g.save();
  g.translate(cx, cy);
  g.rotate(-Math.atan2(right.y, right.x) * 0.0); // keep upright; ladder only moves vertically
  for (let d = -40; d <= 60; d += 10) {
    const p = Math.round(basePitch / 10) * 10 + d;
    const y = -(p - basePitch) * 6.8;
    if (Math.abs(y) > 180) continue;
    const isHorizon = p === 0;
    g.strokeStyle = isHorizon ? 'rgba(140,235,255,0.5)' : 'rgba(210,235,255,0.22)';
    g.lineWidth = isHorizon ? 2 : 1.3;
    const half = isHorizon ? 210 : 74;
    g.beginPath();
    g.moveTo(-half, y); g.lineTo(-26, y);
    g.moveTo(26, y); g.lineTo(half, y);
    g.stroke();
    if (p !== 0 && p % 20 === 0) {
      g.fillStyle = 'rgba(210,235,255,0.42)';
      g.font = font(11, '600');
      g.textAlign = 'right'; g.textBaseline = 'middle';
      g.fillText(String(Math.abs(p)), -half - 6, y);
    }
  }
  g.restore();
}

function drawTape(g, x, cy, height, value, step, minor, unit, fmt, opts = {}) {
  const half = height / 2;
  const pxPer = height / (step * 9);
  panel(g, x - 58, cy - half, 114, height, 10, 'rgba(7,17,27,0.52)', 'rgba(140,215,250,0.22)');
  g.save();
  g.beginPath(); g.rect(x - 58, cy - half, 114, height); g.clip();
  const lo = Math.max(opts.lo ?? -1e9, Math.floor((value - step * 5) / minor) * minor);
  const hi = Math.min(opts.hi ?? 1e9, value + step * 5);
  for (let v = lo; v <= hi; v += minor) {
    const y = cy - (v - value) * pxPer;
    if (y < cy - half - 10 || y > cy + half + 10) continue;
    const major = Math.round(v / minor) % 4 === 0;
    g.strokeStyle = major ? 'rgba(220,242,255,0.75)' : 'rgba(190,220,240,0.32)';
    g.lineWidth = major ? 1.6 : 1;
    g.beginPath();
    g.moveTo(x - 52, y); g.lineTo(x - (major ? 38 : 44), y);
    g.stroke();
    if (major && opts.label !== false) {
      g.fillStyle = 'rgba(210,232,248,0.62)';
      g.font = font(10, '600');
      g.textAlign = 'right'; g.textBaseline = 'middle';
      g.fillText(fmt(v), x - 6, y + 0.5);
    }
  }
  // reference marks
  for (const m of opts.marks || []) {
    const y = cy - (m.v - value) * pxPer;
    if (y < cy - half + 6 || y > cy + half - 6) continue;
    g.fillStyle = m.color;
    g.fillRect(x - 54, y - 1, 8, 2);
    g.font = font(10, '700');
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(m.label, x - 42, y);
  }
  g.restore();
  // pointer + readout
  panel(g, x - 54, cy - 17, 108, 34, 6, 'rgba(4,12,20,0.86)', 'rgba(120,225,255,0.65)');
  g.fillStyle = C.ink;
  g.font = font(22, '700');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(fmt(value), x, cy + 1);
  g.fillStyle = 'rgba(225,242,255,0.9)';
  g.font = font(13, '800');
  g.textAlign = 'center';
  g.fillText(unit, x, cy - half - 15);
}

function drawHeading(g, cx, y, width, hdg) {
  const half = width / 2;
  panel(g, cx - half, y - 26, width, 52, 10, 'rgba(7,17,27,0.5)', 'rgba(140,215,250,0.2)');
  g.save();
  g.beginPath(); g.rect(cx - half, y - 26, width, 52); g.clip();
  const ppd = width / 84;
  for (let d = -50; d <= 50; d += 5) {
    let ang = Math.round(hdg / 5) * 5 + d;
    const x = cx + (ang - hdg) * ppd;
    if (Math.abs(x - cx) > half) continue;
    const a = ((ang % 360) + 360) % 360;
    const major = a % 10 === 0;
    g.strokeStyle = major ? 'rgba(220,242,255,0.75)' : 'rgba(190,220,240,0.3)';
    g.lineWidth = major ? 1.6 : 1;
    g.beginPath(); g.moveTo(x, y - 26); g.lineTo(x, y - (major ? 14 : 19)); g.stroke();
    if (a % 30 === 0) {
      g.fillStyle = 'rgba(225,244,255,0.85)';
      g.font = font(12, '700');
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const lbl = a === 0 ? 'N' : a === 90 ? 'E' : a === 180 ? 'S' : a === 270 ? 'W' : String(a / 10).padStart(2, '0');
      g.fillText(lbl, x, y + 6);
    }
  }
  g.restore();
  // current heading readout
  g.fillStyle = 'rgba(6,14,22,0.9)';
  g.strokeStyle = C.cyan;
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(cx, y - 2); g.lineTo(cx - 8, y - 14); g.lineTo(cx + 8, y - 14); g.closePath();
  g.fill(); g.stroke();
  panel(g, cx - 30, y + 20, 60, 24, 6, 'rgba(4,12,20,0.9)', 'rgba(120,225,255,0.5)');
  g.fillStyle = C.ink;
  g.font = font(15, '700');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(pad(hdg % 360, 3), cx, y + 32);
}

function drawPower(g, x, y, f) {
  // throttle vertical bar
  panel(g, x, y, 44, 180, 8, 'rgba(7,17,27,0.5)', 'rgba(140,215,250,0.2)');
  const th = f.throttle;
  const barH = 146;
  g.fillStyle = 'rgba(160,200,225,0.16)';
  g.fillRect(x + 11, y + 18, 22, barH);
  const grd = g.createLinearGradient(0, y + 18 + barH, 0, y + 18);
  grd.addColorStop(0, '#2bb6e6');
  grd.addColorStop(0.65, '#59ff9a');
  grd.addColorStop(1, '#ffc24a');
  g.fillStyle = grd;
  g.fillRect(x + 11, y + 18 + barH * (1 - th), 22, barH * th);
  g.fillStyle = C.white;
  g.fillRect(x + 8, y + 18 + barH * (1 - th) - 1, 28, 2.4);
  g.fillStyle = C.dim; g.font = font(10, '700'); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('THR', x + 22, y + 9);

  // boost bar
  const by = y + 190;
  panel(g, x, by, 44, 56, 8, 'rgba(7,17,27,0.5)', 'rgba(140,215,250,0.2)');
  const bh = 34;
  g.fillStyle = 'rgba(160,200,225,0.16)';
  g.fillRect(x + 11, by + 16, 22, bh);
  g.fillStyle = f.boost > 25 ? C.cyan : f.boost > 8 ? C.amber : C.red;
  const b = clamp(f.boost / 100, 0, 1);
  g.fillRect(x + 11, by + 16 + bh * (1 - b), 22, bh * b);
  g.fillStyle = C.dim; g.font = font(9, '700'); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('BST', x + 22, by + 8);
  g.fillStyle = C.dim; g.font = font(9, '600');
  g.fillText('SPC', x + 22, by + 54);
}

function drawSlate(g, game) {
  const x = 40, y = 98;
  panel(g, x, y, 214, 104, 10, 'rgba(7,17,27,0.5)', 'rgba(140,215,250,0.2)');
  g.fillStyle = C.dim; g.font = font(10, '700'); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillText('AIR-MAIL SLATE', x + 16, y + 22);

  // pips
  const total = game.world.rings.length;
  for (let i = 0; i < total; i++) {
    const px = x + 18 + i * 17, py = y + 42;
    g.beginPath();
    g.arc(px, py, 5.2, 0, TAU);
    if (i < game.nextRing) { g.fillStyle = C.cyan; g.fill(); }
    else if (i === game.nextRing && game.phase === 'flying') { g.fillStyle = C.green; g.fill(); }
    else { g.strokeStyle = 'rgba(190,220,240,0.45)'; g.lineWidth = 1.4; g.stroke(); }
  }
  g.fillStyle = C.ink; g.font = font(24, '700');
  g.fillText('SCORE', x + 16, y + 76);
  g.fillStyle = C.cyan; g.font = font(24, '700'); g.textAlign = 'right';
  g.fillText(String(game.score), x + 198, y + 76);
  g.fillStyle = C.dim; g.font = font(10, '600'); g.textAlign = 'left';
  g.fillText(`GATES ${game.passed}/${total}`, x + 16, y + 95);
  g.textAlign = 'right';
  g.fillText(`TIME ${pad(Math.max(0, game.clock), 2)}.${Math.floor((Math.max(0, game.clock) % 1) * 10)}`, x + 198, y + 95);
}

function drawMap(g, x, y, s, game, f) {
  panel(g, x, y, s, s, 10, 'rgba(6,16,26,0.55)', 'rgba(140,215,250,0.22)');
  const cx = x + s / 2, cy = y + s / 2;
  const scale = s / 7200; // world metres across
  // terrain islands as soft blobs from the ring course bounds
  g.save();
  g.beginPath(); g.rect(x + 1, y + 1, s - 2, s - 2); g.clip();
  g.fillStyle = 'rgba(46,115,150,0.35)';
  g.fillRect(x, y, s, s);
  g.fillStyle = 'rgba(120,165,120,0.30)';
  g.beginPath(); g.ellipse(cx, cy + 6, s * 0.30, s * 0.42, 0.15, 0, TAU); g.fill();
  // runway
  g.strokeStyle = 'rgba(240,240,230,0.85)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(cx, cy - 14); g.lineTo(cx, cy + 14); g.stroke();
  // ring course
  g.strokeStyle = 'rgba(95,230,255,0.4)'; g.lineWidth = 1.2; g.setLineDash([3, 3]);
  g.beginPath();
  RING_POINTS.forEach((p, i) => {
    const px = cx + p[0] * scale, py = cy + p[2] * scale;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  });
  g.stroke();
  g.setLineDash([]);
  const rings = game.world.rings;
  for (let i = 0; i < rings.length; i++) {
    const rp = rings[i].pos;
    const px = cx + rp.x * scale, py = cy + rp.z * scale;
    g.beginPath(); g.arc(px, py, i === game.nextRing ? 4 : 2.4, 0, TAU);
    g.fillStyle = i < game.nextRing ? 'rgba(120,220,255,0.35)' : i === game.nextRing ? C.green : 'rgba(255,194,74,0.8)';
    g.fill();
  }
  // own ship
  const sx = cx + f.pos.x * scale, sy = cy + f.pos.z * scale;
  const hdg = f.hdg;
  g.save();
  g.translate(clamp(sx, cx - s / 2 + 8, cx + s / 2 - 8), clamp(sy, cy - s / 2 + 8, cy + s / 2 - 8));
  g.rotate(hdg);
  g.fillStyle = C.white;
  g.beginPath(); g.moveTo(0, -6); g.lineTo(4.4, 5); g.lineTo(0, 2.8); g.lineTo(-4.4, 5); g.closePath(); g.fill();
  g.restore();
  g.restore();
  g.fillStyle = C.dim; g.font = font(9, '700'); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillText('ARCHIPELAGO', x + 10, y + 15);
}

function drawTarget(g, camera, worldPos, label, color, cx, cy) {
  _proj.copy(worldPos).project(camera);
  const behind = _proj.z > 1;
  let x = (_proj.x * 0.5 + 0.5) * W;
  let y = (-_proj.y * 0.5 + 0.5) * H;
  const dist = camera.position.distanceTo(worldPos);
  const margin = 46;
  let off = behind;
  if (behind) { x = W - x; y = H - 80; }
  if (x < margin || x > W - margin || y < margin || y > H - margin) off = true;
  const px = clamp(x, margin, W - margin), py = clamp(y, margin, H - margin);
  g.save();
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = 2.2;
  if (!off) {
    const s = 22;
    g.beginPath();
    g.moveTo(px, py - s); g.lineTo(px + s, py); g.lineTo(px, py + s); g.lineTo(px - s, py); g.closePath();
    g.globalAlpha = 0.85;
    g.stroke();
    g.globalAlpha = 0.14;
    g.fill();
  } else {
    g.translate(px, py);
    g.rotate(Math.atan2(y - H / 2, x - W / 2));
    g.beginPath();
    g.moveTo(18, 0); g.lineTo(-6, -10); g.lineTo(-6, 10); g.closePath();
    g.fill();
  }
  g.restore();
  g.save();
  g.globalAlpha = 0.95;
  g.fillStyle = color;
  g.font = font(12, '700');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const txt = `${label} · ${dist > 1000 ? (dist / 1000).toFixed(1) + ' KM' : Math.round(dist) + ' M'}`;
  const ty = off ? (py < H / 3 ? py + 24 : py - 24) : py + 36;
  g.fillStyle = 'rgba(6,16,26,0.6)';
  const tw = g.measureText(txt).width;
  g.fillRect(px - tw / 2 - 7, ty - 9, tw + 14, 18);
  g.fillStyle = color;
  g.fillText(txt, px, ty + 1);
  g.restore();
}

function wrapped(g, text, x, y, maxW, lh, align = 'center') {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (g.measureText(test).width > maxW && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  g.textAlign = align;
  lines.forEach((l, i) => g.fillText(l, x, y + i * lh));
  return lines.length * lh;
}

// ---------------------------------------------------------------- screens

function drawTitle(g, game, ready) {
  // darkening gradient left side so the title reads over the live scene
  const grad = g.createLinearGradient(0, 0, W * 0.72, H);
  grad.addColorStop(0, 'rgba(6,16,28,0.86)');
  grad.addColorStop(0.55, 'rgba(6,16,28,0.36)');
  grad.addColorStop(1, 'rgba(6,16,28,0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  // top/bottom bars for the poster look
  const top = g.createLinearGradient(0, 0, 0, 130);
  top.addColorStop(0, 'rgba(4,10,18,0.72)'); top.addColorStop(1, 'rgba(4,10,18,0)');
  g.fillStyle = top; g.fillRect(0, 0, W, 130);

  const x = 96;
  // badge line
  g.save();
  g.fillStyle = 'rgba(95,230,255,0.16)';
  g.strokeStyle = 'rgba(95,230,255,0.55)';
  g.lineWidth = 1;
  roundRect(g, x, 108, 252, 30, 15); g.fill(); g.stroke();
  g.fillStyle = C.cyan;
  g.font = font(12, '700');
  g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillText('ARCHIPELAGO AIR-MAIL · FLIGHT SIM', x + 16, 124);
  g.restore();

  // big title
  g.save();
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 24;
  g.fillStyle = '#fff7ea';
  g.font = font(118, '800');
  g.fillText('KESTREL', x - 4, 252);
  g.fillStyle = C.amber;
  g.fillText('RUN', x - 2, 356);
  g.shadowBlur = 0;
  g.fillStyle = 'rgba(232,244,255,0.9)';
  g.font = font(23, '600');
  g.fillText('A wing, a prayer and the last post of the day.', x, 404);
  g.fillStyle = 'rgba(190,215,235,0.78)';
  g.font = font(16, '500');
  g.fillText('Thread the ten sky gates of the Nusantara archipelago in the K-9 mail plane,', x, 436);
  g.fillText('then bring her down on Runway 36 before the light goes.', x, 460);
  g.restore();

  // controls card
  const cx0 = x, cy0 = 478, cw = 604, chh = 122;
  panel(g, cx0, cy0, cw, chh, 12, 'rgba(6,15,24,0.62)', 'rgba(140,215,250,0.25)');
  g.save();
  g.textBaseline = 'middle';
  const rows = [
    ['W / S', 'Nose up · down'], ['A / D', 'Bank left · right'], ['Q / E', 'Rudder'],
    ['SHIFT / CTRL', 'Throttle up · down'], ['SPACE', 'Boost'], ['DRAG MOUSE', 'Stick'],
    ['ENTER', 'Start · restart'], ['M · ESC', 'Mute · pause'],
  ];
  const colW = cw / 2;
  for (let i = 0; i < rows.length; i++) {
    const col = i % 2, row = Math.floor(i / 2);
    const rx = cx0 + 16 + col * colW, ry = cy0 + 22 + row * 22;
    g.font = font(11, '700');
    const kw = g.measureText(rows[i][0]).width + 14;
    g.fillStyle = 'rgba(95,230,255,0.14)';
    roundRect(g, rx, ry - 9, kw, 18, 5); g.fill();
    g.fillStyle = C.cyan;
    g.fillText(rows[i][0], rx + 7, ry + 1);
    g.fillStyle = 'rgba(220,238,250,0.82)';
    g.font = font(11, '500');
    g.fillText(rows[i][1], rx + kw + 9, ry + 1);
  }
  g.restore();

  // start prompt, gently pulsing
  const pulse = 0.72 + Math.sin(ready * 3.4) * 0.22;
  g.save();
  g.globalAlpha = pulse;
  g.fillStyle = '#07131e';
  g.strokeStyle = C.amber;
  g.lineWidth = 2;
  roundRect(g, x, 628, 300, 44, 10); g.fill(); g.stroke();
  g.fillStyle = C.amber;
  g.font = font(17, '800');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('PRESS ENTER TO FLY', x + 150, 650);
  g.restore();
  g.fillStyle = 'rgba(200,222,240,0.7)';
  g.font = font(11, '600');
  g.textAlign = 'right';
  g.fillText('KESTREL K-9 · 540 KM/H · 1 PILOT · 14 BAGS OF MAIL', W - 36, H - 14);
  g.fillStyle = 'rgba(215,232,248,0.72)';
  g.textAlign = 'left';
  g.fillText('make.fun · best-flight-game-20261219-1200', 36, H - 14);
}

function drawCrash(g, game, opts) {
  overlay(g, 'rgba(26,6,6,0.62)');
  const cx = W / 2;
  g.save();
  g.textAlign = 'center';
  g.fillStyle = C.red;
  g.font = font(13, '800');
  g.fillText('FLIGHT TERMINATED', cx, 196);
  g.fillStyle = '#fff3ea';
  g.font = font(72, '800');
  g.fillText('WRECKED', cx, 268);
  g.fillStyle = '#ffb3a6';
  g.font = font(20, '700');
  g.fillText(game.crashReason || 'HIT THE HILLS', cx, 306);

  panel(g, cx - 230, 344, 460, 178, 14, 'rgba(8,12,18,0.78)', 'rgba(255,120,100,0.35)');
  stat(g, cx - 130, 386, 'SCORE', String(game.score), C.ink);
  stat(g, cx + 130, 386, 'GATES', `${game.passed}/${game.world.rings.length}`, C.cyan);
  stat(g, cx - 130, 448, 'FLIGHT TIME', `${Math.floor(game.elapsed / 60)}:${pad(game.elapsed % 60, 2)}`, C.ink);
  stat(g, cx + 130, 448, 'BEST TODAY', String(Math.max(game.best, game.score)), C.amber);
  g.fillStyle = 'rgba(210,228,244,0.62)';
  g.font = font(12, '500');
  g.fillText('The mail is wet. The hills are unrepentant.', cx, 502);
  g.restore();
  prompt(g, 'ENTER · TRY AGAIN', 566, C.amber, opts.time ?? 0);
}

function drawLanded(g, game, opts) {
  overlay(g, 'rgba(4,16,26,0.5)');
  const cx = W / 2;
  const all = game.nextRing >= game.world.rings.length;
  g.save();
  g.textAlign = 'center';
  g.fillStyle = C.green;
  g.font = font(13, '800');
  g.fillText('WHEELS DOWN · RUNWAY 36', cx, 186);
  g.fillStyle = '#f5fff9';
  g.font = font(72, '800');
  g.fillText(all ? 'MAIL DELIVERED' : 'LANDED', cx, 258);
  g.fillStyle = all ? C.green : C.cyan;
  g.font = font(19, '700');
  g.fillText(all ? 'ALL TEN SKY GATES CLEARED · SLATE SIGNED OFF' : `SLATE INCOMPLETE · ${game.passed}/${game.world.rings.length} GATES`, cx, 294);

  panel(g, cx - 250, 332, 500, 190, 14, 'rgba(8,16,24,0.78)', 'rgba(120,255,180,0.32)');
  stat(g, cx - 140, 374, 'SCORE', String(game.score), '#f5fff9');
  stat(g, cx + 140, 374, 'LANDING BONUS', `+${game.landingScore}`, C.green);
  stat(g, cx - 140, 438, 'GATES', `${game.passed}/${game.world.rings.length}`, C.cyan);
  stat(g, cx + 140, 438, 'ON THE CLOCK', `${pad(Math.max(0, Math.floor(game.clock)), 2)}s`, C.ink);
  g.fillStyle = 'rgba(210,240,225,0.7)';
  g.font = font(12, '500');
  g.fillText(all ? 'Runway 36 smells of hot brakes and a job well flown.' : 'Next time: clear every gate before setting up the approach.', cx, 500);
  g.restore();
  prompt(g, 'ENTER · FLY AGAIN', 566, C.green, opts.time ?? 0);
}

function drawPaused(g) {
  overlay(g, 'rgba(4,12,20,0.58)');
  const cx = W / 2;
  g.save();
  g.textAlign = 'center';
  g.fillStyle = C.ink;
  g.font = font(48, '800');
  g.fillText('PAUSED', cx, H / 2 - 8);
  g.fillStyle = C.dim;
  g.font = font(15, '600');
  g.fillText('Press Esc to resume · Enter to restart', cx, H / 2 + 26);
  g.restore();
}

function overlay(g, color) {
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(0,0,0,0.35)');
  grad.addColorStop(0.3, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.4)');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
}

function stat(g, x, y, label, value, color) {
  g.textAlign = 'center';
  g.fillStyle = 'rgba(180,205,225,0.65)';
  g.font = font(10, '700');
  g.fillText(label, x, y - 24);
  g.fillStyle = color;
  g.font = font(26, '800');
  g.fillText(value, x, y + 4);
}

function prompt(g, text, y, color, t) {
  const pulse = 0.72 + Math.sin(t * 3.4) * 0.22;
  g.save();
  g.globalAlpha = pulse;
  g.font = font(16, '800');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const tw = g.measureText(text).width + 64;
  g.fillStyle = 'rgba(6,14,22,0.85)';
  g.strokeStyle = color;
  g.lineWidth = 1.8;
  roundRect(g, W / 2 - tw / 2, y - 22, tw, 44, 10); g.fill(); g.stroke();
  g.fillStyle = color;
  g.fillText(text, W / 2, y + 1);
  g.restore();
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
