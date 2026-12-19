// The world of Kestrel Run: the Nusantara archipelago, the home strip on Pulau Kestrel,
// a golden-hour sky, drifting cumulus and the ten beacon rings of the air-mail course.
import * as THREE from '../vendor/three.module.min.js';
import { clamp, lerp, smoothstep, rng, hash2 } from './util.js';

export const RWY = { x: 0, z: 0, y: 14, halfLen: 300, halfWid: 23 };
export const SEA_Y = 0;
export const TREE_LINE = 190;

// Each island is a smooth dome plus ridged hills and one or two peaks. Radii and heights in metres.
const ISLANDS = [
  { x: 0, z: -140, r: 1160, base: 23, rough: 12, f1: 0.0062, f2: 0.0051, f3: 0.0034, p1: 0.4, p2: 1.1, p3: 0.7,
    peaks: [{ x: 760, z: -1010, h: 350, s: 355 }, { x: -720, z: -700, h: 175, s: 235 }] },
  { x: 1560, z: -560, r: 470, base: 20, rough: 13, f1: 0.012, f2: 0.009, f3: 0.006, p1: 1.7, p2: 0.2, p3: 2.2,
    peaks: [{ x: 1730, z: -650, h: 150, s: 140 }] },
  { x: -1600, z: -960, r: 580, base: 20, rough: 14, f1: 0.009, f2: 0.011, f3: 0.005, p1: 2.4, p2: 0.9, p3: 0.1,
    peaks: [{ x: -1680, z: -1040, h: 235, s: 195 }] },
  { x: -1000, z: 1060, r: 440, base: 18, rough: 9, f1: 0.011, f2: 0.008, f3: 0.004, p1: 0.9, p2: 2.6, p3: 1.5,
    peaks: [{ x: -1040, z: 1100, h: 120, s: 145 }] },
  { x: 1700, z: 1000, r: 540, base: 20, rough: 12, f1: 0.008, f2: 0.011, f3: 0.006, p1: 3.1, p2: 0.6, p3: 2.7,
    peaks: [{ x: 1775, z: 1060, h: 175, s: 185 }] },
  { x: 430, z: -2520, r: 800, base: 24, rough: 18, f1: 0.007, f2: 0.006, f3: 0.0042, p1: 1.2, p2: 2.0, p3: 0.3,
    peaks: [{ x: 520, z: -2600, h: 365, s: 290 }] },
];

/** Terrain height in metres at world (x, z); the home strip is flattened to RWY.y. */
export function terrainHeight(x, z) {
  let h = -36;
  for (let i = 0; i < ISLANDS.length; i++) {
    const m = ISLANDS[i];
    const dx = x - m.x, dz = z - m.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > m.r * m.r * 1.7) continue;
    const t = 1 - smoothstep(m.r * 0.26, m.r, Math.sqrt(d2));
    if (t <= 0) continue;
    let v = -36 + (m.base + 36) * t;
    const hill = Math.sin(x * m.f1 + m.p1) * Math.cos(z * m.f2 + m.p2) * 1.15
      + Math.sin((x * 0.72 + z) * m.f3 + m.p3) * 0.95
      + Math.sin((x - z * 0.6) * m.f3 * 2.3 + m.p1) * 0.4;
    v += m.rough * hill * Math.min(1, t * 1.9);
    for (let k = 0; k < m.peaks.length; k++) {
      const pk = m.peaks[k];
      const pd = ((x - pk.x) ** 2 + (z - pk.z) ** 2) / (pk.s * pk.s);
      if (pd < 6) v += pk.h * Math.exp(-pd) * Math.min(1, t * 3);
    }
    if (v > h) h = v;
  }
  const fx = 1 - smoothstep(70, 240, Math.abs(x - RWY.x));
  const fz = 1 - smoothstep(330, 560, Math.abs(z - RWY.z));
  const flat = fx * fz;
  if (flat > 0) h = lerp(h, RWY.y, flat);
  return h;
}

export function terrainSlope(x, z) {
  const e = 4;
  const dx = (terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e);
  const dz = (terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e);
  return Math.hypot(dx, dz);
}

export function onRunway(x, z) {
  return Math.abs(x - RWY.x) <= RWY.halfWid && Math.abs(z - RWY.z) <= RWY.halfLen;
}

/** Height of whatever the wheels would touch at (x, z): asphalt on the strip, turf elsewhere. */
export function groundAt(x, z) {
  if (onRunway(x, z)) return RWY.y;
  return terrainHeight(x, z);
}

/** The air-mail course: ten gates from the strip, out around the islands and back to the north. */
export const RING_POINTS = [
  [0, 82, -780],
  [370, 106, -1230],
  [900, 150, -1410],
  [1400, 122, -1010],
  [1420, 102, -450],
  [930, 84, 30],
  [520, 76, 560],
  [-190, 80, 880],
  [-920, 94, 560],
  [-1290, 100, -170],
];

const COL = {
  grassA: new THREE.Color(0x4c7634),
  grassB: new THREE.Color(0x7d984c),
  grassC: new THREE.Color(0x335c2c),
  sand: new THREE.Color(0xdcc48e),
  wet: new THREE.Color(0x6d7a63),
  rock: new THREE.Color(0x8a7053),
  rockDark: new THREE.Color(0x665349),
  snow: new THREE.Color(0xf3f6f8),
};

function terrainColor(x, z, h, slope, out) {
  const n = hash2(x * 0.11, z * 0.11);
  const n2 = hash2(x * 0.031 + 9.1, z * 0.031 - 4.2);
  out.copy(COL.grassA).lerp(COL.grassB, clamp(n * 0.6 + n2 * 0.6, 0, 1));
  out.lerp(COL.grassC, clamp((n2 - 0.62) * 2.4, 0, 0.7));
  if (h < 7) out.lerp(COL.sand, 1 - smoothstep(2.2, 7, h));
  if (h < 1.2) out.lerp(COL.wet, 0.55);
  const rocky = smoothstep(0.85, 1.7, slope) * smoothstep(16, 40, h);
  if (rocky > 0) out.lerp(COL.rock, clamp(rocky, 0, 1));
  if (h > 130) out.lerp(COL.rock, smoothstep(130, 215, h) * 0.75);
  if (h > 200) out.lerp(COL.rockDark, smoothstep(200, 270, h) * 0.5);
  if (h > 245) out.lerp(COL.snow, smoothstep(248, 300, h + n * 26));
  // sun-bleached high grass
  if (h > 40 && h < 200) out.lerp(COL.grassB, n2 * 0.25);
}

function buildTerrain() {
  const size = 7600, seg = 120;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    terrainColor(x, z, h, terrainSlope(x, z), c);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

function buildSea() {
  const seg = 60, size = 30000;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const base = new Float32Array(pos.count);
  const colors = new Float32Array(pos.count * 3);
  const deep = new THREE.Color(0x0c4a78), mid = new THREE.Color(0x1273a0), shallow = new THREE.Color(0x38a9b6);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    base[i] = pos.getY(i);
    const depth = -terrainHeight(x, z);
    c.copy(deep).lerp(mid, clamp(1 - depth / 60, 0, 1));
    if (depth < 26) c.lerp(shallow, (1 - depth / 26) * 0.85);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0xb9dcf0, shininess: 90 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sea';
  mesh.position.y = SEA_Y;
  mesh.receiveShadow = false;
  // gentle swell, evaluated on the coarse sea grid only
  mesh.userData.swell = (t) => {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      if (Math.abs(x) > 9000 || Math.abs(z) > 9000) continue;
      pos.setY(i, base[i] + Math.sin(x * 0.011 + t * 0.9) * 0.55 + Math.cos(z * 0.013 + t * 0.7) * 0.45);
    }
    pos.needsUpdate = true;
  };
  return mesh;
}

function buildSky(scene) {
  const sunDir = new THREE.Vector3(0.6, 0.4, 0.42).normalize();
  const geo = new THREE.SphereGeometry(9200, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0x1c66c9) },
      uHorizon: { value: new THREE.Color(0xffd6a0) },
      uSun: { value: new THREE.Color(0xfff0c4) },
      uSunDir: { value: sunDir },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSun; uniform vec3 uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(y, 0.58));
        float sd = max(dot(d, uSunDir), 0.0);
        col += uSun * (pow(sd, 700.0) * 9.0 + pow(sd, 60.0) * 0.75 + pow(sd, 6.0) * 0.22);
        float band = smoothstep(0.24, 0.0, y) * (1.0 - smoothstep(0.0, -0.08, d.y));
        col = mix(col, uHorizon * 1.02, band * 0.5);
        col = mix(col, vec3(0.55, 0.62, 0.66), smoothstep(0.02, -0.08, d.y));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.frustumCulled = false;
  scene.add(sky);

  scene.fog = new THREE.Fog(0xe7d8c4, 700, 5000);

  const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x4d5a3a, 0.95);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe2b0, 2.35);
  sun.position.copy(sunDir).multiplyScalar(900);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 50;
  sun.shadow.camera.far = 2200;
  const s = 170;
  sun.shadow.camera.left = -s; sun.shadow.camera.right = s;
  sun.shadow.camera.top = s; sun.shadow.camera.bottom = -s;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 1.2;
  scene.add(sun);
  scene.add(sun.target);
  return { sunDir, sun, hemi };
}

function buildClouds(seed) {
  const rand = rng(seed ^ 0x51ed);
  const geo = new THREE.SphereGeometry(1, 8, 6);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, flatShading: true, emissive: 0xd7dce6, emissiveIntensity: 0.62 });
  const clusters = 26;
  const puffsPer = 9;
  const inst = new THREE.InstancedMesh(geo, mat, clusters * puffsPer);
  inst.castShadow = false;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  let k = 0;
  for (let c = 0; c < clusters; c++) {
    const a = rand() * Math.PI * 2;
    const rad = 700 + rand() * 3400;
    const cx = Math.cos(a) * rad, cz = Math.sin(a) * rad - 500;
    const cy = 330 + rand() * 330;
    const wide = 70 + rand() * 90;
    for (let j = 0; j < puffsPer; j++) {
      const edge = j / puffsPer;
      p.set(cx + (rand() - 0.5) * wide * 2.3, cy + (rand() - 0.5) * 30 - edge * 8, cz + (rand() - 0.5) * wide * 1.5);
      sc.set(wide * (0.45 + rand() * 0.65) * (1 - edge * 0.35), 20 + rand() * 22, wide * (0.42 + rand() * 0.55) * (1 - edge * 0.35));
      q.setFromEuler(new THREE.Euler(0, rand() * Math.PI, 0));
      m.compose(p, q, sc);
      inst.setMatrixAt(k++, m);
    }
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.name = 'clouds';
  return inst;
}

function buildTrees(seed) {
  const rand = rng(seed ^ 0x7ee5);
  const geo = new THREE.ConeGeometry(1, 5.4, 6);
  geo.translate(0, 2.7, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0x2c5b32, roughness: 1, metalness: 0, flatShading: true });
  const MAX = 1200;
  const inst = new THREE.InstancedMesh(geo, mat, MAX);
  inst.castShadow = false;
  inst.receiveShadow = false;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  let n = 0, tries = 0;
  while (n < MAX && tries < 14000) {
    tries++;
    const x = (rand() - 0.5) * 4600, z = -3300 + rand() * 4800;
    const h = terrainHeight(x, z);
    if (h < 6 || h > TREE_LINE) continue;
    if (Math.abs(x - RWY.x) < 130 && Math.abs(z - RWY.z) < 420) continue;
    if (terrainSlope(x, z) > 0.8) continue;
    const s = 0.9 + rand() * 1.9;
    p.set(x, h - 0.4, z);
    q.setFromEuler(new THREE.Euler(0, rand() * 6.28, 0));
    sc.set(s, s * (0.9 + rand() * 0.4), s);
    m.compose(p, q, sc);
    inst.setMatrixAt(n++, m);
  }
  inst.count = n;
  inst.instanceMatrix.needsUpdate = true;
  inst.name = 'trees';
  return inst;
}

function runwayTexture(rand) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 2048;
  const g = c.getContext('2d');
  g.fillStyle = '#34383d';
  g.fillRect(0, 0, 256, 2048);
  for (let i = 0; i < 5200; i++) {
    const x = rand() * 256, y = rand() * 2048, a = 0.04 + rand() * 0.09;
    g.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.3})`;
    g.fillRect(x, y, 1 + rand() * 2.5, 1 + rand() * 2.5);
  }
  // slightly darker wheel tracks
  g.fillStyle = 'rgba(20,22,25,0.22)';
  g.fillRect(70, 0, 26, 2048); g.fillRect(160, 0, 26, 2048);
  g.fillStyle = '#f3f1ea';
  // edge lines
  g.fillRect(12, 40, 8, 1968); g.fillRect(236, 40, 8, 1968);
  // centreline dashes
  for (let y = 150; y < 1900; y += 150) g.fillRect(124, y, 8, 84);
  // threshold piano keys (both ends)
  for (let k = 0; k < 6; k++) {
    const x = 44 + k * 28 + (k > 2 ? 8 : 0);
    g.fillRect(x, 30, 16, 110);
    g.fillRect(x, 1908, 16, 110);
  }
  // runway numbers 36 (south end) and 18 (north end)
  g.save();
  g.translate(128, 1900 - 60);
  g.font = 'bold 170px Arial, Helvetica, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.save(); g.rotate(Math.PI); g.fillText('36', 0, 0); g.restore();
  g.restore();
  g.save();
  g.translate(128, 150);
  g.font = 'bold 170px Arial, Helvetica, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('18', 0, 0);
  g.restore();
  // aiming point blocks
  g.fillRect(64, 1180, 34, 140); g.fillRect(158, 1180, 34, 140);
  g.fillRect(64, 760, 34, 140); g.fillRect(158, 760, 34, 140);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function buildRunway(scene, rand) {
  const grp = new THREE.Group();
  grp.name = 'runway';
  const len = RWY.halfLen * 2, wid = RWY.halfWid * 2;
  const geo = new THREE.PlaneGeometry(wid, len);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ map: runwayTexture(rand), roughness: 0.92, metalness: 0.04 });
  const strip = new THREE.Mesh(geo, mat);
  strip.position.set(RWY.x, RWY.y + 0.08, RWY.z);
  strip.receiveShadow = true;
  grp.add(strip);

  // apron / concrete pad on the west side
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 190).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x8d8e88, roughness: 0.95 }),
  );
  apron.position.set(RWY.x - 82, RWY.y + 0.1, RWY.z + 40);
  apron.receiveShadow = true;
  grp.add(apron);

  // edge lights
  const lightGeo = new THREE.SphereGeometry(0.55, 6, 4);
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xfff0c2 });
  const perSide = 21;
  const edges = new THREE.InstancedMesh(lightGeo, edgeMat, perSide * 2);
  const m = new THREE.Matrix4();
  let i = 0;
  for (let s = -1; s <= 1; s += 2) {
    for (let k = 0; k < perSide; k++) {
      m.makeTranslation(RWY.x + s * (RWY.halfWid + 1.4), RWY.y + 0.6, RWY.z - RWY.halfLen + 10 + k * 29);
      edges.setMatrixAt(i++, m);
    }
  }
  edges.instanceMatrix.needsUpdate = true;
  grp.add(edges);

  // approach lights south of the 36 threshold
  const appMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const app = new THREE.InstancedMesh(lightGeo, appMat, 10);
  for (let k = 0; k < 10; k++) {
    m.makeTranslation(RWY.x, RWY.y + 0.5, RWY.z + RWY.halfLen + 18 + k * 22);
    app.setMatrixAt(k, m);
  }
  app.instanceMatrix.needsUpdate = true;
  grp.add(app);

  // green threshold bars at both ends
  const greenMat = new THREE.MeshBasicMaterial({ color: 0x59ff9a });
  const greens = new THREE.InstancedMesh(lightGeo, greenMat, 16);
  i = 0;
  for (let end = -1; end <= 1; end += 2) {
    for (let k = 0; k < 8; k++) {
      m.makeTranslation(RWY.x - 19.6 + k * 5.6, RWY.y + 0.5, RWY.z + end * (RWY.halfLen - 1.5));
      greens.setMatrixAt(i++, m);
    }
  }
  greens.instanceMatrix.needsUpdate = true;
  grp.add(greens);

  scene.add(grp);
  return grp;
}

function box(w, h, d, color, opts = {}) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.85, metalness: opts.metal ?? 0.0, flatShading: opts.flat ?? false }),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildOutpost(scene) {
  const grp = new THREE.Group();
  grp.name = 'outpost';

  // hangar: box hall with a half-barrel roof
  const hangar = new THREE.Group();
  const hall = box(26, 9, 17, 0x9aa3a8, { metal: 0.2, rough: 0.7 });
  hall.position.y = 4.5;
  hangar.add(hall);
  const roof = new THREE.Mesh(
    new THREE.CylinderGeometry(8.5, 8.5, 26, 14, 1, false, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xb44a35, roughness: 0.7, metalness: 0.15 }),
  );
  roof.rotation.z = Math.PI / 2;
  roof.rotation.y = Math.PI / 2;
  roof.position.y = 9;
  roof.castShadow = true;
  hangar.add(roof);
  const door = box(0.6, 7, 10, 0x2c3338, { rough: 0.9 });
  door.position.set(13.1, 3.5, 0);
  hangar.add(door);
  const hy = terrainHeight(-118, 50);
  hangar.position.set(-118, hy, 50);
  grp.add(hangar);

  // control tower
  const tower = new THREE.Group();
  const shaft = box(9, 15, 9, 0xe4ddcf);
  shaft.position.y = 7.5;
  tower.add(shaft);
  const band = box(9.3, 2.2, 9.3, 0xb8402e);
  band.position.y = 12.4;
  tower.add(band);
  const cab = box(13, 4.4, 13, 0x22404f, { metal: 0.45, rough: 0.25 });
  cab.position.y = 17.2;
  tower.add(cab);
  const cap = box(14, 0.8, 14, 0xdad4c6);
  cap.position.y = 19.8;
  tower.add(cap);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 8, 5), new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.6, roughness: 0.4 }));
  mast.position.y = 24;
  tower.add(mast);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff5533 }));
  lamp.position.y = 28.2;
  tower.add(lamp);
  tower.position.set(-92, terrainHeight(-92, -215), -215);
  grp.add(tower);

  // windsock
  const sock = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 7, 5), new THREE.MeshStandardMaterial({ color: 0xdfe2e4, metalness: 0.4, roughness: 0.5 }));
  pole.position.y = 3.5;
  sock.add(pole);
  const cone = new THREE.Mesh(
    new THREE.CylinderGeometry(1.0, 0.35, 3.6, 8, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.8, side: THREE.DoubleSide }),
  );
  cone.rotation.z = Math.PI / 2 - 0.25;
  cone.position.set(1.9, 6.6, 0);
  sock.add(cone);
  sock.position.set(46, terrainHeight(46, -190), -190);
  grp.add(sock);

  // village: a cluster of whitewashed houses with terracotta roofs south-west of the strip
  const rand = rng(0x0402);
  const housePos = [
    [-210, 150], [-245, 120], [-280, 160], [-230, 210], [-290, 230], [-330, 190],
    [-260, 270], [-320, 300], [-360, 250], [-205, 290], [-390, 210], [-300, 90],
  ];
  for (let i = 0; i < housePos.length; i++) {
    const [hx, hz] = housePos[i];
    const hy = terrainHeight(hx, hz);
    const hw = 7 + rand() * 3, hd = 8 + rand() * 4, hh = 4 + rand() * 1.5;
    const house = new THREE.Group();
    const base = box(hw + 1.2, 3, hd + 1.2, 0xa89d86);
    base.position.y = hh / 2 - 2.2;
    house.add(base);
    const walls = box(hw, hh, hd, 0xefe6d2);
    walls.position.y = hh / 2 + 0.3;
    house.add(walls);
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(Math.max(hw, hd) * 0.82, 3.4, 4),
      new THREE.MeshStandardMaterial({ color: 0xa8452f, roughness: 0.85, flatShading: true }),
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.y = hh + 2.1;
    roof.castShadow = true;
    house.add(roof);
    house.position.set(hx, hy, hz);
    house.rotation.y = rand() * 1.5;
    grp.add(house);
  }
  scene.add(grp);
  return grp;
}

/** Ten glowing gates. Ring planes face along the course so each one reads as a doorway. */
function buildRings(scene) {
  const pts = RING_POINTS.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const rings = [];
  const torus = new THREE.TorusGeometry(20, 1.75, 8, 40);
  const halo = new THREE.TorusGeometry(20, 4.2, 6, 32);
  for (let i = 0; i < pts.length; i++) {
    const grp = new THREE.Group();
    const prev = i === 0 ? new THREE.Vector3(RWY.x, RWY.y + 2, RWY.z - RWY.halfLen) : pts[i - 1];
    const next = i === pts.length - 1 ? new THREE.Vector3(RWY.x, RWY.y + 3, RWY.z - RWY.halfLen) : pts[i + 1];
    const inDir = new THREE.Vector3().subVectors(pts[i], prev).setY(0).normalize();
    const outDir = new THREE.Vector3().subVectors(next, pts[i]).setY(0).normalize();
    const dir = inDir.clone().add(outDir);
    if (dir.lengthSq() < 0.05) dir.copy(inDir);
    dir.normalize();
    const centre = pts[i];
    grp.position.copy(centre);
    grp.lookAt(centre.clone().add(dir)); // torus axis (+Z) points along the course

    const mat = new THREE.MeshStandardMaterial({ color: 0x35d8ff, emissive: 0x1497d8, emissiveIntensity: 1.9, roughness: 0.3, metalness: 0.25, transparent: true, opacity: 0.95 });
    const ring = new THREE.Mesh(torus, mat);
    grp.add(ring);
    const glow = new THREE.Mesh(halo, new THREE.MeshBasicMaterial({ color: 0x5fe4ff, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    grp.add(glow);
    // inner faint disc so the gate reads even against bright sky
    const disc = new THREE.Mesh(new THREE.CircleGeometry(18.6, 32), new THREE.MeshBasicMaterial({ color: 0x8ff0ff, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    grp.add(disc);
    // light pillar above the next active ring
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 46, 6, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x7feaff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    beam.position.y = 44;
    grp.add(beam);

    scene.add(grp);
    rings.push({ pos: centre.clone(), group: grp, ring, glow, disc, beam, mat });
  }
  return rings;
}

export function buildWorld(scene, seed = 7) {
  const srand = rng(seed);
  scene.background = new THREE.Color(0xdce6ef);
  const sky = buildSky(scene);
  const terrain = buildTerrain();
  scene.add(terrain);
  const sea = buildSea();
  scene.add(sea);
  const clouds = buildClouds(seed);
  scene.add(clouds);
  const trees = buildTrees(seed);
  scene.add(trees);
  buildRunway(scene, srand);
  buildOutpost(scene);
  const rings = buildRings(scene);
  return { sky, terrain, sea, clouds, trees, rings };
}
