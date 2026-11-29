// Turns raw OSM buildings / building parts / parks / trees (data/osm/) into small tiles the game
// streams in as you walk: public/data/city/tile-<n>.json, one per TILE metres of river.
// Coordinates are world metres (x east, z south) in the same frame as src/data/river.json.
// Data © OpenStreetMap contributors, ODbL.
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const TILE = 400;            // metres of river per tile
const MIN_GAP = 12;          // keep buildings at least this far behind the river wall
const MAX_GAP = 380;         // and no further than this

const river = JSON.parse(await readFile('src/data/river.json', 'utf8'));
const { origin, step } = river;
const S = river.samples;
const KX = 111320 * Math.cos((origin.lat * Math.PI) / 180);
const KZ = 110574;
const proj = (p) => [(p.lon - origin.lon) * KX, -(p.lat - origin.lat) * KZ];
const load = async (n) => (existsSync(`data/osm/${n}.json`) ? JSON.parse(await readFile(`data/osm/${n}.json`, 'utf8')) : { elements: [] });
const r1 = (v) => Math.round(v * 10) / 10;

// ------------------------------------------------------------ river coordinates
const TX = S.map((_, i) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
// coarse grid of sample indices for fast nearest lookup
const G = 200;
const grid = new Map();
S.forEach((p, i) => { const k = `${Math.floor(p[0] / G)},${Math.floor(p[1] / G)}`; (grid.get(k) || grid.set(k, []).get(k)).push(i); });
function toRiver([x, z]) {
  let bi = -1, bd = Infinity;
  const gx = Math.floor(x / G), gz = Math.floor(z / G);
  for (let r = 1; r <= 6 && bi < 0; r++) {
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      for (const i of grid.get(`${gx + dx},${gz + dz}`) || []) {
        const d = (S[i][0] - x) ** 2 + (S[i][1] - z) ** 2;
        if (d < bd) { bd = d; bi = i; }
      }
    }
  }
  if (bi < 0) return null;
  const dx = x - S[bi][0], dz = z - S[bi][1];
  const s = bi * step + dx * TX[bi][0] + dz * TX[bi][1];
  const d = dx * TX[bi][1] - dz * TX[bi][0];
  const side = d >= 0 ? 2 : 3;
  return { s, d, gap: Math.abs(d) - S[bi][side] };
}

// ------------------------------------------------------------ polygon helpers
const area = (ring) => { let a = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]; return a / 2; };
const centroid = (ring) => { let x = 0, z = 0; for (const p of ring) { x += p[0]; z += p[1]; } return [x / ring.length, z / ring.length]; };
function inside(p, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > p[1]) !== (zj > p[1]) && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
function simplify(ring, tol = 0.5) {
  // Douglas–Peucker on an open polyline, then drop near-duplicate points
  const rdp = (pts) => {
    if (pts.length < 3) return pts;
    const [a, b] = [pts[0], pts[pts.length - 1]];
    let best = 0, bi = 0;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / len;
      if (d > best) { best = d; bi = i; }
    }
    return best > tol ? [...rdp(pts.slice(0, bi + 1)).slice(0, -1), ...rdp(pts.slice(bi))] : [a, b];
  };
  let pts = ring.slice();
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (pts.length < 3) return null;
  // split the closed ring at the point farthest from the first, simplify both halves
  let far = 1, fd = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2;
    if (d > fd) { fd = d; far = i; }
  }
  const out = [...rdp(pts.slice(0, far + 1)).slice(0, -1), ...rdp([...pts.slice(far), pts[0]]).slice(0, -1)];
  const clean = out.filter((p, i) => i === 0 || Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]) > 0.3);
  if (clean.length < 3) return null;
  if (area(clean) < 0) clean.reverse(); // consistent winding
  return clean;
}
/** Join a relation's outer member ways into closed rings. */
function rings(members) {
  const ways = members.filter((m) => m.role !== 'inner' && m.geometry?.length > 1).map((m) => m.geometry.filter(Boolean).map(proj));
  const out = [];
  const key = (p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
  while (ways.length) {
    let ring = ways.shift();
    let guard = 0;
    while (key(ring[0]) !== key(ring[ring.length - 1]) && guard++ < 200) {
      const end = key(ring[ring.length - 1]);
      const i = ways.findIndex((w) => key(w[0]) === end || key(w[w.length - 1]) === end);
      if (i < 0) break;
      const w = ways.splice(i, 1)[0];
      ring = ring.concat(key(w[0]) === end ? w.slice(1) : w.slice().reverse().slice(1));
    }
    out.push(ring);
  }
  return out;
}

// ------------------------------------------------------------ tags → shape and colour
function metres(v) {
  if (v == null) return null;
  const m = String(v).replace(',', '.').match(/^\s*([\d.]+)\s*(m|ft|')?/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  return m[2] === 'ft' || m[2] === "'" ? n * 0.3048 : n;
}
const DEFAULT_H = {
  house: 8, terrace: 9, detached: 8, semidetached_house: 8, residential: 15, apartments: 18, flats: 18,
  commercial: 18, office: 22, retail: 10, hotel: 25, church: 18, cathedral: 30, school: 12, university: 18,
  industrial: 10, warehouse: 10, train_station: 14, transportation: 10, garage: 4, shed: 3, kiosk: 3,
  hut: 3, boathouse: 6, pub: 10, civic: 18, public: 18, government: 20, hospital: 25, museum: 20,
};
function heights(t) {
  const lv = parseFloat(t['building:levels']) || null;
  const minLv = parseFloat(t['building:min_level']) || 0;
  let h = metres(t.height) ?? (lv ? lv * 3.3 + 1.5 : null);
  let mh = metres(t.min_height) ?? (minLv ? minLv * 3.3 : 0);
  if (h == null) h = DEFAULT_H[t.building] ?? DEFAULT_H[t['building:part']] ?? 12;
  const rs = t['roof:shape'];
  const roof = /pyramid|hipped|spire|cone|gabled|skillion/.test(rs || '') ? 'p' : /dome|onion|round/.test(rs || '') ? 'd' : '';
  let rh = metres(t['roof:height']) ?? (t['roof:levels'] ? parseFloat(t['roof:levels']) * 3 : null);
  return { h: Math.max(2.5, h), mh: Math.min(mh, h - 1), roof, rh };
}
const NAMED = {
  white: '#e9e6dd', black: '#2b2b2b', grey: '#9a9a96', gray: '#9a9a96', red: '#9a3a2a', brown: '#7a5a42', beige: '#d6c7a6',
  yellow: '#d8c27a', cream: '#e6dcc0', blue: '#5f7f9f', green: '#5f7f5a', silver: '#b8bcc0', darkgrey: '#5f5f5c', lightgrey: '#c9c9c4',
};
const colourOf = (v) => (v ? (v.startsWith('#') && v.length >= 4 ? v.slice(0, 7) : NAMED[v.toLowerCase().replace(/[\s_-]/g, '')] ?? null) : null);
const MATERIAL = { brick: '#8f5f48', stone: '#cdc3ab', sandstone: '#d4c29a', limestone: '#d9d0b8', glass: '#7f95a6', concrete: '#a9a59c', metal: '#9aa0a5', plaster: '#ddd6c6', render: '#ddd6c6', wood: '#8a6a4a' };

// ------------------------------------------------------------ assemble
const bOsm = await load('buildings');
const pOsm = await load('parts');
const gOsm = await load('green');
const tOsm = await load('trees');
const rOsm = await load('roads');

function polysOf(e) {
  if (e.type === 'way' && e.geometry) return [e.geometry.filter(Boolean).map(proj)];
  if (e.type === 'relation' && e.members) return rings(e.members);
  return [];
}

function record(e, ring, isPart) {
  const t = e.tags || {};
  if (t.building === 'roof' || t['building:part'] === 'roof' && !t.min_height) return null;
  const poly = simplify(ring);
  if (!poly) return null;
  const a = area(poly);
  if (a < 6) return null;
  const c = centroid(poly);
  const rp = toRiver(c);
  if (!rp || rp.gap < MIN_GAP || rp.gap > MAX_GAP) return null;
  const { h, mh, roof, rh } = heights(t);
  const mat = (t['building:material'] || t['building:facade:material'] || '').toLowerCase();
  const col = colourOf(t['building:colour'] || t.colour) || MATERIAL[mat] || null;
  const rec = { s: Math.round(rp.s), h: r1(h), p: poly.flat().map(r1) };
  if (mh > 0.5) rec.mh = r1(mh);
  if (roof) { rec.r = roof; if (rh) rec.rh = r1(rh); }
  if (col) rec.c = col;
  const rc = colourOf(t['roof:colour']);
  if (rc) rec.rc = rc;
  if (mat === 'glass' || /glass/.test(t['building:facade:material'] || '')) rec.g = 1;
  if (t.building) rec.t = t.building;
  return { rec, poly, a, c, isPart };
}

const buildings = [];
for (const e of bOsm.elements) for (const ring of polysOf(e)) { const r = record(e, ring, false); if (r) buildings.push(r); }
const parts = [];
for (const e of pOsm.elements) for (const ring of polysOf(e)) { const r = record(e, ring, true); if (r) parts.push(r); }

// a building whose parts cover most of it is drawn as its parts instead
const bGrid = new Map();
buildings.forEach((b, i) => { const k = `${Math.floor(b.c[0] / 100)},${Math.floor(b.c[1] / 100)}`; (bGrid.get(k) || bGrid.set(k, []).get(k)).push(i); });
const covered = new Map();
for (const p of parts) {
  const gx = Math.floor(p.c[0] / 100), gz = Math.floor(p.c[1] / 100);
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    for (const i of bGrid.get(`${gx + dx},${gz + dz}`) || []) {
      if (inside(p.c, buildings[i].poly)) covered.set(i, (covered.get(i) || 0) + p.a);
    }
  }
}
const keep = buildings.filter((b, i) => !(covered.get(i) > b.a * 0.5));
console.log(`buildings ${buildings.length} → ${keep.length} (replaced by parts: ${buildings.length - keep.length}), parts ${parts.length}`);

// parks and grass
const green = [];
for (const e of gOsm.elements) {
  for (const ring of polysOf(e)) {
    const poly = simplify(ring, 1);
    if (!poly || area(poly) < 40) continue;
    const rp = toRiver(centroid(poly));
    if (!rp || rp.gap < 0 || rp.gap > MAX_GAP + 60) continue;
    green.push({ s: Math.round(rp.s), k: e.tags?.leisure === 'pitch' ? 'pitch' : 'park', p: poly.flat().map(r1) });
  }
}
// trees
const trees = [];
for (const e of tOsm.elements) {
  if (e.type !== 'node') continue;
  const p = proj(e);
  const rp = toRiver(p);
  if (!rp || rp.gap < 1 || rp.gap > MAX_GAP + 40) continue;
  trees.push({ s: Math.round(rp.s), x: r1(p[0]), z: r1(p[1]), h: r1(metres(e.tags?.height) ?? 0) });
}
console.log(`green areas ${green.length}, trees ${trees.length}`);

// roads: drawn on the ground behind the embankment (bridges and tunnels are skipped)
const ROAD_W = { trunk: 14, primary: 12, secondary: 10, tertiary: 9, unclassified: 7, residential: 7, living_street: 6, service: 4.5, pedestrian: 6 };
const roads = [];
function simplifyLine(pts, tol = 1) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  let best = 0, bi = 0;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / len;
    if (d > best) { best = d; bi = i; }
  }
  return best > tol ? [...simplifyLine(pts.slice(0, bi + 1), tol).slice(0, -1), ...simplifyLine(pts.slice(bi), tol)] : [a, b];
}
for (const e of rOsm.elements) {
  const t = e.tags || {};
  if (!e.geometry || t.bridge || t.tunnel || t.layer && Number(t.layer) < 0) continue;
  const w = ROAD_W[t.highway];
  if (!w) continue;
  // keep only runs of points that sit behind the river wall
  let run = [];
  const flush = () => {
    if (run.length >= 2) {
      const pts = simplifyLine(run);
      const mid = pts[Math.floor(pts.length / 2)];
      const rp = toRiver(mid);
      if (rp) roads.push({ s: Math.round(rp.s), k: t.highway === 'pedestrian' ? 'p' : t.highway === 'service' ? 's' : 'r', w, p: pts.flat().map(r1) });
    }
    run = [];
  };
  for (const g of e.geometry) {
    if (!g) { flush(); continue; }
    const p = proj(g);
    const rp = toRiver(p);
    if (rp && rp.gap > 17 && rp.gap < MAX_GAP + 40) run.push(p); else flush();
  }
  flush();
}
console.log(`roads ${roads.length}`);

// ------------------------------------------------------------ tiles
const tiles = new Map();
const tileOf = (s) => Math.max(0, Math.floor(s / TILE));
const add = (s, kind, v) => { const k = tileOf(s); if (!tiles.has(k)) tiles.set(k, { b: [], g: [], t: [], r: [] }); tiles.get(k)[kind].push(v); };
for (const b of [...keep, ...parts]) add(b.rec.s, 'b', b.rec);
for (const g of green) add(g.s, 'g', g);
for (const t of trees) add(t.s, 't', [t.x, t.z, t.h]);
for (const r of roads) add(r.s, 'r', { k: r.k, w: r.w, p: r.p });

await rm('public/data/city', { recursive: true, force: true });
await mkdir('public/data/city', { recursive: true });
let total = 0;
for (const [k, v] of tiles) {
  const text = JSON.stringify(v);
  total += text.length;
  await writeFile(`public/data/city/tile-${k}.json`, text);
}
await writeFile('public/data/city/index.json', JSON.stringify({ tile: TILE, tiles: [...tiles.keys()].sort((a, b) => a - b), attribution: 'Buildings, parks and trees © OpenStreetMap contributors (ODbL)' }));
console.log(`${tiles.size} tiles, ${(total / 1e6).toFixed(2)} MB total`);
