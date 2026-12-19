// Kestrel Run entry point: boots the WebGL world, the HUD, the run state machine and the
// screenshot staging (?shot=title|takeoff|rings|landing&seed=N sets window.__shotReady).
import { createRender } from './render.js';
import { createHud } from './hud.js';
import { makeInput } from './input.js';
import { makeGame, startRun, updateGame, say } from './game.js';
import { stageShot } from './shots.js';
import {
  initAudio, resumeAudio, audioSuspended, updateAudio, setMuted, chime, stallHorn, landThud, crashBoom,
} from './audio.js';
import { STALL_SPEED } from './physics.js';

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed')) || 7;

const view = document.getElementById('view');
const hudCanvas = document.getElementById('hud');
const statusEl = document.getElementById('status');

const render = createRender(view, seed);
const hud = createHud(hudCanvas);
const input = makeInput(view);
const game = makeGame(render.world);

const ctrl = { pitch: 0, roll: 0, yaw: 0, throttle: 0, boost: false };
let paused = false;
let audioOn = false;
let muted = false;
let titleTime = 0;
let stallCool = 0;
let lastLandedClock = 0;

function resize() {
  render.resize();
  hud.resize();
}
window.addEventListener('resize', resize);
resize();

function announce(text) {
  statusEl.textContent = text;
}

function beginAudio() {
  if (!audioOn) {
    initAudio();
    audioOn = true;
  }
  resumeAudio();
}

function startFly() {
  beginAudio();
  paused = false;
  render.camOverride = null;
  render.fov = 56;
  startRun(game);
  render.snapCamera(game.flight, 19, 5.0, 0);
  lastLandedClock = 0;
  announce('Flight started. Ten gates, then land on runway 36.');
}

input.onKey = (code, e) => {
  if (code === 'KeyM') {
    muted = !muted;
    setMuted(muted);
    if (audioOn) say(game, muted ? 'SOUND OFF' : 'SOUND ON', 'info', 1.2);
    return;
  }
  if (game.phase === 'title') {
    if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') startFly();
    return;
  }
  if (game.phase === 'crashed' || game.phase === 'landed') {
    if (code === 'Enter' || code === 'NumpadEnter') startFly();
    else if (code === 'Escape' && game.phase === 'landed') startFly();
    return;
  }
  if (code === 'Escape' || code === 'KeyP') {
    paused = !paused;
    announce(paused ? 'Paused' : 'Resumed');
    return;
  }
  if (code === 'Enter' && paused) { paused = false; return; }
  if (paused) return;
  beginAudio();
};

view.addEventListener('pointerdown', beginAudio);

function frame(now) {
  requestAnimationFrame(frame);
  const dtRaw = (now - (frame.last || now)) / 1000;
  frame.last = now;
  // carry on at real speed when frames are slow (software WebGL here runs ~3 fps)
  const dt = Math.min(0.25, Math.max(0, dtRaw));

  if (shotName) {
    // staged still: fixed state, drawn once below
    return;
  }

  if (game.phase === 'title') {
    titleTime += dt;
    render.render(game.flight, dt);
    hud.draw(game, render.camera, 'title', { ready: titleTime });
    return;
  }

  if (!paused) {
    input.update(dt);
    ctrl.pitch = input.pitch;
    ctrl.roll = input.roll;
    ctrl.yaw = input.yaw;
    ctrl.throttle = input.throttle;
    ctrl.boost = input.boost;

    const beforeRing = game.nextRing;
    const f = game.flight;
    const ev = updateGame(game, dt, ctrl);

    if (game.nextRing > beforeRing) chime(game.passed);
    if (ev === 'crash' || ev === 'timeout') {
      crashBoom();
      render.shake = 1.1;
      worstFlash();
      announce(`Crashed: ${game.crashReason}. Press Enter to try again.`);
    } else if (ev === 'landed') {
      landThud();
      render.shake = 0.35;
      announce(`Landed with ${game.score} points. Press Enter to fly again.`);
    } else if (ev === 'touchdown') {
      landThud();
    }

    // stall horn
    stallCool = Math.max(0, stallCool - dt);
    if (game.phase === 'flying' && !f.onGround && f.speed < STALL_SPEED && stallCool <= 0) {
      stallHorn();
      stallCool = 0.75;
    }
    if (audioOn) {
      const gain = game.phase === 'flying' ? 1 : 0.55;
      updateAudio(f, f.rpm, f.speed, f.boostOn, gain);
    }
  }

  render.render(game.flight, paused ? 0 : dt);
  hud.draw(game, render.camera, game.phase, { paused, time: performance.now() / 1000 });
}

let flashTimer = null;
function worstFlash() {
  document.body.style.background = '#3a120c';
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { document.body.style.background = '#0b1622'; }, 180);
}

if (shotName) {
  const name = ['title', 'takeoff', 'rings', 'landing'].includes(shotName) ? shotName : 'title';
  const screen = stageShot(game, render, name, seed);
  // two frames so textures, instance matrices and canvas fonts are uploaded
  render.render(game.flight, 0);
  hud.draw(game, render.camera, screen, { ready: 0.35, time: 1.1 });
  render.render(game.flight, 0);
  hud.draw(game, render.camera, screen, { ready: 0.35, time: 1.1 });
  window.__shotName = name;
  window.__shotReady = true;
} else {
  // live boot: the title card sits over the same staged in-air shot
  stageShot(game, render, 'title', seed);
  requestAnimationFrame(frame);
}
