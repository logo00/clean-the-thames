// Dense foreshore debris: pebbles, stones, coal, flint, chalk, brick and tile fragments,
// oyster and mussel shells, bones, driftwood, weed and the odd lump of concrete.
// Everything is instanced (one draw call per type, per variant, per 40 m chunk) and
// chunks far from the player are hidden, so tens of thousands of polygons stay cheap.
import * as THREE from 'three';
import { createNoise2D, fbm, mulberry32, clamp } from './noise.js';
import { boxUV, verticalGradient, surfaceMaterial, jitter } from './geometry.js';
import { makeGrainTexture, makeWoodTexture, makeSoftTexture, makeStoneBlockTexture } from './textures.js';
import { STRETCH } from './foreshore.js';

const CHUNK = 40;          // metres along the river per chunk
const Z_MAX = 42;          // scatter out to here (beyond is under water)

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
};

/**
 * density: items per m² of foreshore (before clustering).
 * size: [min, max] metres. stretch: [x, y, z] extra scale ranges.
 * band: allowed ground heights (y). nearWall: >1 piles things up towards the wall.
 * cluster: 0 = even, 1 = strongly patchy. view: hide beyond this distance (m).
 */
const TYPES = [
  { name: 'pebble', shape: 'pebble', variants: 3, map: 'grain', density: 3.0, size: [0.04, 0.11],
    stretch: [[0.8, 1.3], [0.45, 0.8], [0.7, 1.1]], band: [-0.7, 3], cluster: 0.35, view: 55,
    tints: ['#a49d90', '#8f8679', '#b8ad97', '#7a7468', '#c2b8a6', '#6d6a63'] },
  { name: 'stone', shape: 'lump', variants: 3, map: 'grain', density: 1.0, size: [0.1, 0.42],
    stretch: [[0.8, 1.3], [0.5, 0.85], [0.7, 1.2]], band: [-0.7, 3], cluster: 0.5, view: 110, shadow: true,
    tints: ['#8e8573', '#7d7466', '#9b8f7a', '#6a6457', '#a8a08f'] },
  { name: 'coal', shape: 'nodule', variants: 2, map: 'grain', density: 0.6, size: [0.03, 0.08],
    stretch: [[0.8, 1.2], [0.6, 0.9], [0.8, 1.2]], band: [-0.5, 3], cluster: 0.7, view: 45,
    tints: ['#2a2826', '#33302c', '#1f1e1c'] },
  { name: 'flint', shape: 'nodule', variants: 2, map: 'grain', density: 0.35, size: [0.06, 0.16],
    stretch: [[0.9, 1.6], [0.6, 0.9], [0.7, 1.1]], band: [-0.6, 3], cluster: 0.5, view: 60,
    tints: ['#3e3d3b', '#55524c', '#d8d2c2'] },
  { name: 'chalk', shape: 'lump', variants: 2, map: 'grain', density: 0.15, size: [0.08, 0.25],
    stretch: [[0.8, 1.3], [0.6, 0.9], [0.8, 1.2]], band: [-0.4, 3], cluster: 0.8, view: 70,
    tints: ['#e6e1d3', '#d9d3c2'] },
  { name: 'brick', shape: 'brick', variants: 2, map: 'soft', density: 0.5, size: [0.12, 0.26],
    stretch: [[0.6, 1], [0.9, 1.1], [0.8, 1.1]], band: [-0.6, 3], cluster: 0.75, view: 80, nearWall: 1.4, shadow: true,
    tints: ['#a0523a', '#8e4430', '#b86a48', '#7a3b2b', '#c9a27a'] },
  { name: 'tile', shape: 'tile', variants: 2, map: 'soft', density: 0.3, size: [0.1, 0.22],
    stretch: [[0.7, 1.1], [1, 1], [0.6, 1]], band: [-0.6, 3], cluster: 0.6, view: 60, flat: true,
    tints: ['#b5603e', '#a45536', '#c07a52'] },
  { name: 'oyster', shape: 'shell', variants: 3, map: 'soft', density: 0.5, size: [0.05, 0.09],
    stretch: [[1, 1.5], [0.8, 1.2], [0.7, 1]], band: [-0.6, 2.5], cluster: 0.65, view: 45, flat: true,
    tints: ['#d6d2c8', '#bdb8ac', '#c9c3b2', '#a8a59d'] },
  { name: 'mussel', shape: 'shell', variants: 2, map: 'soft', density: 0.4, size: [0.025, 0.05],
    stretch: [[1.6, 2.2], [0.8, 1.1], [0.8, 1]], band: [-0.6, 1.5], cluster: 0.75, view: 35, flat: true,
    tints: ['#2a3040', '#3a3f4d', '#23262f'] },
  { name: 'bone', shape: 'stick', variants: 2, map: 'soft', density: 0.1, size: [0.12, 0.32],
    stretch: [[0.12, 0.2], [1, 1], [0.12, 0.2]], band: [-0.5, 3], cluster: 0.4, view: 55, lying: true,
    tints: ['#ddd3b8', '#c9bc9a', '#e6dcc4'] },
  { name: 'driftwood', shape: 'stick', variants: 3, map: 'wood', density: 0.1, size: [0.35, 1.6],
    stretch: [[0.05, 0.11], [1, 1], [0.05, 0.11]], band: [-0.4, 3], cluster: 0.5, view: 100, lying: true,
    nearWall: 1.8, shadow: true, tints: ['#8a7a62', '#6e604c', '#9c8b70', '#5c5040'] },
  { name: 'weed', shape: 'weed', variants: 2, map: 'grain', density: 1.2, size: [0.1, 0.3],
    stretch: [[0.9, 1.6], [0.25, 0.5], [0.9, 1.6]], band: [-0.7, 0.7], cluster: 0.75, view: 70,
    tints: ['#4f5a35', '#5d5f33', '#3f4a2c', '#6b6a3a'] },
  { name: 'rubble', shape: 'slab', variants: 3, map: 'stone', density: 0.025, size: [0.35, 1.0],
    stretch: [[0.8, 1.4], [0.5, 0.9], [0.7, 1.2]], band: [-0.7, 3], cluster: 0.6, view: 140, shadow: true,
    tints: ['#9a968c', '#8a867b', '#a9a497'] },
];

export function buildScatter(scene, foreshore) {
  const maps = {
    grain: makeGrainTexture(),
    soft: makeSoftTexture(),
    wood: makeWoodTexture(),
    stone: makeStoneBlockTexture(),
  };
  const materials = {};
  for (const [k, map] of Object.entries(maps)) materials[k] = surfaceMaterial(map);

  // Build each type's geometry variants once; all chunks share them.
  const geos = TYPES.map((t, ti) => {
    const list = [];
    for (let v = 0; v < t.variants; v++) {
      const g = SHAPES[t.shape](ti * 31 + v * 7 + 1);
      boxUV(g, 0.5);
      verticalGradient(g, '#7a7a7a', '#ffffff', 0.06); // neutral shading; hue comes from instance tint
      list.push(g);
    }
    return list;
  });

  const patchNoise = createNoise2D(101);
  const half = STRETCH.length / 2;
  const chunks = [];
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const col = new THREE.Color();
  let total = 0;

  for (let x0 = -half; x0 < half; x0 += CHUNK) {
    const chunk = { cx: x0 + CHUNK / 2, meshes: [] };
    const area = CHUNK * Z_MAX;
    TYPES.forEach((t, ti) => {
      const rand = mulberry32(ti * 1000 + Math.round(x0) + 5000);
      const items = [];
      const attempts = Math.round(t.density * area * 1.7);
      for (let i = 0; i < attempts; i++) {
        const x = x0 + rand() * CHUNK;
        const z = 0.7 + Math.pow(rand(), t.nearWall || 1) * (Z_MAX - 0.7);
        const h = foreshore.heightAt(x, z);
        if (h < t.band[0] || h > t.band[1]) continue;
        // patchy clustering: each type has its own noise field
        const patch = fbm(patchNoise, x * 0.08 + ti * 17.3, z * 0.1 + ti * 5.1, 3);
        const keep = clamp(0.55 + patch * t.cluster * 2.2, 0.03, 1) * (1 - t.cluster * 0.35);
        if (rand() > keep) continue;
        items.push({ x, z, h, r1: rand(), r2: rand(), r3: rand(), r4: rand(), r5: rand(), r6: rand(), v: Math.floor(rand() * t.variants) });
      }

      for (let v = 0; v < t.variants; v++) {
        const mine = items.filter((it) => it.v === v);
        if (!mine.length) continue;
        const mesh = new THREE.InstancedMesh(geos[ti][v], materials[t.map], mine.length);
        mine.forEach((it, k) => {
          const size = t.size[0] + (t.size[1] - t.size[0]) * it.r1 * it.r1;
          const [sx, sy, sz] = t.stretch;
          s.set(
            size * (sx[0] + (sx[1] - sx[0]) * it.r2),
            size * (sy[0] + (sy[1] - sy[0]) * it.r3),
            size * (sz[0] + (sz[1] - sz[0]) * it.r4),
          );
          const yaw = it.r5 * Math.PI * 2;
          if (t.lying) e.set(Math.PI / 2, yaw, (it.r6 - 0.5) * 0.3, 'YXZ');
          else if (t.flat) e.set((it.r6 - 0.5) * 0.25, yaw, (it.r2 - 0.5) * 0.25, 'YXZ');
          else e.set((it.r6 - 0.5) * 0.7, yaw, (it.r3 - 0.5) * 0.7, 'YXZ');
          q.setFromEuler(e);
          // sink partly into the mud
          let lift;
          if (t.lying) lift = s.x * 0.15;        // radius is s.x / 2: lies a little bedded in
          else if (t.flat) lift = s.y * 0.2;
          else lift = -s.y * 0.2;               // lumps sit ~60% proud of the mud
          p.set(it.x, it.h + lift, it.z);
          m4.compose(p, q, s);
          mesh.setMatrixAt(k, m4);
          col.set(t.tints[Math.floor(it.r6 * t.tints.length) % t.tints.length]);
          // darker when wet (low down)
          const wet = clamp((0.8 - it.h) / 1.5, 0, 1);
          col.multiplyScalar(1 - wet * 0.35);
          mesh.setColorAt(k, col);
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.castShadow = !!t.shadow;
        mesh.receiveShadow = true;
        mesh.userData.view = t.view;
        scene.add(mesh);
        chunk.meshes.push(mesh);
        total += mine.length;
      }
    });
    chunks.push(chunk);
  }

  return {
    total,
    /** Hide chunk meshes that are too far from the player for their size. */
    update(focus) {
      for (const c of chunks) {
        const dx = Math.max(0, Math.abs(focus.x - c.cx) - CHUNK / 2);
        for (const m of c.meshes) m.visible = dx < m.userData.view;
      }
    },
  };
}
