// More hand-built London landmarks: St Paul's, Tate Modern, the Oxo Tower, the Palace of Westminster
// (with Elizabeth Tower), Battersea Power Station, Somerset House, the Gherkin and HMS Belfast.
// Same recipe as landmarks.js: low-poly parts, a vertical colour gradient on each, box-projected UVs,
// merged into one mesh per material. Local axes: x along the river (downstream), y up, and z towards
// the land on the south bank / towards the river on the north bank (see addMoreLandmarks).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, heightGradient, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeSoftTexture, makeGlassFacadeTexture, makeStoneBlockTexture, makeWindowTexture } from './textures.js';
import { mulberry32 } from './noise.js';
import { RIVER, toRiver, frameAt } from './river.js';
import { WALL_TOP } from './terrain.js';
import { glowPoints, onNightLevel } from './lamps.js';

const ORIGIN = { lat: 51.49, lon: -0.15 };
const KX = 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const KZ = 110574;
const proj = (lat, lon) => [(lon - ORIGIN.lon) * KX, -(lat - ORIGIN.lat) * KZ];
const SQ2 = Math.SQRT2;

// ------------------------------------------------------------------ helpers
const clean = (g) => {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) n.deleteAttribute(k);
  return n;
};
function canvasTex(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function paintBricks(x, w, seed) {
  x.fillStyle = '#b8b8b8';
  x.fillRect(0, 0, w, w);
  const rand = mulberry32(seed);
  const rows = 8, bh = w / rows, bw = w / 4;
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? bw / 2 : 0;
    for (let c = -1; c < 5; c++) {
      const t = 196 + rand() * 50;
      x.fillStyle = `rgb(${t},${(t * 0.96) | 0},${(t * 0.93) | 0})`;
      x.fillRect(c * bw + off + 1, r * bh + 1, bw - 2, bh - 2);
    }
  }
}
const brickTexture = () => canvasTex(128, 128, (x, w) => paintBricks(x, w, 5));
/** Brick with a grid of diamond perforations: the twisted lattice of Tate's Switch House. */
const latticeTexture = () => canvasTex(128, 128, (x, w) => {
  paintBricks(x, w, 9);
  x.fillStyle = 'rgba(22,14,12,0.88)';
  const n = 4, c = w / n, hs = c * 0.34;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const cx = (i + 0.5) * c, cy = (j + 0.5) * c;
    x.beginPath(); x.moveTo(cx, cy - hs * 1.3); x.lineTo(cx + hs, cy); x.lineTo(cx, cy + hs * 1.3); x.lineTo(cx - hs, cy); x.closePath(); x.fill();
  }
});
/** Pale blue-green glass with a fine pane grid and six dark bands spiralling up the tower. */
const gherkinTexture = () => canvasTex(256, 256, (x, w) => {
  x.fillStyle = '#a6c9cc';
  x.fillRect(0, 0, w, w);
  x.strokeStyle = 'rgba(70,105,112,0.4)';
  x.lineWidth = 1;
  for (let i = 0; i <= 16; i++) {
    x.beginPath(); x.moveTo(i * w / 16, 0); x.lineTo(i * w / 16, w); x.stroke();
    x.beginPath(); x.moveTo(0, i * w / 16); x.lineTo(w, i * w / 16); x.stroke();
  }
  x.fillStyle = '#17353f';
  for (let k = 0; k < 6; k++) for (const dx of [-w, 0, w]) {
    const x0 = (k * w) / 6 + dx;
    x.beginPath(); x.moveTo(x0, 0); x.lineTo(x0 + 16, 0); x.lineTo(x0 + 16 + w, w); x.lineTo(x0 + w, w); x.closePath(); x.fill();
  }
});
/** O / X / O stacked, glowing red, as on each face of the Oxo Tower. */
const oxoTexture = () => canvasTex(128, 416, (x, w, h) => {
  x.fillStyle = '#26110f';
  x.fillRect(0, 0, w, h);
  x.fillStyle = '#ff4a38';
  x.font = 'bold 112px sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  ['O', 'X', 'O'].forEach((ch, i) => x.fillText(ch, w / 2, i * 144 + 64));
});

let T = null;
function tex() {
  if (!T) {
    T = { soft: makeSoftTexture(), glass: makeGlassFacadeTexture(), win: makeWindowTexture(), stone: makeStoneBlockTexture(), brick: brickTexture(), lattice: latticeTexture() };
  }
  return T;
}
const mat = (map, o = {}) => surfaceMaterial(map, { roughness: 0.8, ...o });
/** Warm floodlight / lit-window glow that fades in with the dusk level. */
const nightGlow = (m, colour, k) => {
  m.emissive = new THREE.Color(colour);
  onNightLevel((L) => { m.emissiveIntensity = L * k; });
};

/** A list of geometries that will be merged into one mesh. y is the BOTTOM of each part. */
class Parts {
  constructor() { this.l = []; this.xf = null; }
  add(g, a, b = a, uv = 3) {
    if (this.xf) g.applyMatrix4(this.xf);
    boxUV(g, uv);
    verticalGradient(g, a, b, 0.03);
    this.l.push(clean(g));
    return this;
  }
  box(w, h, d, x, y, z, c, uv = 3, ry = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (ry) g.rotateY(ry);
    return this.add(g.translate(x, y + h / 2, z), c[0], c[1], uv);
  }
  cyl(rt, rb, h, x, y, z, c, seg = 8, uv = 3, sz = 1) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg);
    if (sz !== 1) g.scale(1, 1, sz);
    return this.add(g.translate(x, y + h / 2, z), c[0], c[1], uv);
  }
  /** Square frustum (half-width hwTop at the top, hwBot at the bottom), optional squash and twist. */
  cyl4(hwTop, hwBot, h, x, y, z, c, uv = 3, ry = 0, sx = 1, sz = 1) {
    const g = new THREE.CylinderGeometry(hwTop * SQ2, hwBot * SQ2, h, 4, 1);
    g.rotateY(Math.PI / 4).scale(sx, 1, sz);
    if (ry) g.rotateY(ry);
    return this.add(g.translate(x, y + h / 2, z), c[0], c[1], uv);
  }
  pyr(half, h, x, y, z, c, uv = 3) { return this.cyl4(0, half, h, x, y, z, c, uv); }
  /** Gable-roof prism with its ridge along x (or along z when ry = PI/2). W = width, H = ridge height. */
  prism(len, W, H, x, y, z, c, ry = 0, uv = 4) {
    const g = new THREE.CylinderGeometry(1, 1, len, 3);
    g.rotateY(Math.PI / 2).rotateZ(Math.PI / 2).scale(1, H / 1.5, W / 1.7320508);
    if (ry) g.rotateY(ry);
    return this.add(g.translate(x, y + H / 3, z), c[0], c[1], uv);
  }
  ball(r, x, y, z, c, seg = 8) {
    return this.add(new THREE.IcosahedronGeometry(r, seg > 8 ? 2 : 1).translate(x, y, z), c[0], c[1], 1);
  }
  strut(a, b, r, c, seg = 4) {
    const d = new THREE.Vector3().subVectors(b, a);
    const g = new THREE.CylinderGeometry(r, r, d.length(), seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    return this.add(g, c[0], c[1], 1);
  }
  mesh(material, group) {
    if (!this.l.length) return null;
    const g = mergeGeometries(this.l);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, material);
    m.castShadow = false;
    m.receiveShadow = true;
    if (group) group.add(m);
    return m;
  }
  get tris() { return this.l.reduce((n, g) => n + g.attributes.position.count / 3, 0); }
}

const STONE = ['#b6ac8e', '#e4dcc4'];       // Portland stone
const SLATE = ['#454e52', '#6c777b'];
const GOLD = ['#8a6a18', '#e6bd40'];
const DARK = ['#16191b', '#2c3236'];
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ St Paul's Cathedral
/** Cruciform Portland-stone church (long axis along x), colonnaded drum, lead dome, lantern, gold ball and cross. */
export function stPauls() {
  const t = tex();
  const S = new Parts(), L = new Parts();
  const ST = ['#b5ae9a', '#e2ddcb'], LEAD = ['#4f5862', '#7c858e'];
  // nave, choir and transepts, with low lead roofs
  S.box(72, 30, 34, -54, 0, 0, ST, 5.5);
  S.box(44, 30, 34, 40, 0, 0, ST, 5.5);
  S.cyl(17, 17, 30, 62, 0, 0, ST, 12, 5.5); // the apse (the inner half is hidden in the choir)
  S.box(34, 30, 100, 0, 0, 0, ST, 5.5);
  S.box(73, 1.4, 35.4, -54, 30, 0, ST, 4); S.box(45, 1.4, 35.4, 40, 30, 0, ST, 4); S.box(35.4, 1.4, 101.4, 0, 30, 0, ST, 4);
  L.prism(70, 24, 6, -54, 31.4, 0, LEAD); L.prism(42, 24, 6, 40, 31.4, 0, LEAD); L.prism(98, 24, 6, 0, 31.4, 0, LEAD, Math.PI / 2);
  // transept porticos (north and south)
  for (const sz of [-1, 1]) {
    const z = sz * 54;
    S.box(26, 1, 9, 0, 0, z - sz * 0.5, ST, 4);
    for (let x = -10.5; x <= 10.6; x += 4.2) S.cyl(0.85, 0.95, 15, x, 1, z + sz * 2.8, ST, 8, 3);
    S.box(26, 2, 9, 0, 16, z - sz * 0.5, ST, 4);
    S.prism(8, 28, 7, 0, 18, z - sz * 0.5, ST, Math.PI / 2);
  }
  // west front: two tiers of paired columns under a pediment
  S.box(8, 1, 34, -93, 0, 0, ST, 4);
  for (let z = -14.9; z <= 15; z += 2.7) S.cyl(0.85, 0.95, 12, -94, 1, z, ST, 8, 3);
  S.box(6, 1.8, 34, -93, 13, 0, ST, 4);
  for (let z = -9.5; z <= 9.6; z += 2.7) S.cyl(0.75, 0.8, 9, -93, 14.8, z, ST, 8, 3);
  S.box(5, 1.6, 22, -92.5, 23.8, 0, ST, 4);
  S.prism(5, 24, 8, -92.5, 25.4, 0, ST);
  // baroque west towers
  for (const sz of [-1, 1]) {
    const z = sz * 21.5, x = -84;
    S.box(12, 38, 12, x, 0, z, ST, 5.5);
    S.box(13, 1.4, 13, x, 38, z, ST, 4);
    S.box(10, 10, 10, x, 39.4, z, ST, 5);
    for (const [cx, cz] of [[-4.6, -4.6], [4.6, -4.6], [-4.6, 4.6], [4.6, 4.6]]) S.cyl(0.55, 0.55, 10, x + cx, 39.4, z + cz, ST, 6, 2);
    S.box(11, 1.2, 11, x, 49.4, z, ST, 4);
    S.cyl(3.9, 4.2, 6, x, 50.6, z, ST, 8, 4);
    L.add(new THREE.SphereGeometry(3.9, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.2, 1).translate(x, 56.6, z), LEAD[0], LEAD[1], 3);
    S.cyl(0.1, 0.4, 4, x, 61, z, ST, 6, 1);
    S.ball(0.6, x, 65.2, z, GOLD);
  }
  // the great dome: octagonal pedestal, colonnaded drum, lead dome, stone lantern, gold ball and cross
  S.cyl(21, 22, 8, 0, 30, 0, ST, 8, 5.5);
  S.cyl(16.6, 16.6, 18, 0, 38, 0, ST, 16, 5.5);
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    S.cyl(0.55, 0.6, 11, Math.cos(a) * 17.6, 38, Math.sin(a) * 17.6, ST, 6, 2);
  }
  S.cyl(18.4, 18.4, 1.8, 0, 49, 0, ST, 16, 4);
  S.cyl(17.6, 17.6, 1.4, 0, 56, 0, ST, 16, 4);
  L.add(new THREE.SphereGeometry(15.8, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.25, 1).translate(0, 57.4, 0), LEAD[0], LEAD[1], 4);
  S.cyl(4.4, 4.8, 16, 0, 75.5, 0, ST, 8, 3);
  S.cyl(5.2, 5.2, 1, 0, 90.5, 0, ST, 8, 3);
  L.cyl(0.4, 4.4, 6, 0, 91.5, 0, LEAD, 8, 3);
  S.ball(2.1, 0, 99, 0, GOLD, 12);
  S.box(0.7, 11, 0.7, 0, 100, 0, GOLD, 1);
  S.box(0.7, 0.7, 5.4, 0, 105.6, 0, GOLD, 1);
  S.box(5.4, 0.7, 0.7, 0, 105.6, 0, GOLD, 1);

  const g = new THREE.Group();
  const stoneM = mat(t.win, { roughness: 0.85 });
  const leadM = mat(t.soft, { roughness: 0.55, metalness: 0.15 });
  nightGlow(stoneM, '#a07c46', 0.34);
  nightGlow(leadM, '#7a6038', 0.25);
  S.mesh(stoneM, g); L.mesh(leadM, g);
  g.userData.tris = S.tris + L.tris;
  return g;
}

// ------------------------------------------------------------------ Tate Modern
/** Bankside power station (river at local -z): brick hall, 99 m chimney with a light box, twisted Switch House behind. */
export function tateModern() {
  const t = tex();
  const B = new Parts(), W = new Parts(), LX = new Parts(), LB = new Parts();
  const BR = ['#3f2a20', '#6b4836'];
  B.box(200, 24, 30, 0, 0, -22, BR, 3.2);          // turbine hall, on the river side
  B.box(200, 36, 38, 0, 0, 12, BR, 3.2);           // boiler house, taller, behind it
  B.box(202, 1.2, 31, 0, 24, -22, ['#2c1d17', '#4a3226'], 3);
  B.box(202, 1.4, 39, 0, 36, 12, ['#2c1d17', '#4a3226'], 3);
  for (let x = -99; x <= 99; x += 9) B.box(1.6, 24, 1, x, 0, -37.4, ['#4a3226', '#74503c'], 2);   // piers between the windows
  for (let x = -99; x <= 99; x += 9) B.box(1.6, 36, 1, x, 0, -7.4, ['#4a3226', '#74503c'], 2);
  // tall slit windows along the river front, and a long glazed light-beam on the roof
  for (let x = -94.5; x <= 95; x += 4.5) W.box(1.4, 15, 0.5, x, 6.5, -37.35, DARK, 2);
  for (let x = -94.5; x <= 95; x += 6) W.box(1.4, 12, 0.5, x, 38.5 - 14, -7.35, DARK, 2);
  LB.box(190, 2.6, 7, 0, 25.2, -28, ['#aebfc6', '#dbe8ec'], 3);
  LB.box(190, 2.6, 8, 0, 37.4, 12, ['#aebfc6', '#dbe8ec'], 3);
  // the chimney, tapering to a glazed light box
  B.cyl4(5.4, 6.8, 91, 0, 0, -4, BR, 4);
  B.box(11.6, 1.2, 11.6, 0, 91, -4, ['#2c1d17', '#4a3226'], 3);
  LB.box(8.4, 7.6, 8.4, 0, 92.2, -4, ['#c9d6da', '#f2f6f6'], 3);
  B.box(9.4, 0.9, 9.4, 0, 99.8, -4, ['#2c1d17', '#4a3226'], 3);
  // Switch House: eleven twisting, tapering layers of perforated brick
  const n = 11;
  for (let i = 0; i < n; i++) {
    const hb = 15 - (7 * i) / n, ht = 15 - (7 * (i + 1)) / n;
    LX.cyl4(ht, hb, 6.1, 14, i * 6, 50, ['#3a261d', '#684634'], 5, i * 0.048, 1.3, 1);
  }
  LX.cyl4(7.2, 7.6, 1.6, 14, n * 6, 50, ['#2c1d17', '#4a3226'], 3, n * 0.048, 1.3, 1);

  const g = new THREE.Group();
  B.mesh(mat(t.brick, { roughness: 0.9 }), g);
  LX.mesh(mat(t.lattice, { roughness: 0.9 }), g);
  const slit = mat(t.glass, { roughness: 0.25, metalness: 0.3 });
  nightGlow(slit, '#ffc878', 0.75);
  W.mesh(slit, g);
  const box = mat(t.glass, { roughness: 0.3 });
  nightGlow(box, '#fff0c8', 0.8);
  LB.mesh(box, g);
  g.userData.tris = B.tris + LX.tris + W.tris + LB.tris;
  return g;
}

// ------------------------------------------------------------------ Oxo Tower
/** Riverside wharf (river at local -z) with the 67 m tower and glowing OXO windows on all four faces. */
export function oxoTower() {
  const t = tex();
  const B = new Parts(), R = new Parts();
  const BR = ['#a35c40', '#d09a78'];
  B.box(70, 30, 30, 0, 0, 8, BR, 3.4);
  B.box(71, 1.2, 31, 0, 30, 8, ['#8a8068', '#c9c0a4'], 3);
  B.box(30, 5, 14, -14, 31, 10, ['#b9b4a2', '#e2ddcb'], 4);       // rooftop restaurant
  // the tower: stepped, with a pyramid cap
  B.box(12, 46, 12, 0, 0, -12, ['#b08566', '#dcc0a4'], 3.4);
  B.box(13.2, 1.6, 13.2, 0, 46, -12, ['#8a8068', '#c9c0a4'], 3);
  B.box(10.4, 8, 10.4, 0, 47.6, -12, ['#b08566', '#dcc0a4'], 3.4);
  B.box(11.4, 1.2, 11.4, 0, 55.6, -12, ['#8a8068', '#c9c0a4'], 3);
  R.pyr(4.6, 6, 0, 56.8, -12, SLATE);
  R.cyl(0.1, 0.3, 4.4, 0, 62.8, -12, ['#a08040', '#d8b04a'], 4, 1);
  const g = new THREE.Group();
  B.mesh(mat(t.win, { roughness: 0.85 }), g);
  R.mesh(mat(t.soft), g);
  // O X O on every face, red and glowing after dark
  const letters = new THREE.MeshBasicMaterial({ map: oxoTexture(), color: '#8d7370' });
  const dim = new THREE.Color('#8d7370'), lit = new THREE.Color('#ffffff');
  onNightLevel((L) => letters.color.copy(dim).lerp(lit, L));
  for (let k = 0; k < 4; k++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 16.2), letters);
    const a = (k * Math.PI) / 2;
    p.rotation.y = a;
    p.position.set(Math.sin(a) * 6.06, 37, -12 + Math.cos(a) * 6.06);
    g.add(p);
  }
  // lit wharf windows
  const lights = [];
  const rand = mulberry32(11);
  for (let x = -32; x <= 32; x += 3.4) for (let y = 4; y < 29; y += 3.4) if (rand() < 0.35) lights.push([x, y, -7.4]);
  g.add(glowPoints(lights, 'warm'));
  g.userData.tris = B.tris + R.tris + 8;
  return g;
}

// ------------------------------------------------------------------ Palace of Westminster
/** Elizabeth Tower ("Big Ben"), built around the existing clock faces: 12 m square, belfry, steep spire. */
function elizabethTower(S, D, R) {
  const SA = ['#b39a62', '#dac68c'], SB = ['#a38c58', '#cdb87e'];
  S.box(13.6, 5, 13.6, 0, 0, 0, SB, 5);
  S.box(12, 44, 12, 0, 5, 0, SA, 4);
  S.box(12.8, 1.4, 12.8, 0, 48, 0, SB, 3);
  S.box(12, 13, 12, 0, 49.4, 0, SA, 4);
  for (const [cx, cz] of [[-5.6, -5.6], [5.6, -5.6], [-5.6, 5.6], [5.6, 5.6]]) {
    S.box(1.6, 57, 1.6, cx, 5, cz, SB, 2);
    S.box(1.3, 14, 1.3, cx, 63, cz, SB, 2);
    R.pyr(0.9, 4, cx, 77, cz, SLATE);
  }
  S.box(13.2, 1.6, 13.2, 0, 62, 0, SB, 3);
  S.box(10.4, 13, 10.4, 0, 63.6, 0, SA, 4);
  S.box(11.6, 1.2, 11.6, 0, 76.6, 0, SB, 3);
  R.pyr(5.6, 15, 0, 77.8, 0, SLATE);
  R.cyl(0.08, 0.4, 3.5, 0, 92.8, 0, ['#a08040', '#d8b04a'], 4, 1);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2, s = Math.sin(a), c = Math.cos(a);
    // narrow slits up the shaft, and the belfry louvres
    for (const y of [11, 23, 35]) {
      const g = new THREE.BoxGeometry(1, 4.2, 0.3).translate(0, y + 2.1, 6.02).rotateY(a);
      D.add(g, DARK[0], DARK[1], 1);
    }
    for (const dx of [-2.4, 0, 2.4]) D.add(new THREE.BoxGeometry(1.4, 7, 0.3).translate(dx, 70, 5.22).rotateY(a), DARK[0], DARK[1], 1);
  }
}

/**
 * The Palace of Westminster in the frame of Elizabeth Tower: local x runs downstream (north), z towards the river.
 * (vtX, vtZ) is where Victoria Tower falls in that frame; the river front runs between the two towers.
 */
export function palaceOfWestminster(vtX, vtZ) {
  const t = tex();
  const Sw = new Parts(), Ss = new Parts(), Rf = new Parts(), D = new Parts();
  const SA = ['#b39a62', '#dac68c'], SB = ['#a38c58', '#cdb87e'];
  elizabethTower(Sw, D, Rf);

  // Victoria Tower: 24 m square, 98 m, corner turrets and a low crown
  {
    const x = vtX, z = vtZ;
    Sw.box(23.8, 76, 23.8, x, 0, z, SA, 5.5);
    Ss.box(25.4, 2, 25.4, x, 76, z, SB, 3);
    Sw.box(23, 8, 23, x, 78, z, SA, 5);
    Ss.box(24.6, 1.6, 24.6, x, 86, z, SB, 3);
    for (const [cx, cz] of [[-11.2, -11.2], [11.2, -11.2], [-11.2, 11.2], [11.2, 11.2]]) {
      Ss.cyl(1.9, 2.3, 86, x + cx, 0, z + cz, SB, 8, 2);
      Rf.cyl(0, 2.6, 7, x + cx, 86, z + cz, SLATE, 8, 2);
    }
    Rf.pyr(8, 5, x, 87.6, z, SLATE);
    Rf.cyl(0.1, 0.25, 5.5, x, 92.6, z, ['#7a7a7a', '#c0c0c0'], 4, 1);
    D.box(10, 15, 0.4, x, 0, z + 11.95, DARK, 2);       // the Sovereign's Entrance arch
  }

  // the long river front, slightly angled to run between the two towers, with Gothic bays, turrets and pinnacles
  const run = Math.hypot(-vtX, 6 - (vtZ + 11.9)), tilt = -Math.atan2(6 - (vtZ + 11.9), -vtX);
  const xf = new THREE.Matrix4().makeRotationY(tilt).premultiply(new THREE.Matrix4().makeTranslation(0, 0, 6));
  const xA = -run + 13, xB = -9, len = xB - xA, cx = (xA + xB) / 2;
  const frontPts = [];
  for (const P of [Sw, Ss, Rf, D]) P.xf = xf;
  Sw.box(len, 24, 40, cx, 0, -20, SA, 5.5);
  Ss.box(len + 1.4, 1.4, 41.4, cx, 24, -20, SB, 3);
  Ss.box(len, 2.2, 0.7, cx, 25.4, -0.5, SB, 3);
  Rf.prism(len - 4, 30, 12, cx, 26, -21, SLATE);
  Ss.box(len + 1, 3.2, 41, cx, 0, -20, ['#8f7c4c', '#b09b68'], 4);
  for (let x = xA + 10; x < xB - 6; x += 17) {
    Sw.box(10, 29, 2.2, x, 0, 1.1, SA, 5.5);
    for (const dx of [-5.8, 5.8]) {
      Ss.cyl(1.2, 1.5, 33, x + dx, 0, 1.4, SB, 6, 2);
      Rf.cyl(0, 1.9, 5, x + dx, 33, 1.4, SLATE, 6, 2);
    }
  }
  for (let x = xA + 2; x < xB; x += 4) {
    Ss.cyl(0.2, 0.3, 2.6, x, 25.4, -0.4, SB, 4, 1);
    Ss.pyr(0.5, 1.8, x, 28, -0.4, SB, 1);
  }
  // the Central Lobby tower: octagonal, with a slated spire (about 91 m)
  const tx = cx + 2, tz = -10;
  Sw.cyl(11.5, 12, 34, tx, 20, tz, SA, 8, 5.5);
  Ss.cyl(12.8, 12.8, 1.4, tx, 53.4, tz, SB, 8, 3);
  Sw.cyl(8.6, 9, 14, tx, 54.8, tz, SA, 8, 5);
  Ss.cyl(9.4, 9.4, 1.2, tx, 68.6, tz, SB, 8, 3);
  Rf.cyl(0.2, 8.6, 21.2, tx, 69.8, tz, SLATE, 8, 4);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    Ss.cyl(0.5, 0.7, 12, tx + Math.cos(a) * 10, 54.8, tz + Math.sin(a) * 10, SB, 5, 1);
  }
  for (const P of [Sw, Ss, Rf, D]) P.xf = null;
  // lit windows along the river front at night
  const v = new THREE.Vector3();
  for (let x = xA + 4; x < xB; x += 8.5) for (const y of [6.5, 13, 19.5]) frontPts.push(v.set(x, y, 0.4).applyMatrix4(xf).toArray());

  const g = new THREE.Group();
  const wall = mat(t.win, { roughness: 0.85 });
  const trim = mat(t.soft, { roughness: 0.8 });
  nightGlow(wall, '#a07a3c', 0.34);
  nightGlow(trim, '#8a6a34', 0.3);
  Sw.mesh(wall, g); Ss.mesh(trim, g); Rf.mesh(trim, g);
  D.mesh(mat(t.glass, { roughness: 0.3 }), g);
  g.add(glowPoints(frontPts, 'warm'));
  g.userData.tris = Sw.tris + Ss.tris + Rf.tris + D.tris;
  return g;
}

// ------------------------------------------------------------------ Battersea Power Station
/** Brick block with stepped ends and four white fluted chimneys (river at local -z). */
export function batterseaPowerStation() {
  const t = tex();
  const B = new Parts(), W = new Parts(), C = new Parts();
  const BR = ['#6a3a2a', '#9b6046'];
  B.box(112, 50, 84, 0, 0, 0, BR, 4);
  B.box(26, 40, 84, -67, 0, 0, BR, 4);
  B.box(26, 40, 84, 67, 0, 0, BR, 4);
  B.box(114, 2.4, 86, 0, 50, 0, ['#4a2a20', '#7a5040'], 3);
  B.box(27, 2, 86, -67, 40, 0, ['#4a2a20', '#7a5040'], 3);
  B.box(27, 2, 86, 67, 40, 0, ['#4a2a20', '#7a5040'], 3);
  B.box(112, 3, 80, 0, 52.4, 0, ['#5a3426', '#82523f'], 4);        // raised central roof
  for (const sz of [-1, 1]) {
    for (let x = -76; x <= 76; x += 5) {
      const h = Math.abs(x) < 56 ? 48 : 38;
      B.box(1.3, h, 0.9, x, 2, sz * 42.4, ['#4a2a20', '#82523f'], 2);
      if ((x + 76) % 10 === 0) W.box(2.4, h - 14, 0.3, x + 2.5, 8, sz * 42.15, DARK, 2);
    }
  }
  // chimneys: tapering 12-sided fluted shafts with banded caps, 103 m
  for (const [cx, cz] of [[-62, -34], [62, -34], [-62, 34], [62, 34]]) {
    C.cyl(5.8, 7.2, 94, cx, 0, cz, ['#d8d6cc', '#f2f0e8'], 12, 4);
    C.cyl(6.4, 6.4, 1.6, cx, 70, cz, ['#b9bcbc', '#d8dad8'], 12, 3);
    C.cyl(6.9, 6.9, 3, cx, 94, cz, ['#c8c8c2', '#ecebe4'], 12, 3);
    C.cyl(6.9, 6.9, 3, cx, 97, cz, ['#f2f0e8', '#fbfaf4'], 12, 3);
    C.cyl(6.0, 6.0, 3, cx, 100, cz, ['#8a8c8c', '#b4b6b4'], 12, 3);
  }
  const g = new THREE.Group();
  B.mesh(mat(t.brick, { roughness: 0.9 }), g);
  const slit = mat(t.glass, { roughness: 0.3 });
  nightGlow(slit, '#ffc070', 0.5);
  W.mesh(slit, g);
  const white = mat(t.soft, { roughness: 0.7 });
  nightGlow(white, '#d8d8c8', 0.18);
  C.mesh(white, g);
  g.userData.tris = B.tris + W.tris + C.tris;
  return g;
}

// ------------------------------------------------------------------ Somerset House
/** Neoclassical river front (river at local +z): arcaded base, columned centre with a dome, pedimented ends. */
export function somersetHouse() {
  const t = tex();
  const S = new Parts(), R = new Parts(), D = new Parts(), L = new Parts();
  const zf = 14;
  const ST = ['#c2b898', '#ece3c8'], RUS = ['#a89f84', '#cbc2a6'];
  S.box(240, 9, 32, 0, 0, zf - 16, RUS, 4);
  S.box(238, 17, 31.4, 0, 9, zf - 16, ST, 4.4);
  S.box(242, 1.2, 33.6, 0, 26, zf - 16, RUS, 3);
  S.box(240, 2.2, 0.6, 0, 27.2, zf - 0.6, ST, 2);
  R.prism(220, 28, 6, 0, 27.2, zf - 17, SLATE);
  // arches along the base
  for (let x = -105; x <= 105; x += 6) {
    D.box(3.2, 5.2, 0.5, x, 0.1, zf + 0.2, DARK, 1);
    D.add(new THREE.CylinderGeometry(1.6, 1.6, 0.5, 8, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(x, 5.3, zf + 0.2), DARK[0], DARK[1], 1);
  }
  // end pavilions
  for (const sx of [-1, 1]) {
    S.box(22, 30, 36, sx * 109, 0, zf - 17, ST, 4.4);
    S.box(23.4, 1.4, 37.4, sx * 109, 30, zf - 17, RUS, 3);
    S.prism(4, 24, 6, sx * 109, 31.4, zf + 1.4, ST, Math.PI / 2);
    R.prism(20, 26, 6, sx * 109, 31.4, zf - 18, SLATE);
    for (const cx of [-8, -2.7, 2.7, 8]) S.cyl(0.7, 0.8, 16, sx * 109 + cx, 10, zf + 1.6, ST, 8, 3);
  }
  // central pavilion with a six-column portico and pediment
  S.box(56, 30, 12, 0, 0, zf - 5, ST, 4.4);
  S.box(58, 1.4, 13, 0, 30, zf - 5, RUS, 3);
  for (let x = -17.5; x <= 17.6; x += 7) S.cyl(0.85, 0.95, 18, x, 9, zf + 2.2, ST, 8, 3);
  S.box(40, 2, 5, 0, 27, zf + 1.4, ST, 3);
  S.prism(5, 40, 6.5, 0, 29, zf + 1.4, ST, Math.PI / 2);
  // the small dome and lantern
  S.cyl(9, 9.6, 8, 0, 31.4, zf - 8, ST, 12, 4);
  L.add(new THREE.SphereGeometry(8.6, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.95, 1).translate(0, 39.4, zf - 8), '#5a626a', '#7c858c', 3);
  S.cyl(1.9, 2.2, 6, 0, 46.6, zf - 8, ST, 8, 2);
  L.cyl(0.2, 2.5, 4, 0, 52.6, zf - 8, SLATE, 8, 2);
  S.ball(0.5, 0, 57.2, zf - 8, GOLD);

  const g = new THREE.Group();
  const stone = mat(t.win, { roughness: 0.85 });
  nightGlow(stone, '#9a7840', 0.2);
  S.mesh(stone, g);
  const soft = mat(t.soft, { roughness: 0.6, metalness: 0.1 });
  R.mesh(soft, g); L.mesh(soft, g);
  D.mesh(mat(t.glass, { roughness: 0.4 }), g);
  const lights = [];
  for (let x = -100; x <= 100; x += 8) for (const y of [13, 20]) if (Math.abs(x) > 28 || y === 13) lights.push([x, y, zf + 0.5]);
  g.add(glowPoints(lights, 'warm'));
  g.userData.tris = S.tris + R.tris + D.tris + L.tris;
  return g;
}

// ------------------------------------------------------------------ The Gherkin
/** 30 St Mary Axe: 180 m bullet profile lathed in 16 flat facets, with spiralling dark bands on pale glass. */
export function gherkin() {
  const prof = [[0, 16], [10, 20], [20, 23.5], [30, 26], [45, 27.7], [60, 28], [75, 27.3], [90, 25.6], [105, 23], [120, 19.8], [135, 16], [150, 12.2], [160, 9.3], [170, 5.8], [176, 3.2], [180, 0]];
  const pts = prof.map(([y, r]) => new THREE.Vector2(r, y));
  const body = new THREE.LatheGeometry(pts, 16);
  const tx = gherkinTexture();
  tx.repeat.set(1, 8);
  const m = new THREE.MeshStandardMaterial({ map: tx, flatShading: true, roughness: 0.22, metalness: 0.3 });
  nightGlow(m, '#7fb0c0', 0.22);
  const mesh = new THREE.Mesh(body, m);
  mesh.castShadow = false;
  const g = new THREE.Group();
  g.add(mesh);
  // a darker podium base
  const P = new Parts();
  P.cyl(14, 17, 5, 0, -0.3, 0, ['#3a4a52', '#5a6a72'], 16, 3);
  P.mesh(mat(tex().soft, { roughness: 0.4 }), g);
  g.userData.tris = body.index ? body.index.count / 3 : 0;
  return g;
}

// ------------------------------------------------------------------ HMS Belfast
const lerpTable = (tbl, t) => {
  for (let i = 1; i < tbl.length; i++) if (t <= tbl[i][0]) { const [t0, v0] = tbl[i - 1], [t1, v1] = tbl[i]; return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0); }
  return tbl[tbl.length - 1][1];
};
/**
 * HMS Belfast, a 187 m Town-class cruiser, built along local x with the bow at -x (pointing upstream when
 * moored). y = 0 is the keel, so a 2 m draft floats her at group y = water level - 2. Returns { group, L, B }.
 */
export function hmsBelfast() {
  const t = tex();
  const L = 187, N = 26;
  const HW = [[0, 0.3], [0.04, 3], [0.1, 6], [0.2, 8.6], [0.35, 10], [0.65, 10], [0.8, 9.3], [0.9, 7.8], [0.97, 5], [1, 3.6]];
  const deckAt = (x) => { const tt = (x + L / 2) / L; return 9 + 3.2 * Math.pow(Math.max(0, (0.28 - tt) / 0.28), 1.7) - 0.5 * Math.max(0, (tt - 0.85) / 0.15); };
  // the hull: lofted rings with sheer rising to the bow
  const rings = [];
  for (let i = 0; i <= N; i++) {
    const tt = i / N, x = -L / 2 + tt * L;
    const hw = lerpTable(HW, tt), deck = deckAt(x);
    const keel = tt < 0.1 ? 5 * Math.pow(1 - tt / 0.1, 1.5) : tt > 0.93 ? 1.6 * ((tt - 0.93) / 0.07) : 0;
    const y1 = keel + 0.34 * (deck - keel), y2 = keel + 0.12 * (deck - keel);
    rings.push([[x, deck, -hw], [x, y1, -hw * 0.96], [x, y2, -hw * 0.72], [x, keel, 0], [x, y2, hw * 0.72], [x, y1, hw * 0.96], [x, deck, hw], [x, deck + 0.3, 0]]);
  }
  const pos = [];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  for (let i = 0; i < N; i++) {
    const A = rings[i], Bn = rings[i + 1], n = A.length;
    for (let k = 0; k < n; k++) { const k2 = (k + 1) % n; tri(A[k], A[k2], Bn[k]); tri(A[k2], Bn[k2], Bn[k]); }
  }
  for (const R of [rings[0], rings[N]]) {
    const c = R.reduce((s, p) => [s[0] + p[0] / R.length, s[1] + p[1] / R.length, s[2] + p[2] / R.length], [0, 0, 0]);
    for (let k = 0; k < R.length; k++) tri(c, R[k], R[(k + 1) % R.length]);
  }
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  boxUV(hg, 6);
  heightGradient(hg, [[0, '#6e2b24'], [2, '#7a2f27'], [2.3, '#7f898f'], [13, '#b2bbbf']], 0.02);
  const hull = clean(hg);

  const P = new Parts(), G = new Parts();
  const GREY = ['#8d979d', '#c0c8cc'], GREY2 = ['#7c868c', '#aab2b7'], BARREL = ['#4c5256', '#6c7378'], DK = ['#1b1d20', '#33373b'];
  const turret = (x, dy, dir) => {
    const y = deckAt(x) + dy;
    P.cyl(4.5, 4.7, dy + 2.4, x, deckAt(x), 0, GREY2, 10, 3);
    P.box(7.6, 3.2, 7.8, x, y + 2.4, 0, GREY, 3);
    P.box(6.6, 0.8, 6.8, x - dir * 0.3, y + 5.6, 0, GREY2, 3);
    P.box(0.5, 2.6, 7.4, x + dir * 3.9, y + 2.6, 0, GREY2, 2);
    for (const zz of [-1.9, 0, 1.9]) {
      const gg = new THREE.CylinderGeometry(0.3, 0.3, 9, 5).rotateZ(Math.PI / 2).translate(x + dir * 7.2, y + 3.7, zz);
      P.add(gg, BARREL[0], BARREL[1], 1);
    }
  };
  turret(-72, 0, -1); turret(-56, 2.8, -1); turret(50, 2.8, 1); turret(66, 0, 1);
  // forward superstructure and bridge
  const d = deckAt(-26);
  P.box(26, 7, 13, -29, d, 0, GREY, 3);
  P.box(16, 5.5, 11, -29, d + 7, 0, GREY, 3);
  P.box(10, 4, 11.6, -29, d + 12.5, 0, GREY2, 3);
  P.box(6.4, 2.6, 6.4, -29, d + 16.5, 0, GREY, 3);
  G.box(0.3, 1.8, 11, -34.1, d + 13.6, 0, DK, 1);
  G.box(0.3, 1.5, 9, -37.1, d + 9, 0, DK, 1);
  G.box(0.3, 1.5, 11, -42.1, d + 3.2, 0, DK, 1);
  // funnels, raked back
  const funnel = (x, h, rx, rz) => {
    const y0 = d + 4.5, lean = 0.1;
    P.box(13, 4.5, 11, x, d, 0, GREY, 3);
    const a = new THREE.CylinderGeometry(rx, rx * 1.05, h - 2.6, 10).scale(1, 1, rz / rx).translate(0, (h - 2.6) / 2, 0);
    const b = new THREE.CylinderGeometry(rx * 0.97, rx, 2.6, 10).scale(1, 1, rz / rx).translate(0, h - 1.3, 0);
    P.add(a.rotateZ(-lean).translate(x, y0, 0), GREY[0], GREY[1], 3);
    P.add(b.rotateZ(-lean).translate(x, y0, 0), DK[0], DK[1], 3);
  };
  funnel(-4, 16, 4.4, 3.2);
  funnel(18, 14, 4.2, 3.1);
  P.box(10, 3, 9, 6, d, 0, GREY2, 3);   // boat deck between the funnels
  P.box(14, 6, 10, 36, d, 0, GREY, 3);  // aft superstructure
  P.box(8, 3.4, 8, 34, d + 6, 0, GREY2, 3);
  // two tripod masts with yards and radar
  const mast = (x, y0, h, spread, yardAt) => {
    const apex = V(x, y0 + h, 0);
    P.strut(V(x - spread, y0, -spread * 0.8), apex, 0.35, GREY2);
    P.strut(V(x - spread, y0, spread * 0.8), apex, 0.35, GREY2);
    P.strut(V(x + spread * 0.9, y0, 0), apex, 0.35, GREY2);
    P.box(0.3, 0.3, 9, x, y0 + yardAt, 0, GREY2, 1);
    P.box(1.6, 1, 4, x, y0 + h - 3, 0, GREY2, 1);
    P.strut(V(x, y0 + h, 0), V(x, y0 + h + 6, 0), 0.18, GREY2, 3);
  };
  mast(-29, d + 19.1, 16, 3.6, 9);
  mast(34, d + 9.4, 15, 3.4, 9);
  // secondary guns
  for (const [x, z] of [[-44, 5.6], [-44, -5.6], [-12, 6.6], [-12, -6.6], [12, 6.2], [12, -6.2], [26, 6.6], [26, -6.6], [-30, 5.8], [-30, -5.8]]) {
    P.box(2.4, 1.8, 2.4, x, deckAt(x) + (Math.abs(x + 44) < 1 ? 0.2 : 0), z, GREY2, 1.5);
    P.add(new THREE.CylinderGeometry(0.14, 0.14, 3.4, 4).rotateZ(Math.PI / 2).translate(x + 1.6, deckAt(x) + 1.3, z), BARREL[0], BARREL[1], 1);
  }
  P.box(3, 0.8, 3, -85, deckAt(-85), 0, GREY2, 2);   // capstan and anchor gear at the bow
  P.box(3.4, 2.4, 3.4, 86, deckAt(86), 0, GREY, 2);  // stern ensign staff base
  P.strut(V(86, deckAt(86) + 2.4, 0), V(86, deckAt(86) + 9, 0), 0.15, GREY2, 3);

  const group = new THREE.Group();
  const m = mat(t.soft, { roughness: 0.7, side: THREE.DoubleSide });
  const hm = new THREE.Mesh(mergeGeometries([hull, ...P.l]), m);
  hm.geometry.computeVertexNormals();
  hm.castShadow = true; hm.receiveShadow = true;
  group.add(hm);
  const gm = G.mesh(mat(t.glass, { roughness: 0.3 }), group);
  if (gm) { gm.castShadow = false; }
  // a few lights after dark: the bridge windows and masthead
  group.add(glowPoints([[-34, d + 14, -3], [-34, d + 14, 3], [-34, d + 14, 0], [-29, d + 19.1 + 16, 0], [34, d + 9.4 + 15, 0], [86, deckAt(86) + 9, 0]], 'warm'));
  group.userData.tris = P.tris + pos.length / 9 + G.tris;
  return { group, L, B: 20 };
}

// ------------------------------------------------------------------ placement
function standOn(obj, lat, lon, dy = -0.3) {
  const [x, z] = proj(lat, lon);
  const r = toRiver(x, z, {});
  const f = frameAt(r.s);
  obj.position.set(x, WALL_TOP + dy, z);
  obj.rotation.y = Math.atan2(-f.tz, f.tx);   // local +x downstream; river at local -z on the south bank, +z on the north
  return obj;
}

/** Adds all the new landmarks to the scene. Returns them by name (handy for debugging / triangle counts). */
export function addMoreLandmarks(scene) {
  const out = {};
  if (!RIVER.length) return out;
  const add = (name, obj) => { out[name] = obj; scene.add(obj); return obj; };

  // St Paul's: long axis east-west, no river alignment
  {
    const sp = stPauls();
    const [x, z] = proj(51.5138, -0.0984);
    sp.position.set(x, WALL_TOP - 0.3, z);
    sp.rotation.y = 0.05;
    add('stPauls', sp);
  }
  add('tate', standOn(tateModern(), 51.5076, -0.0994));
  add('oxo', standOn(oxoTower(), 51.5080, -0.1080));
  add('battersea', standOn(batterseaPowerStation(), 51.4818, -0.1446));
  add('somerset', standOn(somersetHouse(), 51.5110, -0.1172));
  {
    const gk = gherkin();
    const [x, z] = proj(51.5145, -0.0803);
    gk.position.set(x, WALL_TOP - 0.5, z);
    add('gherkin', gk);
  }
  // Parliament, in the frame of Elizabeth Tower so the existing clock faces sit on its shaft
  {
    const [bx, bz] = proj(51.50073, -0.12465);
    const bf = frameAt(toRiver(bx, bz, {}).s);
    const [vx, vz] = proj(51.4983, -0.1253);
    const dx = vx - bx, dz = vz - bz;
    const par = palaceOfWestminster(dx * bf.tx + dz * bf.tz, -dx * bf.tz + dz * bf.tx);
    par.position.set(bx, WALL_TOP - 0.3, bz);
    par.rotation.y = Math.atan2(-bf.tz, bf.tx);
    add('parliament', par);
  }
  return out;
}
