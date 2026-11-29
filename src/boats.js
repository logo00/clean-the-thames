// River traffic: Thames Clippers, tour boats, tugs towing barges, police RIBs and pleasure yachts moving up and down
// the real river. Each boat leaves a V of foam, and its wake reaches the foreshore a little later,
// pushing the water up the beach for a few seconds.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeSoftTexture, makeWindowTexture } from './textures.js';
import { RIVER, frameAt, toWorld, bankAt } from './river.js';
import { mulberry32 } from './noise.js';
import { spansOf } from './bridges.js';

let MATS = null;
function mats() {
  if (!MATS) {
    const soft = makeSoftTexture();
    MATS = {
      paint: surfaceMaterial(soft, { roughness: 0.5 }),
      windows: surfaceMaterial(makeWindowTexture(), { roughness: 0.3 }),
      foam: new THREE.MeshBasicMaterial({ color: '#eef2f0', transparent: true, opacity: 0.26, depthWrite: false }),
    };
  }
  return MATS;
}
const box = (w, h, d, x, y, z, a, b, uv = 2) => {
  const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  boxUV(g, uv);
  verticalGradient(g, a, b, 0.03);
  return g.toNonIndexed();
};
const meshOf = (parts, mat) => {
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
};

const clamp01 = (t) => Math.max(0, Math.min(1, t));
/** A box whose vertices are bent by fn(v) (v is the local vertex, mutated in place). */
const shaped = (w, h, d, x, y, z, a, b, fn, uv = 2) => {
  const g = new THREE.BoxGeometry(w, h, d);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); }
  g.translate(x, y, z);
  boxUV(g, uv);
  verticalGradient(g, a, b, 0.03);
  return g.toNonIndexed();
};
/**
 * A hull: a straight box plus a bow wedge that narrows to `tip` (half-width), rakes forward and lifts
 * with `sheer`; `keel` < 1 narrows the bottom (V-hull). Stripes use the same options plus `ref`
 * (the hull's [bottomY, height]) so they follow the same curves.
 */
function hull(L, h, d, x, y, z, a, b, o = {}) {
  const { bowLen = L * 0.28, tip = 0.3, rake = 0.4, sheer = 0, keel = 1, uv = 2 } = o;
  const ref = o.ref || [y - h / 2, h];
  const fOf = (wy) => (wy - ref[0]) / ref[1];
  const keelK = (f) => 1 - (1 - keel) * (1 - clamp01(f));
  const mid = shaped(L - bowLen, h, d, x - bowLen / 2, y, z, a, b, (v) => { v.z *= keelK(fOf(y + v.y)); }, uv);
  const wedge = shaped(bowLen, h, d, x + L / 2 - bowLen / 2, y, z, a, b, (v) => {
    const f = fOf(y + v.y), k = keelK(f);
    if (v.x > 0) { v.z = Math.sign(v.z) * tip * k; v.x += rake * f; v.y += sheer * f * f; } else v.z *= k;
  }, uv);
  return [mid, wedge];
}
/** A box with the top of its front face swept back (raked windscreen). */
const raked = (w, h, d, x, y, z, a, b, slope, ref, uv = 2) => {
  const r0 = ref ? ref[0] : y - h / 2, rh = ref ? ref[1] : h;
  return shaped(w, h, d, x, y, z, a, b, (v) => { if (v.x > 0) v.x -= slope * clamp01((y + v.y - r0) / rh); }, uv);
};
/** An inflatable tube that runs straight then sweeps in to meet its twin at the bow. */
function tube(x0, L, zc, w, h, y, a, b, bowL = 2.6) {
  const s = Math.sign(zc), az = Math.abs(zc);
  return [
    box(L - bowL, h, w, x0 - bowL / 2, y, zc, a, b),
    shaped(bowL, h, w, x0 + L / 2 - bowL / 2, y, zc, a, b, (v) => {
      if (v.x > 0) { v.z -= s * az * 0.88; if (v.y > 0) { v.x += 0.3; v.y += 0.12; } }
    }),
  ];
}
/** Axis-aligned guard rail (top bar, mid bar and posts) between two points. */
function rail(x0, z0, x1, z1, y, h, step = 1.5, col = ['#c9c9c4', '#ffffff']) {
  const along = x0 !== x1, len = along ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, out = [];
  if (along) { out.push(box(len, 0.06, 0.06, cx, y + h, z0, ...col), box(len, 0.05, 0.05, cx, y + h * 0.5, z0, ...col)); }
  else { out.push(box(0.06, 0.06, len, x0, y + h, cz, ...col), box(0.05, 0.05, len, x0, y + h * 0.5, cz, ...col)); }
  const n = Math.max(1, Math.round(len / step));
  for (let i = 0; i <= n; i++) out.push(box(0.05, h, 0.05, x0 + ((x1 - x0) * i) / n, y + h / 2, z0 + ((z1 - z0) * i) / n, ...col));
  return out;
}
/** Red (port, -z) and green (starboard, +z) sidelights. */
const sideLights = (x, y, half) => [
  box(0.16, 0.16, 0.16, x, y, -half, '#a01010', '#ff4040'),
  box(0.16, 0.16, 0.16, x, y, half, '#0a7a30', '#30ff70'),
];
const lifebuoy = (x, y, z) => [box(0.1, 0.5, 0.5, x, y, z, '#e04a1a', '#ff7a3a'), box(0.11, 0.12, 0.52, x, y, z, '#f4f4f0', '#ffffff')];
const RUBBER = ['#101010', '#262626'];

// Lettering and livery: one canvas texture per design, shared by every boat of that kind.
const LABELS = {};
function labelMat(key, w, h, draw) {
  if (!LABELS[key]) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    LABELS[key] = new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  }
  return LABELS[key];
}
/** Put a label plane on both sides of a boat (z = outer face), readable from outside either way. */
function addLabel(group, mat, w, h, x, y, z) {
  for (const s of [1, -1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, s * (Math.abs(z) + 0.03));
    if (s < 0) m.rotation.y = Math.PI;
    m.renderOrder = 1;
    group.add(m);
  }
}
const drawText = (ctx, text, w, h, size, fill, stroke) => {
  ctx.font = `900 ${size}px Arial, Helvetica, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.1; ctx.strokeStyle = stroke; ctx.strokeText(text, w / 2, h / 2 + size * 0.04); }
  ctx.fillStyle = fill; ctx.fillText(text, w / 2, h / 2 + size * 0.04);
};
const chequer = (ctx, x0, cols, rows, sz, c1, c2) => {
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { ctx.fillStyle = (r + c) % 2 ? c1 : c2; ctx.fillRect(x0 + c * sz, r * sz, sz, sz); }
};
const policeBand = () => labelMat('police', 1024, 128, (ctx, w, h) => {
  chequer(ctx, 0, 16, 2, 64, '#1f4fc0', '#f2d21a');
  ctx.fillStyle = '#f4f4f0'; ctx.fillRect(320, 0, 384, h);
  ctx.fillStyle = '#0d1f4a'; ctx.fillRect(320, 0, 384, 8); ctx.fillRect(320, h - 8, 384, 8);
  ctx.save(); ctx.translate(320, 0); drawText(ctx, 'POLICE', 384, h, 92, '#0d1f4a'); ctx.restore();
});
const rnliText = () => labelMat('rnli', 512, 128, (ctx, w, h) => drawText(ctx, 'RNLI', w, h, 104, '#ffffff', '#13213f'));
const fireText = () => labelMat('fire', 1024, 168, (ctx, w, h) => drawText(ctx, 'FIRE RESCUE', w, h, 138, '#c41e22'));
const fireBand = () => labelMat('firebands', 1024, 64, (ctx) => chequer(ctx, 0, 32, 2, 32, '#c41e22', '#f2d21a'));

// Boats are built pointing along local +x, waterline at y = 0. +z is starboard.
const BUILDERS = {
  clipper() {
    // fast catamaran river bus: navy twin hulls, long cabin with a band of windows, wheelhouse and mast
    const navy = ['#0f1d3a', '#24396a'], deckC = ['#1d2f5a', '#2a4478'], white = ['#e8e8e4', '#ffffff'];
    const p = [];
    for (const s of [-1, 1]) {
      p.push(...hull(32, 2.2, 2.4, 0, 0.3, s * 3.2, ...navy, { bowLen: 9, tip: 0.15, rake: 1.0, sheer: 0.25, keel: 0.75 }));
      p.push(box(20, 0.22, 0.22, -3, 0.45, s * 4.36, ...RUBBER));                  // fender strip
      p.push(...rail(-15.2, s * 4.4, -11, s * 4.4, 1.95, 0.85, 1.4));              // aft deck rail
    }
    p.push(...rail(-15.3, -4.4, -15.3, 4.4, 1.95, 0.85, 1.5));
    p.push(...hull(33, 0.7, 9, 1, 1.6, 0, ...deckC, { bowLen: 4, tip: 1.2, rake: 0.3 }));          // bridge deck between hulls
    p.push(...hull(20.6, 0.4, 8.6, -1, 4.1, 0, ...white, { bowLen: 2.5, tip: 2.8, rake: 0 }));      // roof
    for (let i = 0; i < 8; i++) p.push(box(0.24, 2.05, 8.3, -10.3 + i * 2.5, 2.9, 0, ...navy));       // window pillars
    p.push(box(3.5, 0.4, 4, 6, 4.5, 0, ...deckC), box(4, 0.15, 4.4, 5.8, 5.75, 0, ...white));        // wheelhouse base, roof
    p.push(box(2, 0.5, 1.6, -5, 4.55, 0, '#b8b8b4', '#e0e0dc'), box(2, 0.5, 1.6, -8.5, 4.55, 0, '#b8b8b4', '#e0e0dc'));
    p.push(box(0.14, 2.2, 0.14, 5.2, 6.9, 0, '#8a8a86', '#c9c9c4'), box(0.12, 0.12, 1.5, 5.2, 7.5, 0, '#8a8a86', '#c9c9c4'),
      box(0.1, 0.16, 1.1, 5.2, 6.4, 0, '#2a2a2a', '#555555'), box(0.18, 0.18, 0.18, 5.2, 8.1, 0, '#f4f4f0', '#ffffff'));
    p.push(...sideLights(7.6, 5.4, 2.1), ...lifebuoy(-12, 3.0, 4.45), ...lifebuoy(-12, 3.0, -4.45));
    const win = [raked(20, 2, 8.2, -1, 2.9, 0, '#c9d2dc', '#ffffff', 1.2, undefined, 3), raked(3.6, 0.95, 4.1, 6, 5.15, 0, '#c9d2dc', '#ffffff', 0.5, undefined, 3)];
    const g = new THREE.Group();
    g.add(meshOf(p, mats().paint), meshOf(win, mats().windows));
    return { group: g, length: 34, beam: 9, speed: 11, wake: 0.32, name: 'Thames Clipper' };
  },
  tour() {
    // sightseeing boat: white hull with a blue stripe, glazed lower deck, open upper deck with rails and seats
    const white = ['#c9c6bd', '#f4f2ec'], blue = ['#1f4f9e', '#2f6ed0'];
    const o = { bowLen: 8, tip: 0.3, rake: 0.9, sheer: 0.3, keel: 0.8 };
    const p = [...hull(26, 2.2, 6.5, 0, 0.2, 0, ...white, o)];
    p.push(...hull(26, 0.4, 6.62, 0, 1.0, 0, ...blue, { ...o, tip: 0.33, ref: [-0.9, 2.2] }));
    for (const s of [-1, 1]) p.push(box(18, 0.2, 0.18, -1, 0.1, s * 3.0, ...RUBBER));
    p.push(box(19.2, 0.3, 6.15, -1.5, 1.45, 0, '#d8d6cf', '#ffffff'));                                // cabin sill
    for (let i = 0; i < 8; i++) p.push(box(0.25, 2.3, 6.1, -10.3 + i * 2.5, 2.4, 0, '#d8d6cf', '#ffffff')); // pillars
    p.push(...hull(19.4, 0.3, 6.3, -1.3, 3.75, 0, '#d8d6cf', '#ffffff', { bowLen: 2, tip: 2.6, rake: 0 })); // roof / upper deck
    for (const s of [-1, 1]) p.push(...rail(-10.5, s * 3.05, 7.5, s * 3.05, 3.9, 0.95, 1.5));
    p.push(...rail(-10.8, -3.05, -10.8, 3.05, 3.9, 0.95, 1.5), ...rail(7.8, -3.05, 7.8, 3.05, 3.9, 0.95, 1.5));
    for (let x = -9.5; x <= 2; x += 1.4) for (const s of [-1, 1]) p.push(box(0.4, 0.4, 2.1, x, 4.1, s * 1.45, ...blue)); // bench seats
    p.push(box(2.6, 0.5, 2.6, 5.5, 4.15, 0, ...blue), box(3.1, 0.15, 3.1, 5.4, 5.4, 0, '#d8d6cf', '#ffffff'));    // wheelhouse
    p.push(box(0.8, 1.4, 0.8, -8.5, 4.6, 0, '#9a9a96', '#d8d8d4'), box(0.9, 0.2, 0.9, -8.5, 5.4, 0, '#222222', '#444444')); // funnel
    p.push(box(0.12, 1.7, 0.12, 4.6, 6.25, 0, '#8a8a86', '#c9c9c4'), box(0.1, 0.1, 1.0, 4.6, 6.9, 0, '#8a8a86', '#c9c9c4'),
      box(0.16, 0.16, 0.16, 4.6, 7.15, 0, '#f4f4f0', '#ffffff'));
    p.push(...sideLights(6.9, 4.8, 1.3), ...lifebuoy(-4, 4.55, 3.1), ...lifebuoy(-4, 4.55, -3.1));
    p.push(box(0.04, 1.6, 0.04, -12.3, 4.7, 0, '#8a8a86', '#c9c9c4'), box(0.02, 0.35, 0.6, -12.3, 5.35, 0.32, '#1f4f9e', '#2f6ed0'));
    const win = [raked(19, 2.3, 6, -1.5, 2.4, 0, '#c9d2dc', '#ffffff', 0.8, undefined, 3), raked(2.6, 0.95, 2.6, 5.5, 4.85, 0, '#c9d2dc', '#ffffff', 0.4, undefined, 3)];
    const g = new THREE.Group();
    g.add(meshOf(p, mats().paint), meshOf(win, mats().windows));
    return { group: g, length: 28, beam: 6.5, speed: 4.5, wake: 0.16, name: 'tour boat' };
  },
  tug() {
    // tug (red and black, white wheelhouse) towing two rusty lighter barges on a long line
    const black = ['#151515', '#2a2a2a'], red = ['#9a1c1c', '#c83030'], white = ['#d8d6cf', '#ffffff'];
    const o = { bowLen: 6, tip: 0.6, rake: 0.8, sheer: 0.4, keel: 0.85, ref: [-1, 2.6] };
    const tug = [...hull(16, 2.6, 6, 0, 0.3, 0, ...black, o)];
    tug.push(...hull(16.1, 0.8, 6.12, 0, 1.7, 0, ...red, { ...o, tip: 0.62 }));                    // red bulwark
    tug.push(box(0.5, 0.55, 1.1, 8.5, 0.9, 0, ...RUBBER));                                           // bow fender
    for (let x = -6; x <= 3.1; x += 1.5) for (const s of [-1, 1]) tug.push(box(0.7, 0.5, 0.3, x, 0.75, s * 3.12, ...RUBBER)); // tyre fenders
    tug.push(box(5, 1.0, 4, 1, 2.6, 0, ...white), box(5.6, 0.25, 4.6, 1, 4.42, 0, '#b8b6af', '#e8e6df'));
    for (const x of [-1.3, 1, 3.3]) tug.push(box(0.2, 1.2, 4.12, x, 3.7, 0, ...white));            // window pillars
    tug.push(box(1.2, 2.4, 1.2, -2.5, 3.6, 0, '#151515', '#c83030'), box(1.3, 0.2, 1.3, -2.5, 4.85, 0, ...black));
    tug.push(box(0.15, 2.2, 0.15, 0.2, 5.6, 0, '#8a8a86', '#c9c9c4'), box(0.12, 0.12, 1.2, 0.2, 6.3, 0, '#8a8a86', '#c9c9c4'),
      box(0.1, 0.16, 1.0, 0.2, 5.5, 0, '#2a2a2a', '#555555'), box(0.4, 0.4, 0.4, 2.7, 4.75, 0, '#c9c9c4', '#ffffff'));
    for (const s of [-1, 1]) tug.push(box(0.2, 2, 0.2, -5.6, 2.7, s * 2.3, ...black));            // towing gantry
    tug.push(box(0.2, 0.2, 4.8, -5.6, 3.8, 0, ...black), box(0.9, 0.5, 0.9, -4.2, 2.35, 0, ...red));
    tug.push(...sideLights(3.7, 4.7, 2.2));
    const g = new THREE.Group();
    const tugWin = [box(5.05, 1.2, 4.08, 1, 3.7, 0, '#c9d2dc', '#ffffff', 3)];
    g.add(meshOf(tug, mats().paint), meshOf(tugWin, mats().windows));
    const barges = [];
    for (let i = 0; i < 2; i++) {
      const x = -36 - i * 31;
      barges.push(...hull(28, 2.4, 9, x, 0.2, 0, '#3a2416', '#7a4424', { bowLen: 4, tip: 3.6, rake: 0.3, sheer: 0.15, keel: 0.9 }));
      for (let k = 0; k < 4; k++) barges.push(box(6, 0.55, 7.2, x - 9.75 + k * 6.5, 1.65, 0, ...(k % 2 ? ['#4a3a2a', '#6a5a46'] : ['#55402c', '#7a6650']))); // hatch covers
      for (const s of [-1, 1]) barges.push(box(26.5, 0.4, 0.3, x, 1.55, s * 3.75, '#2a1a10', '#4a2c18'));
      barges.push(box(0.5, 0.7, 0.5, x + 12, 1.7, 0, '#2a2a2a', '#444444'), box(0.5, 0.7, 0.5, x - 12, 1.7, 0, '#2a2a2a', '#444444')); // bitts
    }
    barges.push(box(14, 0.1, 0.1, -15, 1.2, 0, '#c9b48a', '#e0d0a8'), box(3, 0.1, 0.1, -51.5, 1.4, 0, '#c9b48a', '#e0d0a8')); // tow lines
    g.add(meshOf(barges, mats().paint));
    return { group: g, length: 96, beam: 9, speed: 2.8, wake: 0.14, name: 'tug and barges', tailOffset: 96 };
  },
  rib() {
    // police RIB: grey tubes with a Battenburg band and POLICE lettering, blue console under a yellow T-top
    const tubeC = ['#3a3e42', '#5a5f64'];
    const p = [...hull(8, 0.6, 2.4, 0, 0.1, 0, '#2a2e33', '#4a4f56', { bowLen: 3, tip: 0.2, rake: 0.3, keel: 0.7 })];
    for (const s of [-1, 1]) p.push(...tube(0, 8, s * 1.05, 0.7, 0.75, 0.55, ...tubeC));
    p.push(box(6, 0.05, 1.3, -0.5, 0.42, 0, '#1b1b1b', '#33373b'));
    p.push(box(1.4, 0.9, 1.4, -0.4, 0.85, 0, '#1f3f8f', '#2f5fc0'), box(1.7, 0.12, 1.8, -0.5, 2.05, 0, '#d8b43c', '#f0d050'));
    p.push(box(0.3, 0.16, 1.1, -0.2, 2.18, 0, '#1f3fd0', '#5f8fff'), box(0.06, 0.9, 0.06, -1.0, 2.6, 0, '#8a8a86', '#c9c9c4'));
    for (const s of [-1, 1]) p.push(box(0.08, 0.7, 0.08, 0.2, 1.7, s * 0.85, '#2a2a2a', '#555555'), box(0.5, 0.9, 0.4, -4.1, 0.8, s * 0.5, '#1b1b1b', '#3a3a3a'));
    p.push(box(0.6, 0.5, 1.6, -1.8, 0.62, 0, '#1b1b1b', '#33373b'));
    p.push(...sideLights(0.9, 1.4, 0.5));
    const win = [raked(0.25, 0.65, 1.5, 0.25, 1.62, 0, '#c9d2dc', '#ffffff', 0.25, undefined, 3)];
    const g = new THREE.Group();
    g.add(meshOf(p, mats().paint), meshOf(win, mats().windows));
    addLabel(g, policeBand(), 5.6, 0.7, -0.5, 0.55, 1.05 + 0.35);
    return { group: g, length: 8, beam: 2.8, speed: 9, wake: 0.12, name: 'police boat' };
  },
  lifeboat() {
    // RNLI inshore lifeboat: orange tubes, navy hull, console with a blue light, crew in yellow helmets
    const orange = ['#c84a0f', '#f0701e'], navy = ['#13213f', '#24396a'];
    const p = [...hull(9, 0.7, 2.2, 0, 0.1, 0, ...navy, { bowLen: 3, tip: 0.2, rake: 0.3, keel: 0.7 })];
    for (const s of [-1, 1]) p.push(...tube(0, 9.2, s * 1.15, 0.8, 0.8, 0.55, ...orange));
    p.push(box(1.4, 1.0, 1.4, 0.2, 1.05, 0, ...navy), box(0.25, 0.25, 0.25, 0.2, 1.95, 0, '#2f6fff', '#8fb4ff'));
    for (const s of [-1, 1]) p.push(box(0.12, 1.5, 0.12, -1.6, 1.4, s * 0.9, '#2a2a2a', '#4a4a4a'), box(1.2, 0.8, 0.8, -4, 0.7, s * 0.4, '#1b1b1b', '#3a3a3a')); // A-frame, twin outboards
    p.push(box(0.12, 0.12, 1.9, -1.6, 2.15, 0, '#2a2a2a', '#4a4a4a'), box(0.1, 0.16, 0.9, -1.6, 2.3, 0, '#8a8a86', '#c9c9c4'));
    for (const [x, z] of [[-0.8, -0.5], [-0.8, 0.5], [1.6, 0]]) {
      p.push(box(0.45, 0.8, 0.45, x, 1.1, z, ...orange));          // crew in orange kit
      p.push(box(0.32, 0.3, 0.32, x, 1.65, z, '#d8b42a', '#f8d84a')); // yellow helmets
    }
    const win = [raked(0.2, 0.55, 1.3, 0.85, 1.3, 0, '#c9d2dc', '#ffffff', 0.2, undefined, 3)];
    const g = new THREE.Group();
    g.add(meshOf(p, mats().paint), meshOf(win, mats().windows));
    addLabel(g, rnliText(), 2.4, 0.6, 0.6, 0.55, 1.15 + 0.4);
    return { group: g, length: 9, beam: 3, speed: 10, wake: 0.13, name: 'RNLI lifeboat' };
  },
  fireboat() {
    // London Fire Brigade fireboat: red hull, white cabin, chequered band, blue lights, roof monitors
    const red = ['#7a0f12', '#c41e22'], white = ['#d8d8d4', '#ffffff'], mon = ['#c41e22', '#e8403a'], steel = ['#b0b0ac', '#e0e0dc'];
    const p = [...hull(15.2, 1.8, 4.6, 0.6, 0.2, 0, ...red, { bowLen: 5, tip: 0.5, rake: 0.7, sheer: 0.3 })];
    for (const s of [-1, 1]) {
      p.push(box(10, 0.18, 0.18, -2, 1.0, s * 2.4, '#2a2a2a', '#444444'));                // rubbing strake
      p.push(...rail(-6.8, s * 2.1, 3.2, s * 2.1, 1.1, 0.8, 1.5), ...lifebuoy(-6.2, 1.7, s * 2.1));
      p.push(box(0.5, 0.5, 0.3, 4.4, 0.7, s * 1.3, ...RUBBER));
    }
    p.push(...rail(-6.9, -2.1, -6.9, 2.1, 1.1, 0.8, 1.5));
    p.push(box(7, 1.2, 3.8, -0.5, 1.7, 0, ...white), box(7.4, 0.2, 4.0, -0.5, 3.4, 0, '#c0c0bc', '#e0e0dc'));
    for (const x of [-3.5, -0.5, 2.5]) p.push(box(0.2, 1.0, 3.9, x, 2.8, 0, ...white));
    p.push(box(0.9, 1.8, 1.2, -5.6, 2.0, 0, '#8a1418', '#c41e22'), box(1.0, 0.15, 1.3, -5.6, 2.95, 0, '#222222', '#444444'));   // funnel
    p.push(box(0.6, 0.4, 0.6, -2, 3.7, 0, ...mon), box(1.4, 0.18, 0.18, -1.3, 3.9, 0, ...steel));               // roof monitor
    p.push(box(0.5, 0.5, 0.5, 4.8, 1.35, 0, ...mon), box(1.2, 0.18, 0.18, 5.5, 1.55, 0, ...steel));              // bow monitor
    p.push(box(0.3, 0.2, 1.8, 2.3, 3.6, 0, '#1f3fd0', '#5f8fff'), box(0.18, 2.2, 0.18, -3.3, 4.6, 0, '#8a8a86', '#c9c9c4'),
      box(0.12, 0.12, 1.2, -3.3, 5.3, 0, '#8a8a86', '#c9c9c4'), box(0.1, 0.16, 1.0, -3.3, 4.0, 0, '#2a2a2a', '#555555'),
      box(0.16, 0.16, 0.16, -3.3, 5.8, 0, '#f4f4f0', '#ffffff'));
    p.push(box(0.25, 0.25, 0.25, 1.5, 3.65, -1.5, '#2f6fff', '#8fb4ff'), box(0.25, 0.25, 0.25, 1.5, 3.65, 1.5, '#2f6fff', '#8fb4ff'));
    p.push(...sideLights(2.9, 3.6, 1.95));
    const win = [raked(7.05, 1.0, 3.85, -0.5, 2.8, 0, '#c9d2dc', '#ffffff', 0.5, undefined, 3)];
    const g = new THREE.Group();
    g.add(meshOf(p, mats().paint), meshOf(win, mats().windows));
    addLabel(g, fireBand(), 9.6, 0.6, -1.8, 0.5, 2.3);                 // chequered band on the hull
    addLabel(g, fireText(), 5.2, 0.85, -0.7, 1.7, 1.9);                // FIRE RESCUE on the cabin
    return { group: g, length: 16, beam: 4.6, speed: 7, wake: 0.18, name: 'fireboat' };
  },
  yacht() {
    // pleasure craft: white or cream fibreglass motor yacht / cabin cruiser, 9-20 m, varied trim, maybe a flybridge
    const r = Math.random;
    const L = 9 + r() * 11, B = L * 0.31 + 0.3;
    const draft = 0.35 + L * 0.012, hh = 1.0 + L * 0.055, yc = hh / 2 - draft, top = hh - draft;
    const white = r() < 0.3 ? ['#d6ccaa', '#efe6c8'] : ['#d4d3cd', '#fbfaf6'];
    const trim = [['#16233f', '#263d6b'], ['#1f3358', '#2f4f85'], ['#3c4046', '#5d636b']][Math.floor(r() * 3)];
    const dark = ['#10161f', '#2a3648'];
    const o = { bowLen: L * 0.34, tip: 0.1, rake: L * 0.03, sheer: L * 0.012 + 0.1, keel: 0.55, ref: [-draft, hh] };
    const p = [...hull(L, hh, B, 0, yc, 0, ...white, o)];
    p.push(...hull(L, 0.14, B + 0.06, 0, 0.03, 0, ...trim, { ...o, tip: 0.13 }));              // boot stripe
    p.push(...hull(L, 0.16, B + 0.06, 0, top - 0.25, 0, ...trim, { ...o, tip: 0.13 }));        // sheer stripe
    // cabin
    const cl = L * 0.42, cw = B * 0.68, ch = 0.75 + L * 0.045, xb = L * 0.18, cx = xb - cl / 2, slope = ch * 0.5;
    p.push(raked(cl, ch, cw, cx, top + ch / 2, 0, ...white, slope));
    const roofBack = cx - cl / 2 - 0.1, roofFront = xb - slope + 0.2;
    p.push(box(roofFront - roofBack, 0.1, cw + 0.12, (roofBack + roofFront) / 2, top + ch + 0.05, 0, ...white));
    const roofTop = top + ch + 0.1;
    p.push(raked(cl - 0.35, ch * 0.45, cw + 0.05, cx + 0.205 + 0.03, top + ch * 0.6, 0, ...dark, slope, [top, ch])); // tinted windows
    // aft cockpit, foredeck, swim platform, stern flag
    const xa = xb - cl, hw = B / 2 - 0.06;
    p.push(...rail(-L / 2 + 0.1, -hw, xa, -hw, top, 0.5, 1.2), ...rail(-L / 2 + 0.1, hw, xa, hw, top, 0.5, 1.2), ...rail(-L / 2 + 0.1, -hw, -L / 2 + 0.1, hw, top, 0.5, 1.2));
    p.push(box(0.3, 0.3, B * 0.8, -L / 2 + 0.4, top + 0.15, 0, '#e4dfd0', '#fbf8ee'), box(L * 0.14, 0.12, B * 0.4, xb + L * 0.1, top + 0.06, 0, '#e9e4d4', '#ffffff'));
    p.push(box(0.5, 0.08, B * 0.7, -L / 2 - 0.25, -0.02, 0, '#b0aea8', '#e0ded8'));
    p.push(box(0.04, 1.0, 0.04, -L / 2 + 0.12, top + 0.55, 0, '#8a8a86', '#c9c9c4'), box(0.55, 0.3, 0.02, -L / 2 - 0.15, top + 0.85, 0, '#b01818', '#d83030'));
    for (const s of [-1, 1]) for (const fx of [-L * 0.3, -L * 0.2]) p.push(box(0.14, 0.34, 0.14, fx, top - 0.2, s * (B / 2 + 0.08), '#f4f4f0', '#ffffff')); // fender balls
    p.push(...sideLights(xb - slope - 0.1, top + ch * 0.75, cw / 2));
    // flybridge on some, otherwise a radar mast on the cabin roof
    let mastX = cx - cl * 0.2, mastBase = roofTop;
    if (L > 12 && r() < 0.65) {
      const fl = cl * 0.62, fx = cx - cl / 2 + fl / 2 + 0.25, fw = cw * 0.85, fz = fw / 2 - 0.05;
      p.push(box(fl, 0.1, fw, fx, roofTop + 0.05, 0, ...white), box(0.12, 0.5, fw * 0.95, fx + fl / 2 - 0.05, roofTop + 0.4, 0, ...dark));
      p.push(...rail(fx - fl / 2, -fz, fx + fl / 2, -fz, roofTop + 0.1, 0.45, 1.2), ...rail(fx - fl / 2, fz, fx + fl / 2, fz, roofTop + 0.1, 0.45, 1.2));
      for (const s of [-1, 1]) for (const px of [fx - fl / 2 + 0.1, fx + fl / 2 - 0.1]) p.push(box(0.06, 1.3, 0.06, px, roofTop + 0.75, s * fz, ...trim));
      p.push(box(fl * 0.9, 0.08, fw * 0.95, fx, roofTop + 1.44, 0, ...trim));        // hardtop
      mastX = fx - fl * 0.2; mastBase = roofTop + 1.48;
    }
    const mh = 0.7 + L * 0.04;
    p.push(box(0.08, mh, 0.08, mastX, mastBase + mh / 2, 0, '#8a8a86', '#c9c9c4'), box(0.1, 0.1, 0.7, mastX, mastBase + mh * 0.7, 0, '#2a2a2a', '#555555'),
      box(0.12, 0.12, 0.12, mastX, mastBase + mh + 0.05, 0, '#f4f4f0', '#ffffff'));
    const g = new THREE.Group();
    g.add(meshOf(p, mats().paint));
    return { group: g, length: L, beam: B, speed: 4 + r() * 2, wake: 0.05 + L * 0.003, name: L < 13 ? 'cabin cruiser' : 'motor yacht' };
  },
};

/** A rowing boat: an eight with a cox, or a single sculler. Oars sweep as they go. */
function rowingBoat(kind) {
  const eight = kind === 'eight';
  const L = eight ? 17.5 : 8, seats = eight ? 8 : 1;
  const hullCol = eight ? ['#c9c2a0', '#f2ecd0'] : ['#d8d8d4', '#ffffff'];
  const kit = ['#1f3f8f', '#2f5fc0', '#8a1c3a', '#1f6a3a'][Math.floor(Math.random() * 4)];
  const p = [box(L, 0.35, 0.55, 0, 0.05, 0, ...hullCol, 1), box(L * 0.25, 0.08, 0.3, L * 0.32, 0.26, 0, '#9a9a96', '#c9c9c4', 1)];
  const oars = [];
  const oarGeo = (side) => {
    const g = mergeGeometries([
      box(0.05, 0.05, 3.4, 0, 0, side * 1.7, '#d8d8d4', '#f2f2ee', 1),
      box(0.45, 0.04, 0.2, 0, 0, side * 3.3, kit, kit, 1), // blade in club colours
    ]);
    g.computeVertexNormals();
    return g;
  };
  const sp = eight ? 1.45 : 0;
  for (let i = 0; i < seats; i++) {
    const x = (i - (seats - 1) / 2) * sp - (eight ? 0.8 : 0);
    p.push(box(0.4, 0.75, 0.42, x, 0.6, 0, kit, kit));                   // rower
    p.push(box(0.26, 0.26, 0.26, x + 0.02, 1.12, 0, '#c99a78', '#d8aa88')); // head
    const sides = eight ? [i % 2 ? 1 : -1] : [-1, 1];
    for (const side of sides) {
      p.push(box(0.06, 0.06, 0.8, x + 0.4, 0.4, side * 0.4, '#8a8a86', '#b0b0ac', 1)); // rigger
      const o = new THREE.Mesh(oarGeo(side), mats().paint);
      o.position.set(x + 0.4, 0.42, side * 0.75);
      o.userData.side = side;
      oars.push(o);
    }
  }
  if (eight) {
    p.push(box(0.4, 0.5, 0.4, -L / 2 + 1.4, 0.45, 0, '#2a2a2a', '#3a3a3a'));  // cox
    p.push(box(0.24, 0.24, 0.24, -L / 2 + 1.4, 0.82, 0, '#c99a78', '#d8aa88'));
  }
  const g = new THREE.Group();
  g.add(meshOf(p, mats().paint), ...oars);
  const rate = eight ? 2.6 : 2.1; // strokes every ~2.4 s
  return {
    group: g, length: L, beam: 1, speed: eight ? 5 : 3.6, wake: 0.02, name: eight ? 'rowing eight' : 'sculler', small: true,
    animate(time) {
      const ph = time * rate;
      const sweep = Math.sin(ph) * 0.55;               // oars swing fore and aft
      const lift = Math.cos(ph) > 0 ? 0.0 : 0.12;       // blades out of the water on the recovery
      for (const o of oars) { o.rotation.y = -o.userData.side * sweep; o.rotation.x = o.userData.side * lift; }
    },
  };
}
BUILDERS.eight = () => rowingBoat('eight');
BUILDERS.scull = () => rowingBoat('scull');
/** Debug / previews: build any boat by type. */
export const buildBoat = (type) => BUILDERS[type]();

const MIX = [['clipper', 3], ['tour', 3], ['tug', 1.2], ['rib', 1], ['lifeboat', 1], ['fireboat', 0.7], ['yacht', 1.2]];

/** A V of foam trailing behind a boat (Kelvin wake, about 20° either side). */
function wakeMesh(length, beam) {
  const L = Math.max(30, length * 2.2);
  const spread = Math.tan((19.5 * Math.PI) / 180);
  const w = 1.4;
  const pos = [];
  for (const side of [-1, 1]) {
    const x0 = -length / 2, x1 = x0 - L;
    const z0 = side * beam * 0.45, z1 = side * (beam * 0.45 + L * spread);
    pos.push(x0, 0, z0, x1, 0, z1, x1, 0, z1 + side * w * 2, x0, 0, z0, x1, 0, z1 + side * w * 2, x0, 0, z0 + side * w);
  }
  // churned water straight behind
  pos.push(-length / 2, 0, -beam * 0.3, -length / 2 - L * 0.5, 0, 0, -length / 2, 0, beam * 0.3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const m = new THREE.Mesh(g, mats().foam);
  m.position.y = 0.08;
  m.renderOrder = 2;
  return m;
}

// navigable spans of each bridge, worked out once
const SPANS = RIVER.bridges.map((br) => ({ s: br.s, spans: spansOf(br) }));
const STEER = 160; // start lining up with an arch this far out

/** Where across the river a boat should be at s: its lane, bent to pass through a bridge arch. */
function laneAt(b, s) {
  const half = Math.min(bankAt(s, 1), bankAt(s, -1));
  let d = Math.max(-half + (b.small ? 12 : 25), Math.min(half - (b.small ? 12 : 25), b.lane));
  let near = null;
  for (const br of SPANS) if (Math.abs(br.s - s) < STEER && (!near || Math.abs(br.s - s) < Math.abs(near.s - s))) near = br;
  if (!near) return d;
  // pick the arch nearest the lane that's wide enough, preferring this boat's side of the river
  const need = b.beam / 2 + 3;
  let best = null, bestCost = Infinity;
  for (const sp of near.spans) {
    if (sp.half < need) continue;
    const cost = Math.abs(sp.d - d) + (Math.sign(sp.d) !== Math.sign(b.lane) ? 30 : 0);
    if (cost < bestCost) { bestCost = cost; best = sp; }
  }
  if (!best) return d;
  const target = Math.max(best.d - best.half + need, Math.min(best.d + best.half - need, d));
  const k = 0.5 + 0.5 * Math.cos((Math.PI * Math.abs(near.s - s)) / STEER);
  return d + (target - d) * k;
}

export function createBoats(scene, { level, onWake }) {
  const rand = mulberry32(((Date.now() / 1000) | 0) % 100000);
  const boats = [];
  const RANGE = 700;
  let nextSpawn = 4;

  function spawn(playerS, initial = false) {
    const total = MIX.reduce((t, [, w]) => t + w, 0);
    let r = rand() * total, type = 'tour';
    for (const [k, w] of MIX) { r -= w; if (r <= 0) { type = k; break; } }
    // the Putney reach is the rowing stretch: crews out from the boathouses
    const rowingWater = playerS < RIVER.sPutney + 2600;
    if (rowingWater && rand() < 0.5) type = rand() < 0.6 ? 'eight' : 'scull';
    const b = BUILDERS[type]();
    const down = rand() < 0.5; // downstream keeps to the south half, upstream to the north
    const lane = (down ? -1 : 1) * (b.small ? 14 + rand() * 14 : 22 + rand() * 25);
    // start out of sight, heading towards the player (or anywhere nearby on the first fill)
    const s = initial ? playerS + (rand() * 2 - 1) * RANGE * 0.8 : playerS + (down ? -RANGE : RANGE);
    const wake = wakeMesh(b.length, b.beam);
    if (b.small) wake.scale.set(0.35, 1, 0.2); // rowing boats leave only a faint trail
    b.group.add(wake);
    scene.add(b.group);
    boats.push({ ...b, type, s, lane, dir: down ? 1 : -1, bob: rand() * 6, waked: false });
  }

  const f = {};
  return {
    boats,
    update(dt, time, player) {
      // keep a handful of boats around the player
      nextSpawn -= dt;
      if (!boats.length) { for (let i = 0; i < 3; i++) spawn(player.s, true); }
      if (nextSpawn <= 0) { nextSpawn = 18 + rand() * 30; if (boats.length < 5) spawn(player.s); }

      for (let i = boats.length - 1; i >= 0; i--) {
        const b = boats[i];
        b.s += b.dir * b.speed * dt;
        // keep within the river and clear of the banks
        const s = Math.max(5, Math.min(RIVER.length - 5, b.s));
        const d = laneAt(b, s);
        const dAhead = laneAt(b, s + 3);
        frameAt(s, f);
        const [x, z] = toWorld(s, d);
        const lvl = level();
        b.group.position.set(x, lvl + Math.sin(time * 1.3 + b.bob) * 0.06, z);
        b.animate?.(time);
        // follow the curve of the river, turned a little as it lines up with an arch
        const heading = Math.atan2(-f.tz, f.tx) + Math.atan2(dAhead - d, 3) + (b.dir > 0 ? 0 : Math.PI);
        b.group.rotation.set(Math.sin(time * 0.9 + b.bob) * 0.012, heading, Math.sin(time * 1.1 + b.bob) * 0.015);

        // as it passes, send a wake towards the player's bank
        const tail = b.tailOffset ? b.dir * b.tailOffset * 0.3 : 0;
        if (!b.waked && Math.abs(b.s - tail - player.s) < 15) {
          b.waked = true;
          const dist = Math.abs(player.d - d);
          // a little later the wake reaches the beach (sped up a bit so it feels connected to the boat)
          onWake?.(b.wake * Math.max(0.35, 1 - dist / 260), Math.min(10, dist / 12), b);
        }
        if (Math.abs(b.s - player.s) > RANGE + 150 || b.s < -150 || b.s > RIVER.length + 150) {
          scene.remove(b.group);
          b.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
          boats.splice(i, 1);
        }
      }
    },
  };
}
