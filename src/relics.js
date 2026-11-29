// Big, half-buried maritime remains: anchors, lengths of chain, barge rudders, lorry tyres and the
// ribs of old barges. Scenery, not pickups; the larger ones block walking.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, heightGradient, surfaceMaterial, jitter } from './geometry.js';
import { makeGrainTexture, makeWoodTexture, makeSoftTexture } from './textures.js';
import { mulberry32 } from './noise.js';
import { groundHeight } from './terrain.js';
import { toWorld, bankAt, RIVER, headingAt } from './river.js';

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

/** A waterlogged log or tree trunk, lying along local x, with a few snapped-off branch stubs. */
function logGeometry(len, r, seed) {
  const rand = mulberry32(seed);
  const bark = ['#1f1912', '#4f4232'];
  const trunk = new THREE.CylinderGeometry(r * 0.8, r, len, 8, 3).rotateZ(Math.PI / 2);
  const parts = [part(trunk, bark, 0.8)];
  // pale end grain where it broke
  parts.push(part(new THREE.CircleGeometry(r * 0.78, 8).rotateY(Math.PI / 2).translate(len / 2 + 0.01, 0, 0), ['#8a7556', '#a68e68'], 0.5));
  for (let i = 0; i < 2 + Math.floor(rand() * 3); i++) {
    const x = (rand() - 0.3) * len * 0.8, a = rand() * Math.PI * 2;
    const st = new THREE.CylinderGeometry(r * 0.18, r * 0.3, 0.6 + rand() * 0.9, 5).translate(0, r + 0.3, 0);
    st.rotateX(a).rotateZ((rand() - 0.5) * 0.8).translate(x, 0, 0);
    parts.push(part(st, bark, 0.8));
  }
  return jitter(merge(parts), r * 0.06, seed);
}

/** Old squared timbers: the stumps of a long-gone jetty or campshed, sticking up out of the mud. */
function timberStumps(rand) {
  const wood = ['#1c1610', '#5a4a36'];
  const parts = [];
  const n = 2 + Math.floor(rand() * 5);
  for (let i = 0; i < n; i++) {
    const h = 0.6 + rand() * 2.0, t = 0.25 + rand() * 0.15;
    const g = new THREE.BoxGeometry(t, h, t, 1, 3, 1).translate(0, h / 2 - 0.4, 0);
    g.rotateZ((rand() - 0.5) * 0.5).rotateX((rand() - 0.5) * 0.5);
    g.translate(i * 1.3 + (rand() - 0.5) * 0.4, 0, (rand() - 0.5) * 0.6);
    parts.push(part(g, wood, 0.6));
    // a rusty iron strap or bolt head
    if (rand() < 0.6) parts.push(part(new THREE.BoxGeometry(t + 0.04, 0.08, t + 0.04).translate(i * 1.3, h * 0.5, 0), RUST, 0.3));
  }
  // sometimes a fallen cross-beam
  if (rand() < 0.5) parts.push(part(new THREE.BoxGeometry(n * 1.3 + 0.4, 0.3, 0.3).rotateY((rand() - 0.5) * 0.3).rotateZ(0.06).translate(n * 0.6, 0.0, 0.5), wood, 0.6));
  return { geometry: jitter(merge(parts), 0.015, Math.floor(rand() * 99)), n };
}

/** A big iron wheel: a flanged railway or crane wheel with a heavy hub. */
function wheelGeometry(seed, r) {
  const parts = [
    part(new THREE.CylinderGeometry(r, r, 0.18, 18).rotateX(Math.PI / 2), RUST, 0.5),
    part(new THREE.CylinderGeometry(r * 1.1, r * 1.1, 0.05, 18).rotateX(Math.PI / 2).translate(0, 0, -0.1), RUST, 0.5),
    part(new THREE.CylinderGeometry(r * 0.25, r * 0.25, 0.5, 10).rotateX(Math.PI / 2), RUST, 0.5),
  ];
  // stub of axle
  parts.push(part(new THREE.CylinderGeometry(0.08, 0.08, 1.2, 8).rotateX(Math.PI / 2).translate(0, 0, 0.5), RUST, 0.5));
  return jitter(merge(parts), 0.02, seed);
}

/** A length of big rusty pipe, open at the ends, lying along local x. */
function pipeGeometry(seed, len, r) {
  const outer = new THREE.CylinderGeometry(r, r, len, 12, 2, true).rotateZ(Math.PI / 2);
  const inner = new THREE.CylinderGeometry(r * 0.9, r * 0.9, len, 12, 2, true).rotateZ(Math.PI / 2);
  inner.setIndex(Array.from(inner.index.array).reverse()); // face inwards
  const parts = [part(outer, RUST, 0.8), part(inner, ['#1a120c', '#3a2416'], 0.8)];
  // a flange on one end
  parts.push(part(new THREE.TorusGeometry(r * 1.02, 0.08, 4, 14).rotateY(Math.PI / 2).translate(len / 2, 0, 0), RUST, 0.5));
  return jitter(merge(parts), 0.015, seed);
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
  // a point t metres along a relic's local x axis (yaw a), back in river coordinates
  const along = (p, a, t) => { const k = a - headingAt(p.s); return { s: p.s + t * Math.cos(k), w: p.w - side * t * Math.sin(k) }; };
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
  // driftwood logs and whole tree trunks washed down the river
  if (rand() < 0.08) {
    const big = rand() < 0.3;
    const len = big ? 6 + rand() * 4 : 2.5 + rand() * 3, r = big ? 0.35 + rand() * 0.15 : 0.16 + rand() * 0.12;
    const p = spot(3, 30, len / 2);
    if (p) {
      const mesh = new THREE.Mesh(logGeometry(len, r, Math.floor(rand() * 999)), m.wood);
      place(mesh, p, r * 0.45, 0.1);
      const a = mesh.rotation.y;
      // the log lies along its local x: block walking along its length
      for (let t = -len / 2; t <= len / 2; t += r * 2 + 0.3) colliders.push({ ...along(p, a, t), side, r: r + 0.15 });
    }
  }
  // stumps of old industrial timberwork poking out of the mud
  if (rand() < 0.07) {
    const p = spot(5, 34, 3);
    if (p) {
      const { geometry, n } = timberStumps(rand);
      const mesh = new THREE.Mesh(geometry, m.wood);
      place(mesh, p, 0, 0.05);
      const a = mesh.rotation.y;
      for (let i = 0; i < n; i++) colliders.push({ ...along(p, a, i * 1.3), side, r: 0.35 });
    }
  }
  // now and then, a big lump of metal: an iron wheel half buried, or a length of pipe
  if (rand() < 0.03) {
    const p = spot(6, 32, 1);
    if (p) {
      const r = 0.45 + rand() * 0.35;
      const mesh = new THREE.Mesh(wheelGeometry(Math.floor(rand() * 99), r), m.rust);
      if (rand() < 0.5) { mesh.geometry.rotateX(Math.PI / 2); place(mesh, p, 0.08, 0.25); } // lying flat
      else place(mesh, p, r * 0.45, 0.35); // on edge, half sunk
      colliders.push({ s: p.s, w: p.w, side, r: r + 0.1 });
    }
  }
  if (rand() < 0.03) {
    const len = 2 + rand() * 3.5, r = 0.3 + rand() * 0.45;
    const p = spot(6, 32, len / 2);
    if (p) {
      const mesh = new THREE.Mesh(pipeGeometry(Math.floor(rand() * 99), len, r), m.rust);
      place(mesh, p, r * 0.5, 0.15);
      const a = mesh.rotation.y;
      for (let t = -len / 2; t <= len / 2; t += r * 2) colliders.push({ ...along(p, a, t), side, r: r + 0.1 });
    }
  }
  return { group: mergeByMaterial(group), colliders };
}

/** Bake every relic into one mesh per material, so a stretch of shore costs a few draw calls. */
function mergeByMaterial(group) {
  const byMat = new Map();
  for (const m of group.children) {
    if (!m.isMesh) continue;
    m.updateMatrix();
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(m.matrix);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.color) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    m.geometry.dispose();
    if (!byMat.has(m.material)) byMat.set(m.material, []);
    byMat.get(m.material).push(g);
  }
  const out = new THREE.Group();
  for (const [mat, list] of byMat) {
    const merged = mergeGeometries(list);
    list.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}
