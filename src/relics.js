// Big, half-buried maritime remains: anchors, lengths of chain, barge rudders, lorry tyres and the
// ribs of old barges. Scenery, not pickups; the larger ones block walking.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, heightGradient, surfaceMaterial, jitter } from './geometry.js';
import { makeGrainTexture, makeWoodTexture, makeSoftTexture } from './textures.js';
import { mulberry32 } from './noise.js';
import { groundHeight } from './terrain.js';
import { toWorld, bankAt, RIVER } from './river.js';

let mats = null;
function materials() {
  if (!mats) {
    mats = {
      rust: surfaceMaterial(makeGrainTexture(), { roughness: 0.85, metalness: 0.25 }),
      wood: surfaceMaterial(makeWoodTexture()),
      rubber: surfaceMaterial(makeSoftTexture(), { roughness: 0.9 }),
      paint: surfaceMaterial(makeSoftTexture(), { roughness: 0.5, metalness: 0.2 }),
    };
  }
  return mats;
}

const RUST = ['#2e1d14', '#7a4424'];
const part = (g, [a, b], uv = 0.6) => { boxUV(g, uv); verticalGradient(g, a, b, 0.06); return g.toNonIndexed(); };
const merge = (parts) => { const g = mergeGeometries(parts); g.computeVertexNormals(); return g; };

/** Admiralty-pattern anchor, about 2.3 m long, built standing up (shank along +y). */
function anchorGeometry(seed) {
  const arc = Math.PI * 0.72;
  const th0 = -Math.PI / 2 - arc / 2;
  const parts = [
    part(new THREE.BoxGeometry(0.14, 2.0, 0.14).translate(0, 1.0, 0), RUST),
    part(new THREE.TorusGeometry(0.18, 0.035, 5, 10).translate(0, 2.17, 0), RUST),
    part(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 6).rotateX(Math.PI / 2).translate(0, 1.82, 0), RUST),
    part(new THREE.TorusGeometry(0.72, 0.07, 5, 10, arc).rotateZ(th0).translate(0, 0.72, 0), RUST),
  ];
  for (const sx of [-1, 1]) {
    const a = th0 + (sx > 0 ? 0 : arc);
    const fx = Math.cos(a) * 0.72, fy = 0.72 + Math.sin(a) * 0.72;
    parts.push(part(new THREE.BoxGeometry(0.34, 0.26, 0.05).rotateZ(a + Math.PI / 2 * sx * 0.3).translate(fx, fy, 0), RUST));
  }
  return jitter(merge(parts), 0.012, seed);
}

/** Thames barge rudder: a big tapered timber blade with iron straps and a stock along one edge. */
function rudderGeometry(seed) {
  const wood = ['#2f281f', '#6b5b45'];
  const blade = new THREE.BoxGeometry(2.4, 0.16, 1.2, 4, 1, 2);
  // taper the trailing edge
  const p = blade.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setZ(i, z * (0.75 + 0.25 * (x / 1.2 + 1) / 2) + (z > 0 ? 0 : 0));
  }
  const parts = [
    part(blade, wood, 1),
    part(new THREE.CylinderGeometry(0.11, 0.11, 2.9, 7).rotateZ(Math.PI / 2).translate(0.25, 0.02, -0.62), wood, 1),
  ];
  for (const x of [-0.8, 0, 0.8]) parts.push(part(new THREE.BoxGeometry(0.1, 0.2, 1.25).translate(x, 0.01, 0), RUST));
  return jitter(merge(parts), 0.02, seed);
}

// tyre sizes: [radius, tube] in metres
const TYRES = { bike: [0.33, 0.028], car: [0.3, 0.1], lorry: [0.46, 0.17] };
function tyreGeometry(seed, [radius, tubeR] = TYRES.lorry) {
  const g = new THREE.TorusGeometry(radius, tubeR, tubeR < 0.05 ? 4 : 7, tubeR < 0.05 ? 18 : 14);
  boxUV(g, 0.5);
  verticalGradient(g, '#0f0f0f', '#2c2c2c', 0.05);
  return jitter(g, 0.015, seed);
}

const strut = (a, b, r, seg = 5) => {
  const d = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.CylinderGeometry(r, r, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
};
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);

/**
 * A hire bike dumped in the river, built standing in the x/y plane.
 * 'santander': the red London cycle-hire bike with grey mudguards and front carrier.
 * 'lime': the green-and-white Lime e-bike with its battery on the down tube.
 */
function bikeGeometry(kind) {
  const santander = kind === 'santander';
  const FRAME = santander ? ['#8f1418', '#d4202a'] : ['#2f8f2f', '#5fd05f'];
  const TRIM = santander ? ['#7a7d80', '#b9bcbf'] : ['#d8d8d4', '#ffffff'];
  const BLACK = ['#161616', '#333333'];
  const rear = V(-0.52, 0.33), front = V(0.55, 0.33), bb = V(0.02, 0.3), seat = V(-0.15, 0.82), head = V(0.38, 0.86);
  const parts = [];
  for (const c of [rear, front]) {
    parts.push(part(new THREE.TorusGeometry(0.31, 0.028, 4, 18).translate(c.x, c.y, 0), BLACK, 0.4));
    parts.push(part(new THREE.TorusGeometry(0.27, 0.012, 3, 18).translate(c.x, c.y, 0), ['#8a8d90', '#c9ccce'], 0.4));
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI;
      parts.push(part(strut(V(c.x - Math.cos(a) * 0.27, c.y - Math.sin(a) * 0.27), V(c.x + Math.cos(a) * 0.27, c.y + Math.sin(a) * 0.27), 0.005, 3), ['#8a8d90', '#c9ccce'], 0.4));
    }
    // mudguard over the top of each wheel
    parts.push(part(new THREE.TorusGeometry(0.35, 0.03, 3, 10, Math.PI * 0.75).rotateZ(Math.PI * 0.12).translate(c.x, c.y, 0), santander ? TRIM : BLACK, 0.4));
  }
  const tubes = santander
    ? [[head, bb, 0.035], [bb, rear, 0.025], [bb, seat, 0.032], [seat, rear, 0.02], [head, front, 0.025]]           // step-through
    : [[head, bb, 0.04], [bb, rear, 0.025], [bb, seat, 0.03], [seat, rear, 0.02], [head, front, 0.025], [head, seat, 0.025]];
  for (const [a, b, r] of tubes) parts.push(part(strut(a, b, r, 6), FRAME, 0.4));
  parts.push(part(strut(V(head.x, head.y + 0.12, -0.28), V(head.x, head.y + 0.12, 0.28), 0.015, 5), BLACK, 0.4)); // handlebar
  parts.push(part(strut(head, V(head.x - 0.02, head.y + 0.12), 0.02, 5), FRAME, 0.4));
  parts.push(part(new THREE.BoxGeometry(0.24, 0.06, 0.12).translate(seat.x - 0.02, seat.y + 0.05, 0), BLACK, 0.4)); // saddle
  if (santander) {
    parts.push(part(new THREE.BoxGeometry(0.3, 0.04, 0.32).translate(head.x + 0.12, head.y - 0.02, 0), FRAME, 0.4)); // front carrier
    parts.push(part(new THREE.BoxGeometry(0.06, 0.18, 0.2).translate(head.x + 0.26, head.y + 0.06, 0), TRIM, 0.4));
  } else {
    parts.push(part(new THREE.BoxGeometry(0.34, 0.12, 0.12).rotateZ(-0.95).translate((head.x + bb.x) / 2, (head.y + bb.y) / 2, 0), TRIM, 0.4)); // battery
    parts.push(part(new THREE.BoxGeometry(0.3, 0.2, 0.3).translate(head.x + 0.18, head.y + 0.02, 0), FRAME, 0.4)); // basket
  }
  return merge(parts);
}

/** One barge rib: the bottom half of a hoop, so two curved timbers rise out of the mud. */
function ribGeometry(radius, seed) {
  const g = new THREE.TorusGeometry(radius, 0.09, 5, 12, Math.PI);
  g.rotateZ(Math.PI); // bottom half
  g.scale(1, 1, 1.4);
  boxUV(g, 0.8);
  heightGradient(g, [[-radius, '#231d16'], [0, '#4a3e2f'], [0.2, '#6b5b45']], 0.05, seed);
  return jitter(g, 0.02, seed);
}

/**
 * Build the relics for one stretch of one bank. Returns { group, colliders } where each collider is
 * { s, w, side, r } in river coordinates.
 */
export function buildRelics(s0, s1, side, isFree) {
  const m = materials();
  const group = new THREE.Group();
  const colliders = [];
  const rand = mulberry32(Math.round(s0) * 31 + (side > 0 ? 5 : 19));
  const xz = [0, 0];
  const at = (s, w) => toWorld(s, side * (bankAt(s, side) - w), xz);
  const spot = (wMin, wMax, r) => {
    for (let k = 0; k < 8; k++) {
      const s = s0 + 4 + rand() * (s1 - s0 - 8);
      const w = wMin + rand() * (wMax - wMin);
      const h = groundHeight(s, w, side);
      if (h < -0.35 || !isFree(s, w, side, r)) continue;
      return { s, w, h };
    }
    return null;
  };
  const place = (mesh, p, sink, tilt = 0.15) => {
    at(p.s, p.w);
    mesh.position.set(xz[0], p.h - sink, xz[1]);
    mesh.rotation.set((rand() - 0.5) * tilt, rand() * Math.PI * 2, (rand() - 0.5) * tilt, 'YXZ');
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  if (rand() < 0.07) {
    const p = spot(8, 30, 1.2);
    if (p) {
      const a = new THREE.Mesh(anchorGeometry(Math.floor(rand() * 99)), m.rust);
      a.geometry.rotateX(Math.PI / 2); // lying on its side
      a.geometry.translate(0, 0, -1.1);
      place(a, p, -0.06, 0.12); // lying on the mud, stock pushed up into the air, one end dug in
      colliders.push({ s: p.s, w: p.w, side, r: 1.2 });
    }
  }
  if (rand() < 0.18) {
    // a length of heavy chain draped across the foreshore, links half sunk in the mud
    const p = spot(4, 28, 0.2);
    if (p) {
      const links = [];
      const n = 14 + Math.floor(rand() * 22);
      let s = p.s, w = p.w, dir = rand() * Math.PI * 2;
      const link = new THREE.TorusGeometry(0.11, 0.036, 4, 8).scale(1.5, 1, 1); // heavy mooring chain
      for (let i = 0; i < n; i++) {
        dir += (rand() - 0.5) * 0.35;
        s += Math.cos(dir) * 0.25;
        w = Math.max(1, w + Math.sin(dir) * 0.25);
        const h = groundHeight(s, w, side);
        at(s, w);
        const g = link.clone();
        g.rotateX(i % 2 ? Math.PI / 2 : 0.15);  // alternate link planes
        g.rotateY(-dir + (side > 0 ? 0 : Math.PI));
        g.translate(xz[0], h + 0.02 - rand() * 0.08, xz[1]);
        links.push(part(g, RUST, 0.3));
      }
      const chain = new THREE.Mesh(merge(links), m.rust);
      chain.castShadow = true;
      group.add(chain);
    }
  }
  if (rand() < 0.04) {
    const p = spot(6, 28, 1.4);
    if (p) {
      place(new THREE.Mesh(rudderGeometry(Math.floor(rand() * 99)), m.wood), p, 0.07, 0.2);
      colliders.push({ s: p.s, w: p.w, side, r: 1.3 });
    }
  }
  // tyres: bike, car and lorry sizes, lying flat or half buried on edge
  for (const [size, chance] of [['car', 0.3], ['lorry', 0.12], ['bike', 0.15]]) {
    if (rand() > chance) continue;
    const dims = TYRES[size];
    const p = spot(2, 34, dims[0] + 0.2);
    if (!p) continue;
    const t = new THREE.Mesh(tyreGeometry(Math.floor(rand() * 99), dims), m.rubber);
    if (rand() < 0.55) {
      t.geometry.rotateX(Math.PI / 2); // lying flat
      place(t, p, dims[1] * 0.4, 0.2);
    } else {
      place(t, p, dims[0] * 0.6, 0.3); // half buried, standing up
    }
    if (size !== 'bike') colliders.push({ s: p.s, w: p.w, side, r: dims[0] + 0.1 });
  }
  // hire bikes thrown off the embankment or bridges: far more likely near a bridge
  const nearBridge = RIVER.bridges.some((b) => b.s > s0 - 40 && b.s < s1 + 40);
  if (rand() < (nearBridge ? 0.45 : 0.08)) {
    const p = spot(3, 32, 1.1);
    if (p) {
      const kind = rand() < 0.55 ? 'santander' : 'lime';
      const bike = new THREE.Mesh(bikeGeometry(kind), m.paint);
      bike.geometry.rotateX(Math.PI / 2); // on its side in the mud
      place(bike, p, -0.2, 0.22); // resting on its handlebar and pedal side, wheels just clear of the mud
      colliders.push({ s: p.s, w: p.w, side, r: 0.9 });
    }
  }
  if (rand() < 0.05) {
    // ribs of an old barge, poking out of the lower foreshore in a line
    const p = spot(12, 30, 3);
    if (p) {
      const n = 7 + Math.floor(rand() * 5);
      const dir = rand() * Math.PI;
      for (let i = 0; i < n; i++) {
        if (rand() < 0.15) continue; // rotted away
        const s = p.s + Math.cos(dir) * (i - n / 2) * 0.6;
        const w = p.w + Math.sin(dir) * (i - n / 2) * 0.6;
        const h = groundHeight(s, w, side);
        const radius = 1.3 + (rand() - 0.5) * 0.2;
        const rib = new THREE.Mesh(ribGeometry(radius, i + 1), m.wood);
        at(s, w);
        rib.position.set(xz[0], h + 0.25 + rand() * 0.3, xz[1]);
        rib.rotation.set(0, dir + Math.PI / 2 + (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.12);
        rib.castShadow = true;
        group.add(rib);
        // the two rising timbers block walking; the middle is open
        colliders.push({ s: s + Math.sin(dir) * radius, w: w - Math.cos(dir) * radius, side, r: 0.25 });
        colliders.push({ s: s - Math.sin(dir) * radius, w: w + Math.cos(dir) * radius, side, r: 0.25 });
      }
    }
  }
  return { group, colliders };
}
