// WebGL scene, the low-poly world and a springy chase camera that rolls a little with the bank.
import * as THREE from '../vendor/three.module.min.js';
import { buildWorld, terrainHeight, RWY } from './world.js';
import { buildPlane } from './plane.js';
import { clamp, lerp, headingOf } from './util.js';

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _look = new THREE.Vector3();

export function createRender(canvas, seed = 7) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.6, 20000);
  const world = buildWorld(scene, seed);
  const plane = buildPlane();
  scene.add(plane.root);
  scene.add(plane.blob);

  const r = {
    renderer, scene, camera, world, plane,
    camPos: new THREE.Vector3(RWY.x + 40, 90, RWY.z + 500),
    camLook: new THREE.Vector3(RWY.x, RWY.y, RWY.z),
    camOverride: null,
    time: 0,
    shake: 0,
    fov: 56,
  };

  r.resize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };

  /** Snap the chase camera to the plane immediately (used by staged screenshots). */
  r.snapCamera = (flight, back = 19, up = 5.0, side = 0) => {
    placePlane(r, flight, 0);
    chaseTarget(r, flight, back, up, side, _v, _look);
    r.camPos.copy(_v);
    r.camLook.copy(_look);
    camera.position.copy(_v);
    camera.lookAt(_look);
  };

  r.render = (flight, dt, opts = {}) => {
    r.time += dt;
    world.sea.userData.swell(r.time);
    world.clouds.position.y = Math.sin(r.time * 0.05) * 2;
    world.rings.forEach((ring, i) => {
      const pulse = 1 + Math.sin(r.time * 3.1 + i * 1.3) * 0.028;
      ring.ring.scale.setScalar(pulse);
      ring.beam.rotation.y = r.time * 0.6;
    });

    placePlane(r, flight, dt);

    if (r.camOverride) {
      camera.position.copy(r.camOverride.pos);
      camera.lookAt(r.camOverride.look);
      camera.fov = r.camOverride.fov ?? 52;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      return;
    }

    const speedFov = lerp(56, 66, clamp((flight.speed - 30) / 70, 0, 1)) + (flight.boostOn ? 5 : 0);
    r.fov = lerp(r.fov, speedFov, clamp(dt * 2.5, 0, 1));
    camera.fov = r.fov;
    camera.updateProjectionMatrix();

    chaseTarget(r, flight, 19 + clamp(flight.speed / 30, 0, 2.4), 5.0, Math.sin(flight.bank) * 3.2, _v, _look);
    const k = clamp(dt * 4.6, 0, 1);
    r.camPos.lerp(_v, k);
    r.camLook.lerp(_look, clamp(dt * 6.5, 0, 1));
    // keep the camera out of the ground
    const minY = Math.max(terrainHeight(r.camPos.x, r.camPos.z), 0) + 2.6;
    if (r.camPos.y < minY) r.camPos.y = minY;

    camera.position.copy(r.camPos);
    if (r.shake > 0.001) {
      camera.position.x += (Math.random() - 0.5) * r.shake;
      camera.position.y += (Math.random() - 0.5) * r.shake;
      r.shake *= Math.pow(0.02, dt);
    }
    camera.lookAt(r.camLook);
    // slight roll of the horizon with the plane's bank
    camera.rotateZ(-flight.bank * 0.16);
    renderer.render(scene, camera);
  };
  return r;
}

function chaseTarget(r, flight, back, up, side, outPos, outLook) {
  const cy = Math.cos(flight.pitch * 0.55), sy = Math.sin(flight.pitch * 0.55);
  const hx = Math.sin(flight.hdg), hz = -Math.cos(flight.hdg);
  // the camera sits opposite the nose, a little above, drifting sideways with bank
  const bx = -hx * cy, bz = -hz * cy;
  outPos.set(
    flight.pos.x + bx * back + Math.cos(flight.hdg) * side,
    flight.pos.y - sy * back + up,
    flight.pos.z + bz * back + Math.sin(flight.hdg) * side,
  );
  outLook.set(
    flight.pos.x + hx * Math.cos(flight.pitch) * 26,
    flight.pos.y + Math.sin(flight.pitch) * 26 + 1.6,
    flight.pos.z + hz * Math.cos(flight.pitch) * 26,
  );
}

function placePlane(r, flight, dt) {
  const p = r.plane;
  // attitude: heading, pitch, bank. Damp yaw a hair so turns look weighty rather than jerky.
  _e.set(flight.pitch, -flight.hdg, -flight.bank, 'YXZ');
  _q.setFromEuler(_e);
  p.root.position.copy(flight.pos);
  p.root.quaternion.copy(_q);

  // prop wash
  const spin = 6 + flight.rpm * 68;
  p.prop.rotation.z += spin * dt;
  p.disc.material.opacity = clamp((flight.rpm - 0.42) * 1.15, 0, 0.28);
  p.disc.rotation.z = p.prop.rotation.z * 0.5;

  // control surfaces wiggle a little with roll/bank for life
  p.body.rotation.z = Math.sin(flight.bank) * 0.03;

  // contact shadow blob on whatever is under the wheels
  const surf = Math.max(terrainHeight(flight.pos.x, flight.pos.z), 0);
  const overRwy = Math.abs(flight.pos.x - RWY.x) <= RWY.halfWid && Math.abs(flight.pos.z - RWY.z) <= RWY.halfLen;
  const floor = overRwy ? RWY.y : surf;
  const gap = flight.pos.y - floor;
  p.blob.position.set(flight.pos.x, floor + 0.35, flight.pos.z);
  p.blob.quaternion.copy(_q);
  p.blob.rotateX(-Math.PI / 2);
  const fade = clamp(1 - gap / 60, 0, 1);
  p.blob.visible = gap < 62;
  p.blob.scale.setScalar(0.7 + (1 - fade) * 1.4);
  p.blob.material.opacity = 0.26 * fade;
}
