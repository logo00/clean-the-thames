// Live pickable objects on the foreshore: trash (spawned per river chunk and bank, topped up away
// from the player) and revealed finds (glinting, waiting to be picked up).
import * as THREE from 'three';
import { mulberry32 } from './noise.js';
import { randomTrash, trashMesh, findMesh, CURIOS } from './items.js';
import { groundHeight, wrackLineW, mudAt } from './terrain.js';
import { toWorld, bankAt } from './river.js';

const PER_METRE = 0.95; // trash pieces per metre of bank
// Small things (light litter, plastic bits, cans) only show up once you're close to them.
export const SMALL_SEEN_AT = 5;
const SMALL = new Set(['tiny', 'paper', 'bit', 'can', 'object']);
const CURIOS_PER_METRE = 0.14; // curiosities: looked at, never collected

export function createTrashField(scene, { isBlocked = () => false, level = () => 0 } = {}) {
  const group = new THREE.Group();
  scene.add(group);
  const items = [];
  const chunks = new Map(); // key -> { s0, s1, side, target }
  const rand = mulberry32(2024);
  let nextId = 1;
  const xz = [0, 0];

  const glintGeo = new THREE.OctahedronGeometry(0.06, 0);
  const glintMat = new THREE.MeshBasicMaterial({ color: '#fff6d0' });

  function place(mesh, s, w, side) {
    const h = groundHeight(s, w, side);
    mesh.userData.ground = h;
    toWorld(s, side * (bankAt(s, side) - w), xz);
    const box = mesh.geometry.boundingBox;
    const sy = mesh.scale.y;
    mesh.position.set(xz[0], h - box.min.y * sy - (box.max.y - box.min.y) * sy * 0.25, xz[1]);
  }

  function randomSpot(c, awayFrom, minDist = 0) {
    for (let tries = 0; tries < 30; tries++) {
      const s = c.s0 + rand() * (c.s1 - c.s0);
      // Where the tide leaves it: jammed against the wall, strung along the strandline,
      // and a thinner scatter everywhere else (very little out on the soft mud).
      const zone = rand();
      let w;
      if (zone < 0.4) w = 0.9 + rand() * rand() * 2.6;
      else if (zone < 0.75) w = wrackLineW(s, c.side) + (rand() + rand() - 1) * 1.2;
      else {
        w = 1.2 + rand() * 58;
        if (rand() < mudAt(s, w, c.side) * 0.8) continue;
      }
      if (w < 0.8) continue;
      if (groundHeight(s, w, c.side) < level() + 0.12) continue; // under water
      if (isBlocked(s, w, c.side, 0.6)) continue;
      if (awayFrom) {
        toWorld(s, c.side * (bankAt(s, c.side) - w), xz);
        if (Math.hypot(xz[0] - awayFrom.x, xz[1] - awayFrom.z) < minDist) continue;
      }
      return { s, w };
    }
    return null;
  }

  function addItem(item, s, w, side, key) {
    place(item.mesh, s, w, side);
    Object.assign(item, { id: nextId++, s, w, side, key, h: item.mesh.userData.ground, x: item.mesh.position.x, z: item.mesh.position.z, baseScale: item.mesh.scale.x });
    items.push(item);
    return item;
  }

  function spawnTrash(c, key, spot) {
    const { type, variant } = randomTrash(rand);
    const mesh = trashMesh(type, variant);
    mesh.rotation.y = rand() * Math.PI * 2;
    group.add(mesh);
    const item = addItem({ kind: 'trash', type, variant, mesh, small: SMALL.has(type.cls) }, spot.s, spot.w, c.side, key);
    if (item.small) { mesh.visible = false; mesh.scale.setScalar(0.001); }
    return item;
  }

  function spawnFind(s, w, side, key, find, depth = 0) {
    const mesh = findMesh(find);
    mesh.rotation.y = rand() * Math.PI * 2;
    const item = addItem({ kind: 'find', find, mesh, depth }, s, w, side, key);
    const glint = new THREE.Mesh(glintGeo, glintMat);
    glint.position.set(item.x, mesh.position.y + 0.25, item.z);
    item.glint = glint;
    item.baseY = glint.position.y;
    group.add(mesh, glint);
    return item;
  }

  /** A curiosity (shell, seaweed, feather): it stays put; the player can only look at it. */
  function spawnCurio(c, key) {
    const total = CURIOS.reduce((t, k) => t + k.weight, 0);
    let pick = rand() * total, def = CURIOS[0];
    for (const k of CURIOS) { pick -= k.weight; if (pick <= 0) { def = k; break; } }
    for (let tries = 0; tries < 12; tries++) {
      const s = c.s0 + rand() * (c.s1 - c.s0);
      // shells and weed sit lower down the beach; feathers anywhere
      const w = 2 + Math.pow(rand(), 1 - def.low * 0.7) * 50;
      if (isBlocked(s, w, c.side, 0.4)) continue;
      const mesh = findMesh(def, def.scale ?? undefined);
      mesh.rotation.y = rand() * Math.PI * 2;
      const item = addItem({ kind: 'curio', curio: def, mesh, small: !def.big }, s, w, c.side, key);
      mesh.visible = false;
      group.add(mesh);
      return item;
    }
    return null;
  }

  function remove(item) {
    const i = items.indexOf(item);
    if (i >= 0) items.splice(i, 1);
    group.remove(item.mesh);
    if (item.glint) group.remove(item.glint);
  }

  function nearest(x, z, maxDist, filter = () => true) {
    let best = null;
    let bestD = maxDist;
    for (const it of items) {
      if (!filter(it)) continue;
      const d = Math.hypot(it.x - x, it.z - z);
      if (d < bestD) { bestD = d; best = it; }
    }
    return best;
  }

  let respawnTimer = 0;
  let washTimer = 0;
  return {
    items,
    spawnFind,
    remove,
    nearest,
    /** Stock a newly loaded stretch of bank. */
    addChunk(key, s0, s1, side) {
      const c = { s0, s1, side, target: Math.round((s1 - s0) * PER_METRE) };
      chunks.set(key, c);
      for (let i = 0; i < c.target; i++) {
        const spot = randomSpot(c);
        if (spot) spawnTrash(c, key, spot);
      }
      const nCurio = Math.round((s1 - s0) * CURIOS_PER_METRE);
      for (let i = 0; i < nCurio; i++) spawnCurio(c, key);
    },
    /** Forget a stretch that has been unloaded. */
    removeChunk(key) {
      chunks.delete(key);
      for (let i = items.length - 1; i >= 0; i--) if (items[i].key === key) remove(items[i]);
    },
    /** 0..1: how much the player is looking (0 while running). Small things fade with it. */
    look: 1,
    update(dt, time, playerPos) {
      // keep each loaded stretch stocked: new trash washes up out of sight
      respawnTimer -= dt;
      if (respawnTimer <= 0) {
        respawnTimer = 0.4;
        const counts = new Map();
        for (const it of items) if (it.kind === 'trash') counts.set(it.key, (counts.get(it.key) || 0) + 1);
        for (const [key, c] of chunks) {
          // more beach showing at low tide means more to find
          const exposure = 1 + Math.max(0, 0.3 - level()) * 0.35;
          if ((counts.get(key) || 0) < c.target * exposure) {
            const spot = randomSpot(c, playerPos, 45);
            if (spot) { spawnTrash(c, key, spot); break; }
          }
        }
      }
      // the rising tide carries off anything it covers
      washTimer -= dt;
      if (washTimer <= 0) {
        washTimer = 0.5;
        const lvl = level();
        for (let i = items.length - 1; i >= 0; i--) if (items[i].kind !== 'curio' && items[i].h < lvl - 0.08) remove(items[i]);
      }
      for (const it of items) {
        if (!it.small && it.kind === 'trash') it.mesh.visible = Math.abs(it.x - playerPos.x) + Math.abs(it.z - playerPos.z) < 75;
        if (it.small) {
          // fade in over the last half metre so they don't pop
          const d = Math.hypot(it.x - playerPos.x, it.z - playerPos.z);
          const k = Math.max(0, Math.min(1, (SMALL_SEEN_AT * this.look + 0.25 - d) / 0.5)) * (this.look > 0.05 ? 1 : 0);
          it.mesh.visible = k > 0;
          it.mesh.scale.setScalar(Math.max(0.001, k) * it.baseScale);
        }
        if (it.glint) {
          it.glint.rotation.y = time * 2.5;
          it.glint.position.y = it.baseY + Math.sin(time * 3 + it.id) * 0.06;
          it.glint.scale.setScalar(0.8 + 0.4 * Math.abs(Math.sin(time * 4 + it.id)));
        }
      }
    },
  };
}
