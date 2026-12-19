// Engine and wind made with WebAudio only: a twin-pulse radial hum that climbs in pitch with
// the throttle, slipstream hiss, ring chimes (a fifth), a stall horn and a crash thump.
let audio = null;

export function initAudio() {
  if (audio) return audio;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  const master = ctx.createGain();
  master.gain.value = 0.0;
  master.connect(ctx.destination);

  // ---- engine: two detuned saws through a low-pass that opens with rpm ----
  const o1 = ctx.createOscillator();
  const o2 = ctx.createOscillator();
  const o3 = ctx.createOscillator();
  o1.type = 'sawtooth'; o2.type = 'square'; o3.type = 'triangle';
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 420;
  lp.Q.value = 1.1;
  const eg = ctx.createGain();
  eg.gain.value = 0.11;
  o1.connect(eg); o2.connect(eg); o3.connect(eg);
  eg.connect(lp); lp.connect(master);

  // propeller throb: an LFO amplitude-modulates the engine gain
  const lfo = ctx.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = 26;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.045;
  lfo.connect(lfoGain); lfoGain.connect(eg.gain);

  // ---- wind: filtered noise ----
  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < nd.length; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.94 + white * 0.06;
    nd[i] = last * 2.2;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  noise.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 720;
  bp.Q.value = 0.65;
  const wg = ctx.createGain();
  wg.gain.value = 0.0;
  noise.connect(bp); bp.connect(wg); wg.connect(master);

  o1.start(); o2.start(); o3.start(); lfo.start(); noise.start();

  audio = { ctx, master, o1, o2, o3, lp, eg, lfo, lfoGain, wg, bp, muted: false };
  return audio;
}

export function setMuted(muted) {
  if (audio) audio.muted = muted;
}

export function resumeAudio() {
  if (audio && audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
}
export function audioSuspended() {
  return !!audio && audio.ctx.state === 'suspended';
}

/** Per-frame engine update: rpm 0..1, speed in m/s, boost adds bite. */
export function updateAudio(state, rpm, speed, boostOn, gain = 1) {
  if (!audio) return;
  const t = audio.ctx.currentTime;
  const f = 42 + rpm * 118;
  audio.o1.frequency.setTargetAtTime(f, t, 0.05);
  audio.o2.frequency.setTargetAtTime(f * 0.498, t, 0.05);
  audio.o3.frequency.setTargetAtTime(f * 2.015, t, 0.05);
  audio.lfo.frequency.setTargetAtTime(14 + rpm * 44, t, 0.08);
  audio.lfoGain.gain.setTargetAtTime(0.028 + rpm * 0.055, t, 0.08);
  audio.lp.frequency.setTargetAtTime(300 + rpm * 1450, t, 0.08);
  audio.eg.gain.setTargetAtTime(0.055 + rpm * 0.075, t, 0.1);
  audio.bp.frequency.setTargetAtTime(500 + speed * 11, t, 0.1);
  audio.wg.gain.setTargetAtTime(Math.min(0.14, speed / 95 * 0.16), t, 0.12);
  audio.master.gain.setTargetAtTime(audio.muted ? 0 : 0.95 * gain, t, 0.15);
}

export function silenceAudio() {
  if (!audio) return;
  const t = audio.ctx.currentTime;
  audio.eg.gain.setTargetAtTime(0.0, t, 0.1);
  audio.wg.gain.setTargetAtTime(0.0, t, 0.1);
}

/** Ring pass: bright two-tone chime ascending with the run. */
export function chime(level = 0) {
  if (!audio) return;
  const { ctx, master } = audio;
  const base = 660 * Math.pow(1.06, level);
  [1, 1.5].forEach((m, i) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = i === 0 ? 'triangle' : 'sine';
    o.frequency.value = base * m;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.18 - i * 0.06, ctx.currentTime + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.42 + i * 0.1);
    o.connect(g); g.connect(master);
    o.start(); o.stop(ctx.currentTime + 0.6);
  });
}

export function stallHorn() {
  if (!audio) return;
  const { ctx, master } = audio;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'square';
  o.frequency.value = 310;
  g.gain.setValueAtTime(0.0001, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.07, ctx.currentTime + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.3);
  o.connect(g); g.connect(master);
  o.start(); o.stop(ctx.currentTime + 0.35);
}

export function landThud() {
  if (!audio) return;
  const { ctx, master } = audio;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(150, ctx.currentTime);
  o.frequency.exponentialRampToValueAtTime(52, ctx.currentTime + 0.18);
  g.gain.setValueAtTime(0.22, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.3);
  o.connect(g); g.connect(master);
  o.start(); o.stop(ctx.currentTime + 0.35);
  // tyre chirp
  const n = ctx.createBufferSource();
  const buf = ctx.createBuffer(1, ctx.sampleRate * 0.18, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  n.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1600; f.Q.value = 1.5;
  const ng = ctx.createGain(); ng.gain.value = 0.14;
  n.connect(f); f.connect(ng); ng.connect(master);
  n.start();
}

/** Crash: a low boom plus a burst of filtered noise. */
export function crashBoom() {
  if (!audio) return;
  const { ctx, master } = audio;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(96, t);
  o.frequency.exponentialRampToValueAtTime(28, t + 0.5);
  g.gain.setValueAtTime(0.4, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
  o.connect(g); g.connect(master);
  o.start(); o.stop(t + 0.8);

  const buf = ctx.createBuffer(1, ctx.sampleRate * 0.55, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) {
    const k = 1 - i / d.length;
    d[i] = (Math.random() * 2 - 1) * k * k;
  }
  const n = ctx.createBufferSource();
  n.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass';
  f.frequency.setValueAtTime(2400, t);
  f.frequency.exponentialRampToValueAtTime(240, t + 0.5);
  const ng = ctx.createGain(); ng.gain.value = 0.32;
  n.connect(f); f.connect(ng); ng.connect(master);
  n.start();
}
