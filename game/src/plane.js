// The Kestrel K-9: a low-poly single-prop mail plane built from primitives, facing -Z.
import * as THREE from '../vendor/three.module.min.js';
import { clamp } from './util.js';

const CREAM = 0xf1e3c3, RED = 0xc8402c, TEAL = 0x2c7f88, DARK = 0x2b2f36, GLASS = 0x1d3b4c;

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.72, metalness: opts.metal ?? 0.05, flatShading: true, emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.ei ?? 0 });
}
function part(geo, m, x, y, z) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  return mesh;
}

export function buildPlane() {
  const root = new THREE.Group();
  root.name = 'kestrel-k9';
  const body = new THREE.Group();
  root.add(body);

  const cream = mat(CREAM, { rough: 0.55 });
  const red = mat(RED, { rough: 0.5 });
  const teal = mat(TEAL, { rough: 0.55, metal: 0.25 });
  const dark = mat(DARK, { rough: 0.6, metal: 0.3 });
  const glass = mat(GLASS, { rough: 0.08, metal: 0.65, emissive: 0x1f6f8a, ei: 0.35 });

  // Fuselage: three tapering box sections nose to tail
  body.add(part(new THREE.BoxGeometry(1.5, 1.45, 4.4), cream, 0, 0, -0.5));
  body.add(part(new THREE.BoxGeometry(1.25, 1.25, 2.6), cream, 0, 0.05, 2.6));
  body.add(part(new THREE.BoxGeometry(0.62, 0.85, 2.0), cream, 0, 0.25, 4.5));
  // engine cowling + spinner
  const cowl = part(new THREE.CylinderGeometry(0.72, 0.86, 1.7, 10), red, 0, 0, -3.15);
  cowl.rotation.x = Math.PI / 2;
  body.add(cowl);
  const spinner = part(new THREE.ConeGeometry(0.42, 0.85, 10), dark, 0, 0, -4.35);
  spinner.rotation.x = -Math.PI / 2;
  body.add(spinner);

  // Propeller: a hub group that spins about Z
  const prop = new THREE.Group();
  prop.position.set(0, 0, -4.55);
  const bladeGeo = new THREE.BoxGeometry(0.24, 3.3, 0.09);
  const bladeMat = mat(0x33383f, { rough: 0.45, metal: 0.5 });
  for (let i = 0; i < 3; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.z = (i / 3) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.y = 1.55;
    blade.rotation.y = 0.28;
    blade.castShadow = true;
    pivot.add(blade);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.42, 0.1), mat(0xf2c14e, { rough: 0.5 }));
    tip.position.y = 3.05;
    tip.rotation.y = 0.28;
    pivot.add(tip);
    prop.add(pivot);
  }
  // motion-blur disc that fades in with RPM
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.72, 24),
    new THREE.MeshBasicMaterial({ color: 0xdfe6ec, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide }),
  );
  prop.add(disc);
  body.add(prop);

  // Wings: low main wing with dihedral, struts and red wingtips
  const wing = new THREE.Group();
  wing.position.set(0, -0.45, -1.35);
  const wl = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.28, 2.55), cream);
  wl.position.x = -3.75;
  wl.rotation.z = -0.075;
  const wr = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.28, 2.55), cream);
  wr.position.x = 3.75;
  wr.rotation.z = 0.075;
  wl.castShadow = wr.castShadow = true;
  wing.add(wl, wr);
  for (const s of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.31, 2.58), red);
    tip.position.set(s * 7.15, 0.535, 0);
    tip.rotation.z = s * 0.075;
    tip.castShadow = true;
    wing.add(tip);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.3, 0.3), teal);
    stripe.position.set(s * 3.9, 0.29, 0.95);
    stripe.rotation.z = s * 0.075;
    wing.add(stripe);
    // wingtip navigation light: port red, starboard green
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 4), new THREE.MeshBasicMaterial({ color: s < 0 ? 0xff3b30 : 0x35ff6a }));
    nav.position.set(s * 7.75, 0.60, 0.2);
    wing.add(nav);
  }
  body.add(wing);

  // Cockpit canopy and pilot
  const canopy = new THREE.Group();
  canopy.position.set(0, 1.02, -0.3);
  const cglass = new THREE.Mesh(new THREE.SphereGeometry(0.78, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55), glass);
  cglass.scale.set(0.95, 0.95, 1.65);
  cglass.rotation.x = -0.18;
  canopy.add(cglass);
  const frame = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.055, 5, 16), dark);
  frame.rotation.x = Math.PI / 2;
  frame.scale.set(0.95, 1.55, 1);
  canopy.add(frame);
  body.add(canopy);
  // pilot head + scarf visible through the tinted canopy
  const head = part(new THREE.SphereGeometry(0.26, 8, 6), mat(0xd9a679, { rough: 0.9 }), 0, 1.2, -0.25);
  body.add(head);
  const scarf = part(new THREE.BoxGeometry(0.42, 0.16, 1.35), mat(0xd6422f, { rough: 0.9 }), 0, 0.94, 0.9);
  scarf.rotation.x = 0.18;
  body.add(scarf);

  // Tail: vertical fin and stabiliser with red trim
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.25, 1.9), cream);
  fin.position.set(0, 1.05, 4.1);
  fin.castShadow = true;
  const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.55, 1.5), red);
  finTip.position.set(0, 2.15, 4.25);
  body.add(fin, finTip);
  const stab = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.16, 1.25), cream);
  stab.position.set(0, 0.35, 4.55);
  stab.castShadow = true;
  body.add(stab);
  for (const s of [-1, 1]) {
    const elev = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 1.28), red);
    elev.position.set(s * 2.0, 0.35, 4.55);
    body.add(elev);
  }
  // short red mail pennant streaming off the fin
  const pennant = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.95), red);
  pennant.position.set(0.16, 1.3, 5.0);
  pennant.rotation.x = -0.35;
  body.add(pennant);

  // Landing gear: two main wheels half sunk in spats and a tail skid
  const gear = new THREE.Group();
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.05, 5), mat(0x3a3f47, { rough: 0.8 }));
    leg.position.set(s * 1.25, -0.85, -0.55);
    leg.rotation.z = s * 0.36;
    leg.castShadow = true;
    gear.add(leg);
    const spat = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), red);
    spat.scale.set(0.8, 0.85, 1.55);
    spat.position.set(s * 1.5, -1.32, -0.5);
    spat.castShadow = true;
    gear.add(spat);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.22, 10), mat(0x1e2126, { rough: 0.95 }));
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(s * 1.5, -1.55, -0.5);
    gear.add(wheel);
  }
  const skidLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 5), dark);
  skidLeg.position.set(0, -0.36, 4.7);
  gear.add(skidLeg);
  body.add(gear);

  // Belly mail pod slung under the fuselage
  const pod = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 2.2), teal);
  pod.position.set(0, -0.92, 0.6);
  pod.castShadow = true;
  body.add(pod);

  // Soft contact shadow blob, kept under the plane at low altitude
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(5.4, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;

  return { root, body, prop, disc, blob, gear };
}
