// Trash types and historic finds: low-poly models (texture + gradient on every part) and data.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, jitter } from './geometry.js';
import { sharedMaterials } from './materials.js';
import { mulberry32 } from './noise.js';

/** Make one coloured part: world UVs + bottom→top gradient. */
function part(geo, bottom, top, uv = 0.15) {
  if (uv === 'native') geo.computeVertexNormals(); // keep the shape's own UVs (wrap-around labels)
  else boxUV(geo, uv);
  verticalGradient(geo, bottom, top, 0.05);
  return geo;
}
const merge = (parts) => {
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  g.computeVertexNormals();
  return g;
};
/** A curved shard cut from the wall of a pot. */
const shard = (r, h, arc, thick = 0.006) => {
  const outer = new THREE.CylinderGeometry(r, r * 0.95, h, 6, 1, true, 0, arc);
  const inner = new THREE.CylinderGeometry(r - thick, r * 0.95 - thick, h, 6, 1, true, 0, arc);
  inner.scale(-1, 1, 1); // flip so the inside faces inward
  return [outer, inner];
};
const lay = (g) => g.rotateZ(Math.PI / 2);

// Trash looks a bit larger than life so it reads from the camera.
export const TRASH_SCALE = 1.6;

// ------------------------------------------------------------------ TRASH
// The bag holds BAG_CAPACITY units. Each class takes a fixed share, so a full bag is
// 200 bits of paper or foil, 100 bits of plastic or tin cans, or 25 bottles or large plastic items.
// Biodegradable things (paper, wood, food) are left for the river; tyres and bikes are too big to carry.
export const TRASH_CLASSES = {
  tiny: { label: 'Tiny bit', volume: 0 },
  paper: { label: 'Light litter', volume: 1 },
  bit: { label: 'Plastic bit', volume: 2 },
  can: { label: 'Tin can', volume: 2 },
  object: { label: 'Small object', volume: 2 },
  bottle: { label: 'Bottle', volume: 8 },
  large: { label: 'Large plastic', volume: 8 },
  bulky: { label: 'Bulky item', volume: 20 },
};

// weight = how often it turns up
const TRASH_DEFS = [
  // ---- paper & foil (1)
  {
    id: 'wipe', name: 'Wet wipe', cls: 'tiny', weight: 7, mat: 'cloth',
    variants: [['#bdb9ad', '#e8e5dc'], ['#a9a497', '#d6d1c4']],
    build: ([a, b], s) => jitter(part(new THREE.BoxGeometry(0.2, 0.006, 0.17, 3, 1, 3), a, b), 0.025, s),
  },
  {
    id: 'crisps', name: 'Crisp packet', cls: 'paper', weight: 5, mat: 'glossy',
    variants: [['#b8891a', '#f2c230'], ['#8f1f2a', '#d84a4a'], ['#3b2d7a', '#6a55c4'], ['#1f6a8a', '#44a8cf']],
    build: ([a, b], s) => jitter(part(new THREE.BoxGeometry(0.16, 0.014, 0.12, 3, 1, 2), a, b), 0.018, s),
  },
  {
    id: 'foil', name: 'Scrap of foil', cls: 'tiny', weight: 4, mat: 'metal',
    variants: [['#8c8f93', '#e2e5e8']],
    build: ([a, b], s) => jitter(part(new THREE.IcosahedronGeometry(0.035, 0).scale(1.3, 0.6, 1), a, b), 0.012, s),
  },
  {
    id: 'wrapper', name: 'Sweet wrapper', cls: 'paper', weight: 4, mat: 'glossy',
    variants: [['#7a1f6a', '#c94fb0'], ['#1f6a3a', '#4fc97a'], ['#b8601a', '#f2a030']],
    build: ([a, b], s) => jitter(merge([
      part(new THREE.BoxGeometry(0.06, 0.012, 0.03), a, b),
      part(new THREE.ConeGeometry(0.018, 0.025, 4).rotateZ(Math.PI / 2).translate(0.042, 0, 0), a, b),
      part(new THREE.ConeGeometry(0.018, 0.025, 4).rotateZ(-Math.PI / 2).translate(-0.042, 0, 0), a, b),
    ]), 0.004, s),
  },
  {
    id: 'butt', name: 'Cigarette butt', cls: 'tiny', weight: 4, mat: 'soft',
    variants: [['#c2843a', '#e0b070']],
    build: ([a, b]) => lay(merge([
      part(new THREE.CylinderGeometry(0.005, 0.005, 0.02, 5), a, b),
      part(new THREE.CylinderGeometry(0.005, 0.005, 0.015, 5).translate(0, 0.0175, 0), '#cfcac0', '#f2f0ea'),
    ])),
  },
  // ---- bits of plastic (2)
  {
    id: 'shards', name: 'Plastic fragments', cls: 'bit', weight: 6, mat: 'plastic',
    variants: [['#2f62a8', '#5f8fd8'], ['#c23a2f', '#e8685a'], ['#d8d2c0', '#f5f2ea'], ['#3f8a4a', '#6fba7a']],
    build: ([a, b], s) => merge([0, 1, 2].map((i) =>
      jitter(part(new THREE.BoxGeometry(0.035, 0.006, 0.025).rotateY(i * 1.3).translate(i * 0.025 - 0.025, 0, (i % 2) * 0.02), a, b), 0.006, s + i))),
  },
  {
    id: 'straw', name: 'Plastic straw', cls: 'bit', weight: 3, mat: 'plastic',
    variants: [['#c23a5a', '#f08aa0'], ['#e8e8e8', '#ffffff'], ['#2f8a8a', '#6fd0d0']],
    build: ([a, b]) => lay(part(new THREE.CylinderGeometry(0.004, 0.004, 0.2, 5), a, b)),
  },
  {
    id: 'lid', name: 'Bottle top', cls: 'bit', weight: 4, mat: 'plastic',
    variants: [['#1d4f9e', '#2f6ed0'], ['#c23a2f', '#e8685a'], ['#e8e8e8', '#ffffff'], ['#2c6b35', '#55a35c']],
    build: ([a, b]) => part(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 8), a, b),
  },
  {
    id: 'cottonbud', name: 'Cotton bud sticks', cls: 'tiny', weight: 3, mat: 'plastic',
    variants: [['#4f8fcf', '#d8e8f5'], ['#e0e0e0', '#ffffff']],
    build: ([a, b]) => merge([0, 1, 2].map((i) =>
      part(lay(new THREE.CylinderGeometry(0.004, 0.004, 0.08, 4)).translate(0, 0, i * 0.012 - 0.012).rotateY(i * 0.4), a, b))),
  },
  {
    id: 'bag', name: 'Plastic bag', cls: 'bit', weight: 3, mat: 'plastic',
    variants: [['#c9c6bd', '#f2f0ea'], ['#3f6fa8', '#78a3d6']],
    build: ([a, b], s) => jitter(part(new THREE.IcosahedronGeometry(0.12, 0).scale(1.3, 0.35, 1), a, b), 0.05, s),
  },
  // ---- cans (2) and bottles (8)
  {
    id: 'can', name: 'Drinks can', cls: 'can', weight: 5, mat: 'metal',
    variants: [['#8f1d1d', '#d23a2f'], ['#1f4f8f', '#3b7bd0'], ['#2c6b35', '#55a35c'], ['#9a9a9a', '#e0e0e0']],
    build: ([a, b], s) => lay(jitter(part(new THREE.CylinderGeometry(0.033, 0.033, 0.115, 8), a, b), 0.008, s)),
  },
  {
    id: 'bottle', name: 'Plastic bottle', cls: 'bottle', weight: 4, mat: 'glass',
    variants: [['#7fa9bf', '#bcd9e6'], ['#6f9a7b', '#b3d4bc']],
    build: ([a, b]) => lay(merge([
      part(new THREE.CylinderGeometry(0.036, 0.036, 0.16, 8), a, b),
      part(new THREE.CylinderGeometry(0.014, 0.036, 0.05, 8).translate(0, 0.105, 0), a, b),
      part(new THREE.CylinderGeometry(0.016, 0.016, 0.02, 8).translate(0, 0.14, 0), '#1d4f9e', '#2f6ed0'),
    ])),
  },
  {
    id: 'glass', name: 'Glass bottle', cls: 'bottle', weight: 2, mat: 'glass',
    variants: [['#1e4a24', '#3f7a3c'], ['#4a2a12', '#7a4a20']],
    build: ([a, b]) => lay(merge([
      part(new THREE.CylinderGeometry(0.037, 0.037, 0.17, 8), a, b),
      part(new THREE.CylinderGeometry(0.014, 0.037, 0.06, 8).translate(0, 0.115, 0), a, b),
      part(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 8).translate(0, 0.17, 0), a, b),
    ])),
  },
  // ---- large plastic (8)
  {
    id: 'cup', name: 'Takeaway cup', cls: 'large', weight: 2, mat: 'plastic',
    variants: [['#cfc8b8', '#f4efe4'], ['#7a5a3a', '#a57b4f']],
    build: ([a, b]) => lay(merge([
      part(new THREE.CylinderGeometry(0.045, 0.032, 0.11, 8), a, b),
      part(new THREE.CylinderGeometry(0.047, 0.047, 0.012, 8).translate(0, 0.06, 0), '#1c1c1c', '#3a3a3a'),
    ])),
  },
  {
    id: 'foam', name: 'Polystyrene box', cls: 'large', weight: 2, mat: 'soft',
    variants: [['#d9d6cc', '#faf8f2']],
    build: ([a, b], s) => jitter(part(new THREE.BoxGeometry(0.2, 0.07, 0.15), a, b), 0.012, s),
  },
  {
    id: 'flipflop', name: 'Flip-flop', cls: 'large', weight: 1, mat: 'plastic',
    variants: [['#a02a5a', '#e04f8a'], ['#1f6a6a', '#3fb0a8']],
    build: ([a, b], s) => jitter(part(new THREE.CylinderGeometry(0.05, 0.045, 0.02, 7).scale(1, 1, 2.3), a, b), 0.006, s),
  },
  // ---- more plastic bits (2)
  {
    id: 'plasticbit', name: 'Bit of plastic', cls: 'bit', weight: 6, mat: 'plastic',
    variants: [['#8a8d8f', '#c4c6c4'], ['#7f95a8', '#b4c4d0'], ['#c9c2ae', '#ece6d6'], ['#9a8f86', '#cfc5b9']],
    build: ([a, b], s) => jitter(part(new THREE.IcosahedronGeometry(0.03, 0).scale(1.4, 0.35, 1), a, b), 0.01, s),
  },
  {
    id: 'wire', name: 'Plastic-coated wire', cls: 'bit', weight: 3, mat: 'plastic',
    variants: [['#a81f1f', '#e04a3a'], ['#1f4f9e', '#4a7fd0'], ['#2c7a35', '#5ab066'], ['#c9a21f', '#f0cf4a'], ['#1b1b1b', '#3a3a3a']],
    build: ([a, b], s) => {
      const r = mulberry32(s * 31 + 7);
      const pts = [];
      for (let i = 0; i < 6; i++) pts.push(new THREE.Vector3(i * 0.05 - 0.125, 0.004, (r() - 0.5) * 0.08));
      return part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.004, 4, false), a, b);
    },
  },
  {
    id: 'oddplastic', name: 'Something plastic…?', cls: 'bit', weight: 2.5, mat: 'plastic',
    variants: [['#b0507a', '#e48ab0'], ['#2f8f8a', '#6fd0c8'], ['#8a8f3a', '#c4c86a'], ['#6a5a8f', '#a090c8']],
    // no two quite alike, and none of them make sense
    build: ([a, b], s) => {
      const r = mulberry32(s * 97 + 3);
      return jitter(merge([
        part(new THREE.TorusGeometry(0.025, 0.008, 4, 7, Math.PI * (0.8 + r())).rotateX(Math.PI / 2), a, b),
        part(new THREE.BoxGeometry(0.03, 0.012, 0.018).translate(0.03, 0.004, 0.01), b, a),
        part(new THREE.CylinderGeometry(0.006, 0.01, 0.03, 5).rotateZ(Math.PI / 2).translate(-0.03, 0.004, -0.012), a, b),
      ]), 0.004, s);
    },
  },
  // ---- small objects (2)
  {
    id: 'tennisball', name: 'Tennis ball', cls: 'object', weight: 1.2, mat: 'cloth',
    note: 'a treasure to some dog somewhere, and dearly missed',
    variants: [['#a8b82a', '#d8e84a'], ['#8f9a3a', '#b8c24f']],
    build: ([a, b]) => part(new THREE.IcosahedronGeometry(0.033, 1), a, b),
  },
  {
    id: 'dollarm', name: "Doll's arm", cls: 'object', weight: 0.25, mat: 'plastic',
    variants: [['#d8a890', '#f2cdb8'], ['#a8785a', '#c99a7a'], ['#e0b8a8', '#f8dcd0']],
    build: ([a, b]) => lay(merge([
      part(new THREE.CylinderGeometry(0.012, 0.016, 0.09, 6), a, b),
      part(new THREE.IcosahedronGeometry(0.014, 0).scale(1, 1.2, 0.7).translate(0, 0.055, 0), a, b),
      part(new THREE.CylinderGeometry(0.017, 0.017, 0.012, 6).translate(0, -0.05, 0), a, b),
    ])),
  },
  {
    id: 'falseteeth', name: 'Half a set of false teeth', cls: 'object', weight: 0.12, mat: 'glossy',
    variants: [['#c96a78', '#e88f9a']],
    build: ([a, b]) => {
      const arc = Math.PI * 0.55;
      const parts = [part(new THREE.TorusGeometry(0.03, 0.007, 4, 8, arc).rotateX(-Math.PI / 2).rotateY(-arc / 2 + Math.PI / 2), a, b)];
      for (let i = 0; i < 6; i++) {
        const t = -arc / 2 + (i + 0.5) * (arc / 6) + Math.PI / 2;
        parts.push(part(new THREE.BoxGeometry(0.008, 0.01, 0.006).rotateY(-t).translate(Math.cos(t) * 0.03, 0.008, -Math.sin(t) * 0.03), '#e8e2cf', '#fbf8ef'));
      }
      return merge(parts);
    },
  },
  // ---- bigger things (8)
  {
    id: 'hose', name: 'Length of rubber hose', cls: 'large', weight: 1, mat: 'soft',
    variants: [['#1f5a2a', '#3f8a4a'], ['#1a1a1a', '#3a3a3a'], ['#b8501a', '#e07a3a']],
    build: ([a, b], s) => {
      const r = mulberry32(s * 13 + 5);
      const pts = [];
      for (let i = 0; i < 5; i++) pts.push(new THREE.Vector3(i * 0.09 - 0.18, 0.016, (r() - 0.5) * 0.1));
      return part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.016, 6, false), a, b);
    },
  },
  {
    id: 'trainer', name: 'Trainer', cls: 'large', weight: 1, mat: 'plastic',
    variants: [['#1f3f8f', '#4a70d0'], ['#b8b8b4', '#f2f2ee'], ['#1b1b1b', '#3f3f3f'], ['#a81f3a', '#e04a5a']],
    build: ([a, b], s) => jitter(merge([
      part(new THREE.BoxGeometry(0.27, 0.025, 0.095).translate(0, 0.0125, 0), '#d8d8d4', '#f4f4f0'),
      part(new THREE.BoxGeometry(0.2, 0.06, 0.085).translate(-0.025, 0.055, 0), a, b),
      part(new THREE.BoxGeometry(0.07, 0.04, 0.08).translate(0.1, 0.045, 0), a, b),
    ]), 0.006, s),
  },
  {
    id: 'leathershoe', name: 'Old leather shoe', cls: 'large', weight: 0.7, mat: 'soft',
    variants: [['#2e1f14', '#5a3d26'], ['#1a1410', '#3a2a1e']],
    // squashed and curled up from years in the mud
    build: ([a, b], s) => jitter(merge([
      part(new THREE.BoxGeometry(0.26, 0.018, 0.085).translate(0, 0.009, 0), '#1a1410', '#2e2218'),
      part(new THREE.BoxGeometry(0.17, 0.045, 0.08).translate(-0.035, 0.04, 0), a, b),
      part(new THREE.BoxGeometry(0.08, 0.025, 0.075).rotateZ(0.25).translate(0.1, 0.03, 0), a, b),
    ]), 0.012, s),
  },
  // ---- branded litter (parody brands); labels wrap around using the shapes' own UVs
  {
    id: 'koola-can', name: 'Koola-Kola can', cls: 'can', weight: 2.2, mat: 'brand_koolaCan',
    variants: [['#bdbdbd', '#ffffff']],
    build: ([a, b], s) => lay(jitter(part(new THREE.CylinderGeometry(0.033, 0.033, 0.115, 12), a, b, 'native'), 0.006, s)),
  },
  {
    id: 'popsi-can', name: 'Popsi can', cls: 'can', weight: 1.6, mat: 'brand_popsiCan',
    variants: [['#bdbdbd', '#ffffff']],
    build: ([a, b], s) => lay(jitter(part(new THREE.CylinderGeometry(0.033, 0.033, 0.115, 12), a, b, 'native'), 0.006, s)),
  },
  {
    id: 'koola-bottle', name: 'Koola-Kola bottle', cls: 'bottle', weight: 1.4, mat: 'brand_koolaBottle',
    variants: [['#cfcfcf', '#ffffff']],
    build: ([a, b]) => lay(merge([
      part(new THREE.CylinderGeometry(0.036, 0.036, 0.16, 12), a, b, 'native'),
      part(new THREE.CylinderGeometry(0.014, 0.036, 0.05, 12).translate(0, 0.105, 0), a, b, 'native'),
      part(new THREE.CylinderGeometry(0.016, 0.016, 0.02, 8).translate(0, 0.14, 0), '#9a1010', '#d02020', 'native'),
    ])),
  },
  {
    id: 'luckyade', name: 'Lucky-Ade bottle', cls: 'bottle', weight: 1.2, mat: 'brand_luckyade',
    variants: [['#cfcfcf', '#ffffff']],
    build: ([a, b]) => lay(merge([
      part(new THREE.CylinderGeometry(0.034, 0.038, 0.15, 12), a, b, 'native'),
      part(new THREE.CylinderGeometry(0.015, 0.034, 0.045, 12).translate(0, 0.097, 0), a, b, 'native'),
      part(new THREE.CylinderGeometry(0.017, 0.017, 0.022, 8).translate(0, 0.13, 0), '#1b3f8f', '#2f5fc0', 'native'),
    ])),
  },
  {
    id: 'costly-cup', name: 'Costly Coffee cup', cls: 'large', weight: 1.2, mat: 'brand_costly',
    variants: [['#cfcfcf', '#ffffff']],
    build: ([a, b]) => lay(part(new THREE.CylinderGeometry(0.045, 0.032, 0.11, 12), a, b, 'native')),
  },
  {
    id: 'starbrew-cup', name: 'Starbrew cup', cls: 'large', weight: 1.2, mat: 'brand_starbrew',
    variants: [['#cfcfcf', '#ffffff']],
    build: ([a, b]) => lay(part(new THREE.CylinderGeometry(0.045, 0.032, 0.11, 12), a, b, 'native')),
  },
  {
    id: 'mcdougalls-cup', name: "McDougall's drinks cup", cls: 'large', weight: 1.2, mat: 'brand_mcdougalls',
    variants: [['#cfcfcf', '#ffffff']],
    build: ([a, b], s) => lay(jitter(part(new THREE.CylinderGeometry(0.048, 0.035, 0.14, 12), a, b, 'native'), 0.005, s)),
  },
  {
    id: 'dairymoo', name: "Kadbury's Dairy Moo wrapper", cls: 'paper', weight: 1.6, mat: 'brand_dairymoo',
    variants: [['#cfcfcf', '#ffffff']],
    build: ([a, b], s) => jitter(part(new THREE.BoxGeometry(0.15, 0.006, 0.056, 3, 1, 1), a, b, 'native'), 0.006, s),
  },
  {
    id: 'marz', name: 'Marz Bar wrapper', cls: 'paper', weight: 1.4, mat: 'brand_marz',
    variants: [['#cfcfcf', '#ffffff']],
    build: ([a, b], s) => jitter(part(new THREE.BoxGeometry(0.12, 0.006, 0.045, 3, 1, 1), a, b, 'native'), 0.005, s),
  },
  // ---- modern habits
  {
    id: 'spraycan', name: 'Spray paint can', cls: 'can', weight: 1.2, mat: 'metal',
    variants: [['#141414', '#3a3a3a'], ['#9a1010', '#d23a2f'], ['#8a8d90', '#d8dadc'], ['#1f4f9e', '#4a7fd0']],
    build: ([a, b], s) => lay(jitter(merge([
      part(new THREE.CylinderGeometry(0.033, 0.033, 0.17, 10), a, b),
      part(new THREE.CylinderGeometry(0.018, 0.033, 0.022, 10).translate(0, 0.096, 0), '#9a9d9f', '#d8dadc'),
      part(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 8).translate(0, 0.112, 0), '#e8e8e4', '#ffffff'),
    ]), 0.003, s)),
  },
  {
    id: 'vape', name: 'Disposable vape', cls: 'object', weight: 2.2, mat: 'glossy',
    variants: [['#a01f7a', '#f06ac8'], ['#1f5fa0', '#5ac8f0'], ['#2f9a4a', '#8af07a'], ['#1b1b1b', '#5a5a64'], ['#c86a1f', '#f8c24a']],
    build: ([a, b]) => merge([
      part(new THREE.BoxGeometry(0.09, 0.013, 0.026), a, b),
      part(new THREE.BoxGeometry(0.018, 0.009, 0.018).translate(0.053, 0, 0), '#1b1b1b', '#3a3a3a'),
    ]),
  },
  {
    id: 'vapepod', name: 'Vape pod', cls: 'object', weight: 1.2, mat: 'glossy',
    variants: [['#5a3a8f', '#a07ae0'], ['#1b1b1b', '#4a4a50'], ['#8a6a1f', '#e0c06a']],
    build: ([a, b]) => merge([
      part(new THREE.BoxGeometry(0.03, 0.01, 0.018), a, b),
      part(new THREE.BoxGeometry(0.012, 0.008, 0.014).translate(0.02, 0, 0), '#1b1b1b', '#333333'),
    ]),
  },
  {
    id: 'nicpouch', name: 'Nicotine pouch', cls: 'tiny', weight: 3, mat: 'cloth',
    variants: [['#d8d4c8', '#f6f4ee']],
    build: ([a, b], s) => jitter(part(new THREE.BoxGeometry(0.03, 0.005, 0.018), a, b), 0.002, s),
  },
  {
    id: 'nictin', name: 'Nicotine pouch tin', cls: 'bit', weight: 1.4, mat: 'plastic',
    variants: [['#1f4f9e', '#4a7fd0'], ['#d8d8d4', '#ffffff'], ['#1b1b1b', '#3a3a3a'], ['#2f9a7a', '#6ad8b8']],
    build: ([a, b]) => merge([
      part(new THREE.CylinderGeometry(0.034, 0.034, 0.012, 14), '#c9c9c4', '#e8e8e4'),
      part(new THREE.CylinderGeometry(0.035, 0.035, 0.008, 14).translate(0, 0.01, 0), a, b),
    ]),
  },
  // ---- bulky
  {
    id: 'cone', name: 'Traffic cone', cls: 'bulky', weight: 0.3, mat: 'plastic',
    variants: [['#c2410c', '#f97316']],
    build: ([a, b]) => lay(merge([
      part(new THREE.ConeGeometry(0.15, 0.48, 8).translate(0, 0.24, 0), a, b),
      part(new THREE.CylinderGeometry(0.105, 0.115, 0.06, 8).translate(0, 0.17, 0), '#d8d8d8', '#ffffff'),
      part(new THREE.BoxGeometry(0.34, 0.04, 0.34), '#1f1f1f', '#3a3a3a'),
    ])),
  },
  // ---- takeaway and household litter
  {
    id: 'takeaway', name: 'Takeaway food container', cls: 'large', weight: 1.6, mat: 'plastic',
    variants: [['#141414', '#2a2a2a'], ['#b8b4a8', '#e8e4d8']],
    build: ([a, b], s) => jitter(merge([
      part(new THREE.BoxGeometry(0.18, 0.04, 0.13), a, b),
      part(new THREE.BoxGeometry(0.185, 0.012, 0.135).rotateZ(0.5).translate(-0.02, 0.05, 0), '#c9d2d6', '#eef4f6'), // lid flipped open
    ]), 0.006, s),
  },
  {
    id: 'cutlery', name: 'Plastic fork', cls: 'bit', weight: 1.5, mat: 'plastic',
    variants: [['#d8d8d4', '#ffffff'], ['#141414', '#2a2a2a']],
    build: ([a, b]) => merge([
      part(new THREE.BoxGeometry(0.11, 0.004, 0.012).translate(-0.03, 0, 0), a, b),
      part(new THREE.BoxGeometry(0.03, 0.004, 0.022).translate(0.035, 0, 0), a, b),
      ...[-0.008, -0.003, 0.003, 0.008].map((z) => part(new THREE.BoxGeometry(0.03, 0.004, 0.003).translate(0.064, 0, z), a, b)),
    ]),
  },
  {
    id: 'carrierbag', name: 'Plastic carrier bag', cls: 'paper', weight: 2, mat: 'plastic',
    variants: [['#c9c6bd', '#f2f0ea'], ['#c8601a', '#f0904a'], ['#2a5a9a', '#5a8ad0']],
    build: ([a, b], s) => jitter(merge([
      part(new THREE.BoxGeometry(0.28, 0.01, 0.24, 4, 1, 4), a, b),
      part(new THREE.TorusGeometry(0.035, 0.006, 3, 8, Math.PI).rotateX(-Math.PI / 2).translate(0.15, 0.005, 0.05), a, b),
      part(new THREE.TorusGeometry(0.035, 0.006, 3, 8, Math.PI).rotateX(-Math.PI / 2).translate(0.15, 0.005, -0.05), a, b),
    ]), 0.03, s),
  },
  {
    id: 'binliner', name: 'Bin liner', cls: 'paper', weight: 1.2, mat: 'glossy',
    variants: [['#0c0c0c', '#262626'], ['#1a2a1a', '#2f4a2f']],
    build: ([a, b], s) => jitter(part(new THREE.BoxGeometry(0.4, 0.015, 0.3, 5, 1, 4), a, b), 0.04, s),
  },
  {
    id: 'beerbottle', name: 'Glass beer bottle', cls: 'bottle', weight: 1.5, mat: 'glass',
    variants: [['#3a1e0a', '#6a3a14'], ['#1e4a24', '#3f7a3c'], ['#9aa89a', '#d8e4d8']],
    build: ([a, b]) => lay(merge([
      part(new THREE.CylinderGeometry(0.031, 0.031, 0.14, 8), a, b),
      part(new THREE.CylinderGeometry(0.013, 0.031, 0.04, 8).translate(0, 0.09, 0), a, b),
      part(new THREE.CylinderGeometry(0.013, 0.013, 0.06, 8).translate(0, 0.14, 0), a, b),
    ])),
  },
  {
    id: 'winebottle', name: 'Wine bottle', cls: 'bottle', weight: 0.8, mat: 'glass',
    variants: [['#10260f', '#24481f'], ['#3a3a12', '#5a5a20']],
    build: ([a, b]) => lay(merge([
      part(new THREE.CylinderGeometry(0.038, 0.038, 0.2, 9), a, b),
      part(new THREE.CylinderGeometry(0.014, 0.038, 0.05, 9).translate(0, 0.125, 0), a, b),
      part(new THREE.CylinderGeometry(0.014, 0.014, 0.08, 8).translate(0, 0.19, 0), a, b),
    ])),
  },
  {
    id: 'condom', name: 'Used condom', cls: 'tiny', weight: 0.7, mat: 'glossy',
    variants: [['#c9bfa0', '#e8e0c8']],
    build: ([a, b], s) => jitter(merge([
      part(new THREE.TorusGeometry(0.014, 0.003, 3, 10).rotateX(Math.PI / 2), a, b),
      part(new THREE.BoxGeometry(0.06, 0.003, 0.02).translate(0.035, 0, 0), a, b),
    ]), 0.002, s),
  },
  {
    id: 'condomwrapper', name: 'Condom wrapper', cls: 'tiny', weight: 0.8, mat: 'metal',
    variants: [['#8a1c3a', '#d84a6a'], ['#1f3f8f', '#4f7fd0'], ['#8c8f93', '#e2e5e8']],
    build: ([a, b], s) => jitter(part(new THREE.BoxGeometry(0.05, 0.003, 0.05, 2, 1, 2), a, b), 0.003, s),
  },
  {
    id: 'blister', name: 'Blister pack', cls: 'paper', weight: 1, mat: 'metal',
    variants: [['#9a9ea2', '#e2e5e8']],
    build: ([a, b]) => merge([
      part(new THREE.BoxGeometry(0.09, 0.003, 0.05), a, b),
      ...[0, 1, 2, 3, 4].flatMap((i) => [-0.012, 0.012].map((z) => part(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 6).translate(-0.032 + i * 0.016, 0.004, z), '#c9d2d6', '#f2f6f8'))),
    ]),
  },
  {
    id: 'syringe', name: 'Syringe', cls: 'object', weight: 0.35, mat: 'plastic',
    note: 'sharps: lifted with care in your gloves and taken to the bin, never left for someone else to tread on',
    variants: [['#c9d2d6', '#f2f6f8']],
    build: ([a, b]) => lay(merge([
      part(new THREE.CylinderGeometry(0.007, 0.007, 0.07, 6), a, b),
      part(new THREE.CylinderGeometry(0.003, 0.003, 0.03, 4).translate(0, -0.05, 0), '#7a7a7a', '#cfcfcf'),
      part(new THREE.BoxGeometry(0.022, 0.004, 0.004).translate(0, -0.035, 0), a, b),
      part(new THREE.CylinderGeometry(0.0007, 0.0007, 0.025, 3).translate(0, 0.048, 0), '#8a8d90', '#e0e0e0'),
    ])),
  },
  {
    id: 'balloon', name: 'Deflated balloon', cls: 'paper', weight: 1, mat: 'glossy',
    note: 'what goes up comes down, very often in the river',
    variants: [['#8a1414', '#d82a2a'], ['#1f3f8f', '#3f6fd0'], ['#8c8f93', '#e8eaec'], ['#b8901a', '#f2c840']],
    build: ([a, b], s) => jitter(merge([
      part(new THREE.IcosahedronGeometry(0.04, 1).scale(1.4, 0.2, 1), a, b),
      part(new THREE.BoxGeometry(0.25, 0.002, 0.004).translate(0.15, 0, 0.01).rotateY(0.3), '#d8d8d4', '#ffffff'),
    ]), 0.006, s),
  },
  {
    id: 'sock', name: 'Sock', cls: 'paper', weight: 1, mat: 'cloth',
    variants: [['#141414', '#2a2a2a'], ['#8a8a86', '#c9c9c4'], ['#3a4a7a', '#5a6aa0']],
    build: ([a, b], s) => jitter(merge([
      part(new THREE.BoxGeometry(0.16, 0.018, 0.06), a, b),
      part(new THREE.BoxGeometry(0.07, 0.018, 0.06).translate(0.1, 0, 0.03).rotateY(0.9), a, b),
    ]), 0.006, s),
  },
  {
    id: 'tshirt', name: 'Sodden T-shirt', cls: 'large', weight: 0.6, mat: 'cloth',
    variants: [['#1f1f1f', '#3a3a3a'], ['#8a1c1c', '#c83a3a'], ['#b8b4a8', '#e8e4d8'], ['#1f4a6a', '#3a7aa0']],
    build: ([a, b], s) => jitter(merge([
      part(new THREE.BoxGeometry(0.4, 0.02, 0.3, 4, 1, 3), a, b),
      part(new THREE.BoxGeometry(0.14, 0.02, 0.12).translate(0.12, 0, 0.2).rotateY(-0.2), a, b),
      part(new THREE.BoxGeometry(0.14, 0.02, 0.12).translate(0.12, 0, -0.2).rotateY(0.2), a, b),
    ]), 0.03, s),
  },
  {
    id: 'jeans', name: 'Pair of jeans', cls: 'large', weight: 0.3, mat: 'cloth',
    variants: [['#1f2f4a', '#3a5a8a'], ['#141414', '#2a2a2a']],
    build: ([a, b], s) => jitter(merge([
      part(new THREE.BoxGeometry(0.2, 0.025, 0.3), a, b),
      part(new THREE.BoxGeometry(0.5, 0.025, 0.13).translate(0.33, 0, 0.08), a, b),
      part(new THREE.BoxGeometry(0.5, 0.025, 0.13).translate(0.3, 0, -0.08).rotateY(0.15), a, b),
    ]), 0.025, s),
  },
  {
    id: 'dogbag', name: 'Dog waste bag', cls: 'object', weight: 1, mat: 'glossy',
    note: 'carefully filled, carefully knotted, then thrown in the river',
    variants: [['#141414', '#2a2a2a'], ['#1f5a2a', '#3a8a4a']],
    build: ([a, b], s) => jitter(merge([
      part(new THREE.IcosahedronGeometry(0.04, 0).scale(1.2, 0.8, 1), a, b),
      part(new THREE.ConeGeometry(0.015, 0.04, 5).rotateZ(-Math.PI / 2).translate(0.065, 0, 0), a, b),
    ]), 0.006, s),
  },
  {
    id: 'hubcap', name: 'Hubcap', cls: 'large', weight: 0.35, mat: 'metal',
    variants: [['#7a7d80', '#d8dadc']],
    build: ([a, b], s) => jitter(merge([
      part(new THREE.CylinderGeometry(0.19, 0.19, 0.02, 14), a, b),
      part(new THREE.CylinderGeometry(0.05, 0.07, 0.03, 10).translate(0, 0.02, 0), a, b),
      ...[0, 1, 2, 3, 4].map((i) => part(new THREE.BoxGeometry(0.12, 0.012, 0.025).translate(0.1, 0.014, 0).rotateY((i / 5) * Math.PI * 2), '#4a4d50', '#8a8d90')),
    ]), 0.006, s),
  },
  // ---- fishing and marine
  {
    id: 'fishingline', name: 'Tangled fishing line', cls: 'bit', weight: 1, mat: 'plastic',
    note: 'birds get their legs caught in this, so it’s good to have it out',
    variants: [['#7fa9a0', '#c9e8e0'], ['#c9c9c4', '#f2f2ee']],
    build: ([a, b]) => part(new THREE.TorusKnotGeometry(0.04, 0.0015, 48, 3, 3, 5).scale(1, 0.3, 1), a, b),
  },
  {
    id: 'float', name: 'Fishing float', cls: 'object', weight: 0.7, mat: 'glossy',
    variants: [['#c8201e', '#f04a3a'], ['#d89a1a', '#f8c83a']],
    build: ([a, b]) => lay(merge([
      part(new THREE.ConeGeometry(0.012, 0.04, 7).translate(0, 0.02, 0), a, b),
      part(new THREE.ConeGeometry(0.012, 0.05, 7).rotateX(Math.PI).translate(0, -0.025, 0), '#d8d8d4', '#ffffff'),
      part(new THREE.CylinderGeometry(0.0015, 0.0015, 0.03, 3).translate(0, 0.055, 0), a, b),
    ])),
  },
  {
    id: 'rope', name: 'Synthetic rope', cls: 'object', weight: 1, mat: 'plastic',
    variants: [['#1f3f8f', '#3f6fd0'], ['#c8601a', '#f0904a'], ['#c8b81a', '#f0e04a']],
    build: ([a, b], s) => {
      const pts = [];
      const r = mulberry32(s * 7 + 3);
      for (let i = 0; i < 7; i++) pts.push(new THREE.Vector3(i * 0.06, 0, (r() - 0.5) * 0.08));
      return part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.009, 4), a, b);
    },
  },
  {
    id: 'cabletie', name: 'Cable tie', cls: 'bit', weight: 1.4, mat: 'plastic',
    variants: [['#141414', '#2a2a2a'], ['#d8d8d4', '#ffffff']],
    build: ([a, b]) => merge([
      part(new THREE.TorusGeometry(0.025, 0.0025, 3, 12).rotateX(Math.PI / 2), a, b),
      part(new THREE.BoxGeometry(0.06, 0.003, 0.005).translate(0.055, 0, 0.02), a, b),
    ]),
  },
  {
    id: 'strapping', name: 'Packaging strapping band', cls: 'bit', weight: 0.9, mat: 'plastic',
    variants: [['#1f5a2a', '#3a8a4a'], ['#141414', '#2a2a2a'], ['#c8601a', '#f0904a']],
    build: ([a, b]) => part(new THREE.TorusGeometry(0.08, 0.006, 2, 18, Math.PI * 1.6).scale(1.4, 1, 1).rotateX(Math.PI / 2).scale(1, 0.15, 1), a, b),
  },
  // ---- building site leftovers
  {
    id: 'pipelag', name: 'Foam pipe insulation', cls: 'large', weight: 0.5, mat: 'soft',
    variants: [['#5a5e60', '#8a8e90']],
    build: ([a, b], s) => lay(jitter(part(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 8, 2, true, 0.3, Math.PI * 1.85), a, b), 0.006, s)),
  },
  {
    id: 'bubblewrap', name: 'Bubble wrap', cls: 'paper', weight: 0.8, mat: 'glass',
    variants: [['#c9d8dc', '#f2fafc']],
    build: ([a, b], s) => {
      const parts = [part(new THREE.BoxGeometry(0.18, 0.003, 0.13, 3, 1, 2), a, b)];
      for (let x = -0.075; x < 0.08; x += 0.025) for (let z = -0.05; z < 0.055; z += 0.025) parts.push(part(new THREE.IcosahedronGeometry(0.007, 0).scale(1, 0.6, 1).translate(x, 0.003, z), a, b));
      return jitter(merge(parts), 0.006, s);
    },
  },
  {
    id: 'sealant', name: 'Silicone sealant tube', cls: 'object', weight: 0.6, mat: 'plastic',
    variants: [['#d8d8d4', '#ffffff']],
    build: ([a, b]) => lay(merge([
      part(new THREE.CylinderGeometry(0.024, 0.024, 0.2, 8), a, b),
      part(new THREE.CylinderGeometry(0.0245, 0.0245, 0.08, 8).translate(0, -0.02, 0), '#1f3f8f', '#3a6ac0'),
      part(new THREE.ConeGeometry(0.008, 0.07, 6).translate(0, 0.135, 0), a, b),
    ])),
  },
  {
    id: 'paintcan', name: 'Paint tin', cls: 'large', weight: 0.5, mat: 'metal',
    variants: [['#4a2e1a', '#9a7a5a'], ['#6a6e70', '#c9cdd0']],
    build: ([a, b], s) => jitter(merge([
      part(new THREE.CylinderGeometry(0.075, 0.075, 0.11, 10).translate(0, 0.055, 0), a, b),
      part(new THREE.CylinderGeometry(0.076, 0.076, 0.004, 10).translate(0, 0.11, 0), '#d8d8d4', '#e8e4d8'),
      part(new THREE.TorusGeometry(0.075, 0.003, 3, 10, Math.PI).translate(0, 0.11, 0), '#5a5e60', '#8a8e90'),
    ]), 0.006, s),
  },
  {
    id: 'scaffclip', name: 'Scaffolding clip', cls: 'object', weight: 0.5, mat: 'metal',
    variants: [['#3a2416', '#7a5a3a'], ['#6a6e70', '#a9adb0']],
    build: ([a, b], s) => jitter(merge([
      part(new THREE.TorusGeometry(0.03, 0.008, 4, 8, Math.PI * 1.4), a, b),
      part(new THREE.TorusGeometry(0.03, 0.008, 4, 8, Math.PI * 1.4).rotateY(Math.PI / 2).translate(0, -0.035, 0), a, b),
      part(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6).rotateZ(Math.PI / 2).translate(0.03, 0.01, 0), a, b),
    ]), 0.003, s),
  },
  {
    id: 'copperwire', name: 'Copper wire', cls: 'bit', weight: 0.6, mat: 'metal',
    variants: [['#7a3a1a', '#d8804a'], ['#2a6a5a', '#5aa08a']],
    build: ([a, b], s) => {
      const pts = [];
      const r = mulberry32(s * 13 + 1);
      for (let i = 0; i < 8; i++) pts.push(new THREE.Vector3(i * 0.025, (r() - 0.5) * 0.01, (r() - 0.5) * 0.05));
      return part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.0025, 3), a, b);
    },
  },
  {
    id: 'copperpipe', name: 'Copper pipe offcut', cls: 'object', weight: 0.5, mat: 'metal',
    variants: [['#7a3a1a', '#d8804a'], ['#2a6a5a', '#5aa08a']],
    build: ([a, b]) => lay(part(new THREE.CylinderGeometry(0.008, 0.008, 0.15, 8, 1, true), a, b)),
  },
  // ---- odds and ends
  {
    id: 'umbrella', name: 'Broken umbrella', cls: 'large', weight: 0.4, mat: 'cloth',
    variants: [['#0c0c0c', '#262626'], ['#1f3f8f', '#3f6fd0'], ['#8a1c3a', '#c83a6a']],
    build: ([a, b], s) => jitter(merge([
      part(new THREE.ConeGeometry(0.4, 0.15, 8, 1, true).rotateZ(1.3).translate(0.05, 0.12, 0), a, b),
      part(new THREE.CylinderGeometry(0.006, 0.006, 0.75, 4).rotateZ(Math.PI / 2).translate(-0.25, 0.02, 0), '#3a3a3a', '#6a6a6a'),
      part(new THREE.TorusGeometry(0.04, 0.007, 3, 8, Math.PI).translate(-0.62, 0.02, 0.04).rotateX(Math.PI / 2), '#1f1f1f', '#3a3a3a'),
    ]), 0.03, s),
  },
  {
    id: 'plantpot', name: 'Plastic plant pot', cls: 'object', weight: 0.8, mat: 'plastic',
    variants: [['#141414', '#2a2a2a'], ['#8a3a1a', '#c86a3a']],
    build: ([a, b], s) => lay(jitter(part(new THREE.CylinderGeometry(0.05, 0.036, 0.08, 9, 1, true), a, b), 0.004, s)),
  },
  {
    id: 'pen', name: 'Ballpoint pen', cls: 'bit', weight: 1.2, mat: 'plastic',
    variants: [['#1f3f8f', '#3f6fd0'], ['#141414', '#3a3a3a'], ['#8a1414', '#d82a2a']],
    build: ([a, b]) => lay(merge([
      part(new THREE.CylinderGeometry(0.004, 0.004, 0.13, 6), '#c9d2d6', '#f2f6f8'),
      part(new THREE.CylinderGeometry(0.0045, 0.0045, 0.03, 6).translate(0, 0.07, 0), a, b),
    ])),
  },
  {
    id: 'markercap', name: 'Marker pen cap', cls: 'bit', weight: 0.9, mat: 'plastic',
    variants: [['#141414', '#3a3a3a'], ['#1f6a3a', '#3fa05a'], ['#c8b81a', '#f0e04a']],
    build: ([a, b]) => lay(merge([
      part(new THREE.CylinderGeometry(0.009, 0.009, 0.045, 7), a, b),
      part(new THREE.BoxGeometry(0.003, 0.03, 0.006).translate(0.01, 0.005, 0), a, b),
    ])),
  },
  {
    id: 'comb', name: 'Plastic comb', cls: 'bit', weight: 0.7, mat: 'plastic',
    variants: [['#141414', '#2a2a2a'], ['#8a6a3a', '#c89a5a']],
    build: ([a, b]) => merge([
      part(new THREE.BoxGeometry(0.13, 0.004, 0.012), a, b),
      ...Array.from({ length: 13 }, (_, i) => part(new THREE.BoxGeometry(0.003, 0.003, 0.02).translate(-0.06 + i * 0.01, 0, 0.016), a, b)),
    ]),
  },
  {
    id: 'toothbrush', name: 'Toothbrush', cls: 'bit', weight: 0.9, mat: 'plastic',
    variants: [['#1f6aa0', '#5aa8d8'], ['#c83a6a', '#f08aa8'], ['#3a8a4a', '#6aba7a']],
    build: ([a, b]) => merge([
      part(new THREE.BoxGeometry(0.17, 0.008, 0.012), a, b),
      part(new THREE.BoxGeometry(0.025, 0.012, 0.011).translate(0.07, 0.009, 0), '#d8d8d4', '#ffffff'),
    ]),
  },
  {
    id: 'dummy', name: 'Dummy', cls: 'bit', weight: 0.5, mat: 'plastic',
    note: 'some very small person, somewhere, is very upset about this',
    variants: [['#5aa8d8', '#a8d8f0'], ['#f08aa8', '#f8c8d8']],
    build: ([a, b]) => merge([
      part(new THREE.CylinderGeometry(0.022, 0.022, 0.004, 10).rotateX(Math.PI / 2), a, b),
      part(new THREE.CapsuleGeometry(0.007, 0.014, 2, 6).rotateX(Math.PI / 2).translate(0, 0, 0.014), '#d8b46a', '#f0d8a0'),
      part(new THREE.TorusGeometry(0.012, 0.003, 3, 8).translate(0, 0, -0.01), a, b),
    ]),
  },
  {
    id: 'toysoldier', name: 'Toy soldier', cls: 'bit', weight: 0.4, mat: 'plastic',
    variants: [['#3a5a2a', '#5a8a3a'], ['#8a6a3a', '#b89a5a']],
    build: ([a, b]) => lay(merge([
      part(new THREE.BoxGeometry(0.014, 0.025, 0.009).translate(0, 0.012, 0), a, b),
      part(new THREE.BoxGeometry(0.016, 0.022, 0.01).translate(0, 0.036, 0), a, b),
      part(new THREE.SphereGeometry(0.0065, 6, 4).translate(0, 0.053, 0), a, b),
      part(new THREE.BoxGeometry(0.003, 0.035, 0.003).translate(0.012, 0.04, 0), a, b), // rifle
      part(new THREE.BoxGeometry(0.03, 0.003, 0.02), a, b), // base
    ])),
  },
  {
    id: 'facemask', name: 'Disposable face mask', cls: 'paper', weight: 1.4, mat: 'cloth',
    note: 'made of plastic fibres, so it won’t rot away',
    variants: [['#5a8ab8', '#a8cce8'], ['#d8d8d4', '#ffffff'], ['#2a2a2e', '#4a4a50']],
    build: ([a, b], s) => jitter(merge([
      part(new THREE.BoxGeometry(0.16, 0.006, 0.09, 3, 1, 3), a, b),                                   // pleated panel
      ...[-1, 1].map((sx) => part(new THREE.TorusGeometry(0.03, 0.002, 3, 10).rotateX(Math.PI / 2).scale(1, 1, 0.6).translate(sx * 0.105, 0.002, 0), '#e8e8e4', '#ffffff')), // ear loops
      part(new THREE.BoxGeometry(0.15, 0.007, 0.006).translate(0, 0.002, -0.042), '#c9cccf', '#f2f2f2'), // nose wire
    ]), 0.006, s),
  },
  {
    id: 'glove', name: 'Disposable glove', cls: 'paper', weight: 1.1, mat: 'glossy',
    variants: [['#3a6ab8', '#7aa8e8'], ['#d8d0b8', '#f2ead8'], ['#1a1a1e', '#3a3a40']], // nitrile blue, latex, black
    build: ([a, b], s) => jitter(merge([
      part(new THREE.BoxGeometry(0.09, 0.012, 0.085), a, b),                                            // the palm
      part(new THREE.BoxGeometry(0.06, 0.01, 0.08).translate(0, 0, -0.08), a, b),                       // the cuff
      ...[-0.033, -0.011, 0.011, 0.033].map((x, i) => part(new THREE.BoxGeometry(0.018, 0.01, 0.07 - (i === 0 || i === 3 ? 0.012 : 0)).translate(x, 0, 0.075), a, b)), // fingers
      part(new THREE.BoxGeometry(0.018, 0.01, 0.05).rotateY(0.7).translate(0.06, 0, 0.02), a, b),       // thumb
    ]), 0.004, s),
  },
  {
    id: 'toy', name: 'Small plastic toy', cls: 'object', weight: 0.6, mat: 'plastic',
    variants: [['#3a8a3a', '#7ac05a'], ['#c8601a', '#f0a04a'], ['#6a3a9a', '#a07ad0']],
    build: ([a, b]) => merge([
      part(new THREE.BoxGeometry(0.05, 0.022, 0.02).translate(0, 0.02, 0), a, b),            // a little dinosaur
      part(new THREE.BoxGeometry(0.025, 0.02, 0.016).translate(0.034, 0.038, 0), a, b),
      part(new THREE.ConeGeometry(0.008, 0.04, 4).rotateZ(Math.PI / 2 + 0.3).translate(-0.04, 0.025, 0), a, b),
      ...[[-0.015, -0.007], [-0.015, 0.007], [0.015, -0.007], [0.015, 0.007]].map(([x, z]) => part(new THREE.BoxGeometry(0.008, 0.012, 0.007).translate(x, 0.005, z), a, b)),
    ]),
  },
];
export const TRASH_TYPES = TRASH_DEFS.map((t) => ({ ...t, volume: TRASH_CLASSES[t.cls].volume, classLabel: TRASH_CLASSES[t.cls].label }));

// ------------------------------------------------------------------ FINDS
// Eras, from most to least common on the foreshore.
export const TIERS = {
  modern: { label: '20th century & undated', color: '#9ab0c4' },
  everyday: { label: 'Victorian & later', color: '#9fb4a0' },
  georgian: { label: 'Georgian', color: '#d8b45a' },
  elizabethan: { label: 'Elizabethan', color: '#c4703a' },
  medieval: { label: 'Medieval', color: '#8f6fb0' },
  roman: { label: 'Roman', color: '#b5462b' },
};

export const FINDS = [
  // Everyday
  { id: 'pipe-stem', tier: 'everyday', name: 'Clay pipe stem', era: 'c. 1600–1900',
    text: 'Clay tobacco pipes were cheap and fragile, smoked and thrown away by the thousand. Broken stems are the most common find on the Thames foreshore.',
    mat: 'soft', build: () => lay(part(new THREE.CylinderGeometry(0.007, 0.007, 0.12, 6), '#d9d2c2', '#f1ece0')) },
  { id: 'willow-sherd', tier: 'everyday', name: 'Blue-and-white sherd', era: 'Victorian',
    text: 'A piece of transfer-printed earthenware. Patterns like Willow were printed onto plates in their millions in the 1800s.',
    mat: 'blueware', build: () => jitter(part(new THREE.BoxGeometry(0.07, 0.008, 0.055), '#ffffff', '#ffffff'), 0.006, 3) },
  { id: 'stoneware', tier: 'everyday', name: 'Stoneware bottle fragment', era: 'Victorian',
    text: 'Salt-glazed stoneware bottles held ginger beer, ink and blacking. The two-tone glaze, cream over tan, is typical.',
    mat: 'pottery', build: () => merge(shard(0.05, 0.08, 1.2).map((g) => part(g, '#9a6f3f', '#e2d2ad'))) },
  { id: 'codd-marble', tier: 'everyday', name: 'Codd bottle marble', era: 'c. 1875–1930',
    text: 'Fizzy-drink bottles were sealed by a glass marble pressed against the neck by the gas inside. Children smashed the bottles to get them out.',
    mat: 'glass', build: () => part(new THREE.IcosahedronGeometry(0.013, 1), '#5f9f95', '#bfe6dc') },
  { id: 'button', tier: 'georgian', name: 'Copper-alloy button', era: 'Georgian–Victorian',
    text: 'A plain metal button with a loop shank on the back, lost from a coat or waistcoat.',
    mat: 'metal', build: () => part(new THREE.CylinderGeometry(0.011, 0.011, 0.003, 10), '#4f6b4a', '#9c8a4f') },
  { id: 'butchered-bone', tier: 'everyday', name: 'Butchered bone', era: 'Various',
    text: 'Animal bone with knife and cleaver marks: the leftovers of meals, markets and butchers along the river.',
    mat: 'soft', build: () => jitter(lay(part(new THREE.CylinderGeometry(0.014, 0.018, 0.13, 6), '#b9aa86', '#e3d8bd')), 0.004, 5) },

  { id: 'toothbrush', tier: 'everyday', name: 'Bone toothbrush handle', era: 'Victorian',
    text: 'Toothbrushes were carved from cattle bone, with bristles of pig hair wired into the drilled head. The bristles rot away; the bone handle survives.',
    mat: 'soft', build: () => merge([
      part(new THREE.BoxGeometry(0.11, 0.006, 0.011), '#c9bc9a', '#ece3cc'),
      part(new THREE.BoxGeometry(0.035, 0.008, 0.013).translate(0.07, 0, 0), '#c9bc9a', '#ece3cc'),
    ]) },

  // 20th century and undated: the commonest things on the foreshore
  { id: 'sea-glass', tier: 'modern', w: 1.6, name: 'Sea glass', era: 'Undated',
    text: 'Broken bottle glass tumbled smooth and frosted by the tides. Green and brown are common, cobalt blue much rarer.',
    mat: 'seaglass', build: () => jitter(part(new THREE.IcosahedronGeometry(0.02, 0).scale(1.4, 0.55, 1), '#6f9a7f', '#b8dcc4'), 0.004, 31) },
  { id: 'whelk', tier: 'modern', w: 1.2, name: 'Whelk shell', era: 'Undated',
    text: 'Londoners ate whelks by the bowlful from riverside stalls, and the shells ended up in the river. The ridged spiral is a common whelk.',
    mat: 'grain', build: () => jitter(merge([
      part(new THREE.ConeGeometry(0.018, 0.05, 7, 3).rotateZ(Math.PI / 2.4), '#6f685e', '#a39a8a'),
      part(new THREE.IcosahedronGeometry(0.016, 0).scale(1.2, 1, 1).translate(-0.016, -0.004, 0), '#6f685e', '#a39a8a'),
    ]), 0.002, 33) },
  { id: 'botanic', tier: 'modern', name: 'Botanic Garden sherd', era: '1972 onwards',
    text: "A piece of Portmeirion's Botanic Garden tableware: flowers, leaves and the odd butterfly. First made in 1972 and still on dressers all over Britain.",
    mat: 'botanic', build: () => jitter(part(new THREE.BoxGeometry(0.08, 0.007, 0.06), '#ffffff', '#ffffff', 0.13), 0.005, 35) },
  { id: 'banded', tier: 'modern', name: 'Banded kitchenware sherd', era: '1920s onwards',
    text: "Blue-and-white banded kitchenware, like T. G. Green's Cornishware, was a fixture of 20th-century kitchens.",
    mat: 'banded', build: () => merge(shard(0.05, 0.05, 1.1).map((g) => part(g, '#ffffff', '#ffffff', 0.05))) },

  // more Victorian and later finds
  { id: 'flow-blue', tier: 'everyday', name: 'Flow blue sherd', era: 'c. 1840–1910',
    text: 'The cobalt print was deliberately blurred in the kiln, giving a soft, inky look that was hugely fashionable in Victorian homes.',
    mat: 'flowblue', build: () => jitter(part(new THREE.BoxGeometry(0.07, 0.008, 0.05), '#ffffff', '#ffffff', 0.12), 0.006, 37) },
  { id: 'floral-print', tier: 'everyday', name: 'Printed floral sherd', era: 'c. 1840–1900',
    text: 'Blue transfer-printed flowers. After Willow, patterns like Asiatic Pheasants were the most popular printed wares of the Victorian age.',
    mat: 'floral', build: () => merge(shard(0.06, 0.05, 0.9).map((g) => part(g, '#ffffff', '#ffffff', 0.12))) },
  { id: 'border-print', tier: 'everyday', name: 'Printed border sherd', era: 'Victorian',
    text: 'A plate rim with a single-colour printed border: cheaper Staffordshire transfer ware made by the million.',
    mat: 'border', build: () => jitter(part(new THREE.BoxGeometry(0.08, 0.008, 0.05), '#ffffff', '#ffffff', 0.12), 0.006, 39) },
  { id: 'ironstone', tier: 'everyday', name: 'White ironstone sherd', era: 'Victorian',
    text: 'Plain white ironstone with a moulded rim. Tough, cheap tableware made in huge quantities, often crazed and stained by the river.',
    mat: 'glaze', build: () => merge(shard(0.06, 0.04, 1.0, 0.008).map((g) => part(g, '#d8d2c2', '#f4f1e8'))) },
  { id: 'keiller', tier: 'everyday', name: 'Keiller marmalade jar sherd', era: 'c. 1870–1920',
    text: 'James Keiller & Son of Dundee sold the first commercial marmalade. Their white stoneware jars, printed with prize medals, were on breakfast tables across the empire.',
    mat: 'keiller', build: () => merge(shard(0.045, 0.07, 1.4, 0.007).map((g) => part(g, '#ffffff', '#ffffff', 0.1))) },
  { id: 'jar-lid', tier: 'everyday', name: 'Stoneware jar lid', era: 'Late 1800s',
    text: 'The lid of a cream stoneware pot, the kind that held potted meat, cream or ointment. The little knob is still on.',
    mat: 'glaze', build: () => merge([
      part(new THREE.CylinderGeometry(0.03, 0.033, 0.012, 12), '#c9bc98', '#eee4c8'),
      part(new THREE.CylinderGeometry(0.022, 0.03, 0.01, 12).translate(0, 0.011, 0), '#d8ccaa', '#f2ead4'),
      part(new THREE.CylinderGeometry(0.006, 0.008, 0.01, 8).translate(0, 0.02, 0), '#d8ccaa', '#f2ead4'),
    ]) },
  { id: 'london-stamp', tier: 'everyday', name: 'Stamped stoneware sherd', era: '1800s',
    text: 'Impressed with a London pottery’s name. Lambeth potteries such as Doulton stamped their stoneware bottles and jars.',
    mat: 'london', build: () => jitter(part(new THREE.BoxGeometry(0.07, 0.01, 0.05), '#ffffff', '#ffffff', 0.08), 0.005, 41) },
  { id: 'atlas', tier: 'everyday', name: 'Lettered stoneware sherd', era: 'Late 1800s',
    text: 'Brown salt-glazed stoneware with lettering around the shoulder, from a branded jar or bottle.',
    mat: 'atlas', build: () => merge(shard(0.04, 0.05, 1.3, 0.008).map((g) => part(g, '#ffffff', '#ffffff', 0.09))) },
  { id: 'majolica', tier: 'everyday', name: 'Majolica tile fragment', era: 'c. 1860–1910',
    text: 'Moulded leaves under a glossy green glaze: Victorian majolica, made for fireplaces, porches and pub walls.',
    mat: 'majolica', build: () => jitter(part(new THREE.BoxGeometry(0.06, 0.012, 0.055), '#ffffff', '#ffffff', 0.08), 0.004, 43) },
  { id: 'green-tile', tier: 'everyday', name: 'Glazed wall tile', era: 'c. 1880–1930',
    text: "A plain green glazed tile from a Victorian or Edwardian kitchen, butcher's shop or Underground station.",
    mat: 'glaze', build: () => jitter(part(new THREE.BoxGeometry(0.05, 0.01, 0.045), '#3f8a5a', '#6fbf8a'), 0.004, 45) },
  { id: 'cobalt-glass', tier: 'everyday', name: 'Cobalt blue glass', era: 'c. 1860–1930',
    text: 'Cobalt blue usually meant poison or medicine: bottles were coloured, and often ribbed, so you could tell them apart in the dark.',
    mat: 'glass', build: () => jitter(part(new THREE.IcosahedronGeometry(0.018, 0).scale(1.3, 0.5, 1), '#14246a', '#2f4fb8'), 0.004, 47) },
  { id: 'bottle-base', tier: 'everyday', name: 'Glass bottle base', era: 'Victorian',
    text: 'The thick, uneven base of a hand-finished bottle with a push-up in the middle, frosted by the river’s grit.',
    mat: 'seaglass', build: () => merge([
      part(new THREE.CylinderGeometry(0.03, 0.032, 0.02, 12), '#3f8a78', '#7fc4b0'),
      part(new THREE.CylinderGeometry(0.012, 0.024, 0.012, 10).translate(0, 0.012, 0), '#3f8a78', '#8fd0bc'),
    ]) },
  { id: 'bottle-neck', tier: 'everyday', name: 'Bottle neck', era: 'Victorian',
    text: 'A neck with an applied lip, finished by hand before machine-made bottles took over around 1910.',
    mat: 'seaglass', build: () => lay(merge([
      part(new THREE.CylinderGeometry(0.012, 0.016, 0.05, 10), '#8a8f5a', '#c4c88f'),
      part(new THREE.CylinderGeometry(0.016, 0.016, 0.01, 10).translate(0, 0.028, 0), '#8a8f5a', '#c4c88f'),
    ])) },
  { id: 'clay-marble', tier: 'everyday', name: 'Clay marble', era: 'c. 1850–1920',
    text: 'Unglazed clay marbles were cheap enough for every child. Thousands were lost, and the river gives them back.',
    mat: 'grain', build: () => part(new THREE.IcosahedronGeometry(0.009, 1), '#5a4a38', '#8a7458') },
  { id: 'pepper-pot', tier: 'everyday', name: 'Pepper pot top', era: 'Victorian',
    text: 'The pierced top of a treacle-glazed pepper or sugar shaker, broken off at the shoulder.',
    mat: 'pepper', build: () => merge([
      part(new THREE.CylinderGeometry(0.017, 0.02, 0.025, 10), '#ffffff', '#ffffff', 0.04),
      part(new THREE.CylinderGeometry(0.0, 0.017, 0.008, 10).translate(0, 0.016, 0), '#ffffff', '#ffffff', 0.04),
    ]) },
  { id: 'ink-bottle', tier: 'everyday', name: 'Ink bottle fragment', era: 'c. 1850–1920',
    text: 'The neck and shoulder of a squat stoneware ink bottle. Schools, offices and shipping clerks got through them by the crate.',
    mat: 'glaze', build: () => merge([
      part(new THREE.CylinderGeometry(0.022, 0.026, 0.035, 12), '#8a6a3a', '#c4a46a'),
      part(new THREE.TorusGeometry(0.01, 0.005, 5, 10).rotateX(Math.PI / 2).translate(0, 0.02, 0), '#8a6a3a', '#c4a46a'),
    ]) },

  // rare complete (or nearly complete) versions of everyday finds
  { id: 'whole-keiller', tier: 'everyday', complete: true, w: 0.07, name: 'Complete Keiller marmalade jar', era: 'c. 1870–1920',
    text: 'A whole Keiller jar, printed label and all, that somehow survived a century in the Thames without a crack.',
    mat: 'keiller', build: () => merge([
      part(new THREE.CylinderGeometry(0.038, 0.04, 0.1, 14, 1, true), '#ffffff', '#ffffff', 0.11),
      part(new THREE.CylinderGeometry(0.04, 0.04, 0.004, 14).translate(0, -0.05, 0), '#d8d2c4', '#f3f1ea', 0.2),
      part(new THREE.TorusGeometry(0.036, 0.004, 4, 14).rotateX(Math.PI / 2).translate(0, 0.05, 0), '#d8d2c4', '#f3f1ea', 0.2),
    ]) },
  { id: 'whole-jar', tier: 'everyday', complete: true, w: 0.06, name: 'Potted-meat jar with its lid', era: 'Late 1800s',
    text: 'A cream stoneware pot with its lid still in place. Pots like this held potted shrimps, bloater paste and beef.',
    mat: 'glaze', build: () => merge([
      part(new THREE.CylinderGeometry(0.03, 0.028, 0.045, 12), '#c9bc98', '#eee4c8'),
      part(new THREE.CylinderGeometry(0.031, 0.033, 0.01, 12).translate(0, 0.027, 0), '#d8ccaa', '#f2ead4'),
      part(new THREE.CylinderGeometry(0.006, 0.008, 0.009, 8).translate(0, 0.036, 0), '#d8ccaa', '#f2ead4'),
    ]) },
  { id: 'whole-ink', tier: 'everyday', complete: true, w: 0.08, name: 'Complete stoneware ink bottle', era: 'c. 1850–1920',
    text: 'A whole ink bottle, neck and all. Its owner probably tossed it in the river once the ink ran dry.',
    mat: 'glaze', build: () => merge([
      part(new THREE.CylinderGeometry(0.024, 0.027, 0.05, 12), '#8a6a3a', '#c4a46a'),
      part(new THREE.CylinderGeometry(0.009, 0.022, 0.014, 12).translate(0, 0.032, 0), '#8a6a3a', '#c4a46a'),
      part(new THREE.CylinderGeometry(0.01, 0.01, 0.008, 10).translate(0, 0.043, 0), '#8a6a3a', '#c4a46a'),
    ]) },
  { id: 'whole-bottle', tier: 'everyday', complete: true, w: 0.06, name: 'Complete glass bottle', era: 'Victorian',
    text: 'An unbroken hand-finished bottle, frosted all over by the river. Whole bottles turn up after storms scour the foreshore.',
    mat: 'seaglass', build: () => lay(merge([
      part(new THREE.CylinderGeometry(0.03, 0.032, 0.11, 12), '#3f8a78', '#7fc4b0'),
      part(new THREE.CylinderGeometry(0.012, 0.03, 0.03, 12).translate(0, 0.07, 0), '#3f8a78', '#7fc4b0'),
      part(new THREE.CylinderGeometry(0.012, 0.012, 0.035, 10).translate(0, 0.1, 0), '#3f8a78', '#8fd0bc'),
      part(new THREE.CylinderGeometry(0.015, 0.015, 0.008, 10).translate(0, 0.118, 0), '#3f8a78', '#8fd0bc'),
    ])) },
  { id: 'whole-poison', tier: 'everyday', complete: true, w: 0.05, name: 'Complete poison bottle', era: 'c. 1870–1930',
    text: 'A small cobalt blue bottle with ribbed sides, so you could tell it was poison by touch in the dark. Intact, cork long gone.',
    mat: 'glass', build: () => lay(merge([
      part(new THREE.CylinderGeometry(0.02, 0.022, 0.06, 6), '#14246a', '#2f4fb8'),
      part(new THREE.CylinderGeometry(0.008, 0.02, 0.016, 8).translate(0, 0.038, 0), '#14246a', '#2f4fb8'),
      part(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 8).translate(0, 0.052, 0), '#14246a', '#2f4fb8'),
    ])) },
  { id: 'whole-pepper', tier: 'everyday', complete: true, w: 0.06, name: 'Complete pepper pot', era: 'Victorian',
    text: 'A treacle-glazed pepper pot, whole from its pierced top to its foot.',
    mat: 'pepper', build: () => merge([
      part(new THREE.CylinderGeometry(0.018, 0.024, 0.06, 10), '#ffffff', '#ffffff', 0.04),
      part(new THREE.CylinderGeometry(0.0, 0.018, 0.01, 10).translate(0, 0.035, 0), '#ffffff', '#ffffff', 0.04),
      part(new THREE.CylinderGeometry(0.026, 0.026, 0.006, 10).translate(0, -0.03, 0), '#ffffff', '#ffffff', 0.04),
    ]) },
  { id: 'whole-majolica', tier: 'everyday', complete: true, w: 0.05, name: 'Intact majolica tile', era: 'c. 1860–1910',
    text: 'A whole Victorian majolica tile, its moulded scrolls and glossy green glaze still bright.',
    mat: 'majolica', build: () => part(new THREE.BoxGeometry(0.15, 0.012, 0.15), '#ffffff', '#ffffff', 0.15) },
  { id: 'whole-willow', tier: 'everyday', complete: true, w: 0.04, name: 'Willow pattern saucer', era: 'Victorian',
    text: 'A complete blue-and-white Willow pattern saucer: chipped on the rim, but whole. They were made by the million, yet a whole one is a lucky find.',
    mat: 'blueware', build: () => merge([
      part(new THREE.CylinderGeometry(0.065, 0.05, 0.012, 20), '#ffffff', '#ffffff', 0.14),
      part(new THREE.CylinderGeometry(0.03, 0.03, 0.004, 14).translate(0, -0.008, 0), '#ffffff', '#ffffff', 0.14),
    ]) },
  { id: 'whole-atlas', tier: 'everyday', complete: true, w: 0.05, name: 'Complete lettered stoneware jar', era: 'Late 1800s',
    text: 'A whole brown salt-glazed jar with its lettering intact around the shoulder.',
    mat: 'atlas', build: () => merge([
      part(new THREE.CylinderGeometry(0.035, 0.038, 0.08, 14, 1, true), '#ffffff', '#ffffff', 0.09),
      part(new THREE.CylinderGeometry(0.038, 0.038, 0.004, 14).translate(0, -0.04, 0), '#ffffff', '#ffffff', 0.09),
      part(new THREE.TorusGeometry(0.033, 0.005, 4, 14).rotateX(Math.PI / 2).translate(0, 0.04, 0), '#ffffff', '#ffffff', 0.09),
    ]) },

  // Georgian
  { id: 'wig-curler', tier: 'georgian', name: 'Clay wig curler', era: '1700s',
    text: 'Georgian gentlemen wore powdered wigs, curled by rolling the hair around heated pipeclay curlers like this one. Some are stamped with a maker’s initials.',
    mat: 'soft', build: () => lay(merge([
      part(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6), '#d6cfbf', '#f1ece0'),
      part(new THREE.CylinderGeometry(0.009, 0.007, 0.01, 6).translate(0, 0.025, 0), '#d6cfbf', '#f1ece0'),
      part(new THREE.CylinderGeometry(0.007, 0.009, 0.01, 6).translate(0, -0.025, 0), '#d6cfbf', '#f1ece0'),
    ])) },
  { id: 'shoe-buckle', tier: 'georgian', name: 'Shoe buckle', era: 'Mid 1700s',
    text: 'Big decorative buckles were the height of Georgian fashion, worn on shoes by men and women alike until laces took over in the 1790s.',
    mat: 'metal', build: () => merge([
      part(new THREE.BoxGeometry(0.05, 0.004, 0.006).translate(0, 0, 0.017), '#6b6a5a', '#b0aa8a'),
      part(new THREE.BoxGeometry(0.05, 0.004, 0.006).translate(0, 0, -0.017), '#6b6a5a', '#b0aa8a'),
      part(new THREE.BoxGeometry(0.006, 0.004, 0.04).translate(0.022, 0, 0), '#6b6a5a', '#b0aa8a'),
      part(new THREE.BoxGeometry(0.006, 0.004, 0.04).translate(-0.022, 0, 0), '#6b6a5a', '#b0aa8a'),
      part(new THREE.BoxGeometry(0.003, 0.003, 0.036), '#4a4a3a', '#7a7a6a'),
    ]) },
  { id: 'pipe-bowl', tier: 'georgian', name: 'Clay pipe bowl', era: '1700s',
    text: 'A complete bowl, sometimes stamped with the maker\'s initials on the heel. Bowl shapes changed over time, which helps date them.',
    mat: 'soft', build: () => merge([
      part(new THREE.CylinderGeometry(0.014, 0.009, 0.035, 8).translate(0, 0.017, 0), '#d6cfbf', '#f1ece0'),
      part(lay(new THREE.CylinderGeometry(0.006, 0.006, 0.04, 6)).translate(0.022, 0.002, 0), '#d6cfbf', '#ece6d8'),
    ]) },
  { id: 'delft', tier: 'georgian', name: 'Delftware sherd', era: '1600s–1700s',
    text: 'Tin-glazed earthenware, painted in blue. London\'s own potteries in Southwark and Lambeth made it to imitate Chinese porcelain.',
    mat: 'delft', build: () => merge(shard(0.06, 0.06, 1.0, 0.008).map((g) => part(g, '#ffffff', '#ffffff'))) },
  { id: 'georgian-coin', tier: 'georgian', name: 'Worn Georgian halfpenny', era: '1700s',
    text: 'A copper halfpenny worn almost smooth by the river. The king\'s profile is just about visible.',
    mat: 'metal', build: () => part(new THREE.CylinderGeometry(0.014, 0.014, 0.002, 12), '#3e2a1c', '#7a5236') },
  { id: 'trade-bead', tier: 'georgian', name: 'Glass trade bead', era: '1600s–1800s',
    text: 'A small glass bead. Beads like this were made in Venice and the Netherlands and shipped through London across the world.',
    mat: 'glossy', build: () => part(new THREE.IcosahedronGeometry(0.008, 0).scale(1, 0.8, 1), '#1e3f8f', '#4f7fd8') },
  { id: 'cloth-seal', tier: 'elizabethan', name: 'Lead cloth seal', era: '1500s–1700s',
    text: 'Lead seals were clamped onto bales of cloth to show they had been inspected and taxed. Some carry town marks or dates.',
    mat: 'metal', build: () => part(new THREE.CylinderGeometry(0.012, 0.012, 0.004, 9), '#55585a', '#8a8d8f') },

  // Elizabethan
  { id: 'bartmann', tier: 'elizabethan', name: 'Bearded-face jug fragment', era: 'Late 1500s',
    text: 'German stoneware jugs were decorated with a stern bearded face under the spout. They were imported in vast numbers for ale and wine.',
    mat: 'glaze', build: () => merge(shard(0.07, 0.075, 1.1, 0.008).map((g) => part(g, '#5a3a1e', '#a8743f'))) },
  { id: 'tudor-pin', tier: 'elizabethan', name: 'Brass dress pin', era: '1500s',
    text: 'Elizabethan clothes were held together with pins, not buttons. Wealthy households bought them by the thousand.',
    mat: 'metal', build: () => lay(merge([
      part(new THREE.CylinderGeometry(0.0015, 0.0015, 0.05, 4), '#8a7a3a', '#c9b25a'),
      part(new THREE.IcosahedronGeometry(0.003, 0).translate(0, 0.026, 0), '#8a7a3a', '#c9b25a'),
    ])) },
  { id: 'silver-sixpence', tier: 'elizabethan', name: 'Hammered silver sixpence', era: 'Reign of Elizabeth I',
    text: 'Struck by hand between two dies, so the coin is slightly irregular. The queen\'s portrait faces left, with a rose behind her head.',
    mat: 'metal', build: () => jitter(part(new THREE.CylinderGeometry(0.0125, 0.0125, 0.0015, 11), '#8f9294', '#d9dcdc'), 0.0008, 9) },
  { id: 'border-ware', tier: 'elizabethan', name: 'Green-glazed sherd', era: '1500s',
    text: 'Whiteware from the Surrey–Hampshire border, glazed a bright apple green. It was everyday Tudor kitchen pottery.',
    mat: 'glaze', build: () => merge(shard(0.055, 0.06, 1.1).map((g) => part(g, '#6f7f2a', '#a8b84a'))) },

  // Medieval
  { id: 'pilgrim-badge', tier: 'medieval', name: 'Pilgrim badge', era: '1300s–1400s',
    text: 'A cheap pewter souvenir bought at a shrine such as Thomas Becket’s in Canterbury. Pilgrims often threw them into the river on returning, for luck or thanks.',
    mat: 'metal', build: () => merge([
      jitter(part(new THREE.CylinderGeometry(0.02, 0.016, 0.003, 5), '#6f7275', '#a9adb0'), 0.002, 21),
      part(new THREE.TorusGeometry(0.005, 0.0015, 3, 8).rotateX(Math.PI / 2).translate(0, 0, 0.022), '#6f7275', '#a9adb0'),
    ]) },
  { id: 'medieval-jug', tier: 'medieval', name: 'Green-glazed jug sherd', era: '1200s–1300s',
    text: 'From a tall jug made at the potteries of Kingston or Surrey, splashed with a mottled green glaze. Medieval Londoners drank ale from jugs like this.',
    mat: 'glaze', build: () => merge(shard(0.065, 0.07, 1.0, 0.008).map((g) => part(g, '#3f5a26', '#7f9a45'))) },
  { id: 'edward-penny', tier: 'medieval', name: 'Silver penny of Edward I', era: '1279–1307',
    text: 'A hammered silver penny with a long cross on the back, so it could be cut into halves and quarters for small change.',
    mat: 'metal', build: () => jitter(part(new THREE.CylinderGeometry(0.0095, 0.0095, 0.0012, 11), '#8a8d90', '#d6d9da'), 0.0006, 23) },
  { id: 'medieval-buckle', tier: 'medieval', name: 'Copper-alloy buckle', era: '1300s',
    text: 'A D-shaped belt buckle. The waterlogged mud of the foreshore keeps metal like this remarkably well.',
    mat: 'metal', build: () => merge([
      part(new THREE.TorusGeometry(0.016, 0.0028, 4, 10, Math.PI).rotateX(-Math.PI / 2), '#4a5f3a', '#9a8a4a'),
      part(new THREE.BoxGeometry(0.004, 0.004, 0.034).translate(0, 0, 0.0), '#4a5f3a', '#8a7f4a'),
      part(lay(new THREE.CylinderGeometry(0.0014, 0.0014, 0.018, 4)).translate(0.009, 0.002, 0), '#4a5f3a', '#7a7f4a'),
    ]) },
  { id: 'horseshoe', tier: 'medieval', name: 'Horseshoe', era: '1100s–1300s',
    text: 'A small medieval horseshoe with a wavy outer edge where the nail holes were punched. Horses were smaller then, and so were their shoes.',
    mat: 'metal', build: () => jitter(part(new THREE.TorusGeometry(0.045, 0.009, 4, 10, Math.PI * 1.4).rotateZ(-Math.PI * 0.2).rotateX(-Math.PI / 2).scale(1, 0.5, 1), '#3a2416', '#7a4a2a'), 0.003, 27) },

  // Roman
  { id: 'samian', tier: 'roman', name: 'Samian ware sherd', era: '1st–2nd century AD',
    text: 'Glossy red tableware made in Gaul and traded across the empire to Londinium. Some pieces still carry a potter\'s stamp.',
    mat: 'glaze', build: () => merge(shard(0.06, 0.05, 1.0, 0.007).map((g) => part(g, '#8f2f1a', '#c4532f'))) },
  { id: 'roman-coin', tier: 'roman', name: 'Roman bronze coin', era: '3rd–4th century AD',
    text: 'A small bronze coin turned green by the river. Late Roman coins like this were minted in huge numbers, some in London itself.',
    mat: 'metal', build: () => jitter(part(new THREE.CylinderGeometry(0.009, 0.009, 0.002, 10), '#3f5a3a', '#7a8f5a'), 0.0006, 11) },
  { id: 'tegula', tier: 'roman', name: 'Roof tile fragment', era: 'Roman Britain',
    text: 'Part of a tegula, a flat roof tile with raised edges. Roman London\'s buildings were roofed with thousands of them.',
    mat: 'pottery', build: () => jitter(merge([
      part(new THREE.BoxGeometry(0.1, 0.018, 0.08), '#9a4a2a', '#c87048'),
      part(new THREE.BoxGeometry(0.1, 0.03, 0.016).translate(0, 0.012, 0.035), '#9a4a2a', '#c87048'),
    ]), 0.004, 13) },
  { id: 'fibula', tier: 'roman', name: 'Bronze brooch', era: '1st–2nd century AD',
    text: 'A fibula, the safety-pin-like brooch Romans used to fasten cloaks. The spring and pin are long gone.',
    mat: 'metal', build: () => merge([
      part(new THREE.TorusGeometry(0.018, 0.003, 4, 10, Math.PI), '#4a5f3a', '#9a8a4a'),
      part(lay(new THREE.CylinderGeometry(0.0015, 0.0015, 0.036, 4)), '#4a5f3a', '#7a7f4a'),
    ]).rotateX(-Math.PI / 2) },
  { id: 'wine-seal', tier: 'georgian', name: 'Wine bottle seal', era: '1700s',
    text: 'A blob of dark glass stamped with initials, once applied to the shoulder of a hand-blown wine bottle to show whose cellar it belonged to.',
    mat: 'glass', build: () => merge([
      part(new THREE.CylinderGeometry(0.018, 0.02, 0.006, 12), '#0f2a14', '#2a4a24'),
      part(new THREE.TorusGeometry(0.014, 0.0015, 3, 12).rotateX(Math.PI / 2).translate(0, 0.0035, 0), '#1f3a1c', '#3a5a30'),
    ]) },
  { id: 'pewter-spoon', tier: 'georgian', name: 'Pewter spoon handle', era: '1700s',
    text: 'The handle of a pewter spoon with a turned-up end. Pewter was the everyday tableware of Georgian taverns and households.',
    mat: 'metal', build: () => lay(merge([
      part(new THREE.BoxGeometry(0.008, 0.11, 0.003), '#6f7275', '#a9adb0'),
      part(new THREE.BoxGeometry(0.016, 0.02, 0.003).translate(0, 0.06, 0), '#6f7275', '#a9adb0'),
    ])) },
  { id: 'jetton', tier: 'elizabethan', name: 'Nuremberg jetton', era: 'Late 1500s',
    text: 'A brass reckoning counter from Nuremberg. Merchants slid jettons across a chequered cloth to do their sums, before written arithmetic took over.',
    mat: 'metal', build: () => jitter(part(new THREE.CylinderGeometry(0.013, 0.013, 0.0015, 12), '#8a7a3a', '#d8c26a'), 0.0005, 71) },
  { id: 'aglet', tier: 'elizabethan', name: 'Lace tag (aglet)', era: '1500s',
    text: 'A tiny copper-alloy tube crimped onto the end of a lace. Tudor clothes were laced together, and the river is full of the tags that came off.',
    mat: 'metal', build: () => lay(part(new THREE.CylinderGeometry(0.0018, 0.0012, 0.03, 5), '#7a6a3a', '#c9b25a')) },
  { id: 'lead-token', tier: 'medieval', name: 'Lead token', era: '1300s–1500s',
    text: 'A small cast lead disc with a simple cross. Tokens like this served as small change, tallies or passes when there were never enough coins to go round.',
    mat: 'metal', build: () => jitter(part(new THREE.CylinderGeometry(0.012, 0.012, 0.003, 9), '#55585a', '#8a8d8f'), 0.0012, 73) },
  { id: 'strap-end', tier: 'medieval', name: 'Strap end', era: '1300s',
    text: 'A copper-alloy fitting from the end of a belt, stopping the leather from fraying, often decorated with lines or animal heads.',
    mat: 'metal', build: () => merge([
      part(new THREE.BoxGeometry(0.032, 0.004, 0.012), '#4a5f3a', '#9a8a4a'),
      part(new THREE.CylinderGeometry(0.008, 0.008, 0.004, 8).translate(0.018, 0, 0), '#4a5f3a', '#9a8a4a'),
    ]) },
  { id: 'roman-nail', tier: 'roman', name: 'Roman iron nail', era: 'Roman Britain',
    text: 'A square-sectioned iron nail, hand-forged. Roman builders used them by the thousand in Londinium’s timber quays and warehouses.',
    mat: 'metal', build: () => jitter(lay(merge([
      part(new THREE.BoxGeometry(0.006, 0.08, 0.006), '#3a2416', '#7a4a2a'),
      part(new THREE.BoxGeometry(0.016, 0.004, 0.016).translate(0, 0.041, 0), '#3a2416', '#7a4a2a'),
    ])), 0.0015, 75) },
  { id: 'roman-glass', tier: 'roman', name: 'Roman glass fragment', era: '1st–3rd century AD',
    text: 'Pale blue-green glass from a Roman bottle or jar, full of tiny bubbles. Glassmaking flourished in Londinium.',
    mat: 'glass', build: () => jitter(part(new THREE.IcosahedronGeometry(0.018, 0).scale(1.4, 0.4, 1), '#6f9a8a', '#bfe0d4'), 0.004, 77) },
  { id: 'amphora', tier: 'roman', name: 'Amphora handle', era: 'Roman Britain',
    text: 'The handle of a large storage jar that carried olive oil, wine or fish sauce from the Mediterranean to Londinium.',
    mat: 'pottery', build: () => part(new THREE.TorusGeometry(0.04, 0.011, 5, 8, Math.PI * 0.9).rotateX(-Math.PI / 2), '#a9805a', '#d8b88a') },
];

// ------------------------------------------------------------------ CURIOSITIES
// Interesting things you can stop and look at, but leave where they lie.
// weight = how often they turn up; low = how strongly they prefer the lower, wetter foreshore.
export const CURIOS = [
  { id: 'zebra-mussel', name: 'Zebra mussel', weight: 3, low: 0.8, mat: 'zebra',
    why: 'Leave it: moving invasive mussels around helps them spread.',
    text: 'An invasive freshwater mussel from the Black and Caspian Sea region, carried to Britain in ships’ ballast in the 1800s. Zebra mussels smother native mussels and clog pipes and water intakes.',
    build: () => merge([0, 1, 2].map((i) => part(new THREE.IcosahedronGeometry(0.012, 0).scale(1.6, 0.6, 1).rotateY(i * 0.9).translate(i * 0.012 - 0.012, 0.004, (i % 2) * 0.01), '#ffffff', '#ffffff', 0.03))) },
  { id: 'periwinkle', name: 'Periwinkle shell', weight: 3, low: 0.6, mat: 'grain',
    why: 'Leave it: empty shells make homes for hermit crabs further down the estuary, and the beach needs them more than your pocket does.',
    text: 'The spiral shell of a common periwinkle, a small sea snail of the saltier estuary. Victorian Londoners bought winkles by the pint and winkled them out with a pin.',
    build: () => jitter(merge([
      part(new THREE.ConeGeometry(0.012, 0.016, 7, 2).translate(0, 0.012, 0), '#2e2a26', '#5a5048'),
      part(new THREE.IcosahedronGeometry(0.012, 1).scale(1, 0.85, 1), '#3a342e', '#6a5e52'),
    ]), 0.0015, 61) },
  { id: 'oyster-shell', name: 'Oyster shell', weight: 2.5, low: 0.4, mat: 'grain',
    why: 'Leave it: there are thousands of them, and they’re part of the foreshore’s story.',
    text: 'Oysters were cheap street food in Victorian London, sold from barrows by the dozen. Their shells were tipped into the river in vast numbers, and some of these are centuries old.',
    build: () => jitter(part(new THREE.CylinderGeometry(0.04, 0.034, 0.012, 9).scale(1, 1, 1.35), '#8a8578', '#d8d2c2', 0.06), 0.006, 63) },
  { id: 'bladder-wrack', name: 'Bladder wrack', weight: 2, low: 0.9, mat: 'glossy',
    why: 'Leave it: seaweed shelters tiny creatures at low tide and feeds the foreshore as it breaks down.',
    text: 'A brown seaweed with paired air bladders that float its fronds towards the light when the tide is in. It reaches the Thames on the brackish water pushing up from the estuary.',
    build: () => {
      const parts = [];
      for (const [x, z, a] of [[0, 0, 0], [0.04, 0.01, 0.5], [0.07, -0.02, -0.4], [0.035, 0.035, 1.2]]) {
        parts.push(part(new THREE.BoxGeometry(0.06, 0.004, 0.012).rotateY(a).translate(x, 0.002, z), '#4a4a1e', '#7a6a2a'));
        for (const k of [-1, 1]) parts.push(part(new THREE.IcosahedronGeometry(0.006, 0).translate(x + Math.cos(a) * 0.01, 0.005, z - Math.sin(a) * 0.01 + k * 0.006), '#5a5a24', '#8a7a34'));
      }
      return merge(parts);
    } },
  { id: 'swan-feather', name: 'Swan feather', weight: 1.2, low: 0.1, mat: 'soft',
    why: 'Leave it: wild bird feathers are best not handled, as bird flu can linger on them.',
    text: 'A long white flight feather from a mute swan. Unmarked mute swans on open water belong to the Crown, and every July the Swan Upping counts and checks them on the Thames.',
    build: () => merge([
      part(new THREE.CylinderGeometry(0.0015, 0.002, 0.2, 4).rotateZ(Math.PI / 2).translate(0, 0.003, 0), '#d8d2c2', '#efe9da'),
      part(new THREE.BoxGeometry(0.16, 0.002, 0.03).translate(0.015, 0.003, 0.012), '#e8e6e0', '#ffffff'),
      part(new THREE.BoxGeometry(0.14, 0.002, 0.012).translate(0.02, 0.003, -0.008), '#e8e6e0', '#ffffff'),
    ]) },
  // ---- shells of molluscs living in the tidal Thames today, native and invasive, and a scallop
  { id: 'swan-mussel', name: 'Swan mussel shell', weight: 0.7, low: 0.7, mat: 'glossy',
    why: 'Leave it: native freshwater mussels are in decline, and their empty shells are part of the river’s record.',
    text: 'Britain’s biggest freshwater mussel, up to 20 cm long, with a thin greenish-brown shell. Native to the Thames, it filters the water as it feeds and needs fish to carry its larvae, which hitch a ride on their gills.',
    build: () => jitter(merge([-1, 1].map((sd) => part(new THREE.IcosahedronGeometry(0.05, 1).scale(1.7, 0.22, 0.95).translate(0, 0.006, sd * 0.003).rotateX(sd * 0.25), '#3a4a2a', '#8a8a4a', 0.06))), 0.003, 81) },
  { id: 'duck-mussel', name: 'Duck mussel shell', weight: 0.7, low: 0.7, mat: 'glossy',
    why: 'Leave it: native mussels are worth leaving where the river put them.',
    text: 'A native freshwater mussel, like a smaller, chunkier swan mussel, olive to brown with growth rings you can count like a tree’s. It lives half-buried in the riverbed upstream, and the tide brings the empty shells down.',
    build: () => jitter(part(new THREE.IcosahedronGeometry(0.035, 1).scale(1.5, 0.35, 1), '#3a3a22', '#7a7040', 0.05), 0.003, 83) },
  { id: 'painters-mussel', name: 'Painter’s mussel shell', weight: 0.5, low: 0.6, mat: 'glossy',
    why: 'Leave it: it’s a native, and getting scarcer.',
    text: 'A long, narrow native river mussel, yellow-brown with dark bands. Its name comes from artists, who once used the shells as little palettes to mix their paints in.',
    build: () => jitter(part(new THREE.IcosahedronGeometry(0.03, 1).scale(2.2, 0.35, 0.8), '#4a3a1a', '#b89a4a', 0.05), 0.003, 85) },
  { id: 'asian-clam', name: 'Asian clam shell', weight: 1.8, low: 0.8, mat: 'grain',
    why: 'Leave it: this one is invasive, and moving shells, mud or water about helps it spread.',
    text: 'An invasive clam from east Asia, first found in the Thames around 2004 and now one of the commonest shells in the river. Round and chunky, about 3 cm across, yellow-brown with strong concentric ridges.',
    build: () => {
      const g = new THREE.IcosahedronGeometry(0.016, 2).scale(1.15, 0.5, 1);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (1 + 0.12 * Math.sin(Math.hypot(p.getX(i), p.getZ(i)) * 520))); // growth ridges
      return part(g, '#6a5420', '#c8a050', 0.03);
    } },
  { id: 'quagga-mussel', name: 'Quagga mussel shell', weight: 1.1, low: 0.8, mat: 'zebra',
    why: 'Leave it: an invasive species that spreads on boats, kit and boots. Check, clean, dry!',
    text: 'A close cousin of the zebra mussel from the rivers of Ukraine, found in the Thames catchment in 2014. Paler and rounder than a zebra mussel, it carpets hard surfaces in huge numbers and smothers native mussels.',
    build: () => merge([0, 1].map((i) => part(new THREE.IcosahedronGeometry(0.013, 0).scale(1.5, 0.7, 1).rotateY(i * 1.2).translate(i * 0.014, 0.004, i * 0.006), '#ffffff', '#ffffff', 0.03))) },
  { id: 'spire-snail', name: 'Jenkins’ spire snail', weight: 1.3, low: 0.9, mat: 'grain',
    why: 'Leave it: it’s tiny, and there are millions of them.',
    text: 'A tiny brown snail, about 5 mm tall, that arrived from New Zealand in the 1800s and is now everywhere in the brackish Thames. All of them are female: they reproduce without males, cloning themselves.',
    build: () => part(new THREE.ConeGeometry(0.003, 0.009, 6, 3).translate(0, 0.0045, 0), '#2a2018', '#5a4a38', 0.02) },
  { id: 'river-nerite', name: 'River nerite', weight: 0.6, low: 0.8, mat: 'glossy',
    why: 'Leave it: a native snail, and a sign of clean, flowing water.',
    text: 'A small, round native snail that grazes on stones, with a beautifully mottled shell of cream, purple and black zigzags. It closes its shell with a little door made of shell.',
    build: () => part(new THREE.IcosahedronGeometry(0.0045, 1).scale(1.2, 0.8, 1).translate(0, 0.003, 0), '#3a2a3a', '#d8c8a0', 0.02) },
  { id: 'bithynia', name: 'Common bithynia shell', weight: 0.7, low: 0.8, mat: 'grain',
    why: 'Leave it: an empty shell from a native snail.',
    text: 'A small native snail with a glossy, pale brown, cone-shaped shell, common in slow rivers and canals. Like the nerite it shuts itself in with a hard door, the operculum, when the tide goes out.',
    build: () => part(new THREE.ConeGeometry(0.0045, 0.011, 7, 2).translate(0, 0.005, 0), '#5a4a30', '#b8a070', 0.02) },
  { id: 'ramshorn', name: 'Great ramshorn snail shell', weight: 0.4, low: 0.7, mat: 'glossy',
    why: 'Leave it: it’s a native, washed down from quieter water upstream.',
    text: 'A native freshwater snail with a flat, coiled shell like a ram’s horn, dark brown and up to 3 cm across. Its blood has red haemoglobin, like ours, to cope with water low in oxygen.',
    build: () => part(new THREE.TorusGeometry(0.009, 0.0045, 5, 12).rotateX(Math.PI / 2).scale(1, 1.4, 1).translate(0, 0.004, 0), '#2a1a12', '#6a4a30', 0.02) },
  { id: 'scallop', name: 'Scallop shell', weight: 0.6, low: 0.4, mat: 'soft',
    why: 'Leave it: it’s food waste, not wildlife.',
    text: 'Scallops don’t live in the Thames: they’re sea creatures, and the river here is far too fresh for them. These shells were eaten in London and thrown away, from Victorian oyster bars to today’s restaurants. The scallop was also the badge of medieval pilgrims to Santiago de Compostela.',
    build: () => {
      const parts = [];
      for (let i = 0; i < 9; i++) {
        const a = -0.9 + (i / 8) * 1.8; // ribs fanning out from the hinge
        parts.push(part(new THREE.BoxGeometry(0.006, 0.004, 0.05).translate(0, 0.002, 0.025).rotateY(a), '#b8805a', '#f0c8a0', 0.03));
      }
      parts.push(part(new THREE.CylinderGeometry(0.045, 0.045, 0.003, 16, 1, false, -0.95, 1.9).translate(0, 0.001, 0), '#c8906a', '#f0d0b0', 0.04));
      parts.push(part(new THREE.BoxGeometry(0.03, 0.004, 0.008).translate(0, 0.002, -0.002), '#a8704a', '#d8a880', 0.03)); // the hinge "ears"
      return merge(parts);
    } },
  // ---- the built river: rubble, ironwork and odds and ends (big ones are shown nearer life size)
  { id: 'brick', name: 'Half a brick', weight: 3, low: 0.3, mat: 'grain', scale: 1.4, big: true, built: true,
    why: 'Leave it: the foreshore is made of this stuff, and it helps hold the beach together.',
    text: 'London was built of brick, and when it was knocked down a lot of it ended up in the river. Look for a maker’s name stamped in the hollow (the “frog”); yellow London stocks were made from Thames-side clay mixed with ash and rubbish.',
    build: () => jitter(merge([part(new THREE.BoxGeometry(0.11, 0.065, 0.1), '#8a3a24', '#b85a3a', 0.08)]), 0.006, 71) },
  { id: 'rooftile', name: 'Piece of roof tile', weight: 2, low: 0.4, mat: 'pottery', scale: 1.6, big: true, built: true,
    why: 'Leave it: it’s rubble, not treasure, though some are very old.',
    text: 'A curved fragment of red clay roof tile. Peg tiles like this, hung on wooden pegs through two holes, roofed London for centuries after brick and tile were required in rebuilding after the Great Fire of 1666.',
    build: () => jitter(part(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 6, 1, true, 0, 1.2).rotateZ(Math.PI / 2).scale(1, 0.5, 1), '#8a3a24', '#c86a40', 0.08), 0.004, 73) },
  { id: 'slate', name: 'Piece of slate', weight: 1.5, low: 0.4, mat: 'grain', scale: 1.6, big: true, built: true,
    why: 'Leave it: just rubble from an old roof.',
    text: 'Welsh slate came to London by sea and canal in huge quantities in the 1800s, roofing the terraces of the Victorian city. It splits into thin, flat sheets.',
    build: () => jitter(part(new THREE.BoxGeometry(0.14, 0.006, 0.09, 2, 1, 2), '#2a2e34', '#4a525a', 0.08), 0.004, 79) },
  { id: 'concrete', name: 'Lump of concrete', weight: 2, low: 0.3, mat: 'grain', scale: 1.4, big: true, built: true,
    why: 'Leave it: too heavy for the bag, and it does no harm.',
    text: 'Concrete and mortar lumps from building works, demolition and repairs to the river walls. Some still have pebbles and the shapes of the bricks they once held.',
    build: () => jitter(part(new THREE.IcosahedronGeometry(0.08, 0).scale(1.3, 0.7, 1), '#8a8a84', '#c0beb6', 0.08), 0.014, 83) },
  { id: 'rebar', name: 'Rusted rebar', weight: 1, low: 0.4, mat: 'metal', scale: 1.4, big: true, built: true,
    why: 'Leave it: it’s heavy, sharp and usually stuck fast in the mud.',
    text: 'Steel reinforcing bar from broken-up concrete, rusting away to a flaky orange. Rust is iron slowly turning back into the ore it was smelted from.',
    build: () => jitter(part(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 5, 6).rotateZ(Math.PI / 2 - 0.25).translate(0, 0.05, 0), '#3a1e10', '#8a4a24', 0.06), 0.01, 89) },
  { id: 'nails', name: 'Iron nails and bolts', weight: 2, low: 0.6, mat: 'metal', built: true,
    why: 'Leave it: the foreshore is scattered with ironwork, and most of it is nothing special.',
    text: 'Hand-forged nails have square shanks and hammered heads; machine-made wire nails, round and uniform, took over from the late 1800s. Bolts and screws come from barges, jetties and the warehouses that lined the river.',
    build: () => merge([
      part(new THREE.BoxGeometry(0.004, 0.06, 0.004).rotateZ(1.4).translate(0, 0.003, 0), '#3a1e10', '#7a4424', 0.03),
      part(new THREE.BoxGeometry(0.012, 0.003, 0.012).translate(0.03, 0.005, 0), '#3a1e10', '#7a4424', 0.03),
      part(new THREE.CylinderGeometry(0.004, 0.004, 0.05, 6).rotateZ(Math.PI / 2).rotateY(0.8).translate(0.005, 0.004, 0.02), '#2e1a10', '#6a3a1e', 0.03),
      part(new THREE.CylinderGeometry(0.009, 0.009, 0.006, 6).translate(0.02, 0.005, 0.036), '#2e1a10', '#6a3a1e', 0.03),
    ]) },
  { id: 'driftwood', name: 'Driftwood', weight: 2, low: 0.2, mat: 'grain', scale: 1.4, big: true,
    why: 'Leave it: it’s biodegradable, and creatures shelter under it.',
    text: 'Wood washed smooth and grey by the river. Some comes down from upstream, some is the remains of old barges and jetties; the tide carries it up and down the river twice a day until it settles on the foreshore.',
    build: () => jitter(part(new THREE.CylinderGeometry(0.02, 0.028, 0.4, 6).rotateZ(Math.PI / 2 + 0.05).translate(0, 0.02, 0), '#7a7268', '#b8b0a2', 0.06), 0.008, 97) },
  { id: 'coal', name: 'Coal and clinker', weight: 2, low: 0.5, mat: 'grain', built: true,
    why: 'Leave it: there’s far too much of it, and it’s harmless now.',
    text: 'Coal fell from the colliers and barges that brought it to London’s gasworks and power stations. Clinker, the glassy, bubbly lumps, is what was left in the furnaces once it had burned.',
    build: () => merge([
      part(new THREE.IcosahedronGeometry(0.015, 0).translate(0, 0.008, 0), '#0c0c0e', '#2a2a30', 0.03),
      part(new THREE.IcosahedronGeometry(0.012, 0).scale(1.2, 0.8, 1).translate(0.028, 0.006, 0.01), '#3a3430', '#6a5e54', 0.03),
      part(new THREE.IcosahedronGeometry(0.009, 0).translate(-0.02, 0.005, 0.015), '#0c0c0e', '#2a2a30', 0.03),
    ]) },
  { id: 'bone', name: 'Animal bone', weight: 2, low: 0.5, mat: 'soft', built: true,
    why: 'Leave it, and if one ever looks human, tell the police: the river does give those up sometimes.',
    text: 'Most bones on the foreshore are butchers’ and kitchen waste: sheep, cattle and pig bones, often with saw or knife marks, thrown in the river for centuries. They’re stained brown by the mud.',
    build: () => merge([
      part(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 6).rotateZ(Math.PI / 2).translate(0, 0.008, 0), '#8a6a3a', '#c8a878', 0.03),
      part(new THREE.IcosahedronGeometry(0.011, 0).scale(1, 0.8, 1.2).translate(0.04, 0.008, 0), '#8a6a3a', '#c8a878', 0.03),
      part(new THREE.IcosahedronGeometry(0.01, 0).scale(1, 0.8, 1.2).translate(-0.04, 0.008, 0), '#8a6a3a', '#c8a878', 0.03),
    ]) },
  { id: 'key', name: 'Rusted key', weight: 0.8, low: 0.5, mat: 'metal', built: true,
    why: 'Leave it: whatever it once opened is long gone.',
    text: 'An iron key, rusted thick. Keys are among the commonest metal things on the foreshore: dropped from boats and bridges, or thrown away to make a point.',
    build: () => merge([
      part(new THREE.TorusGeometry(0.01, 0.003, 4, 8).rotateX(Math.PI / 2).translate(-0.025, 0.003, 0), '#3a1e10', '#7a4424', 0.03),
      part(new THREE.BoxGeometry(0.04, 0.004, 0.004).translate(0.005, 0.003, 0), '#3a1e10', '#7a4424', 0.03),
      part(new THREE.BoxGeometry(0.008, 0.004, 0.012).translate(0.02, 0.003, 0.006), '#3a1e10', '#7a4424', 0.03),
    ]) },
  { id: 'padlock', name: 'Old padlock', weight: 0.8, low: 0.4, mat: 'metal', built: true,
    why: 'Leave it: an old iron lock is harmless down here, and hauling it off to the waste system would use more energy than it’s worth.',
    text: 'Couples fasten “love locks” to bridge railings and throw the key, or sometimes the whole lock, into the river. Older padlocks come from warehouses, gates and boats.',
    build: () => merge([
      part(new THREE.BoxGeometry(0.035, 0.012, 0.03).translate(0, 0.006, 0), '#3a1e10', '#8a5a2a', 0.03),
      part(new THREE.TorusGeometry(0.011, 0.003, 4, 8, Math.PI).rotateX(-Math.PI / 2).translate(0, 0.008, 0.015), '#4a2a14', '#8a5a2a', 0.03),
    ]) },
];
export const CURIO_BY_ID = Object.fromEntries(CURIOS.map((c) => [c.id, c]));

export const FIND_BY_ID = Object.fromEntries(FINDS.map((f) => [f.id, f]));
export const TRASH_BY_ID = Object.fromEntries(TRASH_TYPES.map((t) => [t.id, t]));

// ------------------------------------------------------------------ geometry caches
const trashGeoCache = new Map();
const findGeoCache = new Map();

export function trashGeometry(type, variant) {
  const key = `${type.id}:${variant}`;
  if (!trashGeoCache.has(key)) {
    const g = type.build(type.variants[variant], variant + 1);
    g.scale(TRASH_SCALE, TRASH_SCALE, TRASH_SCALE);
    g.computeBoundingBox();
    trashGeoCache.set(key, g);
  }
  return trashGeoCache.get(key);
}

/** Finds are tiny in real life; scale them up a lot more so they're visible on the mud. */
export const FIND_SCALE = 3.2;
export function findGeometry(find) {
  if (!findGeoCache.has(find.id)) {
    const g = find.build();
    g.computeBoundingBox();
    findGeoCache.set(find.id, g);
  }
  return findGeoCache.get(find.id);
}

export function trashMesh(type, variant) {
  const m = new THREE.Mesh(trashGeometry(type, variant), sharedMaterials()[type.mat]);
  m.castShadow = true;
  return m;
}
export function findMesh(find, scale = FIND_SCALE) {
  const m = new THREE.Mesh(findGeometry(find), sharedMaterials()[find.mat]);
  m.scale.setScalar(scale);
  m.castShadow = true;
  return m;
}

/** Weighted random trash type + variant. */
export function randomTrash(rand) {
  const total = TRASH_TYPES.reduce((s, t) => s + t.weight, 0);
  let r = rand() * total;
  for (const t of TRASH_TYPES) {
    r -= t.weight;
    if (r <= 0) return { type: t, variant: Math.floor(rand() * t.variants.length) };
  }
  return { type: TRASH_TYPES[0], variant: 0 };
}
