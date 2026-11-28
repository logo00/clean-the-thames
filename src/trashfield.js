// Live pickable objects on the foreshore: trash (respawns away from the player)
// and revealed finds (glinting, waiting to be picked up).
import * as THREE from 'three';
import { mulberry32 } from './noise.js';
import { randomTrash, trashMesh, findMesh } from './items.js';

export function createTrashField(scene, foreshore, { count = 380, xRange = 190, isBlocked = () => false } = {}) {
  const group = new THREE.Group();
  scene.add(group);
  const items = [];
  const rand = mulberry32(2024);
  let nextId = 1;

  // a small spinning glint used to mark revealed finds
  const glintGeo = new THREE.OctahedronGeometry(0.06, 0);
  const glintMat = new THREE.MeshBasicMaterial({ color: '#fff6d0' });

  function placeOnGround(mesh, x, z) {
    const h = foreshore.heightAt(x, z);
    const box = mesh.geometry.boundingBox;
    const sy = mesh.scale.y;
    mesh.position.set(x, h - box.min.y * sy - (box.max.y - box.min.y) * sy * 0.25, z);
    return h;
  }

  function randomSpot(awayFrom, minDist = 0) {
    for (let tries = 0; tries < 40; tries++) {
      const x = (rand() * 2 - 1) * xRange;
      // most trash is stranded along the high-water line by the wall; the rest is spread out
      const z = rand() < 0.55 ? 1.2 + rand() * 6 : 1.2 + rand() * 30;
      if (foreshore.heightAt(x, z) < 0.12) continue; // under water
      if (isBlocked(x, z, 0.6)) continue;
      if (awayFrom && Math.hypot(x - awayFrom.x, z - awayFrom.z) < minDist) continue;
      return { x, z };
    }
    return null;
  }

  function spawnTrash(x, z) {
    const { type, variant } = randomTrash(rand);
    const mesh = trashMesh(type, variant);
    mesh.rotation.y = rand() * Math.PI * 2;
    placeOnGround(mesh, x, z);
    group.add(mesh);
    const item = { id: nextId++, kind: 'trash', type, variant, mesh, x, z };
    items.push(item);
    return item;
  }

  function spawnFind(x, z, find) {
    const mesh = findMesh(find);
    mesh.rotation.y = rand() * Math.PI * 2;
    placeOnGround(mesh, x, z);
    const glint = new THREE.Mesh(glintGeo, glintMat);
    glint.position.set(x, mesh.position.y + 0.25, z);
    group.add(mesh, glint);
    const item = { id: nextId++, kind: 'find', find, mesh, glint, x, z, baseY: glint.position.y };
    items.push(item);
    return item;
  }

  function remove(item) {
    const i = items.indexOf(item);
    if (i >= 0) items.splice(i, 1);
    group.remove(item.mesh);
    if (item.glint) group.remove(item.glint);
  }

  /** Closest item to (x, z) within maxDist. */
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

  for (let i = 0; i < count; i++) {
    const s = randomSpot();
    if (s) spawnTrash(s.x, s.z);
  }

  let respawnTimer = 0;
  return {
    items,
    spawnFind,
    remove,
    nearest,
    get trashCount() { return items.filter((i) => i.kind === 'trash').length; },
    update(dt, time, playerPos) {
      // keep the foreshore stocked: new trash washes up out of sight
      respawnTimer -= dt;
      if (respawnTimer <= 0) {
        respawnTimer = 1.5;
        if (this.trashCount < count) {
          const s = randomSpot(playerPos, 45);
          if (s) spawnTrash(s.x, s.z);
        }
      }
      for (const it of items) {
        if (it.glint) {
          it.glint.rotation.y = time * 2.5;
          it.glint.position.y = it.baseY + Math.sin(time * 3 + it.id) * 0.06;
          it.glint.scale.setScalar(0.8 + 0.4 * Math.abs(Math.sin(time * 4 + it.id)));
        }
      }
    },
  };
}
