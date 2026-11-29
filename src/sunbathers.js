// Very occasionally, on a sunny day, someone is stretched out on a towel on the upper foreshore,
// in a bikini or just swimming trunks, with a book and a bottle of water. Only out when it's sunny
// and the spot is dry; packed up again when the clouds come over or the tide comes in.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeClothTexture } from './textures.js';
import { RIVER, toWorld, bankAt, headingAt } from './river.js';
import { groundHeight } from './terrain.js';
import { mulberry32 } from './noise.js';
import { SKIN_TONES, HAIR_COLOURS } from './player.js';

// a few spots along the whole river, fixed for everyone
const SPOTS = [];
{
  const r = mulberry32(4242);
  for (let s = RIVER.sPutney + 200; s < RIVER.length - 200; s += 450) {
    if (r() > 0.28) continue;
    SPOTS.push({ s: s + r() * 300, side: r() < 0.5 ? 1 : -1, w: 4 + r() * 6, seed: Math.floor(r() * 1e6) });
  }
}

const g = (geo, a, b) => { boxUV(geo, 0.5); verticalGradient(geo, a, b, 0.03); return geo.toNonIndexed(); };
const B = (w, h, d, x, y, z, a, b = a) => g(new THREE.BoxGeometry(w, h, d).translate(x, y, z), a, b);
let MAT = null;

/** A figure lying on its back along local x (head at +x), on a striped towel. */
function sunbather(seed) {
  const r = mulberry32(seed);
  const skin = SKIN_TONES[Math.floor(r() * SKIN_TONES.length)];
  const hair = HAIR_COLOURS[Math.floor(r() * HAIR_COLOURS.length)];
  const suit = ['#c8201e', '#1f4f9e', '#1a1a1a', '#e07a20', '#2a8a6a', '#d84a8a'][Math.floor(r() * 6)];
  const bikini = r() < 0.5;
  const towel = ['#e8c040', '#3a7fc0', '#e05a5a', '#5ab08a'][Math.floor(r() * 4)];
  const y = 0.14; // lying height of the body's centre line
  const parts = [B(2.0, 0.03, 0.95, 0, 0.015, 0, towel)];
  for (let i = -3; i <= 3; i += 2) parts.push(B(0.12, 0.035, 0.95, i * 0.24, 0.02, 0, '#f4f2ea'));
  parts.push(
    B(0.85, 0.16, 0.13, -0.5, y, -0.09, skin), B(0.85, 0.16, 0.13, -0.5, y, 0.09, skin),   // legs
    B(0.24, 0.19, 0.36, -0.02, y + 0.01, 0, suit),                                          // swimwear bottoms
    B(0.55, 0.2, 0.42, 0.37, y + 0.02, 0, skin),                                            // torso
    B(0.6, 0.11, 0.1, 0.32, y - 0.02, -0.28, skin), B(0.6, 0.11, 0.1, 0.32, y - 0.02, 0.28, skin), // arms by the sides
    B(0.22, 0.2, 0.2, 0.78, y + 0.03, 0, skin),                                             // head
    B(0.1, 0.22, 0.22, 0.86, y + 0.04, 0, hair),
    B(0.03, 0.05, 0.18, 0.72, y + 0.14, 0, '#111111'),                                      // sunglasses
  );
  if (bikini) parts.push(B(0.12, 0.05, 0.36, 0.5, y + 0.13, 0, suit)); // bikini top
  // a paperback and a water bottle beside the towel
  parts.push(B(0.2, 0.03, 0.14, 0.4, 0.03, 0.62, '#2a5a9a', '#e8e2d0'));
  parts.push(g(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 6).rotateZ(Math.PI / 2).translate(-0.2, 0.04, 0.65), '#8fc0e0', '#e0f0ff'));
  if (!MAT) MAT = surfaceMaterial(makeClothTexture());
  const m = new THREE.Mesh(mergeGeometries(parts), MAT);
  m.geometry.computeVertexNormals();
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function createSunbathers(scene, { level, sunny }) {
  const live = new Map();
  const xz = [0, 0];
  return {
    update(playerS) {
      const out = sunny();
      SPOTS.forEach((sp, i) => {
        const want = out && Math.abs(sp.s - playerS) < 300 && groundHeight(sp.s, sp.w, sp.side) > level() + 0.6;
        if (want && !live.has(i)) {
          const m = sunbather(sp.seed);
          toWorld(sp.s, sp.side * (bankAt(sp.s, sp.side) - sp.w), xz);
          m.position.set(xz[0], groundHeight(sp.s, sp.w, sp.side) + 0.02, xz[1]);
          // lying across the beach, at a slightly random angle
          m.rotation.y = headingAt(sp.s) + Math.PI / 2 * sp.side + (mulberry32(sp.seed)() - 0.5) * 0.6;
          scene.add(m);
          live.set(i, m);
        } else if (!want && live.has(i)) {
          const m = live.get(i);
          scene.remove(m);
          m.geometry.dispose();
          live.delete(i);
        }
      });
    },
    /** Don't walk over people. */
    blocks(s, w, side, pad = 0) {
      for (const i of live.keys()) {
        const sp = SPOTS[i];
        if (sp.side === side && Math.abs(sp.s - s) < 1.1 + pad && Math.abs(sp.w - w) < 1.1 + pad) return true;
      }
      return false;
    },
    get count() { return live.size; },
    spots: SPOTS,
  };
}
