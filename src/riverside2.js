// More riverside scenery, hand-built and low-poly: the mouth of the River Wandle at Wandsworth with its
// walled channel and reed island, the two waste transfer stations (Western Riverside at Wandsworth,
// Cringle Dock at Battersea) with their jetties and yellow-skip barges, the riverside pubs from Putney
// to Bankside, the long-gardened Victorian semis of Deodar Road, the Golden Hinde in her dock, and the
// Tattershall Castle paddle steamer (the last three floating things are used by moorings.js).
// Everything on land is static and merged into one mesh per material, like riverside.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeSoftTexture, makeStoneBlockTexture, makeWindowTexture, makeLitWindowTexture, makeWoodTexture, makeGlassFacadeTexture } from './textures.js';
import { RIVER, frameAt, bankAt, toWorld } from './river.js';
import { WALL_TOP, WANDLE, groundHeight } from './terrain.js';
import { glowPoints, onNightLevel } from './lamps.js';
import { mulberry32 } from './noise.js';

const KX = 111320 * Math.cos((51.49 * Math.PI) / 180), KZ = 110574;
const unproj = (x, z) => [51.49 - z / KZ, x / KX - 0.15];
export const RIVERSIDE2_STATS = { tris: 0 };
const STOREY = 3.4; // one window tile high

// colour pairs [bottom, top]
const C = {
  brick: ['#8e4a37', '#a85d42'], brick2: ['#7a3f30', '#96523c'], brickPale: ['#a8654a', '#c07a58'], stock: ['#b39a6a', '#d0b887'],
  cream: ['#cfc4a0', '#ebe3c6'], stucco: ['#d4cdb6', '#eeeadb'], white: ['#d8d8d2', '#f2f2ec'], sage: ['#9fb09a', '#c4d2bc'],
  stone: ['#c8c0aa', '#e6dfca'], conc: ['#85837f', '#aaa8a2'], concDark: ['#66655f', '#85847e'], paving: ['#9d998e', '#b8b4a8'],
  slate: ['#3a3e46', '#5a5f68'], tile: ['#8a3a28', '#b05035'], black: ['#14161a', '#2a2d32'], charcoal: ['#23262b', '#3a3e45'],
  pubGreen: ['#1c3a2a', '#2c5a40'], maroon: ['#4a1a1a', '#6a2a28'], navy: ['#1a2a44', '#2c4670'], timber: ['#5a4630', '#8a7050'],
  timberLight: ['#8a6a44', '#b89868'], rust: ['#4a2a1a', '#8a5030'], rust2: ['#3a2416', '#7a4424'], iron: ['#2a2a2a', '#4a4a48'],
  bin: ['#c99a00', '#f2c814'], lid: ['#25292d', '#3d4247'], shedGreen: ['#6f8a78', '#a4bdac'], shedGrey: ['#7e8686', '#b0b8b6'],
  blueGrey: ['#566a7c', '#8da0b0'], galv: ['#8a9094', '#c0c6c8'], hazard: ['#d8b000', '#f0cc20'], lawn: ['#4a7a34', '#68a046'],
  gravel: ['#a89c84', '#c0b49c'], bark: ['#3a2c20', '#5a4634'], mud: ['#3e3429', '#5a4a38'], river: ['#4a4a40', '#6a6a5c'],
  glass: ['#4d6a7c', '#9bb4c4'], glassDark: ['#26343f', '#4a6070'], red: ['#a01c1c', '#c83030'], hull: ['#e8e8e4', '#f8f8f4'],
  gold: ['#b8892a', '#f0c858'], door: ['#5a1f1a', '#7a2f28'], doorBlue: ['#1f3a5a', '#2f5a8a'], doorGreen: ['#1f4a30', '#2f6a48'],
  hullBrown: ['#3a2410', '#5a3a1c'], sail: ['#d8d0b0', '#f0e8cc'], water: ['#2a3a32', '#3a4c40'],
};
const SCALE = { win: 3.4, brick: 2, stone: 3, conc: 4, roof: 3, wood: 2, rib: 3, shutter: 3, metal: 3, grass: 8, leaf: 2, glass: 4, paint: 4 };

// ---------------------------------------------------------------------------------------------
// textures: corrugated cladding, roller shutters and an atlas of pub signs and name boards
// ---------------------------------------------------------------------------------------------
function canvasTex(w, h, paint, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const ribTexture = () => canvasTex(128, 128, (x, w, h) => {
  const n = 8, p = w / n;
  for (let i = 0; i < n; i++) {
    const g = x.createLinearGradient(i * p, 0, (i + 1) * p, 0);
    g.addColorStop(0, '#fcfcfc'); g.addColorStop(0.45, '#eeeeee'); g.addColorStop(0.6, '#b4b4b4'); g.addColorStop(1, '#989898');
    x.fillStyle = g; x.fillRect(i * p, 0, p, h);
  }
  const r = mulberry32(5);
  x.fillStyle = 'rgba(60,50,40,0.08)';
  for (let i = 0; i < 18; i++) x.fillRect(r() * w, 0, 1 + r() * 2, h * (0.3 + r() * 0.7));
});
const shutterTexture = () => canvasTex(128, 128, (x, w, h) => {
  x.fillStyle = '#d8d8d8'; x.fillRect(0, 0, w, h);
  const n = 16, p = h / n;
  for (let i = 0; i < n; i++) { x.fillStyle = '#8a8a8a'; x.fillRect(0, i * p, w, 2); x.fillStyle = '#f0f0f0'; x.fillRect(0, i * p + 2, w, 1); }
});

const SIGN_NAMES = ["THE SHIP", "THE DUKE'S HEAD", 'THE STAR & GARTER', 'THE MORPETH ARMS', 'THE ANCHOR', 'THE FOUNDERS ARMS', "DOGGETT'S COAT & BADGE", 'THE OLD THAMESIDE INN'];
const FACIA_NAMES = [...SIGN_NAMES, 'WESTERN RIVERSIDE WASTE AUTHORITY', 'CRINGLE DOCK WASTE TRANSFER STATION', 'TATTERSHALL CASTLE', 'GOLDEN HINDE'];
const cellRect = (kind, i) => (kind === 'sign' ? { x: (i % 4) * 256, y: Math.floor(i / 4) * 256, w: 256, h: 256 } : { x: (i % 2) * 512, y: 512 + Math.floor(i / 2) * 64, w: 512, h: 64 });
function cellUV(kind, i) {
  const r = cellRect(kind, i);
  return { u0: r.x / 1024, u1: (r.x + r.w) / 1024, v0: 1 - (r.y + r.h) / 1024, v1: 1 - r.y / 1024 };
}
function fitText(x, text, maxW, size, font) {
  for (; size > 10; size -= 2) { x.font = `bold ${size}px ${font}`; if (x.measureText(text).width <= maxW) break; }
}
function emblem(x, i, cx, cy) {
  x.fillStyle = '#f4ecd0'; x.strokeStyle = '#f4ecd0'; x.lineWidth = 6; x.lineJoin = 'round';
  const poly = (pts) => { x.beginPath(); pts.forEach(([a, b], k) => (k ? x.lineTo(cx + a, cy + b) : x.moveTo(cx + a, cy + b))); x.closePath(); x.fill(); };
  if (i === 0) { poly([[-60, 20], [60, 20], [44, 48], [-44, 48]]); poly([[-4, -60], [-4, 14], [-50, 14]]); poly([[4, -48], [4, 14], [44, 14]]); }
  else if (i === 1) { poly([[-44, 30], [-44, -10], [-24, 10], [0, -30], [24, 10], [44, -10], [44, 30]]); x.fillStyle = '#e8c040'; x.beginPath(); x.arc(cx, cy + 44, 12, 0, 7); x.fill(); }
  else if (i === 2) { x.beginPath(); x.arc(cx, cy, 50, 0, 7); x.lineWidth = 10; x.stroke(); poly([[0, -34], [10, -8], [36, -8], [15, 8], [23, 34], [0, 18], [-23, 34], [-15, 8], [-36, -8], [-10, -8]]); }
  else if (i === 3) { poly([[-44, -44], [44, -44], [44, 8], [0, 52], [-44, 8]]); x.fillStyle = '#6a1f2a'; poly([[-28, -30], [28, -30], [28, 4], [0, 34], [-28, 4]]); }
  else if (i === 4) { x.lineWidth = 9; x.beginPath(); x.moveTo(cx, cy - 46); x.lineTo(cx, cy + 46); x.moveTo(cx - 24, cy - 24); x.lineTo(cx + 24, cy - 24); x.moveTo(cx - 46, cy + 8); x.quadraticCurveTo(cx - 40, cy + 50, cx, cy + 50); x.quadraticCurveTo(cx + 40, cy + 50, cx + 46, cy + 8); x.stroke(); x.beginPath(); x.arc(cx, cy - 52, 9, 0, 7); x.stroke(); }
  else if (i === 5) { x.beginPath(); x.arc(cx, cy, 36, 0, 7); x.fill(); for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; poly([[Math.cos(a - 0.2) * 34, Math.sin(a - 0.2) * 34], [Math.cos(a - 0.15) * 52, Math.sin(a - 0.15) * 52], [Math.cos(a + 0.15) * 52, Math.sin(a + 0.15) * 52], [Math.cos(a + 0.2) * 34, Math.sin(a + 0.2) * 34]]); } x.fillStyle = '#3a2a5a'; x.beginPath(); x.arc(cx, cy, 14, 0, 7); x.fill(); }
  else if (i === 6) { x.fillStyle = '#c82a2a'; poly([[-26, -44], [26, -44], [40, 40], [-40, 40]]); x.fillStyle = '#f0d060'; x.beginPath(); x.arc(cx, cy - 4, 14, 0, 7); x.fill(); }
  else { x.fillStyle = '#e8c040'; x.beginPath(); x.arc(cx, cy - 22, 20, 0, 7); x.fill(); x.fillStyle = '#f4ecd0'; for (let k = 0; k < 3; k++) { x.beginPath(); x.moveTo(cx - 54, cy + 12 + k * 18); x.quadraticCurveTo(cx - 27, cy - 6 + k * 18, cx, cy + 12 + k * 18); x.quadraticCurveTo(cx + 27, cy + 30 + k * 18, cx + 54, cy + 12 + k * 18); x.lineWidth = 8; x.stroke(); } }
}
function signAtlas() {
  return canvasTex(1024, 1024, (x) => {
    x.fillStyle = '#222'; x.fillRect(0, 0, 1024, 1024);
    const bg = ['#1d3f6a', '#6a1f2a', '#1f4a34', '#5a3a1a', '#1a3050', '#3a2a5a', '#8a1a1a', '#1f5a5a'];
    SIGN_NAMES.forEach((name, i) => {
      const r = cellRect('sign', i);
      x.fillStyle = bg[i]; x.fillRect(r.x, r.y, 256, 256);
      x.strokeStyle = '#e8c860'; x.lineWidth = 8; x.strokeRect(r.x + 6, r.y + 6, 244, 244);
      emblem(x, i, r.x + 128, r.y + 100);
      x.fillStyle = '#f4ecd0'; x.textAlign = 'center'; x.textBaseline = 'middle';
      const words = name.replace('THE ', '').split(' ');
      const half = Math.ceil(words.length / 2);
      const lines = words.length > 2 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [name];
      lines.forEach((ln, k) => { fitText(x, ln, 220, 34, 'Georgia, serif'); x.fillText(ln, r.x + 128, r.y + (lines.length === 1 ? 214 : 200 + k * 36)); });
    });
    FACIA_NAMES.forEach((name, i) => {
      const r = cellRect('facia', i);
      const waste = i === 8 || i === 9;
      x.fillStyle = waste ? '#1c5a3c' : i === 10 ? '#14161a' : i === 11 ? '#3a2412' : '#14301f';
      x.fillRect(r.x, r.y, 512, 64);
      x.strokeStyle = waste ? '#f0f4ee' : '#d8b860'; x.lineWidth = 3; x.strokeRect(r.x + 3, r.y + 3, 506, 58);
      x.fillStyle = waste ? '#ffffff' : '#e8d080'; x.textAlign = 'center'; x.textBaseline = 'middle';
      fitText(x, name, 480, 40, 'Georgia, serif');
      x.fillText(name, r.x + 256, r.y + 34);
    });
  }, false);
}

let MAT = null;
function mats2() {
  if (MAT) return MAT;
  const soft = makeSoftTexture(), stoneTex = makeStoneBlockTexture(), wood = makeWoodTexture();
  MAT = {
    win: surfaceMaterial(makeWindowTexture(), { roughness: 0.85 }),
    brick: surfaceMaterial(stoneTex, { roughness: 0.9 }),
    stone: surfaceMaterial(stoneTex, { roughness: 0.8 }),
    conc: surfaceMaterial(soft, { roughness: 0.9 }),
    roof: surfaceMaterial(wood, { roughness: 0.8 }),
    wood: surfaceMaterial(wood, { roughness: 0.9 }),
    rib: surfaceMaterial(ribTexture(), { roughness: 0.6, metalness: 0.25 }),
    shutter: surfaceMaterial(shutterTexture(), { roughness: 0.55, metalness: 0.3 }),
    metal: surfaceMaterial(soft, { roughness: 0.5, metalness: 0.5 }),
    grass: surfaceMaterial(soft, { roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    leaf: surfaceMaterial(soft, { roughness: 1 }),
    glass: surfaceMaterial(makeGlassFacadeTexture(), { roughness: 0.25, metalness: 0.3 }),
    paint: surfaceMaterial(soft, { roughness: 0.65 }),
  };
  const atlas = signAtlas();
  MAT.sign = new THREE.MeshLambertMaterial({ map: atlas, emissive: new THREE.Color('#ffffff'), emissiveMap: atlas, emissiveIntensity: 0, side: THREE.DoubleSide });
  MAT.win.emissiveMap = makeLitWindowTexture();
  MAT.win.emissive = new THREE.Color('#ffcf88');
  MAT.glass.emissive = new THREE.Color('#ffcf88');
  onNightLevel((L) => {
    MAT.win.emissiveIntensity = L * 0.9;
    MAT.glass.emissiveIntensity = L * 0.3;
    MAT.sign.emissiveIntensity = L * 0.55;
  });
  return MAT;
}

// ---------------------------------------------------------------------------------------------
// the builder: local x along the river (downstream, or upstream on the north bank), local z inland
// from the river wall, y up. `y0` is the height of local y = 0 (street level by default).
// ---------------------------------------------------------------------------------------------
function prep(g, a, b, scale) {
  if (g.userData.keepUV) g.computeVertexNormals();
  else boxUV(g, scale);
  verticalGradient(g, a, b, 0.03);
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) n.deleteAttribute(k);
  return n;
}

function newBuilder(P, y0 = WALL_TOP - 0.3, bucket = {}) {
  const m = new THREE.Matrix4().makeRotationY(P.yaw).setPosition(P.x, y0, P.z);
  const v = new THREE.Vector3();
  const lights = (bucket.lights ||= []);
  const count = (p) => { RIVERSIDE2_STATS.tris += p.attributes.position.count / 3; };
  const add = (k, g, c, scale) => {
    const p = prep(g, c[0], c[1], scale ?? SCALE[k]);
    p.applyMatrix4(m);
    (bucket[k] ||= []).push(p);
    count(p);
    return p;
  };
  const b = {
    bucket, add,
    box(k, w, h, d, x, y, z, c, ry = 0, scale) {
      const g = new THREE.BoxGeometry(w, h, d);
      if (ry) g.rotateY(ry);
      return add(k, g.translate(x, y + h / 2, z), c, scale);
    },
    /** A box centred on (x, yc, z), rotated about x, y and z (radians). */
    rot(k, w, h, d, x, yc, z, c, rx = 0, ry = 0, rz = 0) {
      const g = new THREE.BoxGeometry(w, h, d);
      g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz);
      return add(k, g.translate(x, yc, z), c);
    },
    cyl(k, rt, rb, h, x, y, z, c, seg = 8, sx = 1, sz = 1) {
      const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, rt === 0);
      if (sx !== 1 || sz !== 1) g.scale(sx, 1, sz);
      return add(k, g.translate(x, y + h / 2, z), c);
    },
    /** A cylinder lying along local z (paddle wheels, drums). */
    drum(k, r, len, x, yc, z, c, seg = 12) {
      const g = new THREE.CylinderGeometry(r, r, len, seg);
      g.rotateX(Math.PI / 2);
      return add(k, g.translate(x, yc, z), c);
    },
    ico(k, r, x, y, z, c, sy = 1, detail = 0) {
      const g = new THREE.IcosahedronGeometry(r, detail);
      g.scale(1, sy, 1);
      return add(k, g.translate(x, y, z), c);
    },
    oct(k, r, x, y, z, c) { return add(k, new THREE.OctahedronGeometry(r, 0).translate(x, y, z), c); },
    /** Triangular prism: span across, ridge length len; ridge along x by default. */
    gable(k, span, h, len, x, y, z, c, alongX = true) {
      const s = new THREE.Shape();
      s.moveTo(-span / 2, 0); s.lineTo(span / 2, 0); s.lineTo(0, h); s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
      g.translate(0, 0, -len / 2);
      if (alongX) g.rotateY(Math.PI / 2);
      return add(k, g.translate(x, y, z), c);
    },
    /** A proper roof: brick gable ends plus two slate/tile slopes with overhang and a ridge cap. */
    roof(w, d, h, x, y, z, cw, cr, ridgeX = true, kEnd = 'brick', kSlab = 'roof') {
      const span = ridgeX ? d : w, len = ridgeX ? w : d;
      const a = Math.atan2(h, span / 2), t = 0.22, hyp = Math.hypot(span / 2, h);
      b.gable(kEnd, span, h, len, x, y, z, cw, ridgeX);
      for (const sg of [-1, 1]) {
        const off = span / 4 + Math.sin(a) * t / 2 + Math.cos(a) * 0.25;
        const yc = y + h / 2 + Math.cos(a) * t / 2 - Math.sin(a) * 0.25;
        if (ridgeX) b.rot(kSlab, len + 0.7, t, hyp + 0.5, x, yc, z + sg * off, cr, sg * a);
        else b.rot(kSlab, hyp + 0.5, t, len + 0.7, x + sg * off, yc, z, cr, 0, 0, -sg * a);
      }
      if (ridgeX) b.box(kSlab, len + 0.8, 0.28, 0.4, x, y + h - 0.02, z, cr);
      else b.box(kSlab, 0.4, 0.28, len + 0.8, x, y + h - 0.02, z, cr);
    },
    /** Frustum roof (mansard / hip); top = fraction of the base kept at the top. */
    hip(k, w, d, h, x, y, z, c, top = 0) {
      const r = w / Math.SQRT2;
      const g = new THREE.CylinderGeometry(r * top, r, h, 4, 1, top === 0);
      g.rotateY(Math.PI / 4);
      g.scale(1, 1, d / w);
      return add(k, g.translate(x, y + h / 2, z), c);
    },
    /** A flat polygon in plan [[x, z], ...] extruded up by h from height y. */
    plan(k, pts, h, y, c) {
      const sh = new THREE.Shape(pts.map(([px, pz]) => new THREE.Vector2(px, -pz)));
      const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      return add(k, g.translate(0, y, 0), c, 3);
    },
    /** A box whose four sides each show exactly one window tile centred on (cx, cy), size metres. */
    tileBox(w, h, d, x, y, z, c, size) {
      const g = new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
      g.computeVertexNormals();
      const pos = g.attributes.position, nrm = g.attributes.normal;
      const uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        const along = Math.abs(nrm.getZ(i)) > 0.5 ? pos.getX(i) - x : pos.getZ(i) - z;
        uv[i * 2] = along / size + 0.5;
        uv[i * 2 + 1] = (pos.getY(i) - (y + h / 2)) / size + 0.5;
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.userData.keepUV = true;
      return add('win', g, c);
    },
    /** A textured sign from the atlas, facing +z rotated by ry about y. */
    sign(kind, i, w, h, x, y, z, ry = 0) {
      const g = new THREE.PlaneGeometry(w, h);
      const c = cellUV(kind, i), uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, c.u0 + uv.getX(k) * (c.u1 - c.u0), c.v0 + uv.getY(k) * (c.v1 - c.v0));
      g.rotateY(ry); g.translate(x, y, z);
      const p = g.toNonIndexed();
      p.applyMatrix4(m);
      (bucket.sign ||= []).push(p);
      count(p);
    },
    light(x, y, z) { v.set(x, y, z).applyMatrix4(m); lights.push([v.x, v.y, v.z]); },
  };
  return b;
}

/** Merge a bucket of parts into one mesh per material. */
function bucketGroup(bucket, { shadow = false } = {}) {
  const M = mats2();
  const g = new THREE.Group();
  for (const k of Object.keys(bucket)) {
    if (k === 'lights') continue;
    if (!bucket[k].length) continue;
    const geo = mergeGeometries(bucket[k]);
    const mesh = new THREE.Mesh(geo, M[k]);
    mesh.castShadow = shadow && k !== 'grass';
    mesh.receiveShadow = true;
    g.add(mesh);
    for (const p of bucket[k]) p.dispose();
  }
  if (bucket.lights?.length) g.add(glowPoints(bucket.lights, 'warm'));
  return g;
}

/** Local frame at the river wall for position s: x along the river, z inland. */
function frameP(s, side, rot = 0) {
  const f = frameAt(s);
  const yaw = Math.atan2(-f.tz, f.tx) + (side > 0 ? Math.PI : 0) + rot;
  const [x, z] = toWorld(s, side * bankAt(s, side));
  return { x, z, yaw };
}
const toWorldXZ = (P, lx, lz) => [P.x + Math.cos(P.yaw) * lx + Math.sin(P.yaw) * lz, P.z - Math.sin(P.yaw) * lx + Math.cos(P.yaw) * lz];

// ---------------------------------------------------------------------------------------------
// small things: trees, tables, containers, lorries
// ---------------------------------------------------------------------------------------------
function tree(b, x, z, r, rnd) {
  const g = [['#2f5a2a', '#5a9040'], ['#3a6a2a', '#6aa048'], ['#4a6a2a', '#86a64a'], ['#2a5238', '#4a8a5a']][Math.floor(rnd() * 4)];
  b.cyl('wood', 0.13, 0.22, 2.6, x, 0.3, z, C.bark, 5);
  b.ico('leaf', r, x, 3.6 + r * 0.5, z, g, 0.85);
  b.ico('leaf', r * 0.7, x + r * 0.55, 3.2 + r * 0.3, z + r * 0.2, g, 0.8);
}
function shrub(b, x, z, r, rnd) {
  const g = [['#2f5a2a', '#5a9040'], ['#4a6a2a', '#86a64a'], ['#5a2a4a', '#a0508a']][Math.floor(rnd() * 3)];
  b.ico('leaf', r, x, 0.3 + r * 0.55, z, g, 0.7);
}
function picnic(b, x, z, parasol, rnd) {
  b.box('wood', 2.0, 0.07, 0.8, x, 0.78, z, C.timberLight);
  b.box('wood', 2.0, 0.06, 0.3, x, 0.46, z - 0.62, C.timberLight);
  b.box('wood', 2.0, 0.06, 0.3, x, 0.46, z + 0.62, C.timberLight);
  b.box('wood', 0.1, 0.8, 1.6, x, 0.0, z, C.timber);
  if (parasol) {
    const col = [['#a01c1c', '#d83a3a'], ['#d8d4c4', '#f4f0e0'], ['#1c4a8a', '#3a78c8'], ['#1c6a3a', '#3a9a58']][Math.floor(rnd() * 4)];
    b.cyl('paint', 0.03, 0.03, 2.1, x, 0.8, z, C.iron, 4);
    b.cyl('paint', 0, 1.4, 0.5, x, 2.85, z, col, 6);
  }
}
/** A yellow lidded waste container, long axis along x. */
function container(b, x, y, z, ry = 0) {
  b.box('rib', 5.6, 2.3, 2.4, x, y, z, C.bin, ry);
  b.box('metal', 5.8, 0.22, 2.55, x, y + 2.3, z, C.lid, ry);
}
function lorry(b, x, z, ry, col) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const at = (lx) => [x + c * lx, z - s * lx];
  let p = at(-2.4); b.box('paint', 6.4, 2.6, 2.5, p[0], 0.9, p[1], col, ry);
  p = at(2.9); b.box('paint', 2.2, 2.4, 2.4, p[0], 0.9, p[1], C.white, ry);
  p = at(3.5); b.box('glass', 0.9, 1.0, 2.3, p[0], 1.9, p[1], C.glassDark, ry);
  p = at(0); b.box('metal', 9.4, 0.6, 2.3, p[0], 0.35, p[1], C.iron, ry);
}

// ---------------------------------------------------------------------------------------------
// pubs
// ---------------------------------------------------------------------------------------------
function chimney(b, x, y, z, h = 3.2) {
  b.box('brick', 1.1, h, 1.1, x, y, z, C.brick2);
  b.box('stone', 1.4, 0.2, 1.4, x, y + h, z, C.stone);
  b.cyl('paint', 0.22, 0.26, 0.8, x - 0.3, y + h + 0.2, z, C.tile, 4);
  b.cyl('paint', 0.22, 0.26, 0.8, x + 0.3, y + h + 0.2, z, C.tile, 4);
}
function dormer(b, x, y, zFace, dir, roofC, wallC) {
  const zc = zFace - dir * 0.6;
  b.tileBox(1.7, 1.7, 1.6, x, y, zc, wallC, 1.7);
  b.gable('roof', 2.1, 1.0, 1.9, x, y + 1.7, zc, roofC, false);
}

/**
 * A traditional pub. Footprint x in [-w/2, w/2], z in [z0, z0 + d] (z0 = setback from the wall).
 * Widths and depths are whole window tiles (3.4 m) so the window pattern lines up.
 */
function pub(b, o, rnd) {
  const { w, d, n, z0, wall, front = -1, bays = [], dormers = [] } = o;
  const H = n * STOREY, zc = z0 + d / 2, zf = front < 0 ? z0 : z0 + d, out = front;
  const cols = [];
  for (let x = -w / 2 + 1.7; x < w / 2; x += 3.4) cols.push(x);
  b.box('win', w, H, d, 0, 0, zc, wall);
  b.box('stone', w + 0.3, 0.55, d + 0.3, 0, 0, zc, C.stone);
  for (let i = 1; i < n; i++) b.box('stone', w + 0.2, 0.22, d + 0.2, 0, i * STOREY - 0.11, zc, C.stone);
  b.box('stone', w + 0.6, 0.35, d + 0.6, 0, H - 0.1, zc, C.stone);
  // pub frontage: dark painted ground floor with the same windows
  b.box('win', w, 3.1, 0.4, 0, 0, zf + out * 0.2, o.ground);
  b.box('stone', w + 0.2, 0.2, 0.7, 0, 3.05, zf + out * 0.25, C.stone);
  // door under a little canopy, with a lantern
  const dx = cols[Math.floor(cols.length / 2)];
  b.box('wood', 1.6, 2.7, 0.14, dx, 0, zf + out * 0.46, C.door);
  b.box('paint', 2.4, 0.16, 1.1, dx, 2.8, zf + out * 0.9, C.charcoal);
  b.light(dx - 1.4, 2.6, zf + out * 0.7);
  b.light(dx + 1.4, 2.6, zf + out * 0.7);
  b.sign('facia', o.cell, Math.min(w - 2, 8.4), 1.05, 0, 3.65, zf + out * 0.62, out < 0 ? Math.PI : 0);
  // two-storey bay windows
  for (const i of bays) {
    const x = cols[i], bh = STOREY * Math.min(2, n - 1);
    b.box('stone', 3.4, 0.5, 1.0, x, STOREY - 0.5, zf + out * 0.5, C.stone);
    b.box('win', 3.4, bh, 1.0, x, STOREY, zf + out * 0.5, wall);
    b.box('stone', 3.9, 0.28, 1.5, x, STOREY + bh, zf + out * 0.62, C.stone);
  }
  // hanging baskets under the first-floor windows
  const bask = [['#d83a6a', '#f070a0'], ['#8a3ab8', '#b870e0'], ['#d8c020', '#f4e050'], ['#e04a30', '#ff7050']];
  [1, 3, cols.length - 2, cols.length - 4].forEach((ci, k) => {
    const x = cols[ci];
    if (x === undefined) return;
    b.box('metal', 0.06, 0.06, 0.9, x, 3.55, zf + out * 0.55, C.iron);
    b.oct('paint', 0.3, x, 3.2, zf + out * 0.95, bask[k % 4]);
  });
  // hanging pub sign on a bracket at the corner
  const bx = (o.signSide ?? 1) * (w / 2 - 0.1);
  b.box('metal', 0.08, 0.08, 1.8, bx, 5.1, zf + out * 0.9, C.iron);
  b.sign('sign', o.cell, 1.2, 1.3, bx - 0.06, 4.4, zf + out * 1.5, Math.PI / 2);
  b.sign('sign', o.cell, 1.2, 1.3, bx + 0.06, 4.4, zf + out * 1.5, -Math.PI / 2);
  // roof
  if (o.mansard) {
    b.hip('roof', w + 0.6, d + 0.6, 2.8, 0, H, zc, o.roofC || C.slate, 0.84);
    b.box('roof', w * 0.84, 0.3, d * 0.84, 0, H + 2.8, zc, C.slate);
    for (const i of dormers) dormer(b, cols[i], H + 0.1, zf + out * 0.25, out, C.slate, wall);
  } else {
    b.roof(w, d, d * 0.36, 0, H, zc, wall, o.roofC || C.slate, true);
    for (const i of dormers) dormer(b, cols[i], H, zf, out, C.slate, wall);
    for (const i of o.gables || []) {
      b.roof(4.0, 3.6, 2.6, cols[i], H + 0.1, zf + out * 0.15 - out * 1.8, wall, o.roofC || C.slate, false);
    }
  }
  for (const k of o.chimneys || [-1, 0.45, 1]) chimney(b, k * (w / 2 - 1.8), H + (o.mansard ? 1.8 : 1.3), zc, 3.2);
  // corner turret
  if (o.turret) {
    const tx = o.turret * (w / 2);
    b.cyl('win', 2.3, 2.3, H + 1.2, tx, 0, zf - out * 0.2, wall, 8);
    b.cyl('roof', 0, 2.9, 4.6, tx, H + 1.2, zf - out * 0.2, o.roofC || C.slate, 8);
    b.cyl('metal', 0.05, 0.05, 1.8, tx, H + 5.8, zf - out * 0.2, C.gold, 4);
  }
  // lit ground and first-floor windows glow at dusk
  cols.forEach((x) => { b.light(x, 1.8, zf + out * 0.5); b.light(x, 5.4, zf + out * 0.12); });
  // outdoor seating
  if (o.slab !== false && front < 0 && z0 > 4) {
    b.box('stone', w + 6, 0.16, z0 - 1.6, 0, 0, (z0 + 1.6) / 2, C.paving);
  }
  const zt = o.tableZ ?? Math.max(2.4, z0 - 3.2);
  const nT = o.tables ?? 4;
  for (let i = 0; i < nT; i++) {
    const x = (i - (nT - 1) / 2) * Math.min(6.8, (w - 2) / Math.max(1, nT - 1));
    picnic(b, x, zt - (i % 2) * (z0 > 12 ? 3.4 : 0), i % 2 === 0, rnd);
  }
  if (front < 0 && z0 > 8 && o.slab !== false) {
    b.box('metal', w + 5, 0.06, 0.06, 0, 1.0, 1.7, C.iron);
    for (let x = -w / 2 - 2.5; x <= w / 2 + 2.6; x += 3.4) b.box('metal', 0.06, 1.0, 0.06, x, 0, 1.7, C.iron);
  }
}

/** The Founders Arms: a low modern pub, timber and glass, with a big river terrace. */
function foundersArms(b, o, rnd) {
  const { w, d, z0 } = o, zc = z0 + d / 2;
  b.box('glass', w, 3.4, d, 0, 0, zc, C.glassDark);
  b.box('win', w - 3.4, 3.4, d - 3.4, 0, 3.4, zc + 1.7, C.timberLight);
  b.box('conc', w + 3, 0.4, d + 3, 0, 6.8, zc, C.conc);
  b.box('paint', w * 0.4, 1.6, 2.4, -w * 0.15, 7.2, zc + 2, C.concDark);
  b.sign('facia', 5, 9, 1.1, 0, 3.8, z0 - 0.05, Math.PI);
  b.sign('sign', 5, 1.4, 1.5, 0, 4.6, z0 - 1.2, Math.PI);
  b.box('metal', 0.1, 3.4, 0.1, 0, 3.4, z0 - 1.2, C.iron);
  // timber deck terrace to the river, with benches and parasols
  b.box('wood', w + 8, 0.2, z0 - 2.0, 0, 0, (z0 + 2.0) / 2, C.timberLight);
  for (let i = 0; i < 5; i++) picnic(b, (i - 2) * 6.2, z0 - 3.4 - (i % 2) * 4, i % 2 === 0, rnd);
  b.box('glass', w * 0.9, 1.1, 0.06, 0, 0.2, 2.2, C.glass);
  for (let x = -w / 2; x <= w / 2; x += 6.8) { b.light(x, 1.8, z0 - 0.4); }
  for (let x = -w / 2 + 1.7; x < w / 2; x += 3.4) b.light(x, 5.2, z0 + 1.4);
}

/** The Old Thameside Inn: a converted Victorian warehouse in yellow stock brick with a hoist canopy. */
function thamesideInn(b, o, rnd) {
  pub(b, { ...o, chimneys: [-0.8, 0.8], tables: 3 }, rnd);
  const { w, z0 } = o;
  b.box('wood', 2.6, 0.2, 1.8, 0, 3.4 * 4 - 1.0, z0 - 0.9, C.timber);        // loading door hood
  b.box('wood', 0.22, 3.0, 0.22, -1.1, 3.4 * 3 - 0.2, z0 - 1.6, C.timber);
  b.box('wood', 0.22, 3.0, 0.22, 1.1, 3.4 * 3 - 0.2, z0 - 1.6, C.timber);
  b.rot('metal', 0.1, 0.1, 2.4, 0, 3.4 * 4 + 1.2, z0 - 1.2, C.iron, 0.2);      // hoist beam
}

// ---------------------------------------------------------------------------------------------
// the waste transfer stations
// ---------------------------------------------------------------------------------------------
/**
 * A big riverside waste transfer shed: ribbed cladding on a concrete push-wall, low pitched roof, roller
 * doors on the river front, an office block, a name board, skips in the yard and lorries.
 */
function wasteShed(b, o, rnd) {
  const { len, d, z0, H } = o, zc = z0 + d / 2;
  b.box('conc', len + 0.4, 2.6, d + 0.4, 0, 0, zc, C.conc);
  b.box('rib', len, H - 2.6, d, 0, 2.6, zc, o.clad);
  b.roof(len, d, o.pitch ?? 2.6, 0, H, zc, o.clad, o.roofC, true, 'rib', 'rib');
  // roller doors on the river face, bay frames in yellow
  const nb = Math.floor((len - 14) / 8);
  for (let i = 0; i < nb; i++) {
    const x = -len / 2 + 7 + 4.5 + i * 8 + (len - 14 - nb * 8) / 2;
    b.box('metal', 7.0, 6.9, 0.3, x, 0, z0 - 0.15, C.hazard);
    b.box('shutter', 6.2, 6.2, 0.2, x, 0, z0 - 0.3, o.door);
    b.box('paint', 0.4, 6.6, 0.4, x - 3.8, 0, z0 - 0.3, C.black);
  }
  // roof vents along the ridge
  for (let x = -len / 2 + 5; x < len / 2 - 4; x += 8) b.box('metal', 3.4, 0.9, 1.2, x, H + (o.pitch ?? 2.6) - 0.1, zc, C.galv);
  // name board
  b.sign('facia', o.cell, 18, 2.25, -len / 2 + 14, H - 1.7, z0 - 0.5, Math.PI);
  // office block at the downstream end
  b.box('win', 10.2, 6.8, 8.5, len / 2 + 3.2, 0, z0 + 4.25, C.concDark);
  b.box('conc', 11, 0.4, 9.3, len / 2 + 3.2, 6.8, z0 + 4.25, C.conc);
  for (let x = len / 2 - 1.7; x < len / 2 + 8; x += 3.4) { b.light(x + 0.0, 1.8, z0 - 0.15); b.light(x, 5.2, z0 - 0.15); }
  // yard: apron, skips, lorries and a fence
  b.box('conc', len + 28, 0.14, z0 - 1.2, 0, 0, (z0 + 1.2) / 2, C.paving);
  for (let i = 0; i < 3; i++) {
    const x = -len / 2 + 9 + i * 13 + rnd() * 3;
    container(b, x, 0.1, 5.0 + rnd() * 2);
    if (i !== 1) container(b, x, 2.65, 5.0);
  }
  lorry(b, len / 2 - 8, 11.5, 0, C.white);
  lorry(b, -len / 2 + 22, 15.5, 0.1, ['#2a6a44', '#3a8a5a']);
  b.box('metal', len + 24, 0.1, 0.1, 0, 2.0, 2.4, C.galv);
  for (let x = -len / 2 - 12; x <= len / 2 + 12; x += 6) b.box('metal', 0.1, 2.0, 0.1, x, 0, 2.4, C.iron);
  // a flue/dust stack and a silo or two
  if (o.stack) b.cyl('metal', 0.9, 1.3, 24, -len / 2 - 4, 0, zc + d / 2 - 2, C.concDark, 10);
  if (o.silos) for (let i = 0; i < o.silos; i++) {
    b.cyl('rib', 3.6, 3.6, 17, len / 2 - 4 - i * 8.5, 0, z0 + d + 4.2, C.galv, 10);
    b.cyl('metal', 0.4, 3.6, 2.2, len / 2 - 4 - i * 8.5, 17, z0 + d + 4.2, C.concDark, 10);
  }
  b.light(-len / 2 + 14, H - 2.2, z0 - 1.0);
}

/** The waste sites: a jetty, conveyor gallery and crane, built in the wall frame (z negative = river). */
export const WASTE_SITES = [
  { id: 'wrwa', name: 'Western Riverside waste transfer station, Wandsworth', s: 1990, side: -1, w: 34.6 },
  { id: 'cringle', name: 'Cringle Dock waste transfer station, Battersea', s: 6400, side: -1, w: 34.6 },
];
const SHED_Z0 = 17;

/** The loading jetty, gantry and crane for a waste site: { group, colliders } in world space. */
export function buildWasteJetty(s, side) {
  const bucket = {};
  const P = frameP(s, side);
  const b = newBuilder(P, 0, bucket);
  const TOP = 3.7, deck = C.timber;
  b.box('wood', 6, 0.4, 23.5, 0, TOP - 0.4, -12.2, deck);        // stem from the wall
  b.box('wood', 38, 0.4, 6, 0, TOP - 0.4, -27, deck);            // loading head
  const posts = [];
  for (const z of [-3, -8, -13, -18, -23]) for (const x of [-2.6, 2.6]) posts.push([x, z]);
  for (const x of [-18.6, -12.4, -6.2, 0, 6.2, 12.4, 18.6]) for (const z of [-24.6, -29.4]) posts.push([x, z]);
  for (const [x, z] of posts) b.cyl('wood', 0.34, 0.42, TOP + 2.4, x, -2.0, z, C.bark, 5);
  b.box('wood', 38.4, 0.5, 0.3, 0, 1.6, -30.4, C.timber);        // fender
  b.box('wood', 38.4, 0.5, 0.3, 0, 0.2, -30.4, C.timber);
  for (const x of [-16, -6, 6, 16]) b.cyl('metal', 0.3, 0.4, 0.8, x, TOP, -29.6, C.iron, 6);
  // low kerbs along the edges
  b.box('conc', 38, 0.9, 0.2, 0, TOP, -24.1, C.concDark);
  b.box('conc', 0.2, 0.9, 23, -3, TOP, -12.5, C.concDark);
  b.box('conc', 0.2, 0.9, 23, 3, TOP, -12.5, C.concDark);
  // hazard-striped bollards and a lamp
  b.light(-3, TOP + 3.4, -8); b.light(3, TOP + 3.4, -20); b.light(0, TOP + 3.4, -28);
  for (const [x, z] of [[-3, -8], [3, -20], [0, -28]]) b.box('metal', 0.14, 3.4, 0.14, x, TOP, z, C.iron);
  // conveyor gallery from the shed, over the wall, to the head
  b.rot('rib', 2.6, 1.8, 44.2, -9, 9.4, -5, C.galv, -0.0817);
  b.rot('metal', 2.9, 0.2, 44.4, -9, 10.45, -5, C.shedGrey, -0.0817);
  for (const z of [-8, -16, -24]) {
    const under = 9.4 + (z + 5) * 0.0817 - 1.0;   // underside of the gallery at z
    for (const x of [-10.1, -7.9]) b.box('metal', 0.45, under + 2.2, 0.45, x, -2.2, z, C.iron);
  }
  b.rot('metal', 1.3, 0.9, 7.4, -9, 5.57, -31.4, C.galv, -0.45);   // discharge chute
  // slewing crane at the head
  b.box('metal', 2.6, 8, 2.6, 8, TOP, -27, C.hazard);
  b.box('metal', 3.4, 2.4, 3.6, 8, TOP + 8, -26.6, C.hazard);
  b.box('glass', 1.4, 1.2, 0.1, 8, TOP + 8.7, -28.4, C.glassDark);
  b.rot('metal', 0.8, 0.8, 15, 8, 13.6, -34.4, C.hazard, 0.34);      // jib over the barges
  b.box('metal', 2.2, 1.6, 2.6, 8, TOP + 8.2, -23.6, C.concDark);   // counterweight
  b.box('metal', 0.07, 6.4, 0.07, 8, 9.6, -41.2, C.iron);            // hoist rope
  b.box('metal', 1.8, 1.2, 1.8, 8, 8.4, -41.2, C.lid);               // grab
  b.light(8, TOP + 11, -27);
  const colliders = posts.filter((_, i) => i % 2 === 0).map(([x, z]) => ({ s: s + (side > 0 ? -x : x), w: -z, side, r: 0.9 }));
  return { group: bucketGroup(bucket, { shadow: true }), colliders };
}

/** A flat rusty lighter carrying yellow lidded waste containers: { group, L, B }. */
export function wasteBarge(rnd) {
  const bucket = {};
  const b = newBuilder({ x: 0, z: 0, yaw: 0 }, 0, bucket);
  const L = 27.6, B = 8.5;
  const hull = [C.rust2, C.iron, C.rust][Math.floor(rnd() * 3)];
  b.box('metal', L, 2.6, B, 0, -1.0, 0, hull);
  b.box('metal', L - 1.2, 0.3, B - 0.9, 0, 1.6, 0, C.concDark);                 // deck
  b.box('metal', L, 0.3, 0.3, 0, 1.6, B / 2 - 0.15, C.iron);                     // coaming
  b.box('metal', L, 0.3, 0.3, 0, 1.6, -B / 2 + 0.15, C.iron);
  b.rot('metal', 0.6, 2.6, B, L / 2 + 0.3, 0.3, 0, hull, 0, 0, -0.35);            // raked bow and stern
  b.rot('metal', 0.6, 2.6, B, -L / 2 - 0.3, 0.3, 0, hull, 0, 0, 0.35);
  for (const [x, z] of [[L / 2 - 1.5, B / 2 - 0.6], [-L / 2 + 1.5, -B / 2 + 0.6], [L / 2 - 1.5, -B / 2 + 0.6], [-L / 2 + 1.5, B / 2 - 0.6]]) b.box('metal', 0.5, 0.6, 0.5, x, 1.9, z, C.iron);
  const slots = [];
  for (let c = 0; c < 4; c++) for (const z of [-2.2, 2.2]) slots.push([-9.6 + c * 6.4, z]);
  for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
  const n = 4 + Math.floor(rnd() * 5);
  for (const [x, z] of slots.slice(0, n)) container(b, x, 1.9, z);
  const g = bucketGroup(bucket, { shadow: true });
  return { group: g, L, B };
}

// ---------------------------------------------------------------------------------------------
// the Tattershall Castle and the Golden Hinde
// ---------------------------------------------------------------------------------------------
/** The paddle steamer turned floating pub: white hull, black upperworks, red-and-black funnel. */
export function tattershallCastle() {
  const bucket = {};
  const b = newBuilder({ x: 0, z: 0, yaw: 0 }, 0, bucket);
  const L = 64, B = 9.4;
  const hull = [[-L / 2, -B / 2 + 1.2], [-L / 2 + 1.2, -B / 2], [L / 2 - 14, -B / 2], [L / 2 - 5, -B / 4], [L / 2, 0], [L / 2 - 5, B / 4], [L / 2 - 14, B / 2], [-L / 2 + 1.2, B / 2], [-L / 2, B / 2 - 1.2]];
  b.plan('paint', hull, 4.4, -1.0, C.hull);                                                    // hull up to the main deck at 3.4
  b.plan('paint', hull.map(([x, z]) => [x * 1.004, z * 1.02]), 0.8, -1.0, C.black);            // waterline band
  b.box('win', 40.8, 3.4, B - 2.2, -4, 3.4, 0, C.charcoal);                                    // main saloon
  b.box('paint', 41.4, 0.3, B - 1.4, -4, 6.65, 0, C.black);
  b.box('win', 27.2, 3.4, B - 3.4, -6.8, 6.8, 0, C.charcoal);                                  // upper saloon
  b.box('paint', 28.5, 0.3, B - 2.4, -6.8, 10.05, 0, C.black);
  b.box('win', 6.8, 3.4, 5.4, 10.2, 10.2, 0, C.charcoal);                                      // wheelhouse
  b.box('paint', 7.6, 0.3, 6.2, 10.2, 13.5, 0, C.black);
  b.box('metal', 0.2, 1.4, 0.2, 10.2, 13.8, 0, C.iron);
  // paddle boxes: black drums on white sponsons
  for (const sg of [-1, 1]) {
    b.box('paint', 9, 0.5, 2.2, -4, 2.6, sg * (B / 2 + 0.9), C.hull);
    b.drum('paint', 3.6, 1.7, -4, 5.2, sg * (B / 2 + 1.1), C.black, 14);
    b.drum('metal', 2.6, 1.9, -4, 5.2, sg * (B / 2 + 1.1), C.concDark, 8);
  }
  // funnel: red with a black cap, tall and oval
  b.cyl('paint', 1.5, 1.7, 6.6, -9, 10.2, 0, C.red, 10, 1.5, 1);
  b.cyl('paint', 1.5, 1.5, 1.3, -9, 16.8, 0, C.black, 10, 1.5, 1);
  b.cyl('metal', 0.14, 0.2, 11, 22, 3.4, 0, C.iron, 5);                                          // foremast
  b.cyl('metal', 0.14, 0.2, 7, -25, 3.4, 0, C.iron, 5);
  // lifeboats, rails and the name boards
  for (const sg of [-1, 1]) {
    b.box('paint', 5.6, 1.0, 1.7, -12, 10.2, sg * 2.2, C.hull);
    b.box('paint', 5.6, 1.0, 1.7, -2, 10.2, sg * 2.2, C.hull);
    b.box('metal', 40, 0.08, 0.08, -4, 4.4, sg * (B / 2 - 0.2), C.hull);
    b.sign('facia', 10, 13, 1.65, -6.8, 8.5, sg * 3.06, sg > 0 ? 0 : Math.PI);
  }
  b.box('metal', 12, 0.08, 0.08, 20, 4.4, 0, C.hull);
  for (let x = -14; x < 10; x += 3) { b.light(x, 5.1, 3.7); b.light(x, 8.5, 3.1); b.light(x, 5.1, -3.7); b.light(x, 8.5, -3.1); }
  return { group: bucketGroup(bucket, { shadow: true }), L, B };
}

/** The Golden Hinde, Drake's galleon, afloat in her dock (static): built at the dock's water level y. */
function goldenHinde(b, x, z, y) {
  const L = 30, B = 7.4;
  const hull = [[-L / 2, -B / 2 + 1.2], [-L / 2 + 2, -B / 2], [L / 2 - 8, -B / 2 - 0.2], [L / 2 - 2, -B / 4], [L / 2 + 2, 0], [L / 2 - 2, B / 4], [L / 2 - 8, B / 2 + 0.2], [-L / 2 + 2, B / 2], [-L / 2, B / 2 - 1.2]];
  const sh = hull.map(([px, pz]) => [px + x, pz + z]);
  b.plan('paint', sh, 3.0, y - 1.0, C.hullBrown);
  b.plan('paint', sh.map(([px, pz]) => [(px - x) * 1.01 + x, (pz - z) * 1.03 + z]), 0.4, y + 1.4, C.gold);   // gilt wale
  b.box('paint', 8, 2.6, B - 0.6, x - L / 2 + 4.6, y + 2.0, z, C.hullBrown);                       // sterncastle
  b.box('paint', 10, 0.5, B - 0.2, x - L / 2 + 4.6, y + 4.5, z, C.timber);
  b.box('paint', 5.5, 1.8, B - 1.4, x + L / 2 - 6, y + 2.0, z, C.hullBrown);                       // forecastle
  b.box('wood', 10, 0.22, B - 1.4, x - 1.5, y + 2.0, z, C.timberLight);                             // waist deck
  b.box('metal', 0.5, 2.2, 0.5, x - L / 2 + 0.6, y + 4.4, z, C.gold);                               // stern lantern
  for (const [mx, mh, sw] of [[x + 6, 17, 6.4], [x - 2, 20, 7.4], [x - 11, 12, 5]]) {
    b.cyl('wood', 0.2, 0.3, mh, mx, y + 2.0, z, C.bark, 6);
    b.box('paint', 0.1, 4.6, sw, mx + 0.5, y + 2.0 + mh * 0.42, z, C.sail);
    b.box('paint', 0.1, 3.2, sw * 0.7, mx + 0.5, y + 2.0 + mh * 0.82, z, C.sail);
    b.box('paint', 0.12, 0.6, 0.6, mx + 0.56, y + 2.0 + mh * 0.5, z, C.red);
  }
  b.rot('wood', 0.2, 0.2, 7, x + L / 2 + 2.2, y + 3.4, z, C.bark, -0.5);                            // bowsprit
  b.box('paint', 0.1, 2.4, 1.6, x - 1.5, y + 2.8, z + B / 2 - 0.3, C.red);
}

// ---------------------------------------------------------------------------------------------
// Deodar Road: Victorian semis with long gardens running down to the river wall
// ---------------------------------------------------------------------------------------------
function semiPair(b, o, rnd, boat) {
  const W = 13.6, d = 10.2, H = 3 * STOREY, z0 = o.z0, zc = z0 + d / 2, zf = z0 + d;
  const { wall } = o;
  b.box('win', W, H, d, 0, 0, zc, wall);
  b.box('stone', W + 0.3, 0.55, d + 0.3, 0, 0, zc, C.stone);
  b.box('stone', W + 0.2, 0.2, d + 0.2, 0, STOREY - 0.1, zc, C.stone);
  b.box('stone', W + 0.5, 0.32, d + 0.5, 0, H - 0.05, zc, C.stone);
  b.roof(W, d, 3.8, 0, H, zc, wall, o.roofC, true);
  for (const x of [-6.2, 0, 6.2]) chimney(b, x, H + 1.2, zc, 2.8);
  for (const sg of [-1, 1]) {
    const x = sg * 5.1;
    // front: two-storey bay under a cross gable, and a porch at the inner column
    b.box('stone', 3.4, 0.5, 1.0, x, 0, zf + 0.5, C.stone);
    b.box('win', 3.4, 2 * STOREY, 1.0, x, 0, zf + 0.5, wall);
    b.box('stone', 3.9, 0.26, 1.5, x, 2 * STOREY, zf + 0.6, C.stone);
    b.roof(4.0, 3.4, 2.7, x, H + 0.1, zf - 1.6, wall, o.roofC, false);
    b.tileBox(1.1, 1.1, 0.14, x, H + 0.4, zf + 0.2, C.white, 1.1);
    b.box('stone', 2.0, 3.1, 1.1, sg * 1.7, 0, zf + 0.55, C.stone);
    b.box('wood', 1.1, 2.4, 0.12, sg * 1.7, 0, zf + 1.12, o.door);
    b.box('stone', 2.4, 0.25, 1.4, sg * 1.7, 3.1, zf + 0.7, C.stone);
    // back: a two-storey outrigger, sometimes a glass conservatory
    b.box('win', 3.4, 2 * STOREY, 4.4, sg * 1.7, 0, z0 - 2.2, wall);
    b.roof(3.4, 4.4, 1.7, sg * 1.7, 2 * STOREY, z0 - 2.2, wall, o.roofC, false);
    if (rnd() < 0.5) {
      b.box('glass', 3.4, 2.6, 3.0, sg * 5.1, 0, z0 - 1.5, C.glass);
      b.box('glass', 3.6, 0.2, 3.2, sg * 5.1, 2.6, z0 - 1.5, C.glassDark);
    }
    b.light(sg * 1.7, 1.8, zf + 0.3); b.light(sg * 5.1, 5.2, zf + 1.0);
    // the garden
    const gx = sg * 3.4;
    b.box('stone', 1.1, 0.06, z0 - 9, gx, 0.42, (z0 + 3) / 2 - 1.2, C.gravel);                   // path
    for (let i = 0; i < 1 + (rnd() < 0.55 ? 1 : 0); i++) tree(b, gx + (rnd() - 0.5) * 4.2, 8 + rnd() * (z0 - 18), 1.5 + rnd() * 1.4, rnd);
    shrub(b, gx + (rnd() < 0.5 ? -2.4 : 2.4), 4 + rnd() * (z0 - 10), 0.8 + rnd() * 0.6, rnd);
    if (rnd() < 0.5) {
      const sz = z0 - 6 - rnd() * 6;
      b.box('wood', 2.4, 2.2, 3.0, gx + 1.2, 0.3, sz, C.timberLight);
      b.box('roof', 2.8, 0.14, 3.4, gx + 1.2, 2.5, sz, C.slate);
    }
  }
  b.box('grass', W, 0.12, z0 - 1.9, 0, 0.28, (z0 + 1.7) / 2, C.lawn);
  // party fences and walls between plots, and the garden wall at the river
  b.box('brick', 0.22, 1.5, z0 - 1.9, 0, 0.3, (z0 + 1.7) / 2, C.brick2);
  for (const sg of [-1, 1]) b.box('wood', 0.1, 1.7, z0 - 1.9, sg * (W / 2), 0.3, (z0 + 1.7) / 2, C.timber);
  b.box('brick', W, 1.7, 0.35, 0, 0.3, 1.5, C.brick2);
  b.box('wood', 1.1, 1.8, 0.4, rnd() < 0.5 ? -3.4 : 3.4, 0.3, 1.5, C.doorGreen);
  // a boathouse hut on some plots
  if (boat) {
    const bx = boat * 3.4;
    b.box('wood', 4.2, 2.8, 5.0, bx, 0.3, 4.5, C.timberLight);
    b.roof(4.2, 5.0, 1.4, bx, 3.1, 4.5, C.timberLight, C.slate, true, 'wood', 'roof');
    b.box('wood', 2.6, 2.4, 0.12, bx, 0.3, 1.9, C.doorBlue);
  }
}
/** A private timber landing stage reaching out over the foreshore from the wall, with a dinghy. */
function landingStage(b, x, rnd) {
  const yOff = WALL_TOP - 0.3;
  const deckY = 3.2 - yOff;
  b.box('wood', 2.6, 0.2, 7.5, x, deckY, -5.2, C.timberLight);
  for (const z of [-2.4, -5.2, -8.4]) for (const sx of [-1, 1]) b.cyl('wood', 0.2, 0.26, 5.2, x + sx * 1.15, -1.5 - yOff, z, C.bark, 5);
  b.rot('wood', 1.2, 0.1, 4.26, x, -1.475, -0.7, C.timber, -1.03);
  const col = [['#e8e8e4', '#ffffff'], ['#1f3a5a', '#2f5a8a'], ['#a01c1c', '#c83030']][Math.floor(rnd() * 3)];
  b.box('paint', 1.3, 0.5, 3.4, x + 2.0, deckY - 0.3, -6.4, col);
}

// ---------------------------------------------------------------------------------------------
// the site table
// ---------------------------------------------------------------------------------------------
const bridgeS = (name) => RIVER.bridges.find((x) => x.name === name)?.s ?? 0;
const PUBS = [
  { id: 'ship', cell: 0, s: 2283, side: -1, z0: 17, w: 27.2, d: 10.2, n: 3, wall: C.cream, ground: C.pubGreen, dormers: [1, 3, 4, 6], tables: 7, rep: [[0, 28, 26]] },
  { id: 'duke', cell: 1, s: 405, side: -1, z0: 10.2, w: 27.2, d: 10.2, n: 3, wall: C.brick, ground: C.maroon, bays: [1, 6], gables: [1, 6], turret: 1, dormers: [3, 4], tables: 3, slab: false, tableZ: 6, rep: [[0, 15, 26]] },
  { id: 'star', cell: 2, s: 504, side: -1, z0: 17, w: 27.2, d: 13.6, n: 4, wall: C.stucco, ground: C.black, bays: [2, 5], mansard: true, turret: -1, dormers: [1, 3, 4, 6], tables: 3, slab: false, tableZ: 6, rep: [[0, 31, 32]] },
  { id: 'morpeth', cell: 3, s: 8000, side: 1, z0: 10.2, w: 13.6, d: 10.2, n: 3, wall: C.brickPale, ground: C.pubGreen, dormers: [1, 2], tables: 2, chimneys: [-1, 1], rep: [[0, 16, 18]] },
  { id: 'anchor', cell: 4, s: 12107, side: -1, z0: 13.6, w: 20.4, d: 13.6, n: 3, wall: C.brick2, ground: C.navy, bays: [2], dormers: [1, 4], tables: 5, rep: [[0, 20, 16]] },
  { id: 'founders', cell: 5, s: 11426, side: -1, z0: 23.8, w: 20.4, d: 13.6, n: 2, rep: [[0, 32, 26]], kind: 'founders' },
  { id: 'doggett', cell: 6, s: 11222, side: -1, z0: 6.8, w: 20.4, d: 10.2, n: 4, wall: C.stucco, ground: C.maroon, bays: [2], mansard: true, turret: 1, dormers: [0, 1, 4, 5], tables: 4, rep: [[3, 25, 34]] },
  { id: 'thameside', cell: 7, s: 12306, side: -1, z0: 17, w: 20.4, d: 13.6, n: 4, wall: C.stock, ground: C.navy, bays: [], dormers: [], tables: 3, rep: [[0, 40, 40]], kind: 'thameside' },
];
// the Golden Hinde's dock (a raised basin inland of the wall), upstream of the Old Thameside Inn
const HINDE = { s: 12258, side: -1, z: 5, len: 40, wid: 13 };
const WASTE = [
  { id: 'wrwa', s: 1990, cell: 8, z0: SHED_Z0, len: 80, d: 32, H: 12.5, clad: C.shedGreen, roofC: C.shedGrey, door: C.shedGrey, stack: true, rep: [[0, 40, 36], [-8, 85, 36], [30, 50, 30]] },
  { id: 'cringle', s: 6400, cell: 9, z0: SHED_Z0, len: 56, d: 34, H: 13.5, clad: C.blueGrey, roofC: C.galv, door: C.shedGreen, silos: 2, rep: [[0, 36, 64]] },
];
// Deodar Road, Putney: pairs of semis along two stretches of the south bank either side of the railway bridge
const DEODAR = [];
{
  const rnd = mulberry32(81);
  const rows = [[716, 776, 30.6], [840, 1050, 34]];
  for (const [a, e, z0] of rows) {
    for (let s = a; s < e; s += 14.6) DEODAR.push({ s, z0, wall: [C.brick, C.brick2, C.brickPale, C.stock, C.brick][Math.floor(rnd() * 5)], roofC: rnd() < 0.7 ? C.slate : C.tile, door: [C.door, C.doorBlue, C.doorGreen][Math.floor(rnd() * 3)], boat: rnd() < 0.28 ? (rnd() < 0.5 ? -1 : 1) : 0, stage: rnd() < 0.3 ? (rnd() < 0.5 ? -1 : 1) : 0 });
  }
}

const READY = RIVER.length > 0;
if (READY) {
  for (const p of PUBS) p.P = frameP(p.s, p.side);
  for (const w of WASTE) w.P = frameP(w.s, -1);
}
const ZONE = (P, list) => list.map(([lx, lz, r]) => { const [x, z] = toWorldXZ(P, lx, lz); return [...unproj(x, z), r]; });

/** [lat, lon, radiusMetres]: OSM building blocks inside these are replaced by the models here. */
export const RIVERSIDE2_REPLACED = READY
  ? [
      ...PUBS.flatMap((p) => ZONE(p.P, p.rep)),
      ...WASTE.flatMap((w) => ZONE(w.P, w.rep)),
      ...ZONE(frameP(HINDE.s, -1), [[0, 50, 22]]),
      ...DEODAR.flatMap((h) => ZONE(frameP(h.s, -1), [[0, h.z0 + 5, 13]])),
    ]
  : [];

// ---------------------------------------------------------------------------------------------
// the Wandle
// ---------------------------------------------------------------------------------------------
function wandle(scene, bucket) {
  const sW = WANDLE.s, H = WANDLE.half, L = WANDLE.len, T = WALL_TOP;
  const P = frameP(sW, -1);
  const b = newBuilder(P, 0, bucket);
  const bedAt = (v) => 1.15 + (v / L) * 0.55;
  const wallC = ['#6f6a5c', '#9a9484'];
  for (const sg of [-1, 1]) {
    const x = sg * (H + 0.6);
    b.box('stone', 1.2, T + 0.1 - 0.4, L + 0.6, x, 0.4, L / 2 - 0.3, wallC);             // channel wall
    b.box('stone', 1.2, 3.6, 9, x, 0.5, -4.5, wallC);                                         // wing wall out onto the foreshore
    b.box('stone', 1.6, 0.3, L + 0.9, x, T + 0.1, L / 2 - 0.3, ['#8a8478', '#aaa498']);      // coping
    // railings along both sides
    b.box('metal', 0.07, 0.07, L - 4, sg * (H + 0.9), T + 1.1, L / 2 - 0.3, C.iron);
    for (let z = 4; z < L - 3; z += 7) b.box('metal', 0.1, 1.15, 0.1, sg * (H + 0.9), T + 0.1, z, C.iron);
  }
  b.rot('paint', 2 * H, 0.3, L / Math.cos(0.0047), 0, bedAt(L / 2) - 0.15, L / 2, C.mud, -Math.atan2(0.55, L));
  // the culvert it comes out of, at the inland end
  b.box('stone', 2 * H + 2.4, T + 0.1 - 0.4, 1.4, 0, 0.4, L + 0.7, wallC);
  b.box('paint', 5.2, 3.2, 0.2, 0, bedAt(L) + 0.1, L - 0.1, ['#050505', '#0c0c0c']);
  b.box('stone', 6.4, 0.7, 0.4, 0, bedAt(L) + 3.3, L - 0.2, ['#8a8478', '#aaa498']);
  // an iron footbridge across it
  const zb = 62;
  b.box('metal', 2 * H + 3.6, 0.3, 2.6, 0, T + 0.1, zb, C.galv);
  for (const sg of [-1, 1]) {
    b.box('metal', 2 * H + 3.6, 0.09, 0.09, 0, T + 1.3, zb + sg * 1.25, C.iron);
    b.box('metal', 2 * H + 3.6, 0.07, 0.07, 0, T + 0.7, zb + sg * 1.25, C.iron);
    for (let x = -H - 1.6; x <= H + 1.7; x += 2.5) b.box('metal', 0.07, 1.3, 0.07, x, T + 0.2, zb + sg * 1.25, C.iron);
  }
  // reed island and reeds along the delta
  const rnd = mulberry32(13);
  const reed = (s, w) => {
    const ground = groundHeight(s, w, -1);
    const [x, z] = toWorld(s, -(bankAt(s, -1) - w));
    const col = rnd() < 0.7 ? ['#4a5a28', '#8a9a48'] : ['#7a6a38', '#c0a860'];
    const h = 1.1 + rnd() * 1.4;
    const g = new THREE.ConeGeometry(0.09 + rnd() * 0.05, h, 3);
    g.rotateZ((rnd() - 0.5) * 0.35); g.rotateX((rnd() - 0.5) * 0.35);
    return { g, x, z, y: ground + h / 2 - 0.05, col };
  };
  const ib = newBuilder({ x: 0, z: 0, yaw: 0 }, 0, bucket);
  const isl = WANDLE.island;
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * isl.r * 0.95;
    const r = reed(sW + isl.ds + Math.cos(a) * rr, isl.w + Math.sin(a) * rr);
    ib.add('leaf', r.g.translate(r.x, r.y, r.z), r.col, 2);
  }
  for (let i = 0; i < 40; i++) {
    const sg = rnd() < 0.5 ? -1 : 1;
    const r = reed(sW + sg * (H + 3 + rnd() * 5), 2 + rnd() * 38);
    ib.add('leaf', r.g.translate(r.x, r.y, r.z), r.col, 2);
  }
  // the water: a flowing ribbon from the culvert down over the foreshore mud
  const pts = [];
  for (let k = 0; k <= 6; k++) { const v = (L - 1) * (1 - k / 6); pts.push([sW, v, bedAt(v) + 0.34, H - 0.15, true]); }
  for (let w = 0; w <= 66; w += 3) pts.push([sW, w, null, 5.2 - w * 0.03, false]);
  const pos = [], idx = [];
  pts.forEach(([s, v, y, hw, inland], i) => {
    for (const sg of [-1, 1]) {
      const lx = sg * hw;
      let yy;
      let wx, wz;
      if (inland) { [wx, wz] = toWorldXZ(P, lx, v); yy = y; }
      else { [wx, wz] = toWorldXZ(P, lx, -v); yy = groundHeight(sW + lx, v, -1) + 0.1; }
      pos.push(wx, yy, wz);
    }
    if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // faces must point up
  const nrm = geo.attributes.normal;
  if (nrm.getY(0) < 0) { const ix = geo.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } geo.computeVertexNormals(); }
  const water = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#41513a', roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.82, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  water.receiveShadow = true;
  water.renderOrder = 2;
  scene.add(water);
}

// ---------------------------------------------------------------------------------------------
export function buildRiverside2(scene) {
  if (!READY) return null;
  mats2();
  const bucket = {};
  const rnd = mulberry32(2024);

  for (const p of PUBS) {
    const b = newBuilder(p.P, WALL_TOP - 0.3, bucket);
    if (p.kind === 'founders') foundersArms(b, p, rnd);
    else if (p.kind === 'thameside') thamesideInn(b, p, rnd);
    else pub(b, p, rnd);
  }
  for (const w of WASTE) wasteShed(newBuilder(w.P, WALL_TOP - 0.3, bucket), w, rnd);

  // Deodar Road
  DEODAR.forEach((h) => {
    const P = frameP(h.s, -1);
    const b = newBuilder(P, WALL_TOP - 0.3, bucket);
    semiPair(b, h, rnd, h.boat);
    if (h.stage) landingStage(b, h.stage * 3.4, rnd);
  });

  // St Mary Overie Dock and the Golden Hinde
  {
    const P = frameP(HINDE.s, HINDE.side);
    const b = newBuilder(P, 0, bucket);
    const y = WALL_TOP + 0.12;
    const zc = HINDE.z + HINDE.wid / 2;
    b.box('stone', HINDE.len + 1.6, 0.55, 0.8, 0, WALL_TOP, HINDE.z - 0.4, C.stone);
    b.box('stone', HINDE.len + 1.6, 0.55, 0.8, 0, WALL_TOP, HINDE.z + HINDE.wid + 0.4, C.stone);
    for (const sg of [-1, 1]) b.box('stone', 0.8, 0.55, HINDE.wid + 1.6, sg * (HINDE.len / 2 + 0.4), WALL_TOP, zc, C.stone);
    b.box('paint', HINDE.len, 0.05, HINDE.wid, 0, WALL_TOP + 0.02, zc, C.water);
    goldenHinde(b, 0, zc, y);
    b.sign('facia', 11, 8, 1, 0, WALL_TOP + 2.4, HINDE.z - 0.9, Math.PI);
    b.box('metal', 0.1, 2.2, 0.1, -3.9, WALL_TOP + 0.3, HINDE.z - 0.9, C.iron);
    b.box('metal', 0.1, 2.2, 0.1, 3.9, WALL_TOP + 0.3, HINDE.z - 0.9, C.iron);
  }

  wandle(scene, bucket);

  const g = bucketGroup(bucket, { shadow: false });
  g.userData.name = 'riverside2';
  scene.add(g);
  return g;
}
