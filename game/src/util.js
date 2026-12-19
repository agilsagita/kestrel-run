// Small math and deterministic random helpers shared by every module of Kestrel Run.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const TAU = Math.PI * 2;
export const DEG = 180 / Math.PI;

/** Mulberry32: a tiny seeded generator so every shot and world rebuild is repeatable. */
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Heading in degrees, 0 = north (-Z), 90 = east (+X). */
export function headingOf(forward) {
  let h = Math.atan2(forward.x, -forward.z) * DEG;
  if (h < 0) h += 360;
  return h;
}

export function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function pad(n, w) {
  return String(Math.round(Math.abs(n))).padStart(w, '0');
}
