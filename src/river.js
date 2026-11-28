// The real river: centerline from OpenStreetMap (Putney Bridge → Tower Bridge) and river coordinates.
//   s = metres along the centerline from the western end (downstream is +s)
//   d = metres across, positive towards the north bank, negative towards the south bank
// World space: x = east, z = south, y = up (metres).
import data from './data/river.json';

const STEP = data.step;
const S = data.samples; // [x, z, northDist, southDist]
const N = S.length;

export const RIVER = {
  step: STEP,
  length: (N - 1) * STEP,
  samples: S,
  bridges: data.bridges,
  jumps: data.jumps,
  sPutney: data.sPutney,
  sTower: data.sTower,
  attribution: data.attribution,
  version: data.version || 1,
};

// Tangents and left (north) normals at each sample.
const TX = new Float32Array(N), TZ = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const a = S[Math.max(0, i - 1)], b = S[Math.min(N - 1, i + 1)];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  TX[i] = (b[0] - a[0]) / len;
  TZ[i] = (b[1] - a[1]) / len;
}

export const clampS = (s) => Math.max(0, Math.min(RIVER.length, s));

/** Interpolated frame at s: centre point, tangent (downstream) and normal (north). */
export function frameAt(s, out = {}) {
  const f = clampS(s) / STEP;
  const i = Math.min(N - 2, Math.floor(f));
  const t = f - i;
  const a = S[i], b = S[i + 1];
  out.x = a[0] + (b[0] - a[0]) * t;
  out.z = a[1] + (b[1] - a[1]) * t;
  let tx = TX[i] + (TX[i + 1] - TX[i]) * t;
  let tz = TZ[i] + (TZ[i + 1] - TZ[i]) * t;
  const l = Math.hypot(tx, tz) || 1;
  tx /= l; tz /= l;
  out.tx = tx; out.tz = tz;
  out.nx = tz; out.nz = -tx; // left of downstream = north
  return out;
}

/** Distance from the centreline to the river wall. side: +1 north, -1 south. */
export function bankAt(s, side) {
  const f = clampS(s) / STEP;
  const i = Math.min(N - 2, Math.floor(f));
  const t = f - i;
  const k = side > 0 ? 2 : 3;
  return S[i][k] + (S[i + 1][k] - S[i][k]) * t;
}

const _f = {};
/** River coordinates → world [x, z]. */
export function toWorld(s, d, out = [0, 0]) {
  frameAt(s, _f);
  out[0] = _f.x + _f.nx * d;
  out[1] = _f.z + _f.nz * d;
  return out;
}

/** Rotation (about y) that points local +x downstream at s. */
export function headingAt(s) {
  frameAt(s, _f);
  return Math.atan2(-_f.tz, _f.tx);
}

let hint = 0;
/** World → river coordinates { s, d }. Searches near the previous answer first. */
export function toRiver(x, z, out = {}) {
  const search = (lo, hi) => {
    let bi = lo, bd = Infinity;
    for (let i = lo; i <= hi; i++) {
      const dx = S[i][0] - x, dz = S[i][1] - z;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; bi = i; }
    }
    return bi;
  };
  let i = search(Math.max(0, hint - 40), Math.min(N - 1, hint + 40));
  if ((i === Math.max(0, hint - 40) && i > 0) || (i === Math.min(N - 1, hint + 40) && i < N - 1)) i = search(0, N - 1);
  hint = i;
  // refine: project onto the segment towards the closer neighbour
  const dx = x - S[i][0], dz = z - S[i][1];
  const along = dx * TX[i] + dz * TZ[i];
  const across = dx * TZ[i] - dz * TX[i];
  out.s = i * STEP + along;
  out.d = across;
  return out;
}
