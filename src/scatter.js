// Dense foreshore debris: pebbles, stones, coal, flint, chalk, brick and tile fragments,
// oyster and mussel shells, bones, driftwood, weed and the odd lump of concrete.
// Everything is instanced: one draw call per type and variant, per river chunk and bank.
import * as THREE from 'three';
import { createNoise2D, fbm, mulberry32, clamp } from './noise.js';
import { boxUV, verticalGradient, surfaceMaterial, jitter } from './geometry.js';
import { makeGrainTexture, makeWoodTexture, makeSoftTexture, makeStoneBlockTexture } from './textures.js';
import { groundHeight, mudAt, wrackLineW } from './terrain.js';
import { bankAt, toWorld } from './river.js';

const W_MAX = 66;          // scatter out to here from the wall (covers the low-tide zone)

// Shapes are unit-sized; per-instance scale comes from `size` and `stretch`.
const SHAPES = {
  lump: (seed) => jitter(new THREE.IcosahedronGeometry(1, 0), 0.22, seed),
  pebble: (seed) => jitter(new THREE.OctahedronGeometry(1, 0), 0.2, seed),
  nodule: (seed) => jitter(new THREE.DodecahedronGeometry(1, 0), 0.25, seed),
  brick: (seed) => jitter(new THREE.BoxGeometry(1, 0.32, 0.48), 0.06, seed),
  tile: (seed) => jitter(new THREE.BoxGeometry(1, 0.09, 0.7, 2, 1, 1), 0.08, seed),
  shell: (seed) => jitter(new THREE.CylinderGeometry(1, 0.9, 0.18, 7), 0.12, seed),
  stick: (seed) => jitter(new THREE.CylinderGeometry(0.5, 0.5, 1, 5, 2), 0.08, seed),
  weed: (seed) => jitter(new THREE.ConeGeometry(1, 0.7, 6), 0.2, seed),
  slab: (seed) => jitter(new THREE.BoxGeometry(1, 0.5, 0.8), 0.12, seed),
  cap: () => new THREE.CylinderGeometry(1, 1, 0.55, 8),
  rope: (seed) => {
    // a short tangled length of rope lying on the mud
    const r = mulberry32(seed * 13 + 1);
    const pts = [];
    for (let i = 0; i < 5; i++) pts.push(new THREE.Vector3(i / 4 - 0.5, 0, (r() - 0.5) * 0.35));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.025, 4, false);
  },
};

/**
 * density: items per m² of foreshore (before clustering).
 * size: [min, max] metres. stretch: [x, y, z] extra scale ranges.
 * band: allowed ground heights (y). nearWall: >1 piles things up towards the wall.
 * cluster: 0 = even, 1 = strongly patchy. view: hide beyond this distance (m).
 * zone: 'wrack' = along the strandline, 'wall' = piled against the river wall.
 *   Zoned types use perMetre (items per metre of bank) instead of density.
 * mudShy: 0..1, how strongly soft mud patches suppress this type.
 */
const TYPES = [
  { name: 'pebble', shape: 'pebble', variants: 1, map: 'grain', density: 1.3, size: [0.04, 0.11],
    stretch: [[0.8, 1.3], [0.45, 0.8], [0.7, 1.1]], band: [-2.1, 3], cluster: 0.35, view: 40,
    tints: ['#a49d90', '#8f8679', '#b8ad97', '#7a7468', '#c2b8a6', '#6d6a63'] },
  { name: 'stone', shape: 'lump', variants: 2, map: 'grain', density: 0.7, size: [0.1, 0.42],
    stretch: [[0.8, 1.3], [0.5, 0.85], [0.7, 1.2]], band: [-2.1, 3], cluster: 0.5, view: 110,
    tints: ['#8e8573', '#7d7466', '#9b8f7a', '#6a6457', '#a8a08f'] },
  { name: 'coal', shape: 'pebble', variants: 1, map: 'grain', density: 0.6, size: [0.03, 0.08],
    stretch: [[0.8, 1.2], [0.6, 0.9], [0.8, 1.2]], band: [-2.1, 3], cluster: 0.7, view: 45,
    tints: ['#2a2826', '#33302c', '#1f1e1c'] },
  { name: 'flint', shape: 'pebble', variants: 1, map: 'grain', density: 0.35, size: [0.06, 0.16],
    stretch: [[0.9, 1.6], [0.6, 0.9], [0.7, 1.1]], band: [-2.1, 3], cluster: 0.5, view: 60,
    tints: ['#3e3d3b', '#55524c', '#d8d2c2'] },
  { name: 'chalk', shape: 'lump', variants: 1, map: 'grain', density: 0.15, size: [0.08, 0.25],
    stretch: [[0.8, 1.3], [0.6, 0.9], [0.8, 1.2]], band: [-2.1, 3], cluster: 0.8, view: 70,
    tints: ['#e6e1d3', '#d9d3c2'] },
  { name: 'brick', shape: 'brick', variants: 1, map: 'soft', density: 0.5, size: [0.12, 0.26],
    stretch: [[0.6, 1], [0.9, 1.1], [0.8, 1.1]], band: [-2.1, 3], cluster: 0.75, view: 80, nearWall: 1.4, shadow: true,
    tints: ['#a0523a', '#8e4430', '#b86a48', '#7a3b2b', '#c9a27a'] },
  { name: 'tile', shape: 'tile', variants: 1, map: 'soft', density: 0.3, size: [0.1, 0.22],
    stretch: [[0.7, 1.1], [1, 1], [0.6, 1]], band: [-2.1, 3], cluster: 0.6, view: 60, flat: true,
    tints: ['#b5603e', '#a45536', '#c07a52'] },
  { name: 'oyster', shape: 'shell', variants: 1, map: 'soft', density: 0.5, size: [0.05, 0.09],
    stretch: [[1, 1.5], [0.8, 1.2], [0.7, 1]], band: [-2.1, 2.5], cluster: 0.65, view: 45, flat: true,
    tints: ['#d6d2c8', '#bdb8ac', '#c9c3b2', '#a8a59d'] },
  { name: 'mussel', shape: 'shell', variants: 1, map: 'soft', density: 0.4, size: [0.025, 0.05],
    stretch: [[1.6, 2.2], [0.8, 1.1], [0.8, 1]], band: [-2.1, 1.5], cluster: 0.75, view: 35, flat: true,
    tints: ['#2a3040', '#3a3f4d', '#23262f'] },
  { name: 'bone', shape: 'stick', variants: 1, map: 'soft', density: 0.1, size: [0.12, 0.32],
    stretch: [[0.12, 0.2], [1, 1], [0.12, 0.2]], band: [-2.1, 3], cluster: 0.4, view: 55, lying: true,
    tints: ['#ddd3b8', '#c9bc9a', '#e6dcc4'] },
  { name: 'driftwood', shape: 'stick', variants: 2, map: 'wood', density: 0.1, size: [0.35, 1.6],
    stretch: [[0.05, 0.11], [1, 1], [0.05, 0.11]], band: [-2.1, 3], cluster: 0.5, view: 100, lying: true,
    nearWall: 1.8, shadow: true, tints: ['#8a7a62', '#6e604c', '#9c8b70', '#5c5040'] },
  { name: 'weed', shape: 'weed', variants: 1, map: 'grain', density: 1.2, size: [0.1, 0.3],
    stretch: [[0.9, 1.6], [0.25, 0.5], [0.9, 1.6]], band: [-2.1, 0.7], cluster: 0.75, view: 70, mudShy: 0.3,
    tints: ['#4f5a35', '#5d5f33', '#3f4a2c', '#6b6a3a'] },
  // ---- strandline (wrack) debris left by the last high tide
  { name: 'twig', shape: 'stick', variants: 1, map: 'wood', zone: 'wrack', perMetre: 12, spread: 0.7,
    size: [0.12, 0.45], stretch: [[0.035, 0.06], [1, 1], [0.035, 0.06]], lying: true, view: 50,
    tints: ['#7a6a52', '#5f5240', '#8f7d60', '#4a4034'] },
  { name: 'reed', shape: 'stick', variants: 1, map: 'soft', zone: 'wrack', perMetre: 9, spread: 0.6,
    size: [0.2, 0.55], stretch: [[0.018, 0.028], [1, 1], [0.018, 0.028]], lying: true, view: 38,
    tints: ['#c9b98a', '#b3a271', '#d8cba0'] },
  { name: 'rope', shape: 'rope', variants: 2, map: 'soft', zone: 'wrack', perMetre: 0.9, spread: 0.8,
    size: [0.35, 0.9], stretch: [[1, 1], [1, 1], [1, 1]], flat: true, view: 60,
    tints: ['#d0651f', '#2f62a8', '#3f8a4a', '#d8b42a', '#e8e2d0'] },
  { name: 'crumb', shape: 'brick', variants: 1, map: 'soft', zone: 'wrack', perMetre: 4, spread: 0.6,
    size: [0.02, 0.06], stretch: [[0.8, 1.2], [1.2, 2], [0.8, 1.2]], view: 32,
    tints: ['#f2f0ea', '#e6e2d6', '#faf8f2'] },
  { name: 'cap', shape: 'cap', variants: 1, map: 'soft', zone: 'wrack', perMetre: 1.4, spread: 0.7,
    size: [0.014, 0.02], stretch: [[1, 1], [1, 1], [1, 1]], flat: true, view: 28,
    tints: ['#2f62a8', '#d23a2f', '#e8e8e8', '#3f9a4a', '#f2c230'] },
  { name: 'wrackweed', shape: 'weed', variants: 1, map: 'grain', zone: 'wrack', perMetre: 3, spread: 0.5,
    size: [0.1, 0.3], stretch: [[0.9, 1.8], [0.15, 0.3], [0.9, 1.6]], view: 50,
    tints: ['#3f3a26', '#4a4a2a', '#2f3020'] },
  // ---- jammed against the wall at the top of the beach
  { name: 'wallwood', shape: 'stick', variants: 2, map: 'wood', zone: 'wall', perMetre: 2.2,
    size: [0.4, 1.8], stretch: [[0.05, 0.12], [1, 1], [0.05, 0.12]], lying: true, view: 90, shadow: true,
    tints: ['#8a7a62', '#6e604c', '#9c8b70', '#5c5040'] },
  { name: 'wallreed', shape: 'stick', variants: 1, map: 'soft', zone: 'wall', perMetre: 10,
    size: [0.2, 0.55], stretch: [[0.02, 0.03], [1, 1], [0.02, 0.03]], lying: true, view: 40,
    tints: ['#c9b98a', '#a8966a', '#d8cba0'] },
  { name: 'rubble', shape: 'slab', variants: 2, map: 'stone', density: 0.025, size: [0.35, 1.0],
    stretch: [[0.8, 1.4], [0.5, 0.9], [0.7, 1.2]], band: [-2.1, 3], cluster: 0.6, view: 140, shadow: true,
    tints: ['#9a968c', '#8a867b', '#a9a497'] },
];

/** Shared geometry and materials; builds the debris for one stretch of one bank. */
// on Low quality these small, mostly-unnoticed types are left out: each one is a draw call per stretch of shore
const LITE_SKIP = new Set(['coal', 'flint', 'chalk', 'mussel', 'reed', 'crumb', 'cap', 'wallreed', 'twig', 'bone']);

export function createScatterKit({ density = 1, lite = false } = {}) {
  const maps = {
    grain: makeGrainTexture(),
    soft: makeSoftTexture(),
    wood: makeWoodTexture(),
    stone: makeStoneBlockTexture(),
  };
  const materials = {};
  for (const [k, map] of Object.entries(maps)) materials[k] = surfaceMaterial(map);

  // Types with the same shape and texture share one geometry, so they can be drawn as one batch
  // (e.g. pebbles, coal and flint are all "pebble" shapes on the grain texture): far fewer draw calls.
  const batchKey = (t, v) => `${t.shape}:${t.map}:${v}`;
  const shared = new Map();
  const geos = TYPES.map((t, ti) => {
    const list = [];
    for (let v = 0; v < t.variants; v++) {
      const key = batchKey(t, v);
      if (shared.has(key)) { list.push(shared.get(key)); continue; }
      const g = SHAPES[t.shape](ti * 31 + v * 7 + 1);
      shared.set(key, g);
      boxUV(g, 0.5);
      verticalGradient(g, '#7a7a7a', '#ffffff', 0.06); // neutral shading; hue comes from instance tint
      list.push(g);
    }
    return list;
  });

  const patchNoise = createNoise2D(101);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  const xz = [0, 0];

  /** Returns instanced meshes (not yet added to the scene) for s0..s1 on one bank. */
  function buildChunk(s0, s1, side) {
    const meshes = [];
    const len = s1 - s0;
    const area = len * W_MAX;
    const sideSeed = side > 0 ? 0 : 77777;
    // strandline position, sampled every 2 m along this stretch
    const wrackSamples = [];
    for (let s = s0; s <= s1 + 2; s += 2) wrackSamples.push(wrackLineW(s, side));
    const wrackW = (s) => {
      const f = (s - s0) / 2, i = Math.min(wrackSamples.length - 2, Math.max(0, Math.floor(f)));
      return wrackSamples[i] + (wrackSamples[i + 1] - wrackSamples[i]) * (f - i);
    };
    const batches = new Map(); // batch key -> { geo, map, view, shadow, list: [{ t, it }] }
    TYPES.forEach((t, ti) => {
      if (lite && LITE_SKIP.has(t.name)) return;
      const rand = mulberry32(ti * 1000 + Math.round(s0) * 3 + sideSeed + 5000);
      const items = [];
      const push = (s, w, h) => items.push({ s, w, h, r1: rand(), r2: rand(), r3: rand(), r4: rand(), r5: rand(), r6: rand(), v: Math.floor(rand() * t.variants) });
      if (t.zone) {
        // zoned debris: sample straight onto the strandline or the foot of the wall
        const n = Math.round(t.perMetre * len * density);
        for (let i = 0; i < n; i++) {
          const s = s0 + rand() * len;
          let w;
          if (t.zone === 'wrack') {
            // gaps in the line, where the current didn't leave much
            if (fbm(patchNoise, s * 0.05 + ti * 3.7 + sideSeed, 4.2, 2) < -0.25) continue;
            const g = (rand() + rand() + rand() - 1.5) * 2 * t.spread;
            w = wrackW(s) + g;
          } else {
            w = 0.6 + rand() * rand() * 2.8;
          }
          if (w < 0.55) continue;
          const h = groundHeight(s, w, side);
          if (h < -0.3) continue;
          push(s, w, h);
        }
      } else {
        const attempts = Math.round(t.density * area * 1.7 * density);
        const mudShy = t.mudShy ?? 0.85;
        for (let i = 0; i < attempts; i++) {
          const s = s0 + rand() * len;
          const w = 0.7 + Math.pow(rand(), t.nearWall || 1) * (W_MAX - 0.7);
          const h = groundHeight(s, w, side);
          if (h < t.band[0] || h > t.band[1]) continue;
          const patch = fbm(patchNoise, s * 0.08 + ti * 17.3 + sideSeed, w * 0.1 + ti * 5.1, 3);
          const keep = clamp(0.55 + patch * t.cluster * 2.2, 0.03, 1) * (1 - t.cluster * 0.35) * (1 - mudShy * mudAt(s, w, side));
          if (rand() > keep) continue;
          push(s, w, h);
        }
      }

      for (const it of items) {
        const key = batchKey(t, it.v);
        if (!batches.has(key)) batches.set(key, { geo: geos[ti][it.v], map: t.map, view: 0, shadow: false, list: [] });
        const b = batches.get(key);
        b.view = Math.max(b.view, t.view);
        b.shadow = b.shadow || !!t.shadow;
        b.list.push({ t, it });
      }
    });
    for (const b of batches.values()) {
      {
        const mesh = new THREE.InstancedMesh(b.geo, materials[b.map], b.list.length);
        b.list.forEach(({ t, it }, k) => {
          const size = t.size[0] + (t.size[1] - t.size[0]) * it.r1 * it.r1;
          const [sx, sy, sz] = t.stretch;
          sc.set(
            size * (sx[0] + (sx[1] - sx[0]) * it.r2),
            size * (sy[0] + (sy[1] - sy[0]) * it.r3),
            size * (sz[0] + (sz[1] - sz[0]) * it.r4),
          );
          const yaw = it.r5 * Math.PI * 2;
          if (t.lying) e.set(Math.PI / 2, yaw, (it.r6 - 0.5) * 0.3, 'YXZ');
          else if (t.flat) e.set((it.r6 - 0.5) * 0.25, yaw, (it.r2 - 0.5) * 0.25, 'YXZ');
          else e.set((it.r6 - 0.5) * 0.7, yaw, (it.r3 - 0.5) * 0.7, 'YXZ');
          q.setFromEuler(e);
          let lift;
          if (t.lying) lift = sc.x * 0.15;
          else if (t.flat) lift = sc.y * 0.2;
          else lift = -sc.y * 0.2;
          toWorld(it.s, side * (bankAt(it.s, side) - it.w), xz);
          p.set(xz[0], it.h + lift, xz[1]);
          m4.compose(p, q, sc);
          mesh.setMatrixAt(k, m4);
          col.set(t.tints[Math.floor(it.r6 * t.tints.length) % t.tints.length]);
          const wet = clamp((0.8 - it.h) / 1.5, 0, 1);
          col.multiplyScalar(1 - wet * 0.35);
          mesh.setColorAt(k, col);
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.castShadow = b.shadow;
        mesh.receiveShadow = true;
        mesh.userData.view = b.view;
        meshes.push(mesh);
      }
    }
    return meshes;
  }

  return { buildChunk };
}
