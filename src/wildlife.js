// Foreshore wildlife: groups of gulls on the mud that take off when you get close, grey herons
// standing in the shallows, cormorants drying their wings, and now and then a seal's head in the river.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeSoftTexture } from './textures.js';
import { RIVER, toWorld, bankAt } from './river.js';
import { groundHeight } from './terrain.js';
import { mulberry32 } from './noise.js';

let MAT = null;
const mat = () => (MAT ||= surfaceMaterial(makeSoftTexture(), { roughness: 0.8 }));
const P = (g, a, b) => { boxUV(g, 0.3); verticalGradient(g, a, b, 0.03); return g.toNonIndexed(); };
const M = (parts) => { const g = mergeGeometries(parts); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat()); m.castShadow = true; return m; };

/** Wings folded back along the body (resting) or spread out (flying). */
function fold(pivot, side) { pivot.rotation.set(0, side * 1.35, side * -0.25); }
function spread(pivot) { pivot.rotation.set(0, 0, 0); }

/** Gull: white body and head, grey back, wings that can flap. Faces +z. */
function gull() {
  const g = new THREE.Group();
  g.add(M([
    P(new THREE.IcosahedronGeometry(0.16, 1).scale(0.75, 0.7, 1.4), '#c9ccce', '#ffffff'),
    P(new THREE.IcosahedronGeometry(0.08, 1).translate(0, 0.12, 0.2), '#e8e8e4', '#ffffff'),
    P(new THREE.ConeGeometry(0.02, 0.08, 4).rotateX(Math.PI / 2).translate(0, 0.11, 0.3), '#c9a21f', '#f0c83a'),
    P(new THREE.BoxGeometry(0.1, 0.03, 0.16).translate(0, -0.02, -0.26), '#5a5f64', '#8a8f94'),
    P(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 4).translate(-0.04, -0.17, 0), '#c98a5a', '#e0a070'),
    P(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 4).translate(0.04, -0.17, 0), '#c98a5a', '#e0a070'),
  ]));
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.08, 0.06, 0);
    pivot.add(M([
      P(new THREE.BoxGeometry(0.42, 0.015, 0.16).translate(side * 0.21, 0, -0.02), '#8a8f94', '#b9bec2'),
      P(new THREE.BoxGeometry(0.1, 0.016, 0.12).translate(side * 0.44, 0, -0.04), '#1b1b1b', '#3a3a3a'),
    ]));
    fold(pivot, side);
    g.add(pivot);
    wings.push(pivot);
  }
  g.position.y = 0.22;
  const root = new THREE.Group();
  root.add(g);
  return { root, body: g, wings };
}

/** Feral pigeon: blue-grey with an iridescent green and purple neck, two dark wing bars. Faces +z. */
function pigeon() {
  const g = new THREE.Group();
  g.add(M([
    P(new THREE.IcosahedronGeometry(0.11, 1).scale(0.8, 0.75, 1.25), '#5f6670', '#9aa2ac'),
    P(new THREE.CylinderGeometry(0.045, 0.055, 0.06, 7).translate(0, 0.07, 0.08), '#3f7a5a', '#8a4f9a'),
    P(new THREE.IcosahedronGeometry(0.05, 1).translate(0, 0.12, 0.12), '#6f7680', '#a9b0b8'),
    P(new THREE.ConeGeometry(0.012, 0.035, 4).rotateX(Math.PI / 2).translate(0, 0.115, 0.18), '#2b2b2b', '#5a5a5a'),
    P(new THREE.BoxGeometry(0.08, 0.02, 0.1).translate(0, -0.01, -0.16), '#3a3f46', '#5a6068'),
    P(new THREE.CylinderGeometry(0.006, 0.006, 0.08, 4).translate(-0.03, -0.11, 0), '#c45a6a', '#e07a8a'),
    P(new THREE.CylinderGeometry(0.006, 0.006, 0.08, 4).translate(0.03, -0.11, 0), '#c45a6a', '#e07a8a'),
  ]));
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.06, 0.04, 0);
    pivot.add(M([
      P(new THREE.BoxGeometry(0.26, 0.012, 0.12).translate(side * 0.13, 0, -0.01), '#7a828c', '#a9b0b8'),
      P(new THREE.BoxGeometry(0.03, 0.013, 0.1).translate(side * 0.1, 0.001, -0.01), '#2b2e34', '#3a3e44'),
    ]));
    fold(pivot, side);
    g.add(pivot);
    wings.push(pivot);
  }
  g.position.y = 0.14;
  const root = new THREE.Group();
  root.add(g);
  return { root, body: g, wings };
}

/** Grey heron: long legs, S-necked, dagger bill. Faces +z. */
function heron() {
  const root = new THREE.Group();
  root.add(M([
    P(new THREE.CylinderGeometry(0.012, 0.012, 0.55, 4).translate(-0.05, 0.27, 0), '#8a7a5a', '#b0a07a'),
    P(new THREE.CylinderGeometry(0.012, 0.012, 0.55, 4).translate(0.05, 0.27, 0), '#8a7a5a', '#b0a07a'),
    P(new THREE.IcosahedronGeometry(0.2, 1).scale(0.7, 0.75, 1.3).translate(0, 0.72, -0.02), '#7a8288', '#b9bfc3'),
    P(new THREE.CylinderGeometry(0.035, 0.045, 0.35, 6).rotateX(-0.35).translate(0, 0.98, 0.12), '#c9ccce', '#e8eaea'),
    P(new THREE.IcosahedronGeometry(0.06, 1).translate(0, 1.16, 0.2), '#e8eaea', '#ffffff'),
    P(new THREE.BoxGeometry(0.02, 0.015, 0.06).translate(0, 1.2, 0.17), '#1b1b1b', '#2b2b2b'),
    P(new THREE.ConeGeometry(0.02, 0.18, 4).rotateX(Math.PI / 2).translate(0, 1.15, 0.33), '#c9a21f', '#e8c23a'),
  ]));
  const standing = root.children[0];
  // in flight a heron tucks its neck back into an S, trails its legs and rows along on huge,
  // bowed grey wings with dark flight feathers
  const flying = new THREE.Group();
  flying.position.y = 0.72;
  flying.add(M([
    P(new THREE.IcosahedronGeometry(0.2, 1).scale(0.65, 0.6, 1.35), '#7a8288', '#b9bfc3'),
    P(new THREE.IcosahedronGeometry(0.07, 1).scale(1, 1, 1.2).translate(0, 0.06, 0.27), '#c9ccce', '#e8eaea'),  // tucked neck
    P(new THREE.IcosahedronGeometry(0.055, 1).translate(0, 0.08, 0.36), '#e8eaea', '#ffffff'),                   // head
    P(new THREE.BoxGeometry(0.018, 0.014, 0.05).translate(0, 0.12, 0.34), '#1b1b1b', '#2b2b2b'),
    P(new THREE.ConeGeometry(0.02, 0.18, 4).rotateX(Math.PI / 2).translate(0, 0.06, 0.5), '#c9a21f', '#e8c23a'),
    P(new THREE.CylinderGeometry(0.011, 0.011, 0.55, 4).rotateX(Math.PI / 2).translate(-0.035, -0.03, -0.52), '#8a7a5a', '#b0a07a'), // trailing legs
    P(new THREE.CylinderGeometry(0.011, 0.011, 0.55, 4).rotateX(Math.PI / 2).translate(0.035, -0.03, -0.52), '#8a7a5a', '#b0a07a'),
  ]));
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.1, 0.05, 0.02);
    pivot.add(M([
      P(new THREE.BoxGeometry(0.5, 0.02, 0.4).translate(side * 0.25, 0, 0), '#6f777d', '#a9b0b5'),        // inner wing
      P(new THREE.BoxGeometry(0.42, 0.018, 0.34).rotateZ(side * -0.18).translate(side * 0.7, -0.04, -0.02), '#2a2e32', '#4a5056'), // dark outer flight feathers
      P(new THREE.BoxGeometry(0.5, 0.022, 0.08).translate(side * 0.25, 0.005, 0.17), '#c9ccce', '#e8eaea'), // pale leading edge
    ]));
    flying.add(pivot);
    wings.push(pivot);
  }
  flying.visible = false;
  root.add(flying);
  return { root, standing, flying, wings };
}

/** Cormorant: black, standing upright with wings held out to dry. Faces +z. */
function cormorant() {
  const root = new THREE.Group();
  root.add(M([
    P(new THREE.IcosahedronGeometry(0.15, 1).scale(0.8, 1.5, 0.8).translate(0, 0.35, 0), '#141414', '#2e2e2a'),
    P(new THREE.CylinderGeometry(0.03, 0.04, 0.2, 6).translate(0, 0.6, 0.03), '#141414', '#2e2e2a'),
    P(new THREE.IcosahedronGeometry(0.055, 1).translate(0, 0.72, 0.05), '#1b1b1b', '#3a3a32'),
    P(new THREE.ConeGeometry(0.015, 0.1, 4).rotateX(Math.PI / 2).translate(0, 0.71, 0.13), '#3a3a32', '#c9a24a'),
    P(new THREE.BoxGeometry(0.5, 0.25, 0.03).translate(-0.33, 0.46, -0.02).rotateZ(0.15), '#141414', '#2e2e2a'),
    P(new THREE.BoxGeometry(0.5, 0.25, 0.03).translate(0.33, 0.46, -0.02).rotateZ(-0.15), '#141414', '#2e2e2a'),
  ]));
  return { root };
}

/** Seal: a grey head and shoulders breaking the surface. */
function seal() {
  const root = new THREE.Group();
  root.add(M([
    P(new THREE.IcosahedronGeometry(0.22, 1).scale(1, 0.9, 1.15), '#4a4e52', '#8a9096'),
    P(new THREE.IcosahedronGeometry(0.1, 1).scale(1, 0.85, 1).translate(0, -0.02, 0.22), '#5a5f64', '#9aa0a6'),
    P(new THREE.BoxGeometry(0.03, 0.03, 0.02).translate(-0.07, 0.07, 0.17), '#0b0b0b', '#1b1b1b'),
    P(new THREE.BoxGeometry(0.03, 0.03, 0.02).translate(0.07, 0.07, 0.17), '#0b0b0b', '#1b1b1b'),
  ]));
  return { root };
}

export function createWildlife(scene, { level }) {
  const rand = mulberry32(4242);
  const flocks = new Map(); // key -> [creature]
  const xz = [0, 0];
  const at = (s, w, side) => { toWorld(s, side * (bankAt(s, side) - w), xz); return { x: xz[0], z: xz[1], y: groundHeight(s, w, side) }; };
  // a shoreline spot: the strip just above or at the water's edge
  const shoreW = (s, side, above = 0.15) => {
    const lv = level();
    for (let w = 4; w < 75; w += 0.75) if (groundHeight(s, w, side) < lv + above) return w;
    return 30;
  };
  let seal1 = null, nextSeal = 60 + rand() * 120;

  function makeArea(key, s0, side) {
    const list = [];
    const r = mulberry32(Math.round(s0) * 13 + (side > 0 ? 1 : 2));
    // gulls: a loose group or two near the water
    const groups = r() < 0.75 ? 1 : 0;
    for (let gI = 0; gI < groups; gI++) {
      const sc = s0 + r() * 100;
      const n = 3 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++) {
        const c = gull();
        c.kind = 'gull';
        c.s = sc + (r() - 0.5) * 8; c.side = side; c.wOff = -1 - r() * 4 + (r() - 0.5) * 3;
        c.yaw = r() * Math.PI * 2; c.state = 'stand'; c.t = r() * 10;
        list.push(c);
      }
    }
    // pigeons pecking about near the wall and along the strandline
    if (r() < 0.5) {
      const sc = s0 + r() * 100;
      const n = 3 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) {
        const c = pigeon();
        c.kind = 'pigeon';
        c.s = sc + (r() - 0.5) * 6; c.side = side; c.wAbs = 1.5 + r() * 6;
        c.yaw = r() * Math.PI * 2; c.state = 'stand'; c.t = r() * 10;
        list.push(c);
      }
    }
    if (r() < 0.35) {
      const c = heron();
      c.kind = 'heron'; c.s = s0 + r() * 100; c.side = side; c.wOff = 1.2; c.yaw = r() * Math.PI * 2; c.state = 'stand';
      list.push(c);
    }
    if (r() < 0.25) {
      const c = cormorant();
      c.kind = 'cormorant'; c.s = s0 + r() * 100; c.side = side; c.wOff = -2; c.yaw = r() * Math.PI * 2; c.state = 'stand';
      list.push(c);
    }
    for (const c of list) scene.add(c.root);
    flocks.set(key, list);
  }
  function dropArea(key) {
    for (const c of flocks.get(key) || []) { scene.remove(c.root); c.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }
    flocks.delete(key);
  }

  return {
    update(dt, time, player) {
      // keep wildlife in the 100 m stretches around the player on their bank
      const a0 = Math.floor(player.s / 100);
      const want = new Set();
      for (let a = a0 - 1; a <= a0 + 1; a++) if (a >= 0 && a * 100 < RIVER.length) want.add(`${a}:${player.side}`);
      for (const k of [...flocks.keys()]) if (!want.has(k)) dropArea(k);
      for (const k of want) if (!flocks.has(k)) makeArea(k, Number(k.split(':')[0]) * 100, player.side);

      for (const list of flocks.values()) {
        for (const c of list) {
          // the shoreline moves with the tide, so creatures keep their place relative to it
          // (recomputed every couple of seconds, not every frame)
          c.edgeT = (c.edgeT ?? 0) - dt;
          if (c.edgeT <= 0 || c.edgeS !== c.s) { c.edge = shoreW(c.s, c.side); c.edgeS = c.s; c.edgeT = 2 + Math.random(); }
          const wEdge = c.wAbs ?? c.edge + c.wOff;
          if (c.state !== 'fly') {
            const p = at(c.s, Math.max(1, wEdge), c.side);
            c.root.position.set(p.x, Math.max(p.y, level() - (c.kind === 'heron' ? 0.25 : 0)), p.z);
            c.home = c.home || { ...p };
          }
          const dist = Math.hypot(c.root.position.x - player.x, c.root.position.z - player.z);
          if (c.kind === 'gull' || c.kind === 'pigeon') {
            const pig = c.kind === 'pigeon';
            if (c.state === 'stand') {
              c.root.rotation.y = c.yaw;
              c.t += dt;
              if (pig) {
                // bob and peck at the ground, shuffling round now and then
                const peck = Math.max(0, Math.sin(c.t * 3.1)) ** 6;
                c.body.rotation.x = peck * 0.7;
                c.body.position.y = 0.14 - peck * 0.03;
                if (Math.sin(c.t * 0.7) > 0.995) c.yaw += 0.6;
              } else c.body.position.y = 0.22 + (Math.sin(c.t * 2) > 0.95 ? 0.02 : 0);
              if (dist < (pig ? 4 : 6)) {
                c.state = 'fly'; c.fly = 0;
                c.away = Math.atan2(c.root.position.x - player.x, c.root.position.z - player.z) + (Math.random() - 0.5);
                spread(c.wings[0]); spread(c.wings[1]);
              }
            } else {
              // flap off, circle round, and land again further along the beach
              c.fly += dt;
              const flap = Math.sin(time * (pig ? 20 : 14) + c.t) * 0.9;
              c.body.rotation.x = 0;
              c.wings[0].rotation.z = flap; c.wings[1].rotation.z = -flap;
              c.root.position.x += Math.sin(c.away) * 5 * dt;
              c.root.position.z += Math.cos(c.away) * 5 * dt;
              c.root.position.y += (c.fly < 2.5 ? 2.2 : -1.6) * dt;
              c.root.rotation.y = c.away;
              if (c.fly > 4.2) {
                c.state = 'stand';
                c.s += (c.away > 0 ? 1 : -1) * 14 + (Math.random() - 0.5) * 6;
                fold(c.wings[0], -1); fold(c.wings[1], 1);
              }
            }
          } else if (c.kind === 'heron') {
            c.root.rotation.y = c.yaw;
            if (dist < 9 && c.state === 'stand') {
              c.state = 'fly'; c.fly = 0;
              c.away = Math.atan2(c.root.position.x - player.x, c.root.position.z - player.z);
              c.standing.visible = false; c.flying.visible = true;
            }
            if (c.state === 'fly') {
              c.fly += dt;
              // slow, deep wingbeats; a glide on outstretched wings as it comes in to land
              const landing = c.fly > 4;
              const flap = landing ? -0.15 + Math.sin(time * 3) * 0.08 : Math.sin(time * 5.2) * 0.65;
              c.wings[0].rotation.z = flap; c.wings[1].rotation.z = -flap;
              c.flying.rotation.x = landing ? -0.25 : -0.05; // pitch up to land
              c.root.position.x += Math.sin(c.away) * 4 * dt;
              c.root.position.z += Math.cos(c.away) * 4 * dt;
              c.root.position.y += (c.fly < 3 ? 1.5 : -1) * dt;
              c.root.rotation.y = c.away;
              if (c.fly > 5) {
                c.state = 'stand'; c.s += (Math.random() < 0.5 ? -1 : 1) * 30;
                c.standing.visible = true; c.flying.visible = false;
              }
            }
          } else if (c.kind === 'cormorant') {
            c.root.rotation.y = c.yaw + Math.sin(time * 0.3) * 0.2;
          }
        }
      }

      // a seal surfaces in the river now and then, looks about, and slips away
      nextSeal -= dt;
      if (!seal1 && nextSeal <= 0) {
        seal1 = seal();
        seal1.s = player.s + (Math.random() - 0.5) * 60;
        seal1.d = player.side * (bankAt(player.s, player.side) - 70 - Math.random() * 40);
        seal1.t = 0;
        scene.add(seal1.root);
      }
      if (seal1) {
        seal1.t += dt;
        const [x, z] = toWorld(seal1.s, seal1.d);
        const rise = Math.min(1, seal1.t / 2) * Math.min(1, Math.max(0, (22 - seal1.t) / 2));
        seal1.root.position.set(x, level() - 0.25 + rise * 0.3 + Math.sin(time * 1.5) * 0.04, z);
        seal1.root.rotation.y = Math.sin(seal1.t * 0.4) * 1.2;
        if (seal1.t > 24) { scene.remove(seal1.root); seal1 = null; nextSeal = 120 + Math.random() * 180; }
      }
    },
    get sealUp() { return !!seal1; },
    /** Debug: everything currently out on the foreshore. */
    get creatures() { return [...flocks.values()].flat(); },
    /** Debug: bring the seal up now. */
    seal() { nextSeal = 0; },
  };
}
