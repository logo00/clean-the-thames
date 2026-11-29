// Foreshore shape and colour in river coordinates.
// w = metres out from the river wall towards the middle of the river (0 at the wall).
import * as THREE from 'three';
import { createNoise2D, fbm, smoothstep, clamp } from './noise.js';
import { bankAt, RIVER } from './river.js';

const PUTNEY_S = RIVER.sPutney || 549; // Putney Bridge

export const WALL_TOP = 7;     // embankment height above the starting water level
export const CELL = 2;         // terrain polygon size near the banks
export const DENSE_W = 90;     // modelled foreshore/bed width at full resolution
export const BED_Y = -5.5;

/**
 * The mouth of the River Wandle, on the south bank just upstream of Wandsworth Bridge: the river wall
 * is breached for `half` metres either side of `s`, a walled channel runs `len` metres inland (see
 * riverside2.js) and a shallow trickle channel is cut through the foreshore mud down to the Thames.
 */
export const WANDLE = {
  s: (RIVER.bridges.find((b) => b.name === 'Wandsworth Bridge')?.s ?? 2371) - 325,
  half: 6,
  len: 118,
  island: { ds: 26, w: 27, r: 7 },   // the little reed island in the Wandle delta
};

const noiseA = createNoise2D(7);
const noiseB = createNoise2D(13);
const noiseW = createNoise2D(29);
const noiseM = createNoise2D(43);
const noiseT = createNoise2D(57);

/**
 * Big soft mud patches on the lower foreshore (0 = none, 1 = deep mud).
 * Mud is smoother, darker and holds far less gravel and debris.
 */
export function mudAt(s, w, side) {
  const o = side > 0 ? 0 : 300;
  const n = fbm(noiseM, s * 0.018 + o, w * 0.035, 3);
  const k = 0.28 * smoothstep(26, 50, w); // the low-tide zone is mostly mud
  // Putney Embankment, upstream of the bridge on the south bank, is a firm gravel hard where crews launch
  const hard = side < 0 ? smoothstep(PUTNEY_S - 60, PUTNEY_S + 120, s) : 1;
  return smoothstep(0.16 - k, 0.36 - k, n) * smoothstep(6, 14, w) * smoothstep(72, 62, w) * hard;
}

/**
 * The strandline: the height (y) of the last high tide's line of floating debris.
 * It wanders a little along the river.
 */
export function wrackY(s, side) {
  return 0.4 + 0.16 * noiseT(s * 0.008 + (side > 0 ? 0 : 70), side * 2.3);
}

/** Distance from the wall (w) where the ground drops through the strandline height. */
export function wrackLineW(s, side) {
  const y = wrackY(s, side);
  let prevW = 3, prevH = rawHeight(s, 3, side);
  for (let w = 3.5; w < 60; w += 0.5) {
    const h = rawHeight(s, w, side);
    if (h < y) return prevW + ((prevH - y) / (prevH - h || 1)) * (w - prevW);
    prevW = w; prevH = h;
  }
  return 20;
}

/**
 * Raw (analytic) ground height. `side` +1 north / -1 south gives each bank its own character.
 * Foreshore width varies along the river: wide gravel beaches in places, narrow strips in others.
 */
export function rawHeight(s, w, side) {
  const o = side > 0 ? 0 : 500; // decorrelate the two banks
  let widthK = 0.75 + 0.55 * (fbm(noiseW, s * 0.0025 + o, side * 3.1, 3) * 0.5 + 0.5);
  // Putney's hard is a broad, gently sloping beach
  if (side < 0) widthK += 0.45 * (1 - smoothstep(PUTNEY_S - 60, PUTNEY_S + 120, s));
  const x = w / widthK;
  let base;
  if (x < 4) base = 1.75 - x * 0.03;
  else if (x < 46) base = 1.63 - (x - 4) * 0.072;
  else base = 1.63 - 42 * 0.072 - (x - 46) * 0.12;
  base = Math.max(base, BED_Y);
  const broad = fbm(noiseA, s * 0.035 + o, w * 0.05, 4) * 0.6;
  const small = noiseB(s * 0.3 + o, w * 0.3) * 0.13;
  const mud = mudAt(s, w, side);
  let h = base + (broad * (1 - 0.5 * mud) + small * (1 - 0.85 * mud)) * smoothstep(0, 3, w) - 0.06 * mud;
  if (side < 0) {
    // the Wandle's trickle channel through the mud, and its reed island
    const ds = s - WANDLE.s;
    if (ds > -16 && ds < 16 && w < 80) {
      const band = 1 - smoothstep(WANDLE.half - 1, WANDLE.half + 5, Math.abs(ds));
      h -= 0.62 * band * smoothstep(80, 52, w);
    }
    const iw = w - WANDLE.island.w, is = ds - WANDLE.island.ds;
    const q = (is * is + iw * iw) / (WANDLE.island.r * WANDLE.island.r);
    if (q < 9) h += 0.75 * Math.exp(-q);
  }
  return h;
}

/**
 * Height exactly as rendered: interpolated on the CELL grid with the same triangle split the
 * terrain mesh uses, so feet and objects sit on the visible polygons.
 */
export function groundHeight(s, w, side) {
  if (w > DENSE_W) return rawHeight(s, w, side);
  const gs = s / CELL, gw = w / CELL;
  const i = Math.floor(gs), j = Math.floor(gw);
  const fs = gs - i, fw = gw - j;
  const s0 = i * CELL, s1 = s0 + CELL, w0 = j * CELL, w1 = w0 + CELL;
  const h01 = rawHeight(s1, w0, side); // b
  const h10 = rawHeight(s0, w1, side); // c
  if (fs + fw <= 1) {
    const h00 = rawHeight(s0, w0, side);
    return h00 + (h01 - h00) * fs + (h10 - h00) * fw;
  }
  const h11 = rawHeight(s1, w1, side);
  return h11 + (h10 - h11) * (1 - fs) + (h01 - h11) * (1 - fw);
}

/** Height at river coordinates (s, d). Beyond the wall it is the embankment top. */
export function heightAtRiver(s, d) {
  const side = d >= 0 ? 1 : -1;
  const w = bankAt(s, side) - Math.abs(d);
  if (w < 0) return WALL_TOP;
  return groundHeight(s, w, side);
}

const C = {
  mud: new THREE.Color('#6b5a45'),
  wetMud: new THREE.Color('#4a3e31'),
  gravel: new THREE.Color('#a0937c'),
  sand: new THREE.Color('#bba57f'),
  chalk: new THREE.Color('#d4cfc1'),
  weed: new THREE.Color('#58613f'),
  softMud: new THREE.Color('#3f3529'),
  wrack: new THREE.Color('#5a4a36'),
};
const tmp = new THREE.Color();

/** Foreshore vertex colour: material patches plus a wet-to-dry gradient. Writes into out[k..k+2]. */
export function groundColor(s, w, y, side, out, k, jitter) {
  const o = side > 0 ? 40 : 900;
  const patch = fbm(noiseB, s * 0.06 + o, w * 0.08, 3);
  const fine = noiseA(s * 0.5 + 9 + o, w * 0.5);
  const mud = mudAt(s, w, side);
  const gravelness = clamp(smoothstep(0.6, -0.6, (w - 18) / 18) + patch * 0.8, 0, 1) * (1 - mud);
  tmp.copy(C.mud).lerp(C.gravel, gravelness);
  if (patch < -0.32) tmp.lerp(C.sand, smoothstep(-0.32, -0.5, patch));
  if (fine > 0.62 && w < 30) tmp.lerp(C.chalk, 0.5);
  tmp.lerp(C.weed, smoothstep(0.9, 0.3, y) * smoothstep(-0.4, 0.2, y) * 0.35);
  tmp.lerp(C.wetMud, smoothstep(0.7, -1.2, y) * 0.75);
  tmp.lerp(C.softMud, mud * 0.85);
  // a faint dark stain along the strandline
  const band = Math.exp(-(((y - wrackY(s, side)) / 0.06) ** 2));
  tmp.lerp(C.wrack, band * 0.25);
  const lift = 0.9 + smoothstep(30, 0, w) * 0.15 + jitter;
  out[k] = tmp.r * lift;
  out[k + 1] = tmp.g * lift;
  out[k + 2] = tmp.b * lift;
}
