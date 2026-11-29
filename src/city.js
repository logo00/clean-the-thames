// The city along the banks, streamed from OpenStreetMap tiles (public/data/city/tile-N.json):
// buildings and building parts extruded from their real footprints and heights, with windows,
// flat / pyramid / dome roofs; parks and pitches on the ground; street and park trees.
import * as THREE from 'three';
import { surfaceMaterial } from './geometry.js';
import { makeWindowTexture, makeLitWindowTexture, makeGlassFacadeTexture, makeGrainTexture, makeWoodTexture } from './textures.js';
import { onNightLevel } from './lamps.js';
import { RIVERSIDE_REPLACED } from './riverside.js';
import { RIVERSIDE2_REPLACED } from './riverside2.js';
import { mulberry32 } from './noise.js';
import { WALL_TOP } from './terrain.js';
import { toRiver, bankAt } from './river.js';

const BASE = import.meta.env.BASE_URL || './';
const GROUND = WALL_TOP;           // street level behind the embankment
const BAY = 3.2, STOREY = 3.4;     // window texture repeat

const BRICK = ['#8f5f48', '#9a6a50', '#7f5040', '#a07a5a', '#b8a27a', '#c2ad86', '#a8916c'];
const STONE = ['#d8d0bf', '#c9bfa9', '#b5ad9c', '#e1dacb', '#cfc5ae'];
const OFFICE = ['#b9b5aa', '#a8a49a', '#c9c4b6', '#9ea6ab', '#8f9ba5', '#b0b4b5'];
const ROOF = ['#6f6e6a', '#5f6266', '#7a756c', '#575a5c', '#807b72'];
const HOUSING = new Set(['house', 'terrace', 'detached', 'semidetached_house', 'residential', 'apartments', 'flats']);

const _c = new THREE.Color();

function pickColour(b, rand) {
  if (b.c) return b.c;
  if (HOUSING.has(b.t)) return BRICK[Math.floor(rand() * BRICK.length)];
  if (['commercial', 'office', 'retail', 'hotel'].includes(b.t) || b.h > 30) return OFFICE[Math.floor(rand() * OFFICE.length)];
  return STONE[Math.floor(rand() * STONE.length)];
}

/** Accumulates triangles (position, normal-less; colours, uvs) for one material. */
class Batch {
  constructor() { this.pos = []; this.uv = []; this.col = []; }
  tri(a, b, c, ua, ub, uc, col) {
    // roofs and ground: make sure the face points up (so it can be drawn one-sided)
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    if (ny < 0) { [b, c] = [c, b]; [ub, uc] = [uc, ub]; }
    this.pos.push(...a, ...b, ...c);
    this.uv.push(...ua, ...ub, ...uc);
    for (let i = 0; i < 3; i++) this.col.push(col[0], col[1], col[2]);
  }
  triCols(a, b, c, ua, ub, uc, ca, cb, cc) {
    this.pos.push(...a, ...b, ...c);
    this.uv.push(...ua, ...ub, ...uc);
    this.col.push(...ca, ...cb, ...cc);
  }
  mesh(material) {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.castShadow = false;   // city shadows are rarely visible from the foreshore and cost a lot
    m.receiveShadow = false;
    return m;
  }
}

const rgb = (hex, k = 1) => { _c.set(hex); return [_c.r * k, _c.g * k, _c.b * k]; };

/**
 * On Low quality, leave out buildings you'd never notice: anything deep inland (hidden by the
 * fog and the front rows) unless it's tall enough to stand out, and small sheds and garages
 * behind the riverside buildings. Roughly halves the city's triangles on phones.
 */
const _rp = {};
function worthDrawing(b) {
  const n = b.p.length / 2;
  let cx = 0, cz = 0, area = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    cx += b.p[i * 2]; cz += b.p[i * 2 + 1];
    area += b.p[j * 2] * b.p[i * 2 + 1] - b.p[i * 2] * b.p[j * 2 + 1];
  }
  toRiver(cx / n, cz / n, _rp);
  const inland = Math.abs(_rp.d) - bankAt(_rp.s, _rp.d >= 0 ? 1 : -1);
  if (inland > 230 && b.h < 45) return false;
  if (inland > 90 && Math.abs(area / 2) < 60 && b.h < 12) return false;
  return true;
}

// places where a hand-built landmark replaces OpenStreetMap's footprints: [lat, lon, radius m]
const KX = 111320 * Math.cos((51.49 * Math.PI) / 180), KZ = 110574;
const REPLACED = [
  [51.48718, -0.12422, 62],  // MI6
  [51.5138, -0.0984, 90],    // St Paul's Cathedral
  [51.5076, -0.0994, 100],   // Tate Modern (boiler house, chimney and Switch House)
  [51.5080, -0.1080, 55],    // Oxo Tower
  [51.50073, -0.12465, 45],  // Parliament: Elizabeth Tower and the north end
  [51.4995, -0.1248, 85],    // Parliament: the middle of the river front
  [51.4983, -0.1253, 50],    // Parliament: Victoria Tower and the south end
  [51.4818, -0.1446, 95],    // Battersea Power Station
  [51.5110, -0.1172, 70],    // Somerset House: centre
  [51.5110, -0.1155, 55],    // Somerset House: east wing
  [51.5110, -0.1189, 55],    // Somerset House: west wing
  [51.5145, -0.0803, 40],    // the Gherkin
  ...RIVERSIDE_REPLACED,     // the riverside buildings in riverside.js
  ...RIVERSIDE2_REPLACED,    // pubs, waste stations and Deodar Road in riverside2.js
].map(([lat, lon, r]) => [(lon + 0.15) * KX, -(lat - 51.49) * KZ, r]);

function addBuilding(b, batches, rand) {
  const n = b.p.length / 2;
  if (n < 3) return;
  if (b.h >= 300) return; // the Shard is hand-built in landmarks.js
  {
    let cx = 0, cz = 0;
    for (let i = 0; i < n; i++) { cx += b.p[i * 2]; cz += b.p[i * 2 + 1]; }
    cx /= n; cz /= n;
    if (REPLACED.some(([x, z, r]) => Math.hypot(cx - x, cz - z) < r)) return;
  }
  const ring = [];
  for (let i = 0; i < n; i++) ring.push([b.p[i * 2], b.p[i * 2 + 1]]);
  const y0 = GROUND - 0.3 + (b.mh || 0);
  const y1 = GROUND + b.h;
  // untagged tall offices and flats are usually glass; historic towers and spired parts are not
  const modern = ['office', 'commercial', 'apartments', 'residential', 'hotel', 'yes'].includes(b.t);
  const glass = b.g || (!b.c && !b.r && modern && b.h > 45 && rand() < 0.7);
  // tall, slender, many-sided structures are chimneys (Battersea Power Station): plain white, no windows
  let area = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  const chimney = n >= 7 && Math.abs(area / 2) < 160 && b.h > 60;
  const colour = chimney ? '#ece9e0' : glass ? '#a9b8c4' : pickColour(b, rand);
  const tint = 0.92 + rand() * 0.16;
  const top = rgb(colour, tint), bottom = rgb(colour, tint * 0.72);
  const walls = chimney ? batches.roofs : glass ? batches.glass : batches.walls;

  // walls: the ring is counter-clockwise in (x, z), so the outside is to the right of each edge
  let u = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i], c = ring[(i + 1) % n];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const u0 = u / BAY, u1 = (u + len) / BAY;
    const v0 = (y0 - GROUND) / STOREY, v1 = (y1 - GROUND) / STOREY;
    const A0 = [a[0], y0, a[1]], C0 = [c[0], y0, c[1]], A1 = [a[0], y1, a[1]], C1 = [c[0], y1, c[1]];
    // outward winding
    walls.triCols(A0, A1, C0, [u0, v0], [u0, v1], [u1, v0], bottom, top, bottom);
    walls.triCols(C0, A1, C1, [u1, v0], [u0, v1], [u1, v1], bottom, top, top);
    u += len;
  }

  // roof
  const rc = rgb(b.rc || ROOF[Math.floor(rand() * ROOF.length)], 0.9 + rand() * 0.15);
  if (!b.r) {
    const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const [i, j, k] of tris) {
      const P = (q) => [ring[q][0], y1, ring[q][1]];
      const U = (q) => [ring[q][0] / 4, ring[q][1] / 4];
      // facing up
      batches.roofs.tri(P(i), P(k), P(j), U(i), U(k), U(j), rc);
    }
    return;
  }
  // pyramid / spire or dome: stacked rings shrinking to the centroid
  let cx = 0, cz = 0;
  for (const [x, z] of ring) { cx += x; cz += z; }
  cx /= n; cz /= n;
  let r = 0;
  for (const [x, z] of ring) r = Math.max(r, Math.hypot(x - cx, z - cz));
  const dome = b.r === 'd';
  const rh = b.rh || (dome ? r * 0.9 : Math.min(r * 0.8, 14));
  const steps = dome ? 5 : 1;
  const roofCol = dome && !b.rc ? rgb('#7c8f88', 1) : rc; // domes often lead / copper green
  let prev = ring.map(([x, z]) => [x, y1, z]);
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const k = dome ? Math.cos((t * Math.PI) / 2) : 1 - t;
    const y = y1 + rh * (dome ? Math.sin((t * Math.PI) / 2) : t);
    const next = ring.map(([x, z]) => [cx + (x - cx) * k, y, cz + (z - cz) * k]);
    for (let i = 0; i < n; i++) {
      const a = prev[i], c = prev[(i + 1) % n], a2 = next[i], c2 = next[(i + 1) % n];
      batches.roofs.tri(a, a2, c, [a[0] / 4, a[2] / 4], [a2[0] / 4, a2[2] / 4], [c[0] / 4, c[2] / 4], roofCol);
      if (s < steps || !dome) batches.roofs.tri(c, a2, c2, [c[0] / 4, c[2] / 4], [a2[0] / 4, a2[2] / 4], [c2[0] / 4, c2[2] / 4], roofCol);
    }
    prev = next;
  }
}

function insideRing(x, z, p) {
  let inside = false;
  const n = p.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = p[i * 2], zi = p[i * 2 + 1], xj = p[j * 2], zj = p[j * 2 + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Parks are wooded: scatter trees through each park (Bishop's Park, Wandsworth Park, Battersea Park,
 * the Embankment gardens...) in loose clumps with open lawns between, but not on sports pitches.
 */
function parkTrees(data, rand, lite) {
  const out = [];
  const pitches = data.g.filter((g) => g.k === 'pitch');
  const SP = lite ? 19 : 14;
  for (const g of data.g) {
    if (g.k === 'pitch') continue;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < g.p.length; i += 2) { x0 = Math.min(x0, g.p[i]); x1 = Math.max(x1, g.p[i]); z0 = Math.min(z0, g.p[i + 1]); z1 = Math.max(z1, g.p[i + 1]); }
    if ((x1 - x0) * (z1 - z0) < 600) continue; // little grass verges stay open
    for (let x = x0 + SP / 2; x < x1; x += SP) {
      for (let z = z0 + SP / 2; z < z1; z += SP) {
        // clumps and clearings: a slow wave decides how wooded each part of the park is
        const clump = 0.5 + 0.5 * Math.sin(x * 0.021 + z * 0.013) * Math.cos(x * 0.008 - z * 0.019);
        if (rand() > 0.25 + clump * 0.6) continue;
        const px = x + (rand() - 0.5) * SP * 0.8, pz = z + (rand() - 0.5) * SP * 0.8;
        if (!insideRing(px, pz, g.p) || pitches.some((q) => insideRing(px, pz, q.p))) continue;
        out.push([px, pz, 0]);
        if (out.length > 1800) return out;
      }
    }
  }
  return out;
}

function addGreen(g, batch) {
  const n = g.p.length / 2;
  const ring = [];
  for (let i = 0; i < n; i++) ring.push([g.p[i * 2], g.p[i * 2 + 1]]);
  const tris = THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), []);
  const y = GROUND + (g.k === 'pitch' ? 0.07 : 0.04);
  const col = rgb(g.k === 'pitch' ? '#6f9a4f' : '#5f8442');
  for (const [i, j, k] of tris) {
    const P = (q) => [ring[q][0], y, ring[q][1]];
    const U = (q) => [ring[q][0] / 6, ring[q][1] / 6];
    batch.tri(P(i), P(k), P(j), U(i), U(k), U(j), col);
  }
}

/** Roads as flat ribbons: pavement edges, tarmac, and dashed centre lines on the wider roads. */
function addRoad(rd, batch) {
  const n = rd.p.length / 2;
  if (n < 2) return;
  const pts = [];
  for (let i = 0; i < n; i++) pts.push([rd.p[i * 2], rd.p[i * 2 + 1]]);
  const strip = (half, y, col) => {
    for (let i = 0; i < n - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const nx = -(bz - az) / len * half, nz = (bx - ax) / len * half;
      // extend each piece slightly so joins don't show gaps
      const ex = (bx - ax) / len * Math.min(half, 2), ez = (bz - az) / len * Math.min(half, 2);
      const A = [ax - ex + nx, y, az - ez + nz], B = [ax - ex - nx, y, az - ez - nz];
      const C = [bx + ex - nx, y, bz + ez - nz], D = [bx + ex + nx, y, bz + ez + nz];
      const U = (q) => [q[0] / 4, q[2] / 4];
      batch.tri(A, B, C, U(A), U(B), U(C), col);
      batch.tri(A, C, D, U(A), U(C), U(D), col);
    }
  };
  if (rd.k === 'p') { strip(rd.w / 2, GROUND + 0.035, rgb('#b3ada0')); return; }
  if (rd.k === 'r') strip(rd.w / 2 + 1.8, GROUND + 0.025, rgb('#a29d92')); // pavements
  strip(rd.w / 2, GROUND + 0.04, rgb(rd.k === 's' ? '#55534f' : '#3c3c3f'));
  if (rd.w >= 9) {
    // dashed white centre line
    for (let i = 0; i < n - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const ux = (bx - ax) / len, uz = (bz - az) / len, px = -uz * 0.08, pz = ux * 0.08;
      for (let d = 1; d + 3 < len; d += 9) {
        const x0 = ax + ux * d, z0 = az + uz * d, x1 = x0 + ux * 3, z1 = z0 + uz * 3, y = GROUND + 0.05;
        const A = [x0 + px, y, z0 + pz], B = [x0 - px, y, z0 - pz], C = [x1 - px, y, z1 - pz], D = [x1 + px, y, z1 + pz];
        batch.tri(A, B, C, [0, 0], [0, 0], [0, 0], rgb('#e8e8e0'));
        batch.tri(A, C, D, [0, 0], [0, 0], [0, 0], rgb('#e8e8e0'));
      }
    }
  }
}

export function createCity(scene, { loadR = 520, lite = false } = {}) {
  const mats = {
    // footprints are wound consistently, so walls face outwards and only need one side drawn
    walls: surfaceMaterial(makeWindowTexture()),
    glass: surfaceMaterial(makeGlassFacadeTexture(), { roughness: 0.35, metalness: 0.2 }),
    roofs: surfaceMaterial(makeGrainTexture()),
    green: surfaceMaterial(makeGrainTexture()),
    bark: surfaceMaterial(makeWoodTexture()),
    leaves: surfaceMaterial(makeGrainTexture()),
  };
  // windows light up at dusk: an emissive map with only the glass bright
  mats.walls.emissiveMap = makeLitWindowTexture();
  mats.walls.emissive = new THREE.Color('#ffcf88');
  mats.walls.emissiveIntensity = 0;
  mats.glass.emissive = new THREE.Color('#ffe2b0');
  mats.glass.emissiveIntensity = 0;
  onNightLevel((L) => { mats.walls.emissiveIntensity = L * 0.95; mats.glass.emissiveIntensity = L * 0.12; });
  // shared tree geometry (crown and trunk), tinted per instance
  const crownGeo = new THREE.IcosahedronGeometry(1, 0); // 20 faces: plenty for a low-poly tree
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 1, 6).translate(0, 0.5, 0);
  for (const [g, a, b] of [[crownGeo, '#6f7f5a', '#ffffff'], [trunkGeo, '#5a4a3a', '#8a7a62']]) {
    const p = g.attributes.position;
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    const col = new Float32Array(p.count * 3);
    const ca = new THREE.Color(a), cb = new THREE.Color(b);
    for (let i = 0; i < p.count; i++) {
      const t = (p.getY(i) - min.y) / (max.y - min.y);
      _c.copy(ca).lerp(cb, t);
      col.set([_c.r, _c.g, _c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }

  let index = null;
  fetch(`${BASE}data/city/index.json`).then((r) => r.json()).then((j) => { index = j; }).catch(() => { index = { tile: 400, tiles: [] }; });
  const tiles = new Map(); // k -> { state: 'loading'|'ready', group, data }
  const buildQueue = [];

  function buildTile(k, data) {
    const rand = mulberry32(k * 7919 + 1);
    const batches = { walls: new Batch(), glass: new Batch(), roofs: new Batch() };
    for (const b of data.b) if (!lite || worthDrawing(b)) addBuilding(b, batches, rand);
    const green = new Batch();
    for (const g of data.g) addGreen(g, green);
    for (const rd of data.r || []) addRoad(rd, green);
    const group = new THREE.Group();
    for (const [key, batch] of Object.entries(batches)) { const m = batch.mesh(mats[key]); if (m) group.add(m); }
    const gm = green.mesh(mats.green);
    if (gm) { gm.castShadow = false; group.add(gm); }
    data.t = data.t.concat(parkTrees(data, rand, lite));
    if (data.t.length) {
      const crowns = new THREE.InstancedMesh(crownGeo, mats.leaves, data.t.length);
      const trunks = new THREE.InstancedMesh(trunkGeo, mats.bark, data.t.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
      const tint = new THREE.Color();
      data.t.forEach(([x, z, h], i) => {
        const H = h > 3 ? h : 11 + rand() * 9;      // London planes are big trees
        const crownR = H * (0.28 + rand() * 0.08);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI);
        p.set(x, GROUND, z); s.set(1 + H * 0.02, H * 0.55, 1 + H * 0.02);
        trunks.setMatrixAt(i, m4.compose(p, q, s));
        p.set(x, GROUND + H - crownR * 0.9, z); s.set(crownR, crownR * 0.85, crownR);
        crowns.setMatrixAt(i, m4.compose(p, q, s));
        tint.setHSL(0.24 + rand() * 0.06, 0.32 + rand() * 0.15, 0.3 + rand() * 0.08);
        crowns.setColorAt(i, tint);
      });
      for (const im of [crowns, trunks]) { im.castShadow = false; im.receiveShadow = false; im.computeBoundingSphere(); group.add(im); }
    }
    return group;
  }

  return {
    get ready() { return !!index; },
    /** Request tiles near the player, build at most one per call, drop distant ones. */
    update(playerS, budgetMs = 6) {
      if (!index) return;
      const T = index.tile;
      const lo = Math.floor((playerS - loadR) / T), hi = Math.floor((playerS + loadR) / T);
      for (let k = lo; k <= hi; k++) {
        if (tiles.has(k) || !index.tiles.includes(k)) continue;
        const entry = { state: 'loading' };
        tiles.set(k, entry);
        fetch(`${BASE}data/city/tile-${k}.json`).then((r) => r.json()).then((data) => {
          entry.data = data;
          entry.state = 'queued';
          buildQueue.push(k);
        }).catch(() => { entry.state = 'failed'; });
      }
      const t0 = performance.now();
      while (buildQueue.length && performance.now() - t0 < budgetMs) {
        // nearest first
        buildQueue.sort((a, b) => Math.abs(a * T - playerS) - Math.abs(b * T - playerS));
        const k = buildQueue.shift();
        const e = tiles.get(k);
        if (!e || e.state !== 'queued') continue;
        e.group = buildTile(k, e.data);
        e.data = null;
        e.state = 'ready';
        scene.add(e.group);
      }
      for (const [k, e] of tiles) {
        if (k * T + T < playerS - loadR - 300 || k * T > playerS + loadR + 300) {
          if (e.group) {
            scene.remove(e.group);
            e.group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); });
          }
          tiles.delete(k);
        }
      }
    },
    get pending() { return buildQueue.length + [...tiles.values()].filter((e) => e.state === 'loading').length; },
  };
}
