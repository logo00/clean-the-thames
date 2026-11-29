// Iron ladders fixed to the river wall here and there: an extra way off the foreshore when the
// tide comes in. They're built near the player only (like the moorings), merged into one mesh each.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeSoftTexture } from './textures.js';
import { RIVER, toWorld, bankAt, headingAt } from './river.js';
import { WALL_TOP, groundHeight } from './terrain.js';

const EVERY = 190;

/** Ladder positions: between the stairs, never right next to them or under a bridge. */
function ladderSpots() {
  const out = [];
  for (const side of [1, -1]) {
    const name = side > 0 ? 'north' : 'south';
    const access = RIVER.jumps.filter((j) => j.side === name).map((j) => j.s);
    for (let s = RIVER.sPutney - 150 + (side > 0 ? 60 : 140); s < RIVER.length - 60; s += EVERY) {
      if (access.some((a) => Math.abs(a - s) < 70)) continue;
      if (RIVER.bridges.some((b) => Math.abs(b.s - s) < 40)) continue;
      out.push({ s, side });
    }
  }
  return out;
}

let MAT = null;
function ladderMesh(s, side) {
  if (!MAT) MAT = surfaceMaterial(makeSoftTexture(), { roughness: 0.6, metalness: 0.4 });
  const g0 = groundHeight(s, 0.8, side);
  const h = WALL_TOP + 0.9 - g0;
  const parts = [];
  const add = (g) => { boxUV(g, 0.5); verticalGradient(g, '#2a1a10', '#5a4a3a', 0.04); parts.push(g.index ? g.toNonIndexed() : g); };
  // two rails standing just off the wall, rungs every 30 cm, and a hoop over the top to grab
  for (const dx of [-0.25, 0.25]) add(new THREE.CylinderGeometry(0.03, 0.03, h, 5).translate(dx, g0 + h / 2, 0.12));
  for (let y = g0 + 0.3; y < WALL_TOP; y += 0.3) add(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 4).rotateZ(Math.PI / 2).translate(0, y, 0.12));
  for (const dx of [-0.25, 0.25]) add(new THREE.BoxGeometry(0.05, 0.05, 0.16).translate(dx, WALL_TOP - 0.4, 0.04)); // wall brackets
  add(new THREE.TorusGeometry(0.25, 0.025, 4, 10, Math.PI).translate(0, WALL_TOP + 0.9, 0.12));
  const m = new THREE.Mesh(mergeGeometries(parts), MAT);
  m.geometry.computeVertexNormals();
  m.castShadow = true;
  // stand it against the wall: local +z points out over the foreshore
  const [x, z] = toWorld(s, side * bankAt(s, side));
  m.position.set(x, 0, z);
  m.rotation.y = headingAt(s);
  if (side < 0) m.scale.z = -1;
  return m;
}

export function createLadders(scene) {
  const spots = ladderSpots();
  const live = new Map();
  return {
    /** Ladders near the player, as exits: { s, side, x, z, kind: 'ladder' }. */
    get exits() { return [...live.keys()].map((i) => spots[i]); },
    update(playerS) {
      spots.forEach((sp, i) => {
        const near = Math.abs(sp.s - playerS) < 500;
        if (near && !live.has(i)) {
          const m = ladderMesh(sp.s, sp.side);
          const [x, z] = toWorld(sp.s, sp.side * (bankAt(sp.s, sp.side) - 1));
          sp.x = x; sp.z = z; sp.kind = 'ladder';
          scene.add(m);
          live.set(i, m);
        } else if (!near && live.has(i)) {
          const m = live.get(i);
          scene.remove(m);
          m.geometry.dispose();
          live.delete(i);
        }
      });
    },
  };
}
