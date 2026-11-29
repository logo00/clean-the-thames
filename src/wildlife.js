// Foreshore wildlife: groups of gulls on the mud that take off when you get close, grey herons
// standing in the shallows, cormorants drying their wings, and now and then a seal's head in the river.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeSoftTexture } from './textures.js';
import { RIVER, toWorld, bankAt, frameAt } from './river.js';

const _hf = {};
/** Yaw that points a +z-facing model downstream at s. */
const headingYaw = (s) => { frameAt(s, _hf); return Math.atan2(_hf.tx, _hf.tz); };
import { groundHeight } from './terrain.js';
import { mulberry32 } from './noise.js';

let MAT = null;
const mat = () => (MAT ||= surfaceMaterial(makeSoftTexture(), { roughness: 0.8 }));
const P = (g, a, b) => { boxUV(g, 0.3); verticalGradient(g, a, b, 0.03); return g.toNonIndexed(); };
const M = (parts) => { const g = mergeGeometries(parts); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat()); m.castShadow = true; return m; };

/** Wings folded back along the body (resting) or spread out (flying). */
function fold(pivot, side) { pivot.rotation.set(0, side * 1.35, side * -0.25); }
function spread(pivot) { pivot.rotation.set(0, 0, 0); }

/**
 * Gulls, two species. Faces +z.
 *  - herring gull: big, pale grey back, black wingtips with white spots, yellow bill with a red
 *    spot, pink legs. The classic seaside gull.
 *  - black-headed gull: small and dainty, chocolate-brown hood (in summer), red bill and legs,
 *    white leading edge to the wing. The commonest gull on the London Thames.
 */
function gull(species = 'herring') {
  const bh = species === 'blackheaded';
  const g = new THREE.Group();
  const parts = [
    P(new THREE.IcosahedronGeometry(0.16, 1).scale(0.75, 0.7, 1.4), '#c9ccce', '#ffffff'),
    P(new THREE.IcosahedronGeometry(0.08, 1).translate(0, 0.12, 0.2), bh ? '#3a2a20' : '#e8e8e4', bh ? '#5a4030' : '#ffffff'),
    P(new THREE.ConeGeometry(bh ? 0.014 : 0.02, bh ? 0.07 : 0.09, 4).rotateX(Math.PI / 2).translate(0, 0.11, 0.3), bh ? '#8a1414' : '#c9a21f', bh ? '#c8302a' : '#f0c83a'),
    P(new THREE.BoxGeometry(0.1, 0.03, 0.16).translate(0, -0.02, -0.26), bh ? '#c9ccce' : '#5a5f64', bh ? '#e8eaec' : '#8a8f94'),
    P(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 4).translate(-0.04, -0.17, 0), bh ? '#9a1c1c' : '#c98a7a', bh ? '#c83a30' : '#e8b0a0'),
    P(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 4).translate(0.04, -0.17, 0), bh ? '#9a1c1c' : '#c98a7a', bh ? '#c83a30' : '#e8b0a0'),
  ];
  if (!bh) parts.push(P(new THREE.BoxGeometry(0.012, 0.012, 0.012).translate(0, 0.095, 0.33), '#c81e1e', '#e83a2a')); // red bill spot
  g.add(M(parts));
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.08, 0.06, 0);
    pivot.add(M([
      P(new THREE.BoxGeometry(0.42, 0.015, 0.16).translate(side * 0.21, 0, -0.02), bh ? '#a9aeb2' : '#8a8f94', bh ? '#d0d4d8' : '#b9bec2'),
      P(new THREE.BoxGeometry(0.1, 0.016, 0.12).translate(side * 0.44, 0, -0.04), '#1b1b1b', '#3a3a3a'),
      ...(bh ? [P(new THREE.BoxGeometry(0.3, 0.017, 0.03).translate(side * 0.26, 0.001, 0.06), '#f2f2ee', '#ffffff')] // white leading edge
        : [P(new THREE.BoxGeometry(0.03, 0.017, 0.03).translate(side * 0.46, 0.001, -0.02), '#f2f2ee', '#ffffff')]), // "mirror" spot
    ]));
    fold(pivot, side);
    g.add(pivot);
    wings.push(pivot);
  }
  g.position.y = 0.22;
  const root = new THREE.Group();
  root.add(g);
  root.scale.setScalar(bh ? 0.72 : 1.15);
  return { root, body: g, wings };
}

/** Carrion crow: all black, glossy, with a heavy black bill. Hops and pecks like a pigeon. Faces +z. */
function crow() {
  const g = new THREE.Group();
  g.add(M([
    P(new THREE.IcosahedronGeometry(0.13, 1).scale(0.78, 0.75, 1.35), '#0b0b0e', '#2a2a34'),
    P(new THREE.IcosahedronGeometry(0.065, 1).translate(0, 0.12, 0.15), '#0b0b0e', '#2a2a34'),
    P(new THREE.ConeGeometry(0.02, 0.08, 4).rotateX(Math.PI / 2).translate(0, 0.115, 0.24), '#050505', '#1b1b1b'),
    P(new THREE.BoxGeometry(0.1, 0.02, 0.16).translate(0, 0, -0.22), '#0b0b0e', '#22222a'),
    P(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 4).translate(-0.035, -0.14, 0), '#0b0b0b', '#2a2a2a'),
    P(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 4).translate(0.035, -0.14, 0), '#0b0b0b', '#2a2a2a'),
  ]));
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.07, 0.05, 0);
    pivot.add(M([P(new THREE.BoxGeometry(0.34, 0.014, 0.15).translate(side * 0.17, 0, -0.02), '#0b0b0e', '#2a2a34')]));
    fold(pivot, side);
    g.add(pivot);
    wings.push(pivot);
  }
  g.position.y = 0.17;
  const root = new THREE.Group();
  root.add(g);
  return { root, body: g, wings };
}

/**
 * Dabbling ducks sitting on the water. Faces +z.
 *  - mallard drake: glossy green head, white collar, chestnut breast, grey body, yellow bill;
 *    the duck (female) is mottled brown with an orange-and-brown bill. Both have a blue wing patch.
 *  - teal drake: much smaller; chestnut head with a green eye stripe, grey body, a cream-yellow
 *    triangle under the tail. The female is a small mottled brown duck.
 */
function duck(species = 'mallard', female = false) {
  const teal = species === 'teal';
  const C = female
    ? { body: ['#5a4430', '#9a7a56'], breast: ['#6a5038', '#a8865e'], head: ['#5a4430', '#8a6a4a'], bill: teal ? ['#2a2a2a', '#4a4a4a'] : ['#c86a1a', '#7a4a2a'], tail: ['#4a3a28', '#7a6046'] }
    : teal
      ? { body: ['#8a8e90', '#c9cccc'], breast: ['#b8a890', '#e0d4c0'], head: ['#6a2a14', '#9a4a24'], bill: ['#1a1a1a', '#3a3a3a'], tail: ['#c8b040', '#f0e08a'] }
      : { body: ['#9a9a96', '#d0d0cc'], breast: ['#5a2a1a', '#8a4a2a'], head: ['#0f3a24', '#2a7a4a'], bill: ['#c8a020', '#f0d040'], tail: ['#1a1a1a', '#3a3a3a'] };
  const parts = [
    P(new THREE.IcosahedronGeometry(0.16, 1).scale(0.8, 0.5, 1.4).translate(0, 0.05, 0), ...C.body),
    P(new THREE.IcosahedronGeometry(0.1, 1).scale(1, 0.8, 0.9).translate(0, 0.08, 0.13), ...C.breast),
    P(new THREE.IcosahedronGeometry(0.075, 1).translate(0, 0.2, 0.17), ...C.head),
    P(new THREE.BoxGeometry(0.05, 0.02, 0.08).translate(0, 0.18, 0.27), ...C.bill),
    P(new THREE.ConeGeometry(0.05, 0.12, 4).rotateX(-Math.PI / 2 - 0.4).translate(0, 0.1, -0.22), ...C.tail),
    P(new THREE.BoxGeometry(0.02, 0.03, 0.08).translate(0.115, 0.08, -0.04), '#1f3f9a', '#4f7fe0'), // blue speculum
    P(new THREE.BoxGeometry(0.02, 0.03, 0.08).translate(-0.115, 0.08, -0.04), '#1f3f9a', '#4f7fe0'),
  ];
  if (!female && !teal) parts.push(P(new THREE.CylinderGeometry(0.052, 0.052, 0.012, 8).translate(0, 0.135, 0.15), '#f2f2ee', '#ffffff')); // white collar
  if (!female && teal) for (const sx of [-1, 1]) parts.push(P(new THREE.BoxGeometry(0.01, 0.025, 0.07).translate(sx * 0.07, 0.21, 0.17), '#0f5a3a', '#2fa060')); // green eye stripe
  const root = new THREE.Group();
  root.add(M(parts));
  root.scale.setScalar(teal ? 0.68 : 1);
  return { root };
}

/**
 * Birds that walk about the foreshore, built the same way as the crow (a body that can bob and
 * peck, and two wings that fold and flap). Faces +z.
 */
function walker(spec) {
  const g = new THREE.Group();
  const k = spec.size;
  const parts = [
    P(new THREE.IcosahedronGeometry(0.13 * k, 1).scale(0.8, 0.75, 1.35), ...spec.body),
    P(new THREE.CylinderGeometry(0.03 * k * spec.neckW, 0.045 * k * spec.neckW, 0.14 * k * spec.neckL, 6).translate(0, 0.1 * k + 0.07 * k * spec.neckL, 0.1 * k), ...spec.neck),
    P(new THREE.IcosahedronGeometry(0.055 * k, 1).translate(0, 0.1 * k + 0.14 * k * spec.neckL, 0.13 * k), ...spec.head),
    P(new THREE.ConeGeometry(0.018 * k * spec.billW, 0.07 * k * spec.billL, 4).rotateX(Math.PI / 2).translate(0, 0.095 * k + 0.14 * k * spec.neckL, 0.2 * k + 0.02 * k * spec.billL), ...spec.bill),
    P(new THREE.BoxGeometry(0.09 * k, 0.02 * k, 0.14 * k * spec.tailL).translate(0, 0.01 * k, -0.2 * k - 0.05 * k * spec.tailL), ...spec.tail),
    P(new THREE.CylinderGeometry(0.008 * k, 0.008 * k, 0.12 * k * spec.legL, 4).translate(-0.035 * k, -0.14 * k, 0), ...spec.legs),
    P(new THREE.CylinderGeometry(0.008 * k, 0.008 * k, 0.12 * k * spec.legL, 4).translate(0.035 * k, -0.14 * k, 0), ...spec.legs),
    ...(spec.extra ? spec.extra(k) : []),
  ];
  g.add(M(parts));
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.07 * k, 0.05 * k, 0);
    pivot.add(M([P(new THREE.BoxGeometry(0.34 * k, 0.014 * k, 0.15 * k).translate(side * 0.17 * k, 0, -0.02 * k), ...spec.wing)]));
    fold(pivot, side);
    g.add(pivot);
    wings.push(pivot);
  }
  g.position.y = 0.17 * k;
  const root = new THREE.Group();
  root.add(g);
  return { root, body: g, wings, baseY: 0.17 * k };
}
const WALKERS = {
  // Canada goose: brown-grey body, black neck and head with a white chin-strap
  'canada-goose': { size: 2.3, neckL: 1.15, neckW: 0.75, billL: 1, billW: 1.2, tailL: 1, legL: 0.75,
    body: ['#5a4a38', '#a8987a'], neck: ['#141414', '#2a2a2a'], head: ['#141414', '#2a2a2a'], bill: ['#141414', '#2a2a2a'],
    tail: ['#1a1a1a', '#3a3a3a'], legs: ['#1a1a1a', '#3a3a3a'], wing: ['#4a3a2a', '#8a7a5a'],
    extra: (k) => [-1, 1].map((sx) => P(new THREE.BoxGeometry(0.02 * k, 0.04 * k, 0.05 * k).translate(sx * 0.045 * k, 0.1 * k + 0.14 * k * 1.15 - 0.015 * k, 0.13 * k), '#f2f2ee', '#ffffff')) },
  // Egyptian goose: pale buff and grey-brown, chestnut eye patches, pink bill and legs
  'egyptian-goose': { size: 2.0, neckL: 1.0, neckW: 0.75, billL: 0.9, billW: 1.1, tailL: 1, legL: 0.95,
    body: ['#8a6a4a', '#d8c09a'], neck: ['#c8b08a', '#e8d8b8'], head: ['#d8c8a8', '#f0e4cc'], bill: ['#c87a7a', '#f0a8a0'],
    tail: ['#1a1a1a', '#3a3a3a'], legs: ['#c87a6a', '#f0a090'], wing: ['#6a5040', '#f0f0ea'],
    extra: (k) => [-1, 1].map((sx) => P(new THREE.BoxGeometry(0.012 * k, 0.03 * k, 0.03 * k).translate(sx * 0.055 * k, 0.1 * k + 0.14 * k * 1.0 + 0.01 * k, 0.15 * k), '#6a2a14', '#9a4a24')) },
  // pied wagtail: tiny, black and white, very long tail that pumps up and down
  'pied-wagtail': { size: 0.55, neckL: 0.4, neckW: 1, billL: 0.6, billW: 0.6, tailL: 2.2, legL: 1,
    body: ['#1a1a1a', '#e8e8e4'], neck: ['#141414', '#2a2a2a'], head: ['#f2f2ee', '#1a1a1a'], bill: ['#141414', '#2a2a2a'],
    tail: ['#0f0f0f', '#2a2a2a'], legs: ['#141414', '#2a2a2a'], wing: ['#1a1a1a', '#5a5a5a'] },
  // kingfisher: small, electric blue back, orange underparts, a long dagger bill
  kingfisher: { size: 0.6, neckL: 0.3, neckW: 1.2, billL: 1.8, billW: 0.7, tailL: 0.5, legL: 0.5,
    body: ['#d8601a', '#1f8ad8'], neck: ['#1f6ab8', '#3fa8f0'], head: ['#1f5aa8', '#3fa0f0'], bill: ['#141414', '#2a2a2a'],
    tail: ['#1f5aa8', '#3fa0f0'], legs: ['#c8401a', '#f06030'], wing: ['#1f5a9a', '#2f9ae0'] },
};

/** Coot and moorhen: small dark waterbirds. Coot: sooty black with a white bill and forehead shield.
 * Moorhen: brown-black with a red shield and yellow-tipped bill, a white line along the flank. */
function rail(species) {
  const coot = species === 'coot';
  const parts = [
    P(new THREE.IcosahedronGeometry(0.12, 1).scale(0.85, 0.65, 1.25).translate(0, 0.05, 0), ...(coot ? ['#0f0f12', '#2a2a30'] : ['#2a2420', '#4a4030'])),
    P(new THREE.IcosahedronGeometry(0.055, 1).translate(0, 0.16, 0.11), ...(coot ? ['#0b0b0e', '#22222a'] : ['#1a1a20', '#3a3a44'])),
    P(new THREE.ConeGeometry(0.018, 0.06, 4).rotateX(Math.PI / 2).translate(0, 0.15, 0.18), ...(coot ? ['#d8d8d4', '#ffffff'] : ['#c8a020', '#f0d040'])),
    P(new THREE.BoxGeometry(0.03, 0.04, 0.02).translate(0, 0.18, 0.155), ...(coot ? ['#e8e8e4', '#ffffff'] : ['#a81414', '#e83020'])), // the shield
  ];
  if (!coot) {
    for (const sx of [-1, 1]) parts.push(P(new THREE.BoxGeometry(0.01, 0.012, 0.12).translate(sx * 0.095, 0.08, 0), '#e8e8e4', '#ffffff'));
    parts.push(P(new THREE.BoxGeometry(0.06, 0.04, 0.03).translate(0, 0.1, -0.15), '#f2f2ee', '#ffffff')); // white under the tail
  }
  const root = new THREE.Group();
  root.add(M(parts));
  return { root };
}

/** Tufted duck: a diving duck. Drake: black with bright white flanks, a yellow eye and a droopy tuft. */
function tufted() {
  const root = new THREE.Group();
  root.add(M([
    P(new THREE.IcosahedronGeometry(0.15, 1).scale(0.8, 0.5, 1.3).translate(0, 0.05, 0), '#0f0f12', '#2a2a30'),
    P(new THREE.BoxGeometry(0.22, 0.07, 0.24).translate(0, 0.05, 0), '#e8e8e4', '#ffffff'), // white flanks
    P(new THREE.IcosahedronGeometry(0.07, 1).translate(0, 0.18, 0.15), '#14101e', '#3a2a5a'),
    P(new THREE.BoxGeometry(0.045, 0.02, 0.07).translate(0, 0.16, 0.24), '#6a7a8a', '#a0b0c0'),
    P(new THREE.BoxGeometry(0.02, 0.05, 0.06).rotateX(0.5).translate(0, 0.22, 0.07), '#0f0f12', '#2a2a30'), // the tuft
    P(new THREE.BoxGeometry(0.012, 0.012, 0.012).translate(0.05, 0.2, 0.19), '#e8c020', '#ffe040'),
    P(new THREE.BoxGeometry(0.012, 0.012, 0.012).translate(-0.05, 0.2, 0.19), '#e8c020', '#ffe040'),
  ]));
  return { root };
}

/** Peregrine falcon: slate-blue back, barred pale front, black "moustache"; seen circling high. */
function peregrine() {
  const g = new THREE.Group();
  g.add(M([
    P(new THREE.IcosahedronGeometry(0.14, 1).scale(0.75, 0.7, 1.5), '#c9c4b6', '#4a5a6a'),
    P(new THREE.IcosahedronGeometry(0.07, 1).translate(0, 0.04, 0.2), '#1a1f2a', '#3a4450'),
    P(new THREE.ConeGeometry(0.02, 0.05, 4).rotateX(Math.PI / 2).translate(0, 0.03, 0.28), '#e8c020', '#2a2a2a'),
    P(new THREE.BoxGeometry(0.1, 0.02, 0.2).translate(0, 0, -0.28), '#3a4a5a', '#6a7a8a'),
  ]));
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.06, 0.02, 0);
    // long, pointed, swept-back wings
    pivot.add(M([P(new THREE.BoxGeometry(0.5, 0.015, 0.16).translate(side * 0.25, 0, 0).rotateY(side * 0.35), '#2a3a4a', '#5a6a7a')]));
    g.add(pivot);
    wings.push(pivot);
  }
  const root = new THREE.Group();
  root.add(g);
  root.scale.setScalar(1.3);
  return { root, body: g, wings };
}

/** Mute swan: white, gracefully curved neck, orange bill with a black knob, sitting on the water. Faces +z. */
function swan() {
  const root = new THREE.Group();
  // the neck: one smooth S-curve, thick at the base, rising from the front of the body
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.12, 0.3), new THREE.Vector3(0, 0.32, 0.36), new THREE.Vector3(0, 0.5, 0.3), new THREE.Vector3(0, 0.66, 0.34), new THREE.Vector3(0, 0.72, 0.4),
  ]);
  const neckGeo = new THREE.TubeGeometry(curve, 12, 0.042, 6);
  const neck = [P(neckGeo, '#e8e8e4', '#ffffff')];
  root.add(M([
    P(new THREE.IcosahedronGeometry(0.3, 1).scale(0.85, 0.55, 1.5).translate(0, 0.08, -0.05), '#d8d8d4', '#ffffff'),
    P(new THREE.IcosahedronGeometry(0.2, 1).scale(1.1, 0.6, 1).translate(0, 0.22, -0.2), '#e8e8e4', '#ffffff'), // raised wings ("busking")
    ...neck,
    P(new THREE.IcosahedronGeometry(0.06, 1).scale(1, 0.9, 1.4).translate(0, 0.72, 0.42), '#e8e8e4', '#ffffff'),
    P(new THREE.ConeGeometry(0.025, 0.12, 4).rotateX(Math.PI / 2).translate(0, 0.7, 0.53), '#c8501a', '#f07a2a'),
    P(new THREE.BoxGeometry(0.03, 0.03, 0.03).translate(0, 0.73, 0.47), '#0b0b0b', '#1b1b1b'), // the black knob
  ]));
  return { root };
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

/** Little egret: a small, pure white heron with a black bill and black legs with yellow feet. */
function egret() {
  const h = heron({ white: true });
  h.root.scale.setScalar(0.62);
  return h;
}

/** Grey heron: long legs, S-necked, dagger bill. Faces +z. */
function heron({ white = false } = {}) {
  // the little egret reuses this shape in white
  const W = white ? { body: ['#e8e8e4', '#ffffff'], neck: ['#f2f2ee', '#ffffff'], bill: ['#141414', '#2a2a2a'], legs: ['#141414', '#2a2a2a'], wing: ['#e8e8e4', '#ffffff'], tip: ['#dcdcd8', '#f2f2ee'] } : null;
  const C = (key, x, y) => (W ? W[key] : [x, y]);
  const root = new THREE.Group();
  root.add(M([
    P(new THREE.CylinderGeometry(0.012, 0.012, 0.55, 4).translate(-0.05, 0.27, 0), ...C('legs', '#8a7a5a', '#b0a07a')),
    P(new THREE.CylinderGeometry(0.012, 0.012, 0.55, 4).translate(0.05, 0.27, 0), ...C('legs', '#8a7a5a', '#b0a07a')),
    P(new THREE.IcosahedronGeometry(0.2, 1).scale(0.7, 0.75, 1.3).translate(0, 0.72, -0.02), ...C('body', '#7a8288', '#b9bfc3')),
    P(new THREE.CylinderGeometry(0.035, 0.045, 0.35, 6).rotateX(-0.35).translate(0, 0.98, 0.12), ...C('neck', '#c9ccce', '#e8eaea')),
    P(new THREE.IcosahedronGeometry(0.06, 1).translate(0, 1.16, 0.2), '#e8eaea', '#ffffff'),
    P(new THREE.BoxGeometry(0.02, 0.015, 0.06).translate(0, 1.2, 0.17), '#1b1b1b', '#2b2b2b'),
    P(new THREE.ConeGeometry(0.02, 0.18, 4).rotateX(Math.PI / 2).translate(0, 1.15, 0.33), ...C('bill', '#c9a21f', '#e8c23a')),
  ]));
  const standing = root.children[0];
  // in flight a heron tucks its neck back into an S, trails its legs and rows along on huge,
  // bowed grey wings with dark flight feathers
  const flying = new THREE.Group();
  flying.position.y = 0.72;
  flying.add(M([
    P(new THREE.IcosahedronGeometry(0.2, 1).scale(0.65, 0.6, 1.35), ...C('body', '#7a8288', '#b9bfc3')),
    P(new THREE.IcosahedronGeometry(0.07, 1).scale(1, 1, 1.2).translate(0, 0.06, 0.27), ...C('neck', '#c9ccce', '#e8eaea')),  // tucked neck
    P(new THREE.IcosahedronGeometry(0.055, 1).translate(0, 0.08, 0.36), '#e8eaea', '#ffffff'),                   // head
    P(new THREE.BoxGeometry(0.018, 0.014, 0.05).translate(0, 0.12, 0.34), '#1b1b1b', '#2b2b2b'),
    P(new THREE.ConeGeometry(0.02, 0.18, 4).rotateX(Math.PI / 2).translate(0, 0.06, 0.5), ...C('bill', '#c9a21f', '#e8c23a')),
    P(new THREE.CylinderGeometry(0.011, 0.011, 0.55, 4).rotateX(Math.PI / 2).translate(-0.035, -0.03, -0.52), ...C('legs', '#8a7a5a', '#b0a07a')), // trailing legs
    P(new THREE.CylinderGeometry(0.011, 0.011, 0.55, 4).rotateX(Math.PI / 2).translate(0.035, -0.03, -0.52), ...C('legs', '#8a7a5a', '#b0a07a')),
  ]));
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.1, 0.05, 0.02);
    pivot.add(M([
      P(new THREE.BoxGeometry(0.5, 0.02, 0.4).translate(side * 0.25, 0, 0), ...C('wing', '#6f777d', '#a9b0b5')),        // inner wing
      P(new THREE.BoxGeometry(0.42, 0.018, 0.34).rotateZ(side * -0.18).translate(side * 0.7, -0.04, -0.02), ...C('tip', '#2a2e32', '#4a5056')), // dark outer flight feathers
      P(new THREE.BoxGeometry(0.5, 0.022, 0.08).translate(side * 0.25, 0.005, 0.17), ...C('neck', '#c9ccce', '#e8eaea')), // pale leading edge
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
      // black-headed gulls are the commonest on the London river; herring gulls are bigger and fewer
      const species = r() < 0.62 ? 'blackheaded' : 'herring';
      for (let i = 0; i < n; i++) {
        const c = gull(r() < 0.85 ? species : (species === 'herring' ? 'blackheaded' : 'herring'));
        c.kind = 'gull';
        c.species = c.root.scale.x < 1 ? 'black-headed-gull' : 'herring-gull';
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
        c.species = 'feral-pigeon';
        c.s = sc + (r() - 0.5) * 6; c.side = side; c.wAbs = 1.5 + r() * 6;
        c.yaw = r() * Math.PI * 2; c.state = 'stand'; c.t = r() * 10;
        list.push(c);
      }
    }
    if (r() < 0.35) {
      const c = heron();
      c.kind = 'heron'; c.species = 'grey-heron'; c.s = s0 + r() * 100; c.side = side; c.wOff = 1.2; c.yaw = r() * Math.PI * 2; c.state = 'stand';
      list.push(c);
    }
    // little egrets: still uncommon on the tidal Thames, but spreading
    if (r() < 0.09) {
      const c = egret();
      c.kind = 'heron'; c.species = 'little-egret'; c.s = s0 + r() * 100; c.side = side; c.wOff = 0.8; c.yaw = r() * Math.PI * 2; c.state = 'stand';
      list.push(c);
    }
    // carrion crows strutting along the strandline in ones and twos
    if (r() < 0.35) {
      const sc = s0 + r() * 100;
      const n = 1 + Math.floor(r() * 2.5);
      for (let i = 0; i < n; i++) {
        const c = crow();
        c.kind = 'crow'; c.species = 'carrion-crow';
        c.s = sc + (r() - 0.5) * 10; c.side = side; c.wAbs = 4 + r() * 12;
        c.yaw = r() * Math.PI * 2; c.state = 'stand'; c.t = r() * 10;
        list.push(c);
      }
    }
    // mallards (common all year) and teal (smaller, winter visitors, warier) dabbling at the water's edge
    if (r() < 0.4) {
      const teal = r() < 0.3;
      const sc = s0 + r() * 100;
      const n = teal ? 3 + Math.floor(r() * 5) : 2 + Math.floor(r() * 4);
      const dir = r() < 0.5 ? -1 : 1;
      for (let i = 0; i < n; i++) {
        const c = duck(teal ? 'teal' : 'mallard', r() < 0.45);
        c.kind = 'swan'; c.species = teal ? 'teal' : 'mallard'; // they paddle about like the swans
        c.s = sc + (r() - 0.5) * 8; c.side = side; c.wOff = 2 + r() * 7; c.dir = dir;
        c.yaw = 0; c.state = 'swim'; c.t = r() * 10;
        list.push(c);
      }
    }
    // geese grazing on the foreshore, a pied wagtail or two on the strandline, and (rarely) a
    // kingfisher on a post at the water's edge
    const walkers = (species, chance, nMin, nMax, place) => {
      if (r() > chance) return;
      const sc = s0 + r() * 100;
      const n = nMin + Math.floor(r() * (nMax - nMin + 1));
      for (let i = 0; i < n; i++) {
        const c = walker(WALKERS[species]);
        c.kind = 'crow'; c.species = species;
        c.s = sc + (r() - 0.5) * 10; c.side = side; place(c);
        c.yaw = r() * Math.PI * 2; c.state = 'stand'; c.t = r() * 10;
        list.push(c);
      }
    };
    walkers('canada-goose', 0.12, 4, 8, (c) => { c.wOff = -2 - r() * 8; });
    walkers('egyptian-goose', 0.12, 2, 4, (c) => { c.wOff = -1 - r() * 6; });
    walkers('pied-wagtail', 0.3, 1, 2, (c) => { c.wAbs = 3 + r() * 10; });
    walkers('kingfisher', 0.03, 1, 1, (c) => { c.wOff = -0.4; });
    // coots, moorhens and tufted ducks on the water close in
    const swimmers = (species, make, chance, nMin, nMax) => {
      if (r() > chance) return;
      const sc = s0 + r() * 100, dir = r() < 0.5 ? -1 : 1;
      const n = nMin + Math.floor(r() * (nMax - nMin + 1));
      for (let i = 0; i < n; i++) {
        const c = make();
        c.kind = 'swan'; c.species = species;
        c.s = sc + (r() - 0.5) * 8; c.side = side; c.wOff = 2 + r() * 8; c.dir = dir;
        c.yaw = 0; c.state = 'swim'; c.t = r() * 10;
        list.push(c);
      }
    };
    swimmers('coot', () => rail('coot'), 0.15, 1, 3);
    swimmers('moorhen', () => rail('moorhen'), 0.12, 1, 2);
    swimmers('tufted-duck', tufted, 0.1, 2, 5);
    // a peregrine circling high over the riverside, now and then
    if (r() < 0.04) {
      const c = peregrine();
      c.kind = 'raptor'; c.species = 'peregrine'; c.state = 'fly';
      const p = at(s0 + 50, -40, side);
      c.cx = p.x; c.cz = p.z; c.cy = 45 + r() * 30; c.rad = 25 + r() * 25; c.ang = r() * Math.PI * 2; c.t = r() * 10;
      list.push(c);
    }
    // mute swans, a pair paddling along close to the shore
    if (r() < 0.22) {
      const sc = s0 + r() * 100;
      for (let i = 0; i < (r() < 0.7 ? 2 : 1); i++) {
        const c = swan();
        c.kind = 'swan'; c.species = 'mute-swan';
        c.s = sc + i * 2.5; c.side = side; c.wOff = 7 + r() * 6 + i * 1.5; c.dir = r() < 0.5 ? -1 : 1;
        c.yaw = 0; c.state = 'swim'; c.t = r() * 10;
        list.push(c);
      }
    }
    if (r() < 0.25) {
      const c = cormorant();
      c.kind = 'cormorant'; c.species = 'cormorant'; c.s = s0 + r() * 100; c.side = side; c.wOff = -2; c.yaw = r() * Math.PI * 2; c.state = 'stand';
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
            const lvl = level();
            c.root.position.set(p.x, c.kind === 'swan' ? Math.max(p.y, lvl - 0.02) + Math.sin(time * 1.1 + c.t) * 0.02 : Math.max(p.y, lvl - (c.kind === 'heron' ? 0.25 : 0)), p.z);
            c.home = c.home || { ...p };
          }
          const dist = Math.hypot(c.root.position.x - player.x, c.root.position.z - player.z);
          if (c.kind === 'gull' || c.kind === 'pigeon' || c.kind === 'crow') {
            const pig = c.kind === 'pigeon' || c.kind === 'crow';
            if (c.state === 'stand') {
              c.root.rotation.y = c.yaw;
              c.t += dt;
              if (pig) {
                // bob and peck at the ground, shuffling round now and then
                const peck = Math.max(0, Math.sin(c.t * 3.1)) ** 6;
                c.body.rotation.x = peck * 0.7;
                c.body.position.y = (c.baseY ?? (c.kind === 'crow' ? 0.17 : 0.14)) - peck * 0.03;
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
          } else if (c.kind === 'raptor') {
            // soaring in wide circles, with a few quick wingbeats now and then
            c.ang += dt * 0.22;
            c.root.position.set(c.cx + Math.cos(c.ang) * c.rad, c.cy + Math.sin(c.ang * 0.7) * 4, c.cz + Math.sin(c.ang) * c.rad);
            c.root.rotation.set(0, -c.ang, 0.35);
            const beat = Math.sin(time * 0.5 + c.t) > 0.85 ? Math.sin(time * 18) * 0.5 : 0.05;
            c.wings[0].rotation.z = beat; c.wings[1].rotation.z = -beat;
          } else if (c.kind === 'swan') {
            // paddle slowly along the shore, turning back now and then
            c.s += c.dir * 0.35 * dt;
            if (Math.sin(time * 0.05 + c.t) > 0.995) c.dir *= -1;
            c.root.rotation.y = c.yaw = (c.dir > 0 ? 0 : Math.PI) + headingYaw(c.s) + Math.sin(time * 0.3 + c.t) * 0.15;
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
    /** Birds near the player that can be watched (clicked on): { creature, species }. */
    get birds() { return [...flocks.values()].flat().filter((c) => c.species); },
    /** Debug: everything currently out on the foreshore. */
    get creatures() { return [...flocks.values()].flat(); },
    /** Debug: bring the seal up now. */
    seal() { nextSeal = 0; },
  };
}

/** A bird's model by species id, for the birdwatching card pictures. */
export function birdModel(species) {
  switch (species) {
    case 'black-headed-gull': return gull('blackheaded').root;
    case 'herring-gull': return gull('herring').root;
    case 'feral-pigeon': return pigeon().root;
    case 'carrion-crow': return crow().root;
    case 'grey-heron': return heron().root;
    case 'little-egret': return egret().root;
    case 'cormorant': return cormorant().root;
    case 'mute-swan': return swan().root;
    case 'mallard': return duck('mallard').root;
    case 'canada-goose': case 'egyptian-goose': case 'pied-wagtail': case 'kingfisher': return walker(WALKERS[species]).root;
    case 'coot': return rail('coot').root;
    case 'moorhen': return rail('moorhen').root;
    case 'tufted-duck': return tufted().root;
    case 'peregrine': return peregrine().root;
    case 'teal': return duck('teal').root;
    default: return gull().root;
  }
}
