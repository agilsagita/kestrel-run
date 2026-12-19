// The four screenshot scenes behind ?shot=title|takeoff|rings|landing. Each one stages the real
// game state and camera (no separate art), so a capture matches what a player sees.
import * as THREE from '../vendor/three.module.min.js';
import { RWY, terrainHeight } from './world.js';
import { resetOnRunway, resetInAir, GEAR_H } from './physics.js';
import { START_TIME, syncRings } from './game.js';

const _camPos = new THREE.Vector3();
const _camLook = new THREE.Vector3();

export const SHOTS = ['title', 'takeoff', 'rings', 'landing'];

export function stageShot(g, render, name, seed = 1) {
  const f = g.flight;
  const rings = g.world.rings;
  g.score = 0; g.passed = 0; g.nextRing = 0; g.msg = ''; g.msgTime = 0;
  g.ringFlash = 0; g.crashReason = ''; g.landingScore = 0; g.elapsed = 24;
  g.best = 0;
  render.camOverride = null;
  resetOnRunway(f);

  if (name === 'title') {
    g.phase = 'title'; g.clock = START_TIME; g.best = 4310;
    resetInAir(f, 360, 118, 500, 24, 68, 0.035, 0.30, 0.82);
    f.onGround = false;
    syncRings(g);
    // camera tucked behind-left of the ship, looking across it toward the sun and the peaks
    const h = f.hdg;
    const fx = Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = Math.sin(h);
    _camPos.set(f.pos.x - fx * 30 - rx * 4, f.pos.y + 5.6, f.pos.z - fz * 30 - rz * 4);
    _camLook.set(f.pos.x + fx * 28 - rx * 9, f.pos.y + 3.6, f.pos.z + fz * 28 - rz * 9);
    render.camOverride = { pos: _camPos.clone(), look: _camLook.clone(), fov: 44 };
    return 'title';
  }

  if (name === 'takeoff') {
    resetOnRunway(f);
    f.pos.set(RWY.x, RWY.y + GEAR_H, RWY.z + 150);
    f.speed = 35; f.throttle = 1; f.rpm = 1; f.pitch = 0.12; f.onGround = true; f.bank = 0;
    g.phase = 'flying'; g.clock = 106; g.score = 0; g.passed = 0; g.nextRing = 0;
    g.msg = 'ROTATE · CLIMB TO GATE 1'; g.msgKind = 'info'; g.msgTime = 2;
    syncRings(g);
    render.snapCamera(f, 17, 4.2, 0);
    g.prevPos.copy(f.pos);
    return 'flying';
  }

  if (name === 'rings') {
    // climbing the leg from gate 1 to gate 2 with the island hills and the big peak under the wing
    resetInAir(f, 230, 112, -1055, 39.4, 63, 0.055, 0.16, 0.86);
    f.onGround = false;
    g.phase = 'flying'; g.clock = 88.2; g.score = 108; g.passed = 1; g.nextRing = 1; g.best = 4310;
    g.msg = 'RING 1/10 · +100 · +9s'; g.msgKind = 'good'; g.msgTime = 2.2; g.ringFlash = 0.25;
    syncRings(g);
    render.snapCamera(f, 18, 4.6, 0);
    g.prevPos.copy(f.pos);
    return 'flying';
  }

  if (name === 'landing') {
    // final approach to runway 36 from the south, high and a touch fast
    resetInAir(f, RWY.x + 1, RWY.y + 1.72 + 13, RWY.z + RWY.halfLen + 150, 0, 36, -0.045, -0.01, 0.24);
    f.onGround = false;
    g.phase = 'flying'; g.clock = 31.6; g.score = 1428; g.passed = rings.length; g.nextRing = rings.length; g.best = 4310;
    g.msg = 'RUNWAY 36 · CLEARED TO LAND'; g.msgKind = 'good'; g.msgTime = 2.4;
    syncRings(g);
    render.snapCamera(f, 18, 4.8, 0);
    g.prevPos.copy(f.pos);
    return 'flying';
  }

  // fallback: title
  return stageShot(g, render, 'title', seed);
}
