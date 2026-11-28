// Turns the raw OSM downloads (data/osm/*.json) into src/data/river.json:
//   - a smoothed river centerline from Putney Bridge to Tower Bridge, sampled every STEP metres,
//     with the distance to the north and south banks at each sample
//   - every bridge crossing (name, position along the river, angle, pier positions, deck outline)
//   - jump points (river stairs) at named places
// Coordinates: metres, x = east, z = south, origin at ORIGIN. Data © OpenStreetMap contributors, ODbL.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const ORIGIN = { lat: 51.49, lon: -0.15 };
const KX = 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const KZ = 110574;
const STEP = 10;           // metres between output samples
const MARGIN = 300;        // metres of river kept beyond Tower Bridge
const MARGIN_UP = 560;     // and upstream of Putney Bridge (takes in Putney Drawdock)

const proj = (p) => [(p.lon - ORIGIN.lon) * KX, -(p.lat - ORIGIN.lat) * KZ];
const load = async (n) => JSON.parse(await readFile(`data/osm/${n}.json`, 'utf8'));
const r1 = (v) => Math.round(v * 10) / 10;

// ------------------------------------------------------------ centerline
const centerOsm = await load('centerline');
function chainWays(ways) {
  const key = (p) => `${p.lat},${p.lon}`;
  const byStart = new Map(ways.map((w) => [key(w.geometry[0]), w]));
  const ends = new Set(ways.map((w) => key(w.geometry[w.geometry.length - 1])));
  let cur = ways.find((w) => !ends.has(key(w.geometry[0])));
  const pts = [];
  const seen = new Set();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    const g = cur.geometry;
    for (let i = pts.length ? 1 : 0; i < g.length; i++) pts.push(g[i]);
    cur = byStart.get(key(g[g.length - 1]));
  }
  if (seen.size !== ways.length) console.warn(`chained ${seen.size} of ${ways.length} centerline ways`);
  return pts.map(proj);
}
let line = chainWays(centerOsm.elements);

const cumulative = (pts) => {
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return s;
};
function resample(pts, step) {
  const s = cumulative(pts);
  const out = [];
  let j = 0;
  for (let d = 0; d <= s[s.length - 1]; d += step) {
    while (j < s.length - 2 && s[j + 1] < d) j++;
    const t = (d - s[j]) / (s[j + 1] - s[j] || 1);
    out.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t]);
  }
  return out;
}
function smooth(pts, radius) {
  return pts.map((_, i) => {
    let x = 0, z = 0, n = 0;
    for (let k = -radius; k <= radius; k++) {
      const p = pts[Math.max(0, Math.min(pts.length - 1, i + k))];
      x += p[0]; z += p[1]; n++;
    }
    return [x / n, z / n];
  });
}

// Segment intersection: returns t along a (0..1) and u along b, or null.
function intersect(a0, a1, b0, b1) {
  const dax = a1[0] - a0[0], daz = a1[1] - a0[1];
  const dbx = b1[0] - b0[0], dbz = b1[1] - b0[1];
  const den = dax * dbz - daz * dbx;
  if (Math.abs(den) < 1e-9) return null;
  const ox = b0[0] - a0[0], oz = b0[1] - a0[1];
  const t = (ox * dbz - oz * dbx) / den;
  const u = (ox * daz - oz * dax) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
}
function crossings(poly, path) {
  const s = cumulative(path);
  const hits = [];
  for (let i = 0; i < path.length - 1; i++) {
    for (let k = 0; k < poly.length - 1; k++) {
      const h = intersect(path[i], path[i + 1], poly[k], poly[k + 1]);
      if (h) hits.push({ s: s[i] + h.t * (s[i + 1] - s[i]), seg: k, pathSeg: i });
    }
  }
  return hits;
}

// ------------------------------------------------------------ bridges (raw)
const bridgeOsm = await load('bridges');
const bridgeAreas = bridgeOsm.elements
  .filter((e) => e.tags?.man_made === 'bridge' && e.type === 'way' && e.geometry)
  .map((e) => ({ name: e.tags.name, poly: e.geometry.map(proj), tags: e.tags }));
const bridgeWays = bridgeOsm.elements
  .filter((e) => e.type === 'way' && e.geometry && e.tags?.bridge && (e.tags.highway || e.tags.railway))
  .map((e) => ({ tags: e.tags, pts: e.geometry.map(proj) }));

function pointInPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > p[1]) !== (zj > p[1]) && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// Find Putney and Tower bridges on the raw centerline to clip the river.
const rawSmooth = smooth(resample(line, 5), 4);
function findBridgeS(path, name) {
  const area = bridgeAreas.find((a) => a.name === name);
  if (!area) throw new Error(`no bridge area for ${name}`);
  const hits = crossings(area.poly, path);
  return hits.reduce((s, h) => s + h.s, 0) / hits.length;
}
const sPutneyRaw = findBridgeS(rawSmooth, 'Putney Bridge');
const sTowerRaw = findBridgeS(rawSmooth, 'Tower Bridge');
const sRaw = cumulative(rawSmooth);
const clipped = rawSmooth.filter((_, i) => sRaw[i] >= sPutneyRaw - MARGIN_UP && sRaw[i] <= sTowerRaw + MARGIN);
const center = resample(smooth(clipped, 6), STEP);
const sCenter = center.map((_, i) => i * STEP);
console.log(`centerline: ${((center.length - 1) * STEP / 1000).toFixed(2)} km, ${center.length} samples`);

const tangents = center.map((_, i) => {
  const a = center[Math.max(0, i - 1)], b = center[Math.min(center.length - 1, i + 1)];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
});
// left of downstream = north bank; with x east / z south the left normal is (tz, -tx)
const normals = tangents.map(([tx, tz]) => [tz, -tx]);

// ------------------------------------------------------------ banks
const waterOsm = await load('water');
const outerWays = [];
const innerWays = [];
for (const rel of waterOsm.elements.filter((e) => e.type === 'relation')) {
  for (const m of rel.members) {
    if (!m.geometry || m.geometry.length < 2) continue;
    const pts = m.geometry.filter(Boolean).map(proj);
    (m.role === 'inner' ? innerWays : outerWays).push(pts);
  }
}
// Drop the long straight pieces that cut across the river (boundaries between water relations,
// e.g. where the Pool of London polygon meets the main Thames polygon). Real bank runs roughly
// parallel to the river, so a long segment pointing across it is not bank.
function nearestIndex(p) {
  let bi = 0, bd = Infinity;
  for (let i = 0; i < center.length; i++) {
    const d = (center[i][0] - p[0]) ** 2 + (center[i][1] - p[1]) ** 2;
    if (d < bd) { bd = d; bi = i; }
  }
  return bi;
}
const bankSegs = [];
let dropped = 0;
for (const pts of outerWays) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const t = tangents[nearestIndex([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])];
    const cos = Math.abs(((b[0] - a[0]) * t[0] + (b[1] - a[1]) * t[1]) / (len || 1));
    const crossesCenter = crossings([a, b], center).length > 0;
    if (crossesCenter || (len > 25 && cos < 0.5)) { dropped++; continue; }
    bankSegs.push([a, b]);
  }
}
console.log(`bank segments: ${bankSegs.length} (dropped ${dropped} cross-river pieces)`);

function rayDistance(p, dir, maxD = 700) {
  const q = [p[0] + dir[0] * maxD, p[1] + dir[1] * maxD];
  let best = Infinity;
  for (const [a, b] of bankSegs) {
    const h = intersect(p, q, a, b);
    if (h && h.t * maxD < best) best = h.t * maxD;
  }
  return best;
}
let north = center.map((p, i) => rayDistance(p, normals[i]));
let south = center.map((p, i) => rayDistance(p, [-normals[i][0], -normals[i][1]]));

function clean(arr) {
  // fill misses from neighbours, then median (kills inlets/docks), then light averaging
  const filled = arr.slice();
  for (let i = 0; i < filled.length; i++) {
    if (!Number.isFinite(filled[i])) {
      let k = 1;
      while (k < 50 && !Number.isFinite(arr[i - k]) && !Number.isFinite(arr[i + k])) k++;
      filled[i] = Number.isFinite(arr[i - k]) ? arr[i - k] : arr[i + k] ?? 120;
    }
  }
  const med = filled.map((_, i) => {
    const w = [];
    for (let k = -4; k <= 4; k++) w.push(filled[Math.max(0, Math.min(filled.length - 1, i + k))]);
    return w.sort((a, b) => a - b)[4];
  });
  return med.map((_, i) => {
    let s = 0, n = 0;
    for (let k = -3; k <= 3; k++) { s += med[Math.max(0, Math.min(med.length - 1, i + k))]; n++; }
    return Math.max(40, s / n);
  });
}
const missN = north.filter((v) => !Number.isFinite(v)).length;
const missS = south.filter((v) => !Number.isFinite(v)).length;
north = clean(north);
south = clean(south);
console.log(`bank misses: north ${missN}, south ${missS}; width ${Math.min(...north.map((v, i) => v + south[i])).toFixed(0)}–${Math.max(...north.map((v, i) => v + south[i])).toFixed(0)} m`);

const bankNorth = (s) => north[Math.max(0, Math.min(north.length - 1, Math.round(s / STEP)))];
const bankSouth = (s) => south[Math.max(0, Math.min(south.length - 1, Math.round(s / STEP)))];

// ------------------------------------------------------------ helpers in river space
function toRiver(p) {
  // nearest sample, then refine onto the neighbouring segment
  let bi = 0, bd = Infinity;
  for (let i = 0; i < center.length; i++) {
    const d = (center[i][0] - p[0]) ** 2 + (center[i][1] - p[1]) ** 2;
    if (d < bd) { bd = d; bi = i; }
  }
  const dx = p[0] - center[bi][0], dz = p[1] - center[bi][1];
  const along = dx * tangents[bi][0] + dz * tangents[bi][1];
  const across = dx * normals[bi][0] + dz * normals[bi][1];
  return { s: sCenter[bi] + along, d: across };
}

// ------------------------------------------------------------ bridges (crossings)
const raw = [];
for (const w of bridgeWays) {
  for (const h of crossings(w.pts, center)) {
    const a = w.pts[h.seg], b = w.pts[h.seg + 1];
    const t = tangents[h.pathSeg];
    const dir = [(b[0] - a[0]), (b[1] - a[1])];
    const len = Math.hypot(...dir);
    // angle between the bridge line and the river's cross direction (0 = square crossing)
    const n = normals[h.pathSeg];
    let angle = Math.atan2(dir[0] * t[0] + dir[1] * t[1], dir[0] * n[0] + dir[1] * n[1]);
    if (angle > Math.PI / 2) angle -= Math.PI;
    if (angle < -Math.PI / 2) angle += Math.PI;
    const i = h.pathSeg;
    const f = (h.s - sCenter[i]) / STEP;
    const p = [center[i][0] + (center[i + 1][0] - center[i][0]) * f, center[i][1] + (center[i + 1][1] - center[i][1]) * f];
    const area = bridgeAreas.find((ar) => ar.name && pointInPoly(p, ar.poly));
    raw.push({
      s: h.s, angle, len,
      name: area?.name || w.tags['bridge:name'] || w.tags.name || null,
      kind: w.tags.railway ? 'rail' : ['footway', 'path', 'pedestrian', 'cycleway', 'steps'].includes(w.tags.highway) ? 'foot' : 'road',
      area,
    });
  }
}
raw.sort((a, b) => a.s - b.s);
const clusters = [];
for (const c of raw) {
  const last = clusters[clusters.length - 1];
  if (last && c.s - last.items[last.items.length - 1].s < 35) last.items.push(c);
  else clusters.push({ items: [c] });
}
const bridges = clusters.map((cl) => {
  const items = cl.items;
  const named = items.find((i) => i.area?.name) || items.find((i) => i.name);
  const s = items.reduce((t, i) => t + i.s, 0) / items.length;
  const angle = items.reduce((t, i) => t + i.angle, 0) / items.length;
  const kinds = [...new Set(items.map((i) => i.kind))];
  const area = items.find((i) => i.area)?.area;
  // deck outline in river space, if OSM has a bridge area
  let deck = null;
  if (area) {
    const rs = area.poly.map(toRiver);
    const sMin = Math.min(...rs.map((r) => r.s)), sMax = Math.max(...rs.map((r) => r.s));
    deck = { sMin: r1(sMin), sMax: r1(sMax) };
  }
  return { name: named?.name || 'Unnamed bridge', s: r1(s), angle: Math.round(angle * 1000) / 1000, kinds, deck, piers: [] };
});

// piers: inner rings of the water polygon near a bridge
for (const ring of innerWays) {
  const cx = ring.reduce((t, p) => t + p[0], 0) / ring.length;
  const cz = ring.reduce((t, p) => t + p[1], 0) / ring.length;
  const c = toRiver([cx, cz]);
  const rs = ring.map(toRiver);
  const b = bridges.reduce((best, br) => (Math.abs(br.s - c.s) < Math.abs((best?.s ?? 1e9) - c.s) ? br : best), null);
  if (!b || Math.abs(b.s - c.s) > 45) continue;
  b.piers.push({
    s: r1(c.s), d: r1(c.d),
    ls: r1(Math.max(...rs.map((r) => r.s)) - Math.min(...rs.map((r) => r.s))),
    ld: r1(Math.max(...rs.map((r) => r.d)) - Math.min(...rs.map((r) => r.d))),
  });
}
for (const b of bridges) b.piers.sort((a, c) => a.d - c.d);

// ------------------------------------------------------------ foreshore access points
// Real public ways down to the foreshore: river stairs, slipways and drawdocks.
// Sources: OpenStreetMap (data/osm/access.json: slipways and steps that reach past the river wall)
// plus mudlarking guides (wandlenews.com "Thames foreshore access points", The Fledgling Mudlark
// "Thames foreshore reviews"). Where OSM has the feature, its exact position is used; otherwise the
// position is estimated from the guides' description relative to the nearest bridge.
// Access points the guides report as locked (Yorkshire Grey, William IV, Chelsea Quay, Doggett's
// Coat and Badge) and private ones are left out. Queenhithe is excluded: mudlarking is banned there.
const accessOsm = existsSync('data/osm/access.json') ? await load('access') : { elements: [] };
const candidates = [];
for (const e of accessOsm.elements) {
  const g = e.type === 'node' ? [e] : (e.geometry || []).filter(Boolean);
  if (!g.length) continue;
  const t = e.tags || {};
  if (t.access === 'no' || t.access === 'private') continue;
  const rs = g.map((p) => { const r = toRiver(proj(p)); const side = r.d >= 0 ? 1 : -1; return { ...r, side, gap: Math.abs(r.d) - (side > 0 ? bankNorth(r.s) : bankSouth(r.s)) }; });
  const minGap = Math.min(...rs.map((q) => q.gap)), maxGap = Math.max(...rs.map((q) => q.gap));
  const kind = t.leisure === 'slipway' || t.man_made === 'slipway' ? 'slipway' : 'stairs';
  if (!(minGap < -0.4 && maxGap > -12) && !(kind === 'slipway' && minGap < 15)) continue;
  // where it meets the wall
  const atWall = rs.reduce((a, b) => (Math.abs(b.gap) < Math.abs(a.gap) ? b : a));
  candidates.push({ name: t.name || '', kind, s: atWall.s, side: atWall.side > 0 ? 'north' : 'south' });
}
const bridgeS = (name) => bridges.find((b) => b.name === name)?.s;
// match: 'name' = OSM feature with this name; 'near' = nearest OSM feature of the same kind and bank
// within 80 m of the estimate; otherwise the estimate itself is used.
const ACCESS = [
  // ---- south bank, upstream to downstream
  { name: 'Putney Drawdock', side: 'south', kind: 'slipway', est: ['Putney Bridge', -450], near: true },
  { name: 'Putney Public Slipway', side: 'south', kind: 'slipway', est: ['Putney Bridge', -120], osm: 'Putney Public Slipway' },
  { name: 'Putney Bridge Stairs', side: 'south', kind: 'stairs', est: ['Putney Bridge', 22] },
  { name: 'Brewhouse Lane slipway, Putney Wharf', side: 'south', kind: 'slipway', est: ['Putney Bridge', 85], near: true },
  { name: 'Wandsworth Park steps', side: 'south', kind: 'stairs', est: ['Wandsworth Bridge', -790], near: true },
  { name: 'Riverside steps, Wandsworth', side: 'south', kind: 'stairs', est: ['Wandsworth Bridge', 430], near: true },
  { name: 'Battersea Reach slipway', side: 'south', kind: 'slipway', est: ['Battersea Railway Bridge', -320], near: true },
  { name: 'Battersea Church Drawdock', side: 'south', kind: 'slipway', est: ['Battersea Bridge', -650], near: true },
  { name: "Morgan's Walk Stairs", side: 'south', kind: 'stairs', est: ['Battersea Bridge', -200] },
  { name: 'Battersea Bridge Stairs (upstream)', side: 'south', kind: 'stairs', est: ['Battersea Bridge', -14], near: true },
  { name: 'Battersea Bridge Stairs (downstream)', side: 'south', kind: 'stairs', est: ['Battersea Bridge', 30] },
  { name: 'Battersea Park Stairs', side: 'south', kind: 'stairs', est: ['Chelsea Bridge', -25] },
  { name: 'Vauxhall foreshore stairs', side: 'south', kind: 'stairs', est: ['Vauxhall Bridge', 45] },
  { name: 'Lacks Dock, Albert Embankment', side: 'south', kind: 'slipway', est: ['Vauxhall Bridge', 590], near: true },
  { name: 'County Hall steps', side: 'south', kind: 'stairs', est: ['Westminster Bridge', 115], near: true },
  { name: "Gabriel's Wharf Stairs", side: 'south', kind: 'stairs', est: ['Waterloo Bridge', 575], near: true },
  { name: 'Oxo Tower Wharf Stairs', side: 'south', kind: 'stairs', est: ['Blackfriars Bridge', -250] },
  { name: 'Blackfriars Bridge Stairs (downstream)', side: 'south', kind: 'stairs', est: ['Blackfriars Railway Bridge', 4], near: true },
  { name: 'Bankside Beach, Founders Arms', side: 'south', kind: 'stairs', est: ['Blackfriars Railway Bridge', 110] },
  { name: 'Bankside Beach, Tate Modern', side: 'south', kind: 'stairs', est: ['Millennium Bridge', -80] },
  { name: 'Emerson Street Stairs', side: 'south', kind: 'stairs', est: ['Southwark Bridge', -135], near: true },
  { name: 'Southwark Bridge Stairs', side: 'south', kind: 'stairs', est: ['Southwark Bridge', -28] },
  { name: 'Bankside slipway, Clink Street', side: 'south', kind: 'slipway', est: ['Cannon Street Railway Bridge', 13], near: true },
  { name: "Riverside steps, Hay's Wharf", side: 'south', kind: 'stairs', est: ['London Bridge', 473], near: true },
  { name: 'Horselydown Old Stairs', side: 'south', kind: 'stairs', est: ['Tower Bridge', 36], osm: 'Horsleydown Old Stairs' },
  // ---- north bank
  { name: 'Beaufort Stairs', side: 'north', kind: 'stairs', est: ['Battersea Bridge', -350] },
  { name: "Cricketers' Stairs", side: 'north', kind: 'stairs', est: ['Battersea Bridge', 150] },
  { name: 'Pimlico slipway', side: 'north', kind: 'slipway', est: ['Vauxhall Bridge', -160] },
  { name: 'Thorney Stairs', side: 'north', kind: 'stairs', est: ['Lambeth Bridge', 45] },
  { name: 'Whitehall steps, Victoria Embankment', side: 'north', kind: 'stairs', est: ['Westminster Bridge', 489], near: true },
  { name: "Cleopatra's Needle steps", side: 'north', kind: 'stairs', est: ['Hungerford Bridge', 200], near: true },
  { name: 'Temple Stairs', side: 'north', kind: 'stairs', est: ['Waterloo Bridge', 356], osm: 'Temple Stairs' },
  { name: 'Blackfriars Stairs (north)', side: 'north', kind: 'stairs', est: ['Blackfriars Bridge', -16], near: true },
  { name: 'Trig Lane Stairs', side: 'north', kind: 'stairs', est: ['Millennium Bridge', 14], osm: 'Trig Lane Stairs' },
  { name: 'Cousin Lane / Walbrook Steps', side: 'north', kind: 'stairs', est: ['Cannon Street Railway Bridge', -31], osm: 'Walbrook Steps' },
  { name: "Fishmongers' Hall Wharf Stairs", side: 'north', kind: 'stairs', est: ['London Bridge', -40] },
];
const used = new Set();
const jumps = [];
for (const a of ACCESS) {
  const est = bridgeS(a.est[0]) + a.est[1];
  let c = null;
  if (a.osm) c = candidates.find((q) => q.name === a.osm && !used.has(q));
  if (!c && (a.near || a.osm)) {
    c = candidates
      .filter((q) => !used.has(q) && q.side === a.side && q.kind === a.kind && Math.abs(q.s - est) < 80)
      .sort((p, q) => Math.abs(p.s - est) - Math.abs(q.s - est))[0];
  }
  if (c) used.add(c);
  let s = c ? c.s : est;
  // keep stairs clear of bridge piers and decks
  for (const b of bridges) if (Math.abs(b.s - s) < 12) s = b.s + (s >= b.s ? 12 : -12);
  s = Math.max(20, Math.min((center.length - 1) * STEP - 20, s));
  jumps.push({ name: a.name, side: a.side, kind: a.kind, s: r1(s), source: c ? 'osm' : 'estimated' });
}
jumps.sort((p, q) => p.s - q.s);
const unusedOsm = candidates.filter((q) => !used.has(q));
console.log(`access: ${jumps.length} points (${jumps.filter((j) => j.source === 'osm').length} placed from OSM); ${unusedOsm.length} OSM candidates unused`);

const sPutney = toRiver(proj({ lat: 0, lon: 0 })) && bridges.find((b) => b.name === 'Putney Bridge')?.s;
const sTower = bridges.find((b) => b.name === 'Tower Bridge')?.s;

const out = {
  attribution: 'River, bridge and access data © OpenStreetMap contributors (ODbL)',
  version: 2, // bump when s positions change (old saved positions are then ignored)
  origin: ORIGIN,
  step: STEP,
  sPutney, sTower,
  // [x, z, northBankDistance, southBankDistance]
  samples: center.map((p, i) => [r1(p[0]), r1(p[1]), r1(north[i]), r1(south[i])]),
  bridges,
  jumps,
};
await mkdir('src/data', { recursive: true });
await writeFile('src/data/river.json', JSON.stringify(out));
console.log(`bridges (${bridges.length}):`);
for (const b of bridges) console.log(`  ${String(Math.round(b.s)).padStart(6)} m  ${b.name}  [${b.kinds}] piers:${b.piers.length} angle:${b.angle}`);
for (const j of jumps) console.log(`  ${String(Math.round(j.s)).padStart(6)} ${j.side.padEnd(5)} ${j.kind.padEnd(7)} ${j.source.padEnd(9)} ${j.name}`);
