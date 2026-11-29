// Hand-built low-poly riverside buildings that OpenStreetMap footprints can't describe:
// hospitals, palaces, churches, concert halls and the high-rise skyline from Chelsea to the Tower.
// Everything is static and merged into one mesh per material.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeSoftTexture, makeGlassFacadeTexture, makeStoneBlockTexture, makeWindowTexture, makeLitWindowTexture, makeWoodTexture } from './textures.js';
import { RIVER, toRiver, frameAt, bankAt, toWorld } from './river.js';
import { WALL_TOP } from './terrain.js';
import { glowPoints, onNightLevel } from './lamps.js';
import { mulberry32 } from './noise.js';

const KX = 111320 * Math.cos((51.49 * Math.PI) / 180), KZ = 110574;
const proj = (lat, lon) => [(lon + 0.15) * KX, -(lat - 51.49) * KZ];
const unproj = (x, z) => [51.49 - z / KZ, x / KX - 0.15];

// colour pairs [bottom, top] for the vertical gradient
const C = {
  brick: ['#8e4a37', '#a85d42'], brick2: ['#7a3f30', '#96523c'], brickPale: ['#a8654a', '#c07a58'], yellow: ['#b39a6a', '#d0b887'],
  stone: ['#c8c0aa', '#e6dfca'], gothic: ['#8d8570', '#b0a78f'], granite: ['#a0786e', '#c4a094'],
  white: ['#cfd0cc', '#ecece8'], cream: ['#d6cca9', '#eee6c8'], conc: ['#85837f', '#aaa8a2'], concDark: ['#66655f', '#85847e'],
  glass: ['#5d7b90', '#b9ccd8'], glassGreen: ['#56786f', '#a4c4bc'], glassDark: ['#2f4556', '#6b8aa0'],
  slate: ['#3a3e46', '#5a5f68'], tile: ['#8a3a28', '#b05035'], lead: ['#6d747a', '#9aa2a6'],
  copper: ['#4c9480', '#86c6ae'], gold: ['#b8892a', '#f0c858'], grass: ['#4a7a34', '#6a9a46'],
};
const SCALE = { win: 3.4, brick: 2, stone: 5, conc: 4, glass: 4, roof: 3, copper: 3, gold: 2, grass: 8, veil: 5 };

const PARTS = {};
const STATS = {};
const LIGHTS = [];
export const RIVERSIDE_STATS = STATS;

function prep(g, a, b, scale) {
  if (g.userData.keepUV) g.computeVertexNormals();
  else boxUV(g, scale);
  verticalGradient(g, a, b, 0.03);
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) n.deleteAttribute(k);
  return n;
}

/** A lofted solid: ring(t, theta) -> [x, y, z] for t in 0..1 (bottom..top), theta round 0..2PI. Capped on top. */
function loft(rings, segs, fn, scale = 4) {
  const pos = [], uv = [], idx = [];
  const W = segs + 1;
  for (let i = 0; i <= rings; i++) {
    const ring = [];
    for (let j = 0; j <= segs; j++) ring.push(fn(i / rings, (j / segs) * Math.PI * 2));
    let per = 0;
    for (let j = 1; j <= segs; j++) per += Math.hypot(ring[j][0] - ring[j - 1][0], ring[j][2] - ring[j - 1][2]);
    for (let j = 0; j <= segs; j++) {
      pos.push(ring[j][0], ring[j][1], ring[j][2]);
      uv.push((j / segs) * per / scale, ring[j][1] / scale);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * W + j, b = a + 1, d = a + W, c = d + 1;
      idx.push(a, d, c, a, c, b);
    }
  }
  // top cap
  let cx = 0, cy = 0, cz = 0;
  for (let j = 0; j < segs; j++) { const k = (rings * W + j) * 3; cx += pos[k]; cy += pos[k + 1]; cz += pos[k + 2]; }
  const ci = pos.length / 3;
  pos.push(cx / segs, cy / segs, cz / segs);
  uv.push(0, 0);
  for (let j = 0; j < segs; j++) idx.push(ci, rings * W + j + 1, rings * W + j);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const ng = g.toNonIndexed();
  ng.userData.keepUV = true;
  return ng;
}

/** Builder bound to one placement: local x along the river, local z inland, y up from street level. */
function makeB(P, id) {
  const m = new THREE.Matrix4().makeRotationY(P.yaw).setPosition(P.x, WALL_TOP - 0.3, P.z);
  const v = new THREE.Vector3();
  const add = (k, g, c) => {
    const p = prep(g, c[0], c[1], SCALE[k]);
    p.applyMatrix4(m);
    (PARTS[k] ||= []).push(p);
    STATS[id] = (STATS[id] || 0) + p.attributes.position.count / 3;
  };
  const b = {
    add,
    box(k, w, h, d, x, y, z, c, ry = 0) {
      const g = new THREE.BoxGeometry(w, h, d);
      if (ry) g.rotateY(ry);
      add(k, g.translate(x, y + h / 2, z), c);
    },
    cyl(k, rt, rb, h, x, y, z, c, seg = 12, sx = 1, sz = 1) {
      const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, rt === 0);
      if (sx !== 1 || sz !== 1) g.scale(sx, 1, sz);
      add(k, g.translate(x, y + h / 2, z), c);
    },
    /** Triangular prism roof: span across, ridge length len, ridge along x by default. */
    gable(k, span, h, len, x, y, z, c, alongX = true) {
      const s = new THREE.Shape();
      s.moveTo(-span / 2, 0); s.lineTo(span / 2, 0); s.lineTo(0, h); s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
      g.translate(0, 0, -len / 2);
      if (alongX) g.rotateY(Math.PI / 2);
      add(k, g.translate(x, y, z), c);
    },
    /** Hipped roof / pyramid / mansard (top = fraction of the base kept at the top). */
    hip(k, w, d, h, x, y, z, c, top = 0) {
      const r = w / Math.SQRT2;
      const g = new THREE.CylinderGeometry(r * top, r, h, 4, 1, top === 0);
      g.rotateY(Math.PI / 4);
      g.scale(1, 1, d / w);
      add(k, g.translate(x, y + h / 2, z), c);
    },
    /** A thin wall run between two local points. */
    wall(k, x0, z0, x1, z1, h, t, c, y = 0) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      b.box(k, len, h, t, (x0 + x1) / 2, y, (z0 + z1) / 2, c, -Math.atan2(z1 - z0, x1 - x0));
    },
    /** Crenellations (merlons) round the top of a rectangular tower. */
    crenel(k, w, d, x, y, z, c, step = 2.2, h = 1.1) {
      const nx = Math.max(2, Math.round(w / step)), nz = Math.max(2, Math.round(d / step));
      for (let i = 0; i < nx; i += 2) {
        const px = x - w / 2 + ((i + 0.5) * w) / nx;
        b.box(k, 1.1, h, 1.1, px, y, z - d / 2 + 0.55, c);
        b.box(k, 1.1, h, 1.1, px, y, z + d / 2 - 0.55, c);
      }
      for (let j = 2; j < nz; j += 2) {
        const pz = z - d / 2 + ((j + 0.5) * d) / nz;
        b.box(k, 1.1, h, 1.1, x - w / 2 + 0.55, y, pz, c);
        b.box(k, 1.1, h, 1.1, x + w / 2 - 0.55, y, pz, c);
      }
    },
    light(x, y, z) { v.set(x, y, z).applyMatrix4(m); LIGHTS.push([v.x, v.y, v.z]); },
  };
  return b;
}

// ---------------------------------------------------------------------------------------------
// placement
// ---------------------------------------------------------------------------------------------
/**
 * Where a site sits. With `set`, the local origin is `set` metres inland of the river wall at the
 * site's along-river position (taken from lat/lon, or `s`), so riverfront buildings meet the wall
 * whatever the OSM-derived centreline does. Without it the real lat/lon is used as is.
 * `abs` ignores the river's direction (rot = yaw in radians).
 */
function placeAt(sp) {
  const [px, pz] = sp.lat !== undefined ? proj(sp.lat, sp.lon) : [0, 0];
  let x, z, yaw;
  if (sp.abs) {
    [x, z] = [px, pz];
    yaw = sp.rot || 0;
  } else {
    let s = sp.s;
    if (s === undefined) s = toRiver(px, pz, {}).s;
    s += sp.ds || 0;
    const f = frameAt(s);
    yaw = Math.atan2(-f.tz, f.tx) + (sp.side > 0 ? Math.PI : 0) + (sp.rot || 0);
    if (sp.set !== undefined) [x, z] = toWorld(s, sp.side * (bankAt(s, sp.side) + sp.set));
    else [x, z] = [px, pz];
  }
  if (sp.dx) { x += Math.cos(yaw) * sp.dx; z -= Math.sin(yaw) * sp.dx; }
  return { x, z, yaw };
}
const toWorldXZ = (P, lx, lz) => [P.x + Math.cos(P.yaw) * lx + Math.sin(P.yaw) * lz, P.z - Math.sin(P.yaw) * lx + Math.cos(P.yaw) * lz];

// ---------------------------------------------------------------------------------------------
// the buildings (local origin = river frontage line for `set` sites, building centre otherwise)
// ---------------------------------------------------------------------------------------------

/** Guy's Hospital Tower: 148 m concrete tower, two linked slabs, a service tower and a ribbed, wider head. */
function guys(b) {
  b.box('win', 56, 12, 30, 2, 0, 0, C.conc);
  b.box('win', 30, 22, 18, -40, 0, 6, C.conc);
  b.box('win', 20, 108, 13, -9, 12, -3, C.conc);
  b.box('win', 15, 108, 13, 9, 12, 3, C.conc);
  b.box('win', 9, 134, 9, 22, 12, -6, C.concDark);
  b.box('conc', 11, 4, 11, 22, 146, -6, C.concDark);
  b.box('conc', 38, 40, 19, 0, 120, 0, C.conc);
  for (let i = 0; i < 10; i++) {
    const x = -17 + i * 3.8;
    b.box('conc', 0.9, 40, 1.2, x, 120, 9.9, C.concDark);
    b.box('conc', 0.9, 40, 1.2, x, 120, -9.9, C.concDark);
  }
  b.box('conc', 24, 6, 12, 0, 160, 0, C.concDark);
  b.cyl('conc', 0.3, 0.4, 14, 0, 166, 0, C.concDark, 5);
  b.light(0, 181, 0);
}

/** St Thomas' Hospital: 1970s white blocks behind, Victorian red-brick pavilions on the river. */
function stThomas(b) {
  // modern wards
  b.box('win', 100, 14, 26, -70, 0, 20, C.conc);
  b.box('win', 96, 38, 17, -70, 14, 60, C.white);
  b.box('win', 17, 32, 64, -112, 0, 85, C.white);
  b.box('win', 17, 44, 64, -28, 0, 88, C.white);
  b.box('win', 30, 44, 20, -70, 14, 88, C.white);
  for (const [x, z, w] of [[-70, 60, 10], [-112, 100, 8], [-28, 108, 9]]) b.box('conc', w, 4, 8, x, 38 + (z === 60 ? 14 : 0), z, C.concDark);
  // Victorian pavilions, linked by an arcaded corridor
  b.box('stone', 90, 5, 5, 48, 0, 3, C.stone);
  for (const x of [14, 48, 82]) {
    b.box('win', 17, 13, 50, x, 0, 30, C.brick);
    b.box('stone', 17.4, 1, 50.4, x, 12.6, 30, C.stone);
    b.box('stone', 17.4, 4, 50.4, x, 0, 30, C.stone);
    b.hip('roof', 17.4, 50.4, 6, x, 13.5, 30, C.slate, 0.5);
    for (const [cx, cz] of [[-4, 12], [4, 12], [-4, 46], [4, 46]]) b.box('brick', 1.2, 3.5, 1.2, x + cx, 17, cz, C.brick2);
    b.box('win', 6, 20, 6, x, 0, 3, C.brick);
    b.hip('roof', 6.6, 6.6, 4, x, 20, 3, C.slate, 0);
  }
}

/** Lambeth Palace: Morton's Tower gatehouse, Great Hall, chapel, Lollards' Tower and brick walls. */
function lambeth(b) {
  for (const sx of [-1, 1]) {
    const x = 45 + sx * 5.5;
    b.box('brick', 8, 19, 8, x, 0, 60, C.brick);
    b.box('stone', 8.6, 0.8, 8.6, x, 19, 60, C.stone);
    b.crenel('stone', 8.6, 8.6, x, 19.8, 60, C.stone);
    b.box('stone', 2.4, 3, 2.4, x + sx * 3, 19, 63, C.stone);
    b.hip('roof', 2.8, 2.8, 2.5, x + sx * 3, 22, 63, C.lead, 0);
  }
  b.box('brick', 3, 6, 8, 45, 10, 60, C.brick);
  b.box('stone', 3.4, 1, 8.6, 45, 16, 60, C.stone);
  // Great Hall with louvre lantern
  b.box('brick', 32, 11, 14, 0, 0, 24, C.brick);
  b.box('stone', 32.4, 0.8, 14.4, 0, 10.6, 24, C.stone);
  b.gable('roof', 15, 9, 32.5, 0, 11.4, 24, C.tile);
  b.box('stone', 3, 3, 3, 0, 19.5, 24, C.stone);
  b.hip('roof', 3.6, 3.6, 4, 0, 22.5, 24, C.lead, 0);
  // chapel
  b.box('stone', 24, 9, 8, -34, 0, 20, C.stone);
  b.gable('roof', 8.6, 4.5, 24.4, -34, 9, 20, C.slate);
  // Lollards' Tower
  b.box('brick', 7, 22, 7, -52, 0, 38, C.brick);
  b.crenel('stone', 7.6, 7.6, -52, 22, 38, C.stone);
  // residential range
  b.box('win', 54, 11, 14, -5, 0, 54, C.brick);
  b.hip('roof', 54.6, 14.6, 5, -5, 11, 54, C.tile, 0.45);
  for (let i = 0; i < 5; i++) b.box('brick', 1.4, 4, 1.4, -26 + i * 10, 14, 54, C.brick2);
  b.wall('brick', -66, 4, 66, 4, 3.4, 1.4, C.brick);
  b.wall('brick', -66, 70, 30, 70, 3.4, 1.4, C.brick);
  b.wall('brick', 60, 70, 66, 70, 3.4, 1.4, C.brick);
  b.wall('brick', -66, 4, -66, 70, 3.4, 1.4, C.brick);
  b.wall('brick', 66, 4, 66, 70, 3.4, 1.4, C.brick);
}

/** St Mary-at-Lambeth (now the Garden Museum): stone west tower, nave and chancel. */
function stMaryLambeth(b) {
  b.box('stone', 7.5, 22, 7.5, 0, 0, 0, C.gothic);
  b.crenel('stone', 7.5, 7.5, 0, 22, 0, C.gothic);
  b.cyl('stone', 1, 1.2, 25, 4.6, 0, 4.6, C.gothic, 6);
  b.box('stone', 22, 9, 11, 14, 0, 0, C.gothic);
  b.gable('roof', 11.5, 4.5, 22.4, 14, 9, 0, C.slate);
  b.box('stone', 8, 7, 8, 29, 0, 0, C.gothic);
  b.gable('roof', 8.6, 3.5, 8.4, 29, 7, 0, C.slate);
  for (let i = 0; i < 4; i++) for (const sz of [-1, 1]) b.box('stone', 1, 6, 1.4, 6 + i * 5, 0, sz * 6, C.gothic);
}

/** Royal Festival Hall: cream 1951 modernist block with a glazed river front and a curved green roof. */
function festivalHall(b) {
  b.box('glass', 96, 9, 8, 0, 0, 5, C.glass);
  b.box('conc', 98, 0.8, 11, 0, 9, 5.5, C.white);
  b.box('glass', 80, 7, 6, 0, 9.8, 8, C.glass);
  b.box('win', 50, 22, 34, 0, 0, 29, C.cream);
  b.box('conc', 51, 1, 35, 0, 22, 29, C.white);
  const roof = new THREE.CylinderGeometry(1, 1, 50, 14, 1, false, 0, Math.PI);
  roof.rotateZ(Math.PI / 2).scale(1, 8, 17).translate(0, 23, 29);
  b.add('copper', roof, C.copper);
  for (const sx of [-1, 1]) {
    b.box('win', 8, 28, 36, sx * 29, 0, 29, C.cream);
    b.box('conc', 9, 0.8, 37, sx * 29, 28, 29, C.white);
    b.box('win', 22, 14, 26, sx * 44, 0, 30, C.cream);
  }
  b.box('glass', 14, 11, 2, 0, 12, 12.5, C.glass);
}

/** Queen Elizabeth Hall, Purcell Room and the Hayward Gallery: raw concrete boxes and skylight pyramids. */
function haywardQEH(b) {
  b.box('conc', 44, 9, 30, -34, 0, 20, C.conc);
  b.box('conc', 30, 6, 20, -38, 9, 22, C.concDark);
  b.box('conc', 15, 9, 18, -6, 0, 40, C.concDark);
  b.box('conc', 60, 13, 34, 34, 0, 22, C.conc);
  b.box('conc', 62, 1, 36, 34, 13, 22, C.concDark);
  for (const [x, z] of [[18, 14], [34, 14], [50, 14], [26, 30], [42, 30]]) b.hip('glass', 11, 11, 4, x, 14, z, C.glass, 0.5);
  b.box('conc', 130, 2, 6, 0, 6, 4, C.concDark);
  b.box('conc', 8, 26, 8, 62, 0, 40, C.concDark);
  b.box('conc', 8, 6, 8, -62, 0, 5, C.concDark);
}

/** The National Theatre: stacked, board-marked concrete terraces with two fly towers. */
function nationalTheatre(b) {
  b.box('conc', 96, 7, 44, 0, 0, 24, C.conc);
  b.box('conc', 78, 7, 34, 0, 7, 28, C.concDark);
  b.box('conc', 58, 7, 28, 0, 14, 31, C.conc);
  b.box('conc', 36, 7, 22, -4, 21, 34, C.concDark);
  b.box('conc', 22, 44, 24, -22, 0, 30, C.concDark);
  b.box('conc', 17, 36, 18, 24, 0, 34, C.conc);
  b.box('conc', 23, 2, 25, -22, 44, 30, C.conc);
  b.box('conc', 18, 2, 19, 24, 36, 34, C.conc);
  b.box('glass', 40, 5, 2, 0, 3, 3, C.glassDark);
  for (const [x, y, w, d, z] of [[-12, 7, 30, 3, 8], [0, 14, 22, 3, 12], [10, 21, 14, 3, 16]]) b.box('conc', w, 1, d, x, y + 6.2, z, C.concDark);
}

/** County Hall: Edwardian Portland-stone horseshoe, a concave Ionic colonnade and steep tiled roofs. */
function countyHall(b) {
  const R = 85, zc = -47;
  const N = 11, span = 1.5;
  for (let i = 0; i < N; i++) {
    const phi = -span / 2 + ((i + 0.5) * span) / N;
    const rr = R + 11;
    const x = rr * Math.sin(phi), z = zc + rr * Math.cos(phi);
    b.box('win', 12, 24, 22, x, 0, z, C.stone, phi);
    b.box('stone', 12.6, 1.4, 22.6, x, 23, z, C.stone, phi);
    b.hip('roof', 12.6, 22.6, 11, x, 24.4, z, C.tile, 0.8);
    b.box('roof', 2.4, 2.6, 2.2, x - 1.4 * Math.cos(phi), 28, z + 1.4 * Math.sin(phi) + 8, C.slate, phi);
  }
  for (let i = 0; i <= N; i++) {
    const phi = -span / 2 + (i * span) / N;
    const x = (R - 1.5) * Math.sin(phi), z = zc + (R - 1.5) * Math.cos(phi);
    b.cyl('stone', 0.7, 0.8, 16, x, 3, z, C.stone, 8);
  }
  // plinth following the arc
  for (let i = 0; i < N; i++) {
    const phi = -span / 2 + ((i + 0.5) * span) / N;
    b.box('stone', 12.4, 3, 6, (R - 3) * Math.sin(phi), 0, zc + (R - 3) * Math.cos(phi), C.stone, phi);
  }
  // end pavilions come forward to the river with domed corner turrets
  for (const sx of [-1, 1]) {
    b.box('win', 40, 26, 46, sx * 92, 0, 26, C.stone);
    b.box('stone', 41, 1.6, 47, sx * 92, 25, 26, C.stone);
    b.hip('roof', 41, 47, 11, sx * 92, 26.6, 26, C.tile, 0.6);
    for (const dx of [-1, 1]) b.cyl('copper', 0.2, 4, 6, sx * 92 + dx * 17, 27, 6, C.copper, 8);
    b.box('win', 30, 20, 30, sx * 130, 0, 42, C.stone);
    b.hip('roof', 30.6, 30.6, 9, sx * 130, 20, 42, C.tile, 0.6);
  }
}

/** St George Wharf Tower (181 m glass cylinder with a wind turbine) and the blocks beside it. */
function stGeorgeWharf(b) {
  const H = 181;
  const g = loft(9, 24, (t, a) => {
    const r = 15.5 - 3.5 * t + Math.sin(t * 6) * 0.6;
    return [Math.cos(a) * r, 6 + t * (H - 6), Math.sin(a) * r];
  });
  b.add('glass', g, C.glass);
  b.cyl('conc', 17, 17, 6, 0, 0, 0, C.white, 24);
  b.cyl('conc', 8, 9, 3, 0, H, 0, C.concDark, 12);
  // the turbine on top: mast and three blades
  b.cyl('conc', 0.5, 0.7, 14, 0, H + 3, 0, C.white, 6);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const bl = new THREE.BoxGeometry(0.5, 9, 0.2).translate(0, 4.5, 0).rotateZ(a).translate(0, H + 17, -1);
    b.add('conc', bl, C.white);
  }
  b.light(0, H + 22, 0);
  // low-rise riverside blocks
  b.box('win', 52, 28, 16, -48, 0, 28, C.cream);
  b.box('win', 40, 20, 14, -100, 0, 20, C.white);
  b.box('glass', 30, 6, 12, 40, 0, 20, C.glass);
}

/** The US Embassy at Nine Elms: a glass cube wrapped in a pale ETFE veil. */
function usEmbassy(b) {
  b.box('glass', 48, 46, 48, 0, 0, 0, C.glass);
  b.box('conc', 49, 1.2, 49, 0, 46, 0, C.white);
  b.box('veil', 56, 52, 56, 0, 0, 0, C.white);
  for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) b.box('conc', 1.2, 52, 1.2, i * 28, 0, j * 28, C.white);
}

/** Riverlight: six stepped towers of 12-20 storeys along the riverfront. */
function riverlight(b) {
  const hs = [12, 16, 20, 14, 18, 12];
  for (let i = 0; i < 6; i++) {
    const x = -100 + i * 40, H = hs[i] * 3.2;
    const w = 26, d = 20;
    b.box('win', w, H * 0.55, d, x, 0, 18, i % 2 ? C.cream : C.yellow);
    b.box('win', w - 5, H * 0.3, d - 4, x + (i % 2 ? 1 : -1) * 1.5, H * 0.55, 20, C.cream);
    b.box('glass', w - 11, H * 0.15, d - 8, x, H * 0.85, 22, C.glass);
    b.box('conc', w + 0.6, 0.8, d + 0.6, x, H * 0.55, 18, C.white);
  }
}

/** Embassy Gardens: mid-rise apartment blocks, some with terraced tops. */
function embassyGardens(b) {
  const cols = [C.cream, C.white, C.yellow, C.brickPale, C.cream];
  const blocks = [[-60, -20, 36, 38, 20], [-18, 10, 30, 32, 18], [24, -24, 34, 42, 20], [62, 14, 30, 30, 22], [-30, 40, 28, 26, 16]];
  blocks.forEach(([x, z, w, h, d], i) => {
    b.box('win', w, h, d, x, 0, z, cols[i % cols.length]);
    b.box('win', w - 8, 8, d - 6, x + 2, h, z, cols[i % cols.length]);
    b.box('conc', w + 0.6, 0.7, d + 0.6, x, h, z, C.concDark);
  });
}

/** Corniche: three slim, slightly curving residential towers on Albert Embankment. */
function corniche(b) {
  [[-52, 62, 0.04], [0, 80, -0.05], [52, 98, 0.03]].forEach(([x, H, sway], i) => {
    const g = loft(6, 16, (t, a) => [x + Math.cos(a) * 10.5 + sway * t * t * 60, 3 + t * H, 24 + Math.sin(a) * 7.5]);
    b.add('win', g, i % 2 ? C.white : C.cream);
    b.cyl('glass', 8, 10, 5, x + sway * 60, 3 + H, 24, C.glass, 16, 1, 0.74);
    b.box('win', 24, 3, 18, x, 0, 24, C.concDark);
  });
}

/** One Blackfriars, "the Vase": a 170 m glass tower that bulges and narrows, with a lower wing. */
function oneBlackfriars(b) {
  const prof = [[0, 14], [0.12, 18], [0.3, 23], [0.5, 24], [0.68, 20], [0.85, 14], [1, 12]];
  const rAt = (t) => {
    for (let i = 1; i < prof.length; i++) if (t <= prof[i][0]) { const u = (t - prof[i - 1][0]) / (prof[i][0] - prof[i - 1][0]); return prof[i - 1][1] + (prof[i][1] - prof[i - 1][1]) * u; }
    return prof[prof.length - 1][1];
  };
  const g = loft(14, 24, (t, a) => {
    const r = rAt(t);
    return [Math.cos(a) * r * 1.05 + t * 3, 4 + t * 166, Math.sin(a) * r * 0.8];
  });
  b.add('glass', g, C.glass);
  b.box('win', 40, 5, 28, 0, 0, 0, C.conc);
  b.box('glass', 26, 36, 22, -34, 0, 6, C.glassGreen);
  b.light(3, 176, 0);
}

/** South Bank Tower: a rectangular blue-banded glass tower of about 40 storeys. */
function southBankTower(b) {
  b.box('win', 46, 14, 34, 0, 0, 0, C.conc);
  b.box('glass', 34, 118, 24, 0, 14, 0, C.glassDark);
  for (let i = 0; i < 7; i++) b.box('conc', 34.6, 1.2, 24.6, 0, 20 + i * 17, 0, C.white);
  b.box('glass', 22, 6, 16, 0, 132, 0, C.glassDark);
  b.box('glass', 20, 20, 16, -28, 14, -4, C.glass);
  b.light(0, 142, 0);
}

/** Southwark Cathedral: Gothic, with a central square tower and four pinnacles. */
function southwark(b) {
  const S = C.gothic;
  b.box('stone', 12, 26, 12, 0, 0, 0, S);
  b.box('stone', 13, 1, 13, 0, 25, 0, S);
  b.crenel('stone', 13, 13, 0, 26, 0, S);
  for (const [px, pz] of [[-5.6, -5.6], [5.6, -5.6], [-5.6, 5.6], [5.6, 5.6]]) {
    b.box('stone', 1.6, 4, 1.6, px, 26, pz, S);
    b.hip('stone', 1.8, 1.8, 4, px, 30, pz, S, 0);
  }
  b.box('stone', 39, 14, 11, -25.5, 0, 0, S);
  b.gable('roof', 11.6, 5, 39.2, -25.5, 14, 0, C.slate);
  for (const sz of [-1, 1]) {
    b.box('stone', 39, 8, 5, -25.5, 0, sz * 8, S);
    b.gable('roof', 5.4, 2.4, 39.2, -25.5, 8, sz * 8, C.slate);
    for (let i = 0; i < 6; i++) b.box('stone', 1.1, 11, 1.1, -43 + i * 7, 0, sz * 11.2, S);
  }
  b.box('stone', 12, 14, 36, 0, 0, 0, S);
  b.gable('roof', 12.6, 5, 36.4, 0, 14, 0, C.slate, false);
  b.box('stone', 34, 15, 11, 23, 0, 0, S);
  b.gable('roof', 11.6, 5.4, 34.2, 23, 15, 0, C.slate);
  for (const sz of [-1, 1]) {
    b.box('stone', 34, 9, 5, 23, 0, sz * 8, S);
    b.gable('roof', 5.4, 2.4, 34.2, 23, 9, sz * 8, C.slate);
  }
  b.box('stone', 12, 12, 14, 46, 0, 0, S);
  b.gable('roof', 14.4, 5, 12.4, 46, 12, 0, C.slate);
  b.box('stone', 7, 20, 7, -48, 0, 0, S);
  b.box('glass', 5, 8, 0.3, -48.3, 3, 3.6, C.glassDark);
}

/** Chelsea Waterfront: two modern towers (37 and 25 storeys) joined by a low block. */
function chelseaWaterfront(b) {
  b.box('win', 28, 118, 24, -16, 0, 22, C.white);
  b.box('glass', 18, 10, 18, -16, 118, 22, C.glass);
  b.box('conc', 29, 1, 25, -16, 118, 22, C.concDark);
  b.box('win', 26, 80, 22, 24, 0, 30, C.cream);
  b.box('glass', 16, 8, 16, 24, 80, 30, C.glass);
  b.box('win', 64, 20, 18, 4, 0, 12, C.yellow);
  b.light(-16, 128, 22);
}

/** St Mary's Battersea: a small Georgian riverside church with a green copper spire. */
function stMaryBattersea(b) {
  b.box('stone', 22, 11, 13, 0, 0, 14, C.yellow);
  b.gable('roof', 13.6, 5, 22.4, 0, 11, 14, C.slate);
  b.box('stone', 6.5, 20, 6.5, 0, 0, 5, C.stone);
  b.box('stone', 5, 4, 5, 0, 20, 5, C.stone);
  b.cyl('copper', 0.15, 2.4, 14, 0, 24, 5, C.copper, 8);
  for (const sx of [-1, 1]) b.box('stone', 1.2, 9, 1.2, sx * 11, 0, 7.8, C.stone);
}

/** Montevetro: a sloping stepped glass-and-terracotta block beside Battersea Bridge. */
function montevetro(b) {
  for (let i = 0; i < 7; i++) {
    const h = 28 + i * 8;
    b.box('glass', 72, h, 7, 0, 0, 4 + i * 7, C.glass);
    b.box('conc', 73, 0.8, 7.4, 0, h, 4 + i * 7, C.white);
  }
  for (const sx of [-1, 1]) {
    b.box('win', 5, 82, 8, sx * 38, 0, 42, C.brickPale);
    b.box('win', 5, 34, 8, sx * 38, 0, 6, C.brickPale);
  }
  b.box('win', 74, 10, 30, 0, 0, 56, C.cream);
}

/** Albion Riverside: curving glass-fronted blocks with a taller tower at one end. */
function albion(b) {
  const R = 70, zc = -50, N = 9, span = 1.4;
  for (let i = 0; i < N; i++) {
    const phi = -span / 2 + ((i + 0.5) * span) / N;
    const rr = R + 7;
    const x = rr * Math.sin(phi), z = zc + rr * Math.cos(phi);
    b.box('glass', 12, 36, 14, x, 0, z, C.glass, phi);
    b.box('conc', 12.4, 1, 14.4, x, 36, z, C.white, phi);
    b.box('conc', 12.4, 1, 3, x, 18, z - 8 * Math.cos(phi), C.white, phi);
  }
  b.box('win', 20, 56, 18, 55, 0, 34, C.white);
  b.box('glass', 14, 8, 12, 55, 56, 34, C.glass);
}

/** Generic modern riverside apartments (Wandsworth / Battersea reach). */
function aptBlock(b, rnd) {
  const w = 30 + rnd() * 22, h = 26 + Math.floor(rnd() * 10) * 3.4, d = 16 + rnd() * 6;
  const col = [C.white, C.cream, C.yellow, C.brickPale, C.conc][Math.floor(rnd() * 5)];
  b.box('win', w, h, d, 0, 0, d / 2 + 2, col);
  b.box('win', w * 0.55, 7, d * 0.7, (rnd() - 0.5) * w * 0.3, h, d / 2 + 2, col);
  b.box('conc', w + 0.8, 0.8, 5, 0, h * 0.5, 0.2, C.white);
  b.box('glass', w * 0.8, 3, 2, 0, 0, 1, C.glass);
}

/** Chelsea Old Church: brick nave and a square tower on Cheyne Walk. */
function chelseaOldChurch(b) {
  b.box('brick', 24, 10, 12, 0, 0, 16, C.brick);
  b.gable('roof', 12.6, 5, 24.4, 0, 10, 16, C.slate);
  b.box('brick', 6.5, 18, 6.5, 0, 0, 5, C.brick2);
  b.box('stone', 7, 0.8, 7, 0, 18, 5, C.stone);
  b.hip('roof', 7, 7, 5, 0, 18.8, 5, C.slate, 0.3);
  b.box('brick', 9, 8, 12, 0, 0, 26, C.brick);
  b.gable('roof', 12.6, 4.5, 9.2, 0, 8, 26, C.slate, false);
  for (const sx of [-1, 1]) b.box('stone', 1, 8, 1.3, sx * 11.5, 0, 12, C.stone);
}

/** One Cheyne Walk house / mansion block: red brick, white stone base, hipped roof, bay and dormers. */
function chelseaHouse(b, rnd, w, big) {
  const D = 13;
  const floors = 5 + (rnd() < 0.35 ? 1 : 0) + (big ? 1 : 0);
  const H = floors * 3.3 + 1;
  const r = rnd();
  const col = r < 0.3 ? C.brick : r < 0.55 ? C.brick2 : r < 0.8 ? C.brickPale : r < 0.9 ? C.yellow : C.brick;
  b.box('win', w, H, D, 0, 0, D / 2, col);
  b.box('stone', w + 0.4, 3.4, 0.7, 0, 0, -0.1, C.stone);
  b.hip('roof', w + 0.8, D + 0.8, 5.5, 0, H, D / 2, rnd() < 0.5 ? C.slate : C.tile, 0.45);
  if (big) {
    for (const sx of [-1, 1]) b.gable('brick', w / 2 - 1.2, 4, 1.4, sx * w * 0.25, H, -0.2, C.brickPale, false);
    b.box('stone', w + 0.4, 0.7, 0.8, 0, H - 0.8, -0.3, C.stone);
  } else if (rnd() < 0.55) {
    b.box('win', 3.4, 6.6, 1.6, (rnd() - 0.5) * (w - 5), 3.4, -0.2, col);
  }
  if (rnd() < 0.6) {
    const dx = (rnd() - 0.5) * (w - 4);
    b.box('win', 2, 2.2, 1.6, dx, H + 0.4, 2.6, col);
    b.gable('roof', 2.4, 1.2, 1.8, dx, H + 2.6, 2.6, C.slate, false);
  }
}
const CHEYNE_SPANS = [[4585, 4628], [4684, 4938], [5002, 5290]];
function cheyneRow() {
  const rnd = mulberry32(11);
  for (const [a, e] of CHEYNE_SPANS) {
    let s = a;
    while (s < e) {
      const big = rnd() < 0.22;
      const w = big ? 17 + rnd() * 6 : 7.5 + rnd() * 4.5;
      if (s + w > e) break;
      const P = placeAt({ side: 1, s: s + w / 2, set: 24 + rnd() * 2 });
      chelseaHouse(makeB(P, 'cheyne'), rnd, w, big);
      s += w + 0.4;
    }
  }
}

/** Royal Hospital Chelsea: Wren's brick-and-stone courtyard open to the river, portico and cupola behind. */
function royalHospital(b) {
  const BR = C.brickPale;
  for (const sx of [-1, 1]) {
    b.box('win', 13, 14, 62, sx * 31, 0, 31, BR);
    b.box('stone', 13.4, 1, 62.4, sx * 31, 13.4, 31, C.stone);
    b.hip('roof', 13.4, 62.4, 6, sx * 31, 14.4, 31, C.slate, 0.4);
    b.box('win', 17, 16, 14, sx * 31, 0, 6, BR);
    b.gable('stone', 17.4, 4, 2, sx * 31, 16, 0, C.stone, false);
    b.hip('roof', 17, 14, 6, sx * 31, 16, 6, C.slate, 0.3);
  }
  b.box('win', 100, 15, 22, 0, 0, 72, BR);
  b.box('stone', 100.4, 1, 22.4, 0, 14.4, 72, C.stone);
  b.hip('roof', 100.4, 22.4, 7, 0, 15.4, 72, C.slate, 0.55);
  // portico and pediment
  for (let i = 0; i < 6; i++) b.cyl('stone', 0.75, 0.85, 11, -8.5 + i * 3.4, 0, 60, C.stone, 8);
  b.box('stone', 20, 1.2, 5, 0, 11, 61.5, C.stone);
  b.gable('stone', 20, 4.5, 5, 0, 12.2, 61.5, C.stone, false);
  // lantern and cupola
  b.box('win', 8, 7, 8, 0, 22, 72, C.stone);
  b.cyl('copper', 3.6, 3.8, 3, 0, 29, 72, C.lead, 8);
  b.cyl('copper', 0.2, 3.4, 6, 0, 32, 72, C.lead, 8);
  b.cyl('gold', 0.5, 0.5, 4, 0, 38, 72, C.gold, 5);
}

/** Westminster Abbey: Gothic, two west towers, a long nave, transepts and the Lady chapel. (Axis east-west.) */
function abbey(b) {
  const S = C.gothic;
  b.box('stone', 58, 28, 13, -49, 0, 0, S);
  b.gable('roof', 13.8, 8, 58.2, -49, 28, 0, C.slate);
  for (const sz of [-1, 1]) {
    b.box('stone', 58, 14, 6, -49, 0, sz * 9.5, S);
    b.gable('roof', 6.4, 2.6, 58.2, -49, 14, sz * 9.5, C.slate);
    for (let i = 0; i < 6; i++) b.box('stone', 1.2, 17, 2.4, -72 + i * 9.5, 0, sz * 13.4, S);
  }
  b.box('stone', 8, 14, 6, -80, 0, 0, S);
  b.box('glass', 4.5, 14, 0.3, -83.1, 3, 0, C.glassDark);
  for (const sz of [-1, 1]) {
    const z = sz * 8.5;
    b.box('stone', 10, 50, 10, -74, 0, z, S);
    b.box('stone', 8.6, 6, 8.6, -74, 50, z, S);
    b.hip('stone', 8.6, 8.6, 10, -74, 56, z, S, 0.12);
    for (const [px, pz] of [[-4.4, -4.4], [4.4, -4.4], [-4.4, 4.4], [4.4, 4.4]]) b.hip('stone', 1.4, 1.4, 6, -74 + px, 50, z + pz, S, 0);
  }
  // transepts and crossing
  b.box('stone', 20, 26, 64, -10, 0, 0, S);
  b.gable('roof', 20.6, 9, 64.2, -10, 26, 0, C.slate, false);
  b.box('glass', 7, 9, 0.3, -10, 12, 32.2, C.glassDark);
  b.box('glass', 7, 9, 0.3, -10, 12, -32.2, C.glassDark);
  b.cyl('roof', 0.2, 2.2, 14, -10, 35, 0, C.lead, 6);
  // choir
  b.box('stone', 45, 28, 13, 22.5, 0, 0, S);
  b.gable('roof', 13.8, 8, 45.2, 22.5, 28, 0, C.slate);
  for (const sz of [-1, 1]) {
    b.box('stone', 45, 14, 6, 22.5, 0, sz * 9.5, S);
    b.gable('roof', 6.4, 2.6, 45.2, 22.5, 14, sz * 9.5, C.slate);
    for (let i = 0; i < 5; i++) b.box('stone', 1.2, 17, 2.4, 3 + i * 9.5, 0, sz * 13.4, S);
  }
  // Henry VII Lady chapel with its pinnacled apse
  b.box('stone', 30, 21, 17, 60, 0, 0, S);
  b.gable('roof', 17.6, 6, 30.2, 60, 21, 0, C.slate);
  b.cyl('stone', 8.5, 8.5, 21, 75, 0, 0, S, 5);
  b.cyl('roof', 0.2, 9, 6, 75, 21, 0, C.slate, 5);
  for (let i = 0; i < 5; i++) for (const sz of [-1, 1]) {
    const x = 49 + i * 6.5;
    b.cyl('stone', 1.1, 1.3, 24, x, 0, sz * 9.1, S, 8);
    b.cyl('stone', 0.1, 1.2, 3, x, 24, sz * 9.1, S, 8);
  }
  // cloister range on the south side
  b.box('stone', 38, 9, 26, -40, 0, 32, S);
  b.gable('roof', 26.6, 5, 38.2, -40, 9, 32, C.slate);
  b.box('stone', 14, 14, 14, -2, 0, 40, S);
  b.hip('roof', 14.6, 14.6, 5, -2, 14, 40, C.slate, 0);
}

/** 20 Fenchurch Street, the "Walkie-Talkie": top-heavy curved glass tower. */
function walkieTalkie(b) {
  const H = 160;
  const sq = (v, n) => Math.sign(v) * Math.pow(Math.abs(v), 2 / n);
  const g = loft(12, 24, (t, a) => {
    const w = 13 + 13 * Math.pow(t, 1.3), d = 11 + 11 * Math.pow(t, 1.15);
    return [sq(Math.cos(a), 3) * w, 4 + t * (H - 4), sq(Math.sin(a), 3) * d + t * 3];
  });
  b.add('glass', g, C.glass);
  b.box('win', 34, 4, 28, 0, 0, 0, C.conc);
  b.box('conc', 30, 4, 22, 0, H, 3, C.concDark);
  b.box('glass', 36, 5, 28, 0, 136, 2.5, C.glassDark);
  b.light(0, H + 6, 3);
}

/** 122 Leadenhall Street, the "Cheesegrater": a 225 m wedge with a sloping glass face and a separate core. */
function cheesegrater(b) {
  const H = 225;
  const sh = new THREE.Shape();
  sh.moveTo(-26, 0); sh.lineTo(10, 0); sh.lineTo(10, H); sh.lineTo(-2, H); sh.closePath();
  const wedge = new THREE.ExtrudeGeometry(sh, { depth: 30, bevelEnabled: false }).translate(0, 0, -15);
  b.add('glass', wedge, C.glassDark);
  b.box('win', 12, H - 20, 12, 18, 0, -6, C.concDark);
  b.box('conc', 12.4, 4, 12.4, 18, H - 20, -6, C.conc);
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.5) / 6;
    b.add('conc', new THREE.BoxGeometry(0.8, 0.8, 30.6).translate(-26 + 24 * t + 1.2, t * H, 0), C.white);
  }
  b.box('conc', 22, 14, 30, -14, 0, 0, C.conc);
  b.light(4, H + 2, 0);
}

/** The Monument to the Great Fire: a 62 m fluted Doric column topped with a gilded urn of flames. */
function monument(b) {
  const P = C.stone;
  b.box('stone', 12, 2.5, 12, 0, 0, 0, P);
  b.box('stone', 8.5, 12, 8.5, 0, 2.5, 0, P);
  b.cyl('stone', 2.2, 2.7, 33, 0, 14.5, 0, P, 16);
  b.cyl('stone', 3.4, 3.4, 0.9, 0, 47.5, 0, P, 16);
  b.cyl('stone', 2.9, 2.9, 1.2, 0, 48.4, 0, P, 16);
  b.cyl('stone', 1.9, 2.2, 5, 0, 49.6, 0, P, 12);
  b.cyl('gold', 1.2, 2.1, 3.4, 0, 54.6, 0, C.gold, 12);
  b.cyl('gold', 0.1, 1.4, 4.4, 0, 58, 0, C.gold, 6);
}

/** St Magnus the Martyr: Wren's church with a tall steeple at the north end of London Bridge. */
function stMagnus(b) {
  b.box('stone', 28, 14, 18, 10, 0, 0, C.stone);
  b.hip('roof', 28.6, 18.6, 5, 10, 14, 0, C.slate, 0.6);
  b.box('stone', 8.5, 27, 8.5, -8, 0, 0, C.stone);
  b.box('stone', 9, 1, 9, -8, 26, 0, C.stone);
  b.box('stone', 5.5, 7, 5.5, -8, 27, 0, C.stone);
  b.cyl('stone', 3.6, 3.6, 0.8, -8, 34, 0, C.stone, 8);
  b.cyl('copper', 1.8, 3.2, 3.5, -8, 34.8, 0, C.copper, 8);
  b.cyl('stone', 0.2, 1.6, 15, -8, 38.3, 0, C.stone, 8);
  b.cyl('gold', 0.1, 0.5, 3, -8, 53.3, 0, C.gold, 6);
  b.box('glass', 3, 6, 0.3, -8, 5, 4.4, C.glassDark);
}

/** The Tower of London: the White Tower with four turrets, round and square wall towers, the moat as grass. */
function towerOfLondon(b) {
  const S = C.stone, W = C.gothic;
  // White Tower: pale Caen stone with four corner turrets and lead cupolas
  b.box('stone', 33, 27, 36, 0, 0, 0, ['#c8c0a6', '#e6dfc5']);
  b.box('stone', 33.6, 1, 36.6, 0, 27, 0, S);
  for (const [px, pz, round] of [[-15, -17, false], [15, -17, true], [-15, 17, false], [15, 17, false]]) {
    if (round) b.cyl('stone', 4.4, 4.6, 33, px, 0, pz, S, 10);
    else b.box('stone', 7.4, 33, 7.4, px, 0, pz, S);
    b.crenel('stone', 7.4, 7.4, px, 33, pz, S, 2.5, 0.9);
    b.cyl('copper', 0.2, 3.2, 3.6, px, 33.8, pz, C.lead, 8);
  }
  b.box('stone', 14, 6, 14, 0, 27.5, 0, S);
  b.gable('roof', 14.6, 5, 36.4, 0, 33.5, 0, C.slate, false);
  b.box('stone', 14, 12, 10, -2, 0, 22, S);
  // inner and outer curtain walls
  const IW = 95, ID = 66, OW = 116, OD = 86;
  b.wall('stone', -IW, -ID, IW, -ID, 12, 3, W);
  b.wall('stone', -IW, ID, IW, ID, 12, 3, W);
  b.wall('stone', -IW, -ID, -IW, ID, 12, 3, W);
  b.wall('stone', IW, -ID, IW, ID, 12, 3, W);
  b.wall('stone', -OW, -OD, OW, -OD, 7, 2.4, W);
  b.wall('stone', -OW, OD, OW, OD, 7, 2.4, W);
  b.wall('stone', -OW, -OD, -OW, OD, 7, 2.4, W);
  b.wall('stone', OW, -OD, OW, OD, 7, 2.4, W);
  const towers = [[-IW, -ID], [IW, -ID], [-IW, ID], [IW, ID], [-32, -ID], [34, -ID], [-32, ID], [34, ID], [-IW, -22], [-IW, 24], [IW, -22], [IW, 24]];
  towers.forEach(([x, z], i) => {
    if (i % 2) b.box('stone', 9, 18, 9, x, 0, z, W);
    else b.cyl('stone', 4.8, 5.2, 18, x, 0, z, W, 10);
    b.hip('roof', i % 2 ? 10 : 9, i % 2 ? 10 : 9, 6, x, 18, z, C.slate, 0);
  });
  for (const [x, z] of [[-OW, -OD], [OW, -OD], [-OW, OD], [OW, OD]]) {
    b.cyl('stone', 3.4, 3.6, 10, x, 0, z, W, 8);
    b.hip('roof', 4.8, 4.8, 3.5, x, 10, z, C.slate, 0);
  }
  // the moat, now grass
  const ring = new THREE.Shape();
  ring.moveTo(-OW - 24, -OD - 24); ring.lineTo(OW + 24, -OD - 24); ring.lineTo(OW + 24, OD + 24); ring.lineTo(-OW - 24, OD + 24); ring.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-OW - 3, -OD - 3); hole.lineTo(-OW - 3, OD + 3); hole.lineTo(OW + 3, OD + 3); hole.lineTo(OW + 3, -OD - 3); hole.closePath();
  ring.holes.push(hole);
  const gg = new THREE.ShapeGeometry(ring).rotateX(-Math.PI / 2).translate(0, 0.35, 0);
  b.add('grass', gg, C.grass);
}

/** Cleopatra's Needle: a 21 m pink-granite obelisk on the Embankment, with two bronze sphinxes. */
function needle(b) {
  b.box('stone', 4, 2.4, 4, 0, 0, 0, C.stone);
  b.hip('stone', 2.6, 2.6, 17, 0, 2.4, 0, C.granite, 0.45);
  b.hip('stone', 1.3, 1.3, 1.8, 0, 19.4, 0, C.granite, 0);
  for (const sx of [-1, 1]) b.box('copper', 1.4, 1.5, 3, sx * 4, 0, 0, C.lead);
}

/** Millbank Tower: a 118 m three-lobed tower of white cladding and glass. */
function millbank(b) {
  const g = loft(10, 18, (t, a) => {
    const r = 14.5 + 3.2 * Math.cos(3 * a);
    return [Math.cos(a) * r, 6 + t * 112, Math.sin(a) * r];
  });
  b.add('glass', g, C.glassDark);
  b.box('win', 40, 6, 36, 0, 0, 0, C.white);
  b.box('conc', 20, 5, 20, 0, 118, 0, C.white);
  b.light(0, 126, 0);
}

/** Tate Britain: Portland-stone Neo-classical gallery with a Corinthian portico and dome. */
function tateBritain(b) {
  b.box('win', 110, 16, 52, 0, 0, 30, C.stone);
  b.box('stone', 111, 1.2, 53, 0, 16, 30, C.stone);
  b.box('stone', 60, 4, 14, 0, 0, 4, C.stone);
  for (let i = 0; i < 6; i++) b.cyl('stone', 0.8, 0.95, 13, -9 + i * 3.6, 4, 5, C.stone, 10);
  b.box('stone', 22, 1.2, 6, 0, 17, 5, C.stone);
  b.gable('stone', 22, 4.6, 6, 0, 18.2, 5, C.stone, false);
  b.cyl('stone', 8, 8.5, 6, 0, 17, 36, C.stone, 14);
  b.cyl('copper', 0.4, 8, 5, 0, 23, 36, C.lead, 14);
  b.box('win', 20, 10, 20, 0, 17, 36, C.stone);
}

/** The Shell Centre: a 27-storey stone-clad tower with two lower wings. */
function shell(b) {
  b.box('win', 34, 107, 20, 0, 0, 0, C.yellow);
  b.box('conc', 35, 2, 21, 0, 107, 0, C.concDark);
  b.box('win', 20, 70, 16, -24, 0, 12, C.yellow);
  b.box('win', 20, 70, 16, 24, 0, 12, C.yellow);
  b.box('win', 60, 20, 14, 0, 0, 26, C.stone);
}

// ---------------------------------------------------------------------------------------------
// the site table. rep = [localX, localZ, radius] zones where OSM blocks are dropped
// ---------------------------------------------------------------------------------------------
const apt = (n) => (b) => aptBlock(b, mulberry32(30 + n));
const SITES = [
  { id: 'guys', lat: 51.5032, lon: -0.0876, side: -1, build: guys, rep: [[0, 0, 62]] },
  { id: 'stthomas', lat: 51.4989, lon: -0.1189, s: 9250, side: -1, set: 8, build: stThomas, rep: [[-70, 45, 78], [-110, 85, 40], [20, 35, 60], [76, 35, 40]] },
  { id: 'lambeth', lat: 51.4954, lon: -0.1196, side: -1, set: 14, build: lambeth, rep: [[0, 35, 80]] },
  { id: 'stmarylambeth', lat: 51.4950, lon: -0.1203, side: -1, set: 20, ds: -50, build: stMaryLambeth, rep: [[12, 0, 26]] },
  { id: 'rfh', lat: 51.5056, lon: -0.1166, side: -1, set: 24, build: festivalHall, rep: [[0, 28, 72]] },
  { id: 'hayward', lat: 51.5063, lon: -0.1153, side: -1, set: 32, build: haywardQEH, rep: [[-30, 25, 40], [34, 22, 44]] },
  { id: 'nt', lat: 51.5072, lon: -0.1141, side: -1, set: 30, build: nationalTheatre, rep: [[0, 28, 60]] },
  { id: 'county', lat: 51.5020, lon: -0.1195, side: -1, set: 6, build: countyHall, rep: [[0, 30, 70], [-92, 26, 42], [92, 26, 42], [-130, 42, 28], [130, 42, 28]] },
  { id: 'sgw', lat: 51.4862, lon: -0.1262, side: -1, set: 14, build: stGeorgeWharf, rep: [[0, 0, 26], [-48, 28, 44], [-100, 20, 30], [40, 20, 28]] },
  { id: 'usemb', lat: 51.4825, lon: -0.1323, side: -1, build: usEmbassy, rep: [[0, 0, 50]] },
  { id: 'riverlight', lat: 51.4838, lon: -0.1372, s: 7049, side: -1, set: 12, build: riverlight, rep: [[-80, 25, 42], [0, 25, 50], [80, 25, 42]] },
  { id: 'embgard', lat: 51.4830, lon: -0.1340, side: -1, build: embassyGardens, rep: [[-40, 0, 40], [30, 0, 55], [-30, 40, 24]] },
  { id: 'corniche', lat: 51.4924, lon: -0.1218, side: -1, set: 10, build: corniche, rep: [[-52, 24, 24], [0, 24, 24], [52, 24, 24]] },
  { id: 'blackfriars', lat: 51.5079, lon: -0.1047, side: -1, build: oneBlackfriars, rep: [[0, 0, 38], [-34, 6, 22]] },
  { id: 'sbt', lat: 51.5076, lon: -0.1066, side: -1, build: southBankTower, rep: [[0, 0, 40], [-28, -4, 18]] },
  { id: 'southwark', lat: 51.5061, lon: -0.0897, side: -1, build: southwark, rep: [[0, 0, 50]] },
  { id: 'chelsea', lat: 51.4790, lon: -0.1830, s: 4030, side: 1, set: 22, build: chelseaWaterfront, rep: [[-16, 22, 30], [24, 30, 28], [4, 12, 24]] },
  { id: 'stmarybat', lat: 51.4774, lon: -0.1764, s: 4496, side: -1, set: 10, build: stMaryBattersea, rep: [[0, 12, 22]] },
  { id: 'montevetro', lat: 51.4793, lon: -0.1720, s: 4425, side: -1, set: 12, build: montevetro, rep: [[0, 28, 52]] },
  { id: 'albion', lat: 51.4810, lon: -0.1705, s: 4690, side: -1, set: 6, build: albion, rep: [[0, 18, 52], [55, 34, 22]] },
  { id: 'oldchurch', lat: 51.4832, lon: -0.1715, s: 4656, side: 1, set: 24, build: chelseaOldChurch, rep: [[0, 18, 26]] },
  { id: 'rhc', lat: 51.4870, lon: -0.1585, side: 1, build: royalHospital, rep: [[0, 40, 88]] },
  { id: 'abbey', lat: 51.4994, lon: -0.1273, abs: true, rot: 0.08, build: abbey, rep: [[-40, 0, 52], [30, 0, 52]] },
  { id: 'walkie', lat: 51.5112, lon: -0.0835, side: 1, build: walkieTalkie, rep: [[0, 0, 38]] },
  { id: 'cheese', lat: 51.5138, lon: -0.0820, side: 1, build: cheesegrater, rep: [[0, 0, 42]] },
  { id: 'monument', lat: 51.5101, lon: -0.0859, side: 1, build: monument, rep: [[0, 0, 14]] },
  { id: 'magnus', lat: 51.5096, lon: -0.0858, side: 1, ds: -12, set: 66, build: stMagnus, rep: [[0, 0, 24]] },
  { id: 'tower', lat: 51.5081, lon: -0.0759, abs: true, rot: 0.1, build: towerOfLondon, rep: [[0, 0, 95], [-90, 0, 55], [90, 0, 55]] },
  { id: 'needle', lat: 51.5085, lon: -0.1204, side: 1, set: 3, build: needle, rep: [] },
  { id: 'millbank', lat: 51.4917, lon: -0.1278, ds: 50, side: 1, set: 40, build: millbank, rep: [[0, 0, 36]] },
  { id: 'tate', lat: 51.4910, lon: -0.1275, side: 1, build: tateBritain, rep: [[0, 30, 62]] },
  { id: 'shell', lat: 51.5037, lon: -0.1170, side: -1, build: shell, rep: [[0, 8, 48]] },
];
// scattered modern apartment blocks along the south bank between Wandsworth and Battersea bridges
{
  const rnd = mulberry32(5);
  for (const [a, e] of [[2440, 3440], [3540, 4330]]) {
    for (let s = a + 30, n = 0; s < e; s += 62 + rnd() * 40, n++) {
      SITES.push({ id: 'apts', s, side: -1, set: 14 + rnd() * 6, build: apt(Math.floor(s)), rep: [[0, 14, 30]] });
    }
  }
}
const CHEYNE_REP = [];

const ready = RIVER.length > 0;
if (ready) {
  for (const sp of SITES) sp.P = placeAt(sp);
  for (const [a, e] of CHEYNE_SPANS) {
    for (let s = a + 20; s < e; s += 48) {
      const P = placeAt({ side: 1, s, set: 30 });
      CHEYNE_REP.push([P.x, P.z, 34]);
    }
  }
}

/** [lat, lon, radiusMetres]: OSM building blocks inside these are replaced by the models here. */
export const RIVERSIDE_REPLACED = ready
  ? [
      ...SITES.flatMap((sp) => sp.rep.map(([lx, lz, r]) => { const [x, z] = toWorldXZ(sp.P, lx, lz); return [...unproj(x, z), r]; })),
      ...CHEYNE_REP.map(([x, z, r]) => [...unproj(x, z), r]),
    ]
  : [];

export function buildRiverside(scene) {
  if (!ready) return null;
  for (const sp of SITES) sp.build(makeB(sp.P, sp.id));
  cheyneRow();

  const soft = makeSoftTexture(), stoneTex = makeStoneBlockTexture();
  const MAT = {
    win: surfaceMaterial(makeWindowTexture(), { roughness: 0.85 }),
    brick: surfaceMaterial(stoneTex, { roughness: 0.9 }),
    stone: surfaceMaterial(stoneTex, { roughness: 0.8 }),
    conc: surfaceMaterial(soft, { roughness: 0.9 }),
    glass: surfaceMaterial(makeGlassFacadeTexture(), { roughness: 0.25, metalness: 0.3 }),
    roof: surfaceMaterial(makeWoodTexture(), { roughness: 0.8 }),
    copper: surfaceMaterial(soft, { roughness: 0.5, metalness: 0.25 }),
    gold: surfaceMaterial(soft, { roughness: 0.3, metalness: 0.7 }),
    grass: surfaceMaterial(soft, { roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    veil: surfaceMaterial(soft, { roughness: 0.4, transparent: true, opacity: 0.3, depthWrite: false }),
  };
  // lit windows at dusk, floodlit stone and glass
  MAT.win.emissiveMap = makeLitWindowTexture();
  MAT.win.emissive = new THREE.Color('#ffcf88');
  MAT.stone.emissive = new THREE.Color('#ffcf88');
  MAT.glass.emissive = new THREE.Color('#ffcf88');
  MAT.veil.emissive = new THREE.Color('#ffe0a8');
  onNightLevel((L) => {
    MAT.win.emissiveIntensity = L * 0.9;
    MAT.stone.emissiveIntensity = L * 0.22;
    MAT.glass.emissiveIntensity = L * 0.26;
    MAT.veil.emissiveIntensity = L * 0.3;
  });

  const g = new THREE.Group();
  for (const k of Object.keys(PARTS)) {
    const geo = mergeGeometries(PARTS[k]);
    const m = new THREE.Mesh(geo, MAT[k]);
    m.castShadow = false;
    m.receiveShadow = k !== 'veil';
    g.add(m);
    for (const p of PARTS[k]) p.dispose();
    delete PARTS[k];
  }
  if (LIGHTS.length) g.add(glowPoints(LIGHTS, 'warm'));
  scene.add(g);
  return g;
}
