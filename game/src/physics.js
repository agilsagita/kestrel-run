// Arcade flight model for the Kestrel K-9. Heading clockwise from north, pitch up positive,
// bank right positive. Speeds in m/s; 1 m/s is shown as 3.6 km/h on the HUD.
import * as THREE from '../vendor/three.module.min.js';
import { clamp, lerp } from './util.js';
import { RWY, groundAt, onRunway, terrainHeight } from './world.js';

export const GEAR_H = 1.72;
export const STALL_SPEED = 27;
export const CRUISE_SPEED = 61;

export function makeState() {
  const s = {
    pos: new THREE.Vector3(),
    hdg: 0,
    pitch: 0,
    bank: 0,
    speed: 42,
    throttle: 0.72,
    rpm: 0.6,
    vy: 0, // extra vertical velocity from missing lift
    vs: 0, // vertical speed shown on HUD
    boost: 100,
    boostOn: false,
    g: 1,
    onGround: true,
    phase: 'fly', // fly | roll | crashed | landed
    rollTime: 0,
    crashReason: '',
    landed: false,
  };
  resetOnRunway(s);
  return s;
}

export function resetOnRunway(s) {
  s.pos.set(RWY.x, RWY.y + GEAR_H, RWY.z + 250);
  s.hdg = 0;
  s.pitch = 0;
  s.bank = 0;
  s.speed = 8;
  s.vy = 0;
  s.vs = 0;
  s.throttle = 0.0;
  s.rpm = 0.25;
  s.boost = 100;
  s.boostOn = false;
  s.onGround = true;
  s.phase = 'fly';
  s.rollTime = 0;
  s.crashReason = '';
  s.landed = false;
}

export function resetInAir(s, x, y, z, hdgDeg, speed = 56, pitch = 0, bank = 0, throttle = 0.7) {
  s.pos.set(x, y, z);
  s.hdg = hdgDeg / 57.29578;
  s.pitch = pitch;
  s.bank = bank;
  s.speed = speed;
  s.vy = 0;
  s.vs = 0;
  s.throttle = throttle;
  s.rpm = 0.4 + throttle * 0.6;
  s.boost = 100;
  s.boostOn = false;
  s.onGround = false;
  s.phase = 'fly';
  s.rollTime = 0;
  s.crashReason = '';
  s.landed = false;
}

export function forwardOf(s, out) {
  const cp = Math.cos(s.pitch);
  return out.set(Math.sin(s.hdg) * cp, Math.sin(s.pitch), -Math.cos(s.hdg) * cp);
}

/** Quaternion for rendering: heading, pitch then bank (right wing down). */
export function quatOf(s, out) {
  const e = new THREE.Euler(s.pitch, -s.hdg, -s.bank, 'YXZ');
  return out.setFromEuler(e);
}

const _fwd = new THREE.Vector3();

/**
 * Advance one step. ctrl fields are -1..1 for pitch (nose up positive), roll (right positive),
 * yaw (right positive), throttle delta (-1..1), boost (bool). Returns an event string or ''.
 * Events: 'liftoff', 'touchdown', 'landed', 'crash:<why>'.
 */
export function stepFlight(s, ctrl, dt) {
  if (s.phase === 'crashed' || s.phase === 'landed') return '';
  let event = '';

  // Engine spool
  s.throttle = clamp(s.throttle + ctrl.throttle * dt * 0.85, 0, 1);
  const wantBoost = !!ctrl.boost && s.boost > 1 && !s.onGround;
  s.boostOn = wantBoost;
  if (wantBoost) s.boost = clamp(s.boost - dt * 34, 0, 100);
  else s.boost = clamp(s.boost + dt * 6.5, 0, 100);
  s.rpm = lerp(s.rpm, 0.28 + s.throttle * 0.72, clamp(dt * 2.6, 0, 1));

  if (s.phase === 'roll') {
    // decelerating down the strip after touchdown
    s.speed = Math.max(0, s.speed - dt * 9.5);
    s.pitch = lerp(s.pitch, 0, clamp(dt * 3, 0, 1));
    s.bank = lerp(s.bank, 0, clamp(dt * 3, 0, 1));
    s.hdg = lerp(s.hdg, 0, clamp(dt * 0.6, 0, 1));
    s.rollTime += dt;
    forwardOf(s, _fwd);
    const nx = s.pos.x + _fwd.x * s.speed * dt;
    const nz = s.pos.z + _fwd.z * s.speed * dt;
    s.pos.x = clamp(nx, RWY.x - RWY.halfWid + 4, RWY.x + RWY.halfWid - 4);
    s.pos.z = Math.min(RWY.z + RWY.halfLen - 30, nz);
    s.pos.y = RWY.y + GEAR_H;
    s.vs = 0;
    if (s.speed < 2 || s.rollTime > 7) {
      s.phase = 'landed';
      s.landed = true;
      event = 'landed';
    }
    return event;
  }

  const q = clamp(s.speed / 40, 0.15, 1.35);
  const authority = clamp(s.speed / STALL_SPEED, 0.12, 1.0);

  if (s.onGround) {
    // nosewheel steering, rotation about the main gear
    s.bank = lerp(s.bank, 0, clamp(dt * 5, 0, 1));
    s.hdg += ctrl.yaw * 0.5 * clamp(s.speed / 22, 0, 1) * dt;
    const targetPitch = clamp(ctrl.pitch, -0.1, 1) * 0.16 * clamp((s.speed - 16) / 22, 0, 1);
    s.pitch += (targetPitch - s.pitch) * clamp(dt * 3.2, 0, 1);
    const accel = s.throttle * 7.6 - (0.32 + 0.0016 * s.speed * s.speed) - (s.speed > 2 ? 2.2 : 0);
    s.speed = Math.max(0, s.speed + accel * dt);
    forwardOf(s, _fwd);
    s.pos.x += Math.sin(s.hdg) * s.speed * dt;
    s.pos.z += -Math.cos(s.hdg) * s.speed * dt;
    s.pos.y = RWY.y + GEAR_H + Math.sin(s.pitch) * 0.6;
    s.vs = 0;
    s.vy = 0;
    if (Math.abs(s.pos.x - RWY.x) > RWY.halfWid - 1 && Math.abs(s.pos.z - RWY.z) < RWY.halfLen) {
      // rolled off the asphalt onto the grass, still on the island apron: allow, slower
    }
    // lift off when the wing has enough speed and the nose is up
    const lift = clamp(((s.speed - 24) / 16), 0, 1.15) * clamp(0.45 + Math.max(0, s.pitch) * 6.5, 0, 1.4);
    if (s.speed > 27 && lift > 1) {
      s.onGround = false;
      s.pos.y += 0.25;
      s.vy = 1.2;
      event = 'liftoff';
    }
    if (s.pos.z > RWY.z + RWY.halfLen + 60 && s.onGround && s.speed > 12) {
      // ran off the far end of the strip without rotating
      s.crashed = true;
      s.phase = 'crashed';
      s.crashReason = 'OVER THE END';
      return 'crash:runway end';
    }
    return event;
  }

  // ---- in the air ----
  // pitch rate: command authority grows with speed, with a gentle nose-drop sag when slow
  const sag = -clamp((STALL_SPEED + 6 - s.speed) / 14, 0, 1) * 0.5;
  const pitchRate = ctrl.pitch * 0.95 * q + sag;
  s.pitch = clamp(s.pitch + pitchRate * dt, -1.25, 1.25);

  // roll: direct, with mild self-levelling when the stick is centred
  const rollRate = ctrl.roll * 2.5 * authority;
  s.bank += rollRate * dt;
  if (Math.abs(ctrl.roll) < 0.05) s.bank *= Math.max(0, 1 - dt * 1.35);
  s.bank = clamp(s.bank, -1.35, 1.35);

  // turns: banked lift turns the nose, rudder yaws directly
  const bankTurn = Math.sin(s.bank) * 9.81 / Math.max(s.speed, 26) * 1.15;
  s.hdg += (bankTurn + ctrl.yaw * 0.42) * dt;
  if (s.hdg > Math.PI) s.hdg -= Math.PI * 2;
  if (s.hdg < -Math.PI) s.hdg += Math.PI * 2;

  // speed: thrust, drag, gravity along the flight path
  const thrust = s.throttle * 8.6 * (s.boostOn ? 1.85 : 1);
  const drag = 0.00242 * s.speed * s.speed + Math.abs(Math.sin(s.bank)) * 0.55;
  const gravity = 9.81 * Math.sin(s.pitch);
  const accel = thrust - drag - gravity;
  s.speed = clamp(s.speed + accel * dt, 0, 118);

  // missing lift below stall speed turns into sink
  const liftNow = clamp((s.speed * s.speed) / (STALL_SPEED * STALL_SPEED) * 1.02, 0, 1.25);
  const sinkTarget = liftNow < 1 ? -(1 - liftNow) * 17 : 0;
  s.vy = lerp(s.vy, sinkTarget, clamp(dt * 2.2, 0, 1));
  if (s.speed < STALL_SPEED * 0.92) {
    // a stalled wing also drops the nose toward the ground
    s.pitch = Math.max(s.pitch - dt * 0.55 * (1 - s.speed / STALL_SPEED), -0.55);
    s.hdg += Math.sin(s.bank * 0.4) * dt * 0.3;
  }

  forwardOf(s, _fwd);
  s.pos.x += _fwd.x * s.speed * dt;
  s.pos.z += _fwd.z * s.speed * dt;
  const vy = _fwd.y * s.speed + s.vy;
  s.pos.y += vy * dt;
  s.vs = vy;

  // g-load estimate for the HUD
  s.g = lerp(s.g, 1 + Math.abs(ctrl.pitch) * 2.4 * q + Math.abs(ctrl.roll) * 0.9, clamp(dt * 4, 0, 1));

  // ---- contact with the ground or sea ----
  const surf = onRunway(s.pos.x, s.pos.z) ? RWY.y : Math.max(terrainHeight(s.pos.x, s.pos.z), 0);
  const wheels = s.pos.y - GEAR_H;
  if (wheels <= surf) {
    const overSea = terrainHeight(s.pos.x, s.pos.z) < 0 && !onRunway(s.pos.x, s.pos.z);
    const soft = vy > -3.4 && Math.abs(s.bank) < 0.22 && Math.abs(s.pitch) < 0.24 && s.speed > 16;
    if (!overSea && onRunway(s.pos.x, s.pos.z) && soft) {
      s.pos.y = RWY.y + GEAR_H;
      s.vy = 0;
      s.vs = 0;
      s.phase = 'roll';
      s.rollTime = 0;
      s.speed = Math.max(s.speed, 18);
      s.hdg *= 0.5;
      event = 'touchdown';
    } else {
      s.pos.y = surf + GEAR_H;
      s.phase = 'crashed';
      s.crashReason = overSea ? 'DITCHED IN THE SEA'
        : !onRunway(s.pos.x, s.pos.z) ? 'HIT THE HILLS'
        : vy < -7 ? 'TOO STEEP ON THE STRIP'
        : Math.abs(s.bank) > 0.4 ? 'WINGTIP STRIKE'
        : 'BAD LANDING ATTITUDE';
      event = 'crash:' + s.crashReason;
    }
  }
  return event;
}
