// River traffic: Thames Clippers, tour boats, tugs towing barges and police RIBs moving up and down
// the real river. Each boat leaves a V of foam, and its wake reaches the foreshore a little later,
// pushing the water up the beach for a few seconds.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeSoftTexture, makeWindowTexture } from './textures.js';
import { RIVER, frameAt, toWorld, bankAt } from './river.js';
import { mulberry32 } from './noise.js';

let MATS = null;
function mats() {
  if (!MATS) {
    const soft = makeSoftTexture();
    MATS = {
      paint: surfaceMaterial(soft, { roughness: 0.5 }),
      windows: surfaceMaterial(makeWindowTexture(), { roughness: 0.3 }),
      foam: new THREE.MeshBasicMaterial({ color: '#eef2f0', transparent: true, opacity: 0.26, depthWrite: false }),
    };
  }
  return MATS;
}
const box = (w, h, d, x, y, z, a, b, uv = 2) => {
  const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  boxUV(g, uv);
  verticalGradient(g, a, b, 0.03);
  return g.toNonIndexed();
};
const meshOf = (parts, mat) => {
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
};

// Boats are built pointing along local +x, waterline at y = 0.
const BUILDERS = {
  clipper() {
    // fast catamaran river bus: navy twin hulls, long cabin with a band of windows
    const p = [
      box(32, 2.2, 2.4, 0, 0.3, -3.2, '#0f1d3a', '#24396a'),
      box(32, 2.2, 2.4, 0, 0.3, 3.2, '#0f1d3a', '#24396a'),
      box(30, 0.6, 9, -0.5, 1.6, 0, '#1d2f5a', '#2a4478'),
      box(4, 1.2, 6, 15.5, 0.9, 0, '#0f1d3a', '#24396a'),
      box(20, 0.4, 8.4, -1, 4.1, 0, '#e8e8e4', '#ffffff'),
      box(3.5, 1.4, 4, 7, 4.9, 0, '#1d2f5a', '#2a4478'),
    ];
    const win = [box(20, 2, 8.2, -1, 2.9, 0, '#c9d2dc', '#ffffff', 3)];
    const g = new THREE.Group();
    g.add(meshOf(p, mats().paint), meshOf(win, mats().windows));
    return { group: g, length: 34, beam: 9, speed: 11, wake: 0.32, name: 'Thames Clipper' };
  },
  tour() {
    // sightseeing boat: white hull with a blue stripe, glazed lower deck, open upper deck with rails
    const p = [
      box(26, 2.2, 6.5, 0, 0.2, 0, '#c9c6bd', '#f4f2ec'),
      box(26.2, 0.4, 6.6, 0, 1.0, 0, '#1f4f9e', '#2f6ed0'),
      box(3, 1.6, 5, 13.5, 0.6, 0, '#c9c6bd', '#f4f2ec'),
      box(19, 0.3, 6.2, -1.5, 3.7, 0, '#d8d6cf', '#ffffff'),
      box(2.4, 1.6, 2.4, 6, 4.6, 0, '#1f4f9e', '#2f6ed0'),
    ];
    for (const z of [-3.05, 3.05]) p.push(box(19, 0.08, 0.08, -1.5, 4.8, z, '#e8e8e4', '#ffffff'));
    for (let x = -10.5; x <= 7.5; x += 1.5) for (const z of [-3.05, 3.05]) p.push(box(0.06, 1, 0.06, x, 4.3, z, '#c9c9c4', '#ffffff'));
    const win = [box(19, 2.3, 6, -1.5, 2.4, 0, '#c9d2dc', '#ffffff', 3)];
    const g = new THREE.Group();
    g.add(meshOf(p, mats().paint), meshOf(win, mats().windows));
    return { group: g, length: 28, beam: 6.5, speed: 4.5, wake: 0.16, name: 'tour boat' };
  },
  tug() {
    // tug (red and black, white wheelhouse) towing two rusty lighter barges on a long line
    const tug = [
      box(16, 2.6, 6, 0, 0.3, 0, '#151515', '#2a2a2a'),
      box(16.1, 0.8, 6.1, 0, 1.7, 0, '#9a1c1c', '#c83030'),
      box(3, 1.8, 4.6, 7.5, 0.8, 0, '#151515', '#2a2a2a'),
      box(5, 2.8, 4, 1, 3.5, 0, '#d8d6cf', '#ffffff'),
      box(1.2, 2.4, 1.2, -2.5, 3.6, 0, '#151515', '#c83030'),
      box(4, 0.2, 0.8, -6, 2.2, -2.6, '#2a2a2a', '#3a3a3a'),
    ];
    const g = new THREE.Group();
    g.add(meshOf(tug, mats().paint));
    const barges = [];
    for (let i = 0; i < 2; i++) {
      const x = -36 - i * 31;
      barges.push(box(28, 2.4, 9, x, 0.2, 0, '#3a2416', '#7a4424'));
      barges.push(box(26, 0.6, 7.5, x, 1.6, 0, '#4a3a2a', '#6a5a46')); // covered hold
    }
    barges.push(box(14, 0.1, 0.1, -15, 1.2, 0, '#c9b48a', '#e0d0a8')); // tow line
    g.add(meshOf(barges, mats().paint));
    return { group: g, length: 96, beam: 9, speed: 2.8, wake: 0.14, name: 'tug and barges', tailOffset: 96 };
  },
  rib() {
    // police RIB: grey tubes, blue-and-yellow console
    const p = [
      box(8, 0.9, 2.8, 0, 0.2, 0, '#3a3e42', '#5a5f64'),
      box(2, 1.4, 1.6, -0.5, 1.2, 0, '#1f3f8f', '#2f5fc0'),
      box(2.05, 0.3, 1.65, -0.5, 1.7, 0, '#d8b43c', '#f0d050'),
      box(1.2, 0.8, 0.8, -3.6, 0.9, 0, '#1b1b1b', '#3a3a3a'),
    ];
    const g = new THREE.Group();
    g.add(meshOf(p, mats().paint));
    return { group: g, length: 8, beam: 2.8, speed: 9, wake: 0.12, name: 'police boat' };
  },
  lifeboat() {
    // RNLI inshore lifeboat: orange tubes, navy hull, console with a blue light, crew in yellow helmets
    const p = [
      box(9, 0.7, 2.2, 0, 0.1, 0, '#13213f', '#24396a'),
      box(9.2, 0.75, 0.7, 0, 0.55, -1.2, '#c84a0f', '#f0701e'),
      box(9.2, 0.75, 0.7, 0, 0.55, 1.2, '#c84a0f', '#f0701e'),
      box(1.4, 0.75, 3.1, 4.4, 0.55, 0, '#c84a0f', '#f0701e'),
      box(1.4, 1.2, 1.4, 0.2, 1.2, 0, '#13213f', '#24396a'),
      box(0.25, 0.25, 0.25, 0.2, 1.95, 0, '#2f6fff', '#8fb4ff'),
      box(1.8, 1.4, 0.15, -1.6, 1.4, 0, '#2a2a2a', '#4a4a4a'), // A-frame
      box(1.2, 0.8, 0.8, -4, 0.7, 0, '#1b1b1b', '#3a3a3a'),     // outboard
    ];
    for (const [x, z] of [[-0.8, -0.5], [-0.8, 0.5], [1.4, 0]]) {
      p.push(box(0.45, 0.8, 0.45, x, 1.1, z, '#c84a0f', '#f0701e'));   // crew in orange kit
      p.push(box(0.32, 0.3, 0.32, x, 1.65, z, '#d8b42a', '#f8d84a'));  // yellow helmets
    }
    const g = new THREE.Group();
    g.add(meshOf(p, mats().paint));
    return { group: g, length: 9, beam: 3, speed: 10, wake: 0.13, name: 'RNLI lifeboat' };
  },
  fireboat() {
    // London Fire Brigade fireboat: red hull, white cabin, chequered band, blue lights, roof monitors
    const p = [
      box(14, 1.8, 4.6, 0, 0.2, 0, '#7a0f12', '#c41e22'),
      box(2.4, 1.2, 3.4, 7, 0.5, 0, '#7a0f12', '#c41e22'),
      box(7, 2.2, 3.8, -0.5, 2.2, 0, '#d8d8d4', '#ffffff'),
      box(0.25, 0.25, 0.25, 1.5, 3.45, -1.2, '#2f6fff', '#8fb4ff'),
      box(0.25, 0.25, 0.25, 1.5, 3.45, 1.2, '#2f6fff', '#8fb4ff'),
      box(0.5, 0.5, 0.5, -2, 3.55, 0, '#c41e22', '#e8403a'),              // water monitor
      box(1.4, 0.18, 0.18, -1.3, 3.75, 0, '#b0b0ac', '#e0e0dc'),          // its nozzle
      box(0.5, 0.5, 0.5, 4.8, 1.55, 0, '#c41e22', '#e8403a'),             // bow monitor
      box(1.2, 0.18, 0.18, 5.5, 1.75, 0, '#b0b0ac', '#e0e0dc'),
    ];
    // yellow and red chequered band along the hull
    for (let i = 0; i < 14; i++) {
      for (const z of [-2.32, 2.32]) p.push(box(1, 0.45, 0.05, -6.5 + i, 1.0, z, ...(i % 2 ? ['#c41e22', '#e8403a'] : ['#e0c020', '#ffe44a'])));
    }
    const win = [box(7.05, 0.9, 3.85, -0.5, 2.7, 0, '#c9d2dc', '#ffffff', 3)];
    const g = new THREE.Group();
    g.add(meshOf(p, mats().paint), meshOf(win, mats().windows));
    return { group: g, length: 16, beam: 4.6, speed: 7, wake: 0.18, name: 'fireboat' };
  },
};
const MIX = [['clipper', 3], ['tour', 3], ['tug', 1.2], ['rib', 1], ['lifeboat', 1], ['fireboat', 0.7]];

/** A V of foam trailing behind a boat (Kelvin wake, about 20° either side). */
function wakeMesh(length, beam) {
  const L = Math.max(30, length * 2.2);
  const spread = Math.tan((19.5 * Math.PI) / 180);
  const w = 1.4;
  const pos = [];
  for (const side of [-1, 1]) {
    const x0 = -length / 2, x1 = x0 - L;
    const z0 = side * beam * 0.45, z1 = side * (beam * 0.45 + L * spread);
    pos.push(x0, 0, z0, x1, 0, z1, x1, 0, z1 + side * w * 2, x0, 0, z0, x1, 0, z1 + side * w * 2, x0, 0, z0 + side * w);
  }
  // churned water straight behind
  pos.push(-length / 2, 0, -beam * 0.3, -length / 2 - L * 0.5, 0, 0, -length / 2, 0, beam * 0.3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const m = new THREE.Mesh(g, mats().foam);
  m.position.y = 0.08;
  m.renderOrder = 2;
  return m;
}

export function createBoats(scene, { level, onWake }) {
  const rand = mulberry32(((Date.now() / 1000) | 0) % 100000);
  const boats = [];
  const RANGE = 700;
  let nextSpawn = 4;

  function spawn(playerS, initial = false) {
    const total = MIX.reduce((t, [, w]) => t + w, 0);
    let r = rand() * total, type = 'tour';
    for (const [k, w] of MIX) { r -= w; if (r <= 0) { type = k; break; } }
    const b = BUILDERS[type]();
    const down = rand() < 0.5; // downstream keeps to the south half, upstream to the north
    const lane = (down ? -1 : 1) * (22 + rand() * 25);
    // start out of sight, heading towards the player (or anywhere nearby on the first fill)
    const s = initial ? playerS + (rand() * 2 - 1) * RANGE * 0.8 : playerS + (down ? -RANGE : RANGE);
    const wake = wakeMesh(b.length, b.beam);
    b.group.add(wake);
    scene.add(b.group);
    boats.push({ ...b, type, s, lane, dir: down ? 1 : -1, bob: rand() * 6, waked: false });
  }

  const f = {};
  return {
    boats,
    update(dt, time, player) {
      // keep a handful of boats around the player
      nextSpawn -= dt;
      if (!boats.length) { for (let i = 0; i < 3; i++) spawn(player.s, true); }
      if (nextSpawn <= 0) { nextSpawn = 18 + rand() * 30; if (boats.length < 5) spawn(player.s); }

      for (let i = boats.length - 1; i >= 0; i--) {
        const b = boats[i];
        b.s += b.dir * b.speed * dt;
        // keep within the river and clear of the banks
        const s = Math.max(5, Math.min(RIVER.length - 5, b.s));
        const half = Math.min(bankAt(s, 1), bankAt(s, -1));
        const d = Math.max(-half + 25, Math.min(half - 25, b.lane));
        frameAt(s, f);
        const [x, z] = toWorld(s, d);
        const lvl = level();
        b.group.position.set(x, lvl + Math.sin(time * 1.3 + b.bob) * 0.06, z);
        const heading = Math.atan2(-f.tz, f.tx) + (b.dir > 0 ? 0 : Math.PI);
        b.group.rotation.set(Math.sin(time * 0.9 + b.bob) * 0.012, heading, Math.sin(time * 1.1 + b.bob) * 0.015);

        // as it passes, send a wake towards the player's bank
        const tail = b.tailOffset ? b.dir * b.tailOffset * 0.3 : 0;
        if (!b.waked && Math.abs(b.s - tail - player.s) < 15) {
          b.waked = true;
          const dist = Math.abs(player.d - d);
          // a little later the wake reaches the beach (sped up a bit so it feels connected to the boat)
          onWake?.(b.wake * Math.max(0.35, 1 - dist / 260), Math.min(10, dist / 12), b);
        }
        if (Math.abs(b.s - player.s) > RANGE + 150 || b.s < -150 || b.s > RIVER.length + 150) {
          scene.remove(b.group);
          b.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
          boats.splice(i, 1);
        }
      }
    },
  };
}
