// Mission rules for Kestrel Run: the air-mail slate of ten gates, the clock, score and the
// ending (a wheels-down landing on runway 36 once the slate is cleared, or a crash).
import * as THREE from '../vendor/three.module.min.js';
import { clamp } from './util.js';
import { stepFlight, makeState, resetOnRunway, resetInAir, forwardOf, GEAR_H } from './physics.js';
import { RWY, RING_POINTS } from './world.js';

export const START_TIME = 110;
export const RING_BONUS_TIME = 9;
export const RING_SCORE = 100;
export const LAND_BONUS = 500;

const _v = new THREE.Vector3();
const _f = new THREE.Vector3();

export function makeGame(world) {
  return {
    world,
    flight: makeState(),
    phase: 'title', // title | flying | crashed | landed
    clock: START_TIME,
    elapsed: 0,
    score: 0,
    best: 0,
    nextRing: 0,
    passed: 0,
    msg: '',
    msgTime: 0,
    msgKind: 'info',
    strike: 0,
    ringFlash: 0,
    crashReason: '',
    landingBonus: 0,
    prevPos: new THREE.Vector3(RWY.x, RWY.y + GEAR_H, RWY.z + 250),
    landingScore: 0,
  };
}

export function startRun(g, opts = {}) {
  const f = g.flight;
  resetOnRunway(f);
  g.phase = 'flying';
  g.clock = opts.clock ?? START_TIME;
  g.elapsed = 0;
  g.score = 0;
  g.nextRing = 0;
  g.passed = 0;
  g.strike = 0;
  g.crashReason = '';
  g.landingBonus = 0;
  g.msg = 'THROTTLE UP · ROTATE AT 130';
  g.msgTime = 3.2;
  g.msgKind = 'info';
  g.prevPos.copy(f.pos);
  syncRings(g);
  return g;
}

export function syncRings(g) {
  const rings = g.world.rings;
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    const active = g.phase === 'flying' && i === g.nextRing;
    const done = i < g.nextRing;
    r.group.visible = !done;
    r.mat.color.setHex(active ? 0x44e0ff : 0xffc24a);
    r.mat.emissive.setHex(active ? 0x1aa2e6 : 0xb06a10);
    r.mat.emissiveIntensity = active ? 2.1 : 1.2;
    r.ring.material.opacity = active ? 1 : 0.82;
    r.beam.material.opacity = active ? 0.14 : 0;
    r.glow.material.opacity = active ? 0.16 : 0.05;
    r.group.scale.setScalar(active ? 1 : 0.9);
  }
}

export function say(g, text, kind = 'info', time = 2.0) {
  g.msg = text;
  g.msgKind = kind;
  g.msgTime = time;
}

/** Ring centres straight from the world's gates. */
export function ringPositions(g) {
  return g.world.rings.map((r) => r.pos);
}

export function updateGame(g, dt, ctrl) {
  if (g.phase !== 'flying') {
    g.msgTime = Math.max(0, g.msgTime - dt);
    return '';
  }
  g.prevPos.copy(g.flight.pos);
  g.elapsed += dt;
  g.clock -= dt;
  g.msgTime = Math.max(0, g.msgTime - dt);
  g.ringFlash = Math.max(0, g.ringFlash - dt);
  g.strike = Math.max(0, g.strike - dt);

  const ev = stepFlight(g.flight, ctrl, dt);
  const f = g.flight;
  forwardOf(f, _f);

  // terrain / sea warning
  const altitude = f.pos.y - Math.max(0, RWY.y * 0);
  if (g.msgTime <= 0 && !f.onGround && f.phase === 'fly') {
    const agl = f.pos.y - GEAR_H - Math.max(0, groundBelow(g, f.pos.x, f.pos.z));
    const sink = f.vs < -14 || agl < 24 && f.vy < -4;
    if (agl < 34 && sink && !(Math.abs(f.pos.x - RWY.x) < RWY.halfWid + 30 && f.pos.z > RWY.z - RWY.halfLen - 300)) {
      say(g, 'PULL UP!', 'warn', 0.7);
    } else if (g.speedWarn !== false && f.speed < 26 && !f.onGround) {
      say(g, 'STALL · ADD THROTTLE', 'warn', 0.8);
    }
  }

  if (ev.startsWith('touchdown') || ev === 'liftoff') {
    if (ev === 'liftoff') say(g, 'AIRBORNE · SLALOM THE RINGS', 'info', 2.4);
  }

  // rings
  if (g.phase === 'flying') {
    const rings = g.world.rings;
    if (g.nextRing < rings.length) {
      const rp = rings[g.nextRing].pos;
      const d = f.pos.distanceTo(rp);
      if (d < 21.5) {
        g.nextRing++;
        g.passed++;
        g.score += RING_SCORE + Math.round(Math.max(0, 40 - d) * 2);
        g.clock += RING_BONUS_TIME;
        g.ringFlash = 0.6;
        const left = rings.length - g.nextRing;
        say(g, left > 0 ? `RING ${g.passed}/${rings.length}  +${RING_SCORE} · +${RING_BONUS_TIME}s` : 'SLATE CLEARED · LAND ON 36', 'good', 2.2);
        syncRings(g);
      }
    }
  }

  if (ev.startsWith('crash:')) {
    g.phase = 'crashed';
    g.crashReason = f.crashReason || ev.slice(6);
    g.best = Math.max(g.best, g.score);
    syncRings(g);
    return 'crash';
  }
  if (ev === 'landed') {
    const all = g.nextRing >= g.world.rings.length;
    g.phase = 'landed';
    g.landingScore = 0;
    if (all) {
      const timeBonus = Math.round(Math.max(0, g.clock) * 10);
      g.landingScore = LAND_BONUS + timeBonus + Math.round(g.flight.speed * 2);
      g.score += g.landingScore;
      g.best = Math.max(g.best, g.score);
      say(g, `LANDED · SLATE COMPLETE  +${g.landingScore}`, 'good', 3);
    } else {
      g.landingScore = Math.round(g.flight.speed * 2);
      g.score += g.landingScore;
      g.best = Math.max(g.best, g.score);
      say(g, `LANDED EARLY · ${g.passed}/${g.world.rings.length} RINGS`, 'info', 3);
    }
    syncRings(g);
    return 'landed';
  }
  if (g.phase === 'flying' && g.clock <= 0) {
    g.clock = 0;
    g.phase = 'crashed';
    g.crashReason = 'OUT OF TIME';
    g.best = Math.max(g.best, g.score);
    syncRings(g);
    return 'timeout';
  }
  return ev;
}

function groundBelow(g, x, z) {
  // local minimap-free ground probe using the world module indirectly: sample via exported fn
  return groundHeightCached(x, z);
}

import { groundAt } from './world.js';
function groundHeightCached(x, z) {
  return groundAt(x, z);
}

/** Deterministic setup for each screenshot scene. Returns the screen name to draw. */
export function stageShotGame(g, name, seed = 1) {
  const f = g.flight;
  const rings = g.world.rings;
  g.best = 0;
  g.score = 0;
  g.passed = 0;
  g.nextRing = 0;
  g.msg = '';
  g.msgTime = 0;
  g.ringFlash = 0;
  g.landingBonus = 0;
  g.elapsed = 0;
  g.crashReason = '';
  resetOnRunway(f);

  if (name === 'title') {
    g.phase = 'title';
    g.clock = START_TIME;
    resetInAir(f, RWY.x + 40, 78, RWY.z + 470, 4, 60, 0.07, -0.20, 0.8);
    f.onGround = false;
    g.phase = 'title';
    syncRings(g);
    return 'title';
  }
  if (name === 'takeoff') {
    // rolling down the strip at rotation speed, nose coming up
    resetOnRunway(f);
    f.pos.set(RWY.x, RWY.y + GEAR_H, RWY.z + 168);
    f.speed = 31;
    f.throttle = 1;
    f.rpm = 1;
    f.pitch = 0.11;
    f.onGround = true;
    g.phase = 'flying';
    g.clock = 91;
    g.msg = 'ROTATE · CLIMB TO THE FIRST GATE';
    g.msgTime = 3;
    g.score = 0;
    syncRings(g);
    return 'flying';
  }
  if (name === 'rings') {
    // climbing through gate 3 with gate 4 ahead and the big peak behind it
    resetInAir(f, 610, 122, -1350, 73, 64, 0.10, 0.36, 0.85);
    f.onGround = false;
    g.phase = 'flying';
    g.nextRing = 3;
    g.passed = 3;
    g.score = 430;
    g.clock = 78.4;
    g.best = 4310;
    g.ringFlash = 0.45;
    g.msg = 'RING 3/10  +100 · +7s';
    g.msgKind = 'good';
    g.msgTime = 1.9;
    syncRings(g);
    return 'flying';
  }
  if (name === 'landing') {
    // final approach: lined up on runway 36, slightly high, gear down, flaps out
    resetInAir(f, RWY.x + 6, RWY.y + 34, RWY.z - RWY.halfLen - 360, 0, 39, -0.075, -0.04, 0.32);
    f.onGround = false;
    g.phase = 'flying';
    g.nextRing = rings.length;
    g.passed = rings.length;
    g.score = 1420;
    g.clock = 26.8;
    g.best = 4310;
    g.msg = 'RUNWAY 36 · CLEARED TO LAND';
    g.msgKind = 'good';
    g.msgTime = 2.4;
    syncRings(g);
    return 'flying';
  }
  if (name === 'end') {
    // crashed on a hillside after clipping a ridge, end screen to be drawn by the HUD
    resetInAir(f, -360, 74, -640, 300, 20, -0.2, 0.5, 0.2);
    f.onGround = false;
    g.phase = 'flying';
    g.nextRing = 5;
    g.passed = 5;
    g.score = 880;
    g.clock = 34.2;
    syncRings(g);
    g.phase = 'crashed';
    g.crashReason = 'HIT THE HILLS';
    return 'crashed';
  }
  return 'title';
}

export { RING_POINTS };
