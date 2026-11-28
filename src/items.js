// Trash types and historic finds: low-poly models (texture + gradient on every part) and data.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, jitter } from './geometry.js';
import { sharedMaterials } from './materials.js';

/** Make one coloured part: world UVs + bottom→top gradient. */
function part(geo, bottom, top, uv = 0.15) {
  boxUV(geo, uv);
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
// 200 bits of paper or foil, 100 bits of plastic, or 25 bottles, cans or large plastic items.
export const TRASH_CLASSES = {
  paper: { label: 'Paper & foil', volume: 1 },
  bit: { label: 'Plastic bit', volume: 2 },
  bottle: { label: 'Bottle or can', volume: 8 },
  large: { label: 'Large plastic', volume: 8 },
  bulky: { label: 'Bulky item', volume: 20 },
  huge: { label: 'Very bulky', volume: 50 },
};

// weight = how often it turns up
const TRASH_DEFS = [
  // ---- paper & foil (1)
  {
    id: 'wipe', name: 'Wet wipe', cls: 'paper', weight: 7, mat: 'cloth',
    variants: [['#bdb9ad', '#e8e5dc'], ['#a9a497', '#d6d1c4']],
    build: ([a, b], s) => jitter(part(new THREE.BoxGeometry(0.2, 0.006, 0.17, 3, 1, 3), a, b), 0.025, s),
  },
  {
    id: 'crisps', name: 'Crisp packet', cls: 'paper', weight: 5, mat: 'glossy',
    variants: [['#b8891a', '#f2c230'], ['#8f1f2a', '#d84a4a'], ['#3b2d7a', '#6a55c4'], ['#1f6a8a', '#44a8cf']],
    build: ([a, b], s) => jitter(part(new THREE.BoxGeometry(0.16, 0.014, 0.12, 3, 1, 2), a, b), 0.018, s),
  },
  {
    id: 'paper', name: 'Soggy newspaper', cls: 'paper', weight: 4, mat: 'cloth',
    variants: [['#9e9a8c', '#d9d4c3'], ['#a8a08a', '#e0d8c0']],
    build: ([a, b], s) => jitter(part(new THREE.BoxGeometry(0.22, 0.005, 0.16, 3, 1, 3), a, b), 0.03, s),
  },
  {
    id: 'foil', name: 'Scrap of foil', cls: 'paper', weight: 4, mat: 'metal',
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
    id: 'butt', name: 'Cigarette butt', cls: 'paper', weight: 4, mat: 'soft',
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
    id: 'cottonbud', name: 'Cotton bud sticks', cls: 'bit', weight: 3, mat: 'plastic',
    variants: [['#4f8fcf', '#d8e8f5'], ['#e0e0e0', '#ffffff']],
    build: ([a, b]) => merge([0, 1, 2].map((i) =>
      part(lay(new THREE.CylinderGeometry(0.004, 0.004, 0.08, 4)).translate(0, 0, i * 0.012 - 0.012).rotateY(i * 0.4), a, b))),
  },
  {
    id: 'bag', name: 'Plastic bag', cls: 'bit', weight: 3, mat: 'plastic',
    variants: [['#c9c6bd', '#f2f0ea'], ['#3f6fa8', '#78a3d6']],
    build: ([a, b], s) => jitter(part(new THREE.IcosahedronGeometry(0.12, 0).scale(1.3, 0.35, 1), a, b), 0.05, s),
  },
  // ---- bottles and cans (8)
  {
    id: 'can', name: 'Drinks can', cls: 'bottle', weight: 5, mat: 'metal',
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
  {
    id: 'tyre', name: 'Old tyre', cls: 'huge', weight: 0.15, mat: 'soft',
    variants: [['#141414', '#2e2e2e']],
    build: ([a, b], s) => jitter(part(new THREE.TorusGeometry(0.26, 0.09, 6, 12).rotateX(Math.PI / 2), a, b, 0.4), 0.015, s),
  },
];
export const TRASH_TYPES = TRASH_DEFS.map((t) => ({ ...t, volume: TRASH_CLASSES[t.cls].volume, classLabel: TRASH_CLASSES[t.cls].label }));

// ------------------------------------------------------------------ FINDS
// Eras, from most to least common on the foreshore.
export const TIERS = {
  everyday: { label: 'Victorian & everyday', color: '#9fb4a0' },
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
  { id: 'amphora', tier: 'roman', name: 'Amphora handle', era: 'Roman Britain',
    text: 'The handle of a large storage jar that carried olive oil, wine or fish sauce from the Mediterranean to Londinium.',
    mat: 'pottery', build: () => part(new THREE.TorusGeometry(0.04, 0.011, 5, 8, Math.PI * 0.9).rotateX(-Math.PI / 2), '#a9805a', '#d8b88a') },
];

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
