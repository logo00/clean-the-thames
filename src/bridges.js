// The Thames bridges from Putney to Tower Bridge, modelled in low-poly to resemble the real ones.
// Each bridge is built in a local frame: x runs across the river (south wall at -R, north wall at +L,
// matching river d), z runs downstream along the river, y is height (0 = starting water level).
// Shared parts (stone arches, iron arch ribs, girders, trusses, suspension towers and cables) are
// combined per bridge using the configs at the bottom. Pier positions come from OpenStreetMap.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeStoneBlockTexture, makeSoftTexture, makeGrainTexture, makeWoodTexture } from './textures.js';
import { frameAt, bankAt } from './river.js';
import { WALL_TOP } from './terrain.js';
import { glowPoints } from './lamps.js';

const BED = -6;           // piers start below the riverbed
const APPROACH = 22;      // deck carries on this far onto land past each wall

let MATS = null;
function mats() {
  if (!MATS) {
    const soft = makeSoftTexture();
    MATS = {
      stone: surfaceMaterial(makeStoneBlockTexture()),
      paint: surfaceMaterial(soft, { roughness: 0.55 }),
      metal: surfaceMaterial(soft, { roughness: 0.4, metalness: 0.45 }),
      concrete: surfaceMaterial(makeGrainTexture(), { roughness: 0.9 }),
      wood: surfaceMaterial(makeWoodTexture()),
      glass: surfaceMaterial(soft, { roughness: 0.2, metalness: 0.3 }),
      lamp: new THREE.MeshBasicMaterial({ color: '#fff3c8' }),
    };
  }
  return MATS;
}

// ------------------------------------------------------------------ geometry helpers
const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();

/** Collects parts per material and merges them into one mesh per material. */
class Kit {
  constructor() { this.parts = {}; this.solid = {}; this.glow = {}; }
  /** A light that glows at dusk (kind: lamp | bulb). */
  light(kind, x, y, z) { (this.glow[kind] ??= []).push([x, y, z]); }
  /** A string of bulbs every step metres along a polyline of [x, y, z] points. */
  bulbs(pts, step = 1.3) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      for (let d = 0; d < len; d += step) { const t = d / len; this.light('bulb', a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t); }
    }
  }
  add(mat, geo, color, { dark = 0.72, uv = 2.5, solid = false } = {}) {
    boxUV(geo, uv);
    verticalGradient(geo, shade(color, dark), color, 0.035);
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    g.clearGroups();
    (solid ? this.solid : this.parts)[mat] ??= [];
    (solid ? this.solid : this.parts)[mat].push(g);
    return g;
  }
  build() {
    const group = new THREE.Group();
    const solids = [];
    const M = mats();
    for (const [bucket, isSolid] of [[this.parts, false], [this.solid, true]]) {
      for (const [mat, list] of Object.entries(bucket)) {
        const g = mergeGeometries(list);
        g.computeVertexNormals();
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, M[mat]);
        m.castShadow = true;
        m.receiveShadow = true;
        group.add(m);
        if (isSolid) solids.push(m);
      }
    }
    for (const [kind, list] of Object.entries(this.glow)) if (list.length) group.add(glowPoints(list, kind));
    return { group, solids };
  }
}

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
/** Box spanning x0..x1, y0..y1, z0..z1. */
const span = (x0, x1, y0, y1, z0, z1) => box(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
const cyl = (r0, r1, h, x, y, z, seg = 8, rotY = 0) => new THREE.CylinderGeometry(r0, r1, h, seg).rotateY(rotY).translate(x, y + h / 2, z);

/** Points along an arch soffit from (x0, spring) through (mid, crown) to (x1, spring). */
function archPoints(x0, x1, springY, crownY, kind = 'segmental', n = 16) {
  const pts = [];
  const c = (x1 - x0) / 2, xm = (x0 + x1) / 2, h = Math.max(0.01, crownY - springY);
  if (kind === 'elliptical') {
    for (let i = 0; i <= n; i++) {
      const a = Math.PI - (i / n) * Math.PI;
      pts.push([xm + c * Math.cos(a), springY + h * Math.sin(a)]);
    }
  } else {
    const R = (c * c + h * h) / (2 * h);
    const cy = crownY - R;
    const a0 = Math.acos(-c / R), a1 = Math.acos(c / R);
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * (i / n);
      pts.push([xm + R * Math.cos(a), cy + R * Math.sin(a)]);
    }
  }
  return pts;
}
const archY = (pts, x) => {
  for (let i = 0; i < pts.length - 1; i++) {
    if (x >= pts[i][0] && x <= pts[i + 1][0]) {
      const t = (x - pts[i][0]) / (pts[i + 1][0] - pts[i][0] || 1);
      return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t;
    }
  }
  return pts[0][1];
};

/** Extrude a 2D outline (in x/y) through z from z0 to z1. */
function extrude(points, z0, z1) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false, steps: 1, curveSegments: 1 });
  g.translate(0, 0, z0);
  return g;
}

/** Solid masonry/concrete spandrel: everything between the arch soffit and topY. */
function spandrel(x0, x1, springY, crownY, topY, z0, z1, kind) {
  const soffit = archPoints(x0, x1, springY, crownY, kind);
  return extrude([...soffit, [x1, topY], [x0, topY]], z0, z1);
}

/** A thin arch rib band of the given depth (vertical thickness). */
function archRib(x0, x1, springY, crownY, depth, z0, z1, kind) {
  const inner = archPoints(x0, x1, springY, crownY, kind);
  const outer = inner.map(([x, y]) => [x, y + depth]).reverse();
  return extrude([...inner, ...outer], z0, z1);
}

/** River pier with pointed cutwaters upstream and downstream. tx = across, wz = along river. */
function pierGeo(x, tx, wz, y0, y1, z = 0) {
  const hw = wz / 2, ht = tx / 2, nose = Math.min(tx * 0.7, 3);
  const shape = new THREE.Shape([
    new THREE.Vector2(-ht, -hw), new THREE.Vector2(0, -hw - nose), new THREE.Vector2(ht, -hw),
    new THREE.Vector2(ht, hw), new THREE.Vector2(0, hw + nose), new THREE.Vector2(-ht, hw),
  ]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);   // extrude upwards; shape y becomes -z (symmetric)
  g.translate(x, y0, z);
  return g;
}

/** Tube along a list of [x, y, z] points. */
function tube(points, r, radial = 5) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(curve, Math.max(8, points.length * 2), r, radial, false);
}

/** Parabolic cable from (xa, ya) to (xb, yb) with lowest point `sag` below the chord's middle. */
function cablePoints(xa, ya, xb, yb, sag, z, n = 24) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([xa + (xb - xa) * t, ya + (yb - ya) * t - 4 * sag * t * (1 - t), z]);
  }
  return pts;
}
const cableY = (pts, x) => {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if ((x - a[0]) * (x - b[0]) <= 0) return a[1] + (b[1] - a[1]) * ((x - a[0]) / (b[0] - a[0] || 1));
  }
  return null;
};

// ------------------------------------------------------------------ shared assemblies
function deckAndParapets(kit, c, x0, x1) {
  const top = c.deckY, hw = c.width / 2;
  // road slab
  kit.add('concrete', span(x0, x1, top - c.deckThick, top - 0.05, -hw, hw), '#4a4846', { solid: true });
  kit.add('concrete', span(x0, x1, top - 0.05, top, -hw + 3, hw - 3), '#3b3a39', { dark: 0.95 }); // tarmac
  if (c.parapet === 'stone') {
    for (const z of [-hw + 0.3, hw - 0.3]) kit.add('stone', span(x0, x1, top, top + 1.15, z - 0.3, z + 0.3), c.stone, { dark: 0.85 });
  } else {
    const col = c.rail || c.accent || c.color;
    for (const z of [-hw + 0.15, hw - 0.15]) {
      kit.add('paint', span(x0, x1, top + 1.0, top + 1.12, z - 0.1, z + 0.1), col, { dark: 0.9 });
      kit.add('paint', span(x0, x1, top + 0.08, top + 0.18, z - 0.08, z + 0.08), col, { dark: 0.9 });
      for (let x = x0 + 0.5; x < x1; x += 1.6) kit.add('paint', box(0.07, 1.0, 0.07, x, top + 0.55, z), col, { dark: 0.85 });
    }
  }
  // fascia beam along both edges in the bridge colour
  if (c.fascia !== false) {
    for (const z of [-hw - 0.15, hw + 0.15]) kit.add(c.type === 'stoneArch' ? 'stone' : 'paint', span(x0, x1, top - c.deckThick - 0.2, top + 0.05, z - 0.18, z + 0.18), c.type === 'stoneArch' ? c.stone : (c.fasciaColor || c.color));
  }
  // lamps along the parapets
  if (c.lamps) {
    for (let x = x0 + 8; x < x1 - 4; x += c.lampEvery || 22) {
      for (const z of [-hw + 0.3, hw - 0.3]) {
        kit.add('metal', cyl(0.09, 0.13, 4.6, x, top + 1.1, z, 6), c.lampColor || '#2a2f2a');
        kit.add('metal', box(0.42, 0.5, 0.42, x, top + 5.9, z), c.lampColor || '#2a2f2a');
        kit.add('lamp', box(0.32, 0.36, 0.32, x, top + 5.85, z), '#fff3c8', { dark: 1 });
        kit.light('lamp', x, top + 5.85, z);
      }
    }
  }
}

/** Land-side abutments: masonry blocks from the walkway up to the deck, beyond each wall. */
function abutments(kit, c, xS, xN) {
  const hw = c.width / 2 + 0.6;
  for (const [a, b] of [[xS - APPROACH, xS], [xN, xN + APPROACH]]) {
    kit.add('stone', span(a, b, WALL_TOP - 0.5, c.deckY - c.deckThick, -hw, hw), c.abutment || c.stone || '#b9b3a2', { dark: 0.8, solid: true });
  }
}

function piersFor(kit, c, piers, topY) {
  for (const p of piers) {
    kit.add('stone', pierGeo(p.x, p.tx, p.wz, BED, topY), c.pierColor || c.stone || '#a9a393', { dark: 0.55, uv: 3, solid: true });
  }
}

// ------------------------------------------------------------------ bridge types
const TYPES = {
  /** Masonry arches with solid spandrels (Putney). */
  stoneArch(kit, c, edges, piers) {
    const hw = c.width / 2;
    const under = c.deckY - c.deckThick;
    piersFor(kit, c, piers, c.springY + 0.6);
    for (let i = 0; i < edges.length - 1; i++) {
      const x0 = edges[i] + (i > 0 ? piers[i - 1].tx / 2 : 0);
      const x1 = edges[i + 1] - (i < piers.length ? piers[i].tx / 2 : 0);
      kit.add('stone', spandrel(x0, x1, c.springY, under - c.crownGap, under, -hw, hw, c.arch), c.stone, { dark: 0.62, uv: 3 });
    }
    for (const p of piers) kit.add('stone', span(p.x - p.tx / 2, p.x + p.tx / 2, c.springY + 0.6, under, -hw, hw), c.stone, { dark: 0.7, uv: 3 });
  },

  /** Concrete or steel girders with haunches over the piers (Waterloo, London Bridge, Wandsworth). */
  girder(kit, c, edges, piers) {
    const hw = c.width / 2;
    const under = c.deckY - c.deckThick;
    const mat = c.material || 'concrete';
    piersFor(kit, c, piers, under - c.haunch + 0.2);
    const beams = c.beams || [[-hw, hw]];
    for (let i = 0; i < edges.length - 1; i++) {
      const x0 = edges[i], x1 = edges[i + 1];
      for (const [z0, z1] of beams) {
        kit.add(mat, spandrel(x0, x1, under - c.haunch, under - c.midDepth, under, z0, z1, 'elliptical'), c.color, { dark: 0.6, uv: 3 });
      }
    }
  },

  /** Iron or steel arch ribs with open spandrels (Westminster, Lambeth, Vauxhall, Southwark…). */
  ironArch(kit, c, edges, piers) {
    const hw = c.width / 2;
    const under = c.deckY - c.deckThick;
    piersFor(kit, c, piers, c.springY + 0.8);
    const ribs = c.ribs || 5;
    for (let i = 0; i < edges.length - 1; i++) {
      const x0 = edges[i] + (i > 0 ? piers[i - 1].tx / 2 - 0.3 : 0);
      const x1 = edges[i + 1] - (i < piers.length ? piers[i].tx / 2 - 0.3 : 0);
      const crown = under - c.crownGap;
      const soffit = archPoints(x0, x1, c.springY, crown, c.arch);
      for (let r = 0; r < ribs; r++) {
        const z = -hw + 0.8 + (r / (ribs - 1)) * (c.width - 1.6);
        const outer = r === 0 || r === ribs - 1;
        const d = outer ? 0.75 : 0.5;
        kit.add('paint', archRib(x0, x1, c.springY, crown, c.ribDepth || 1.1, z - d / 2, z + d / 2, c.arch), c.color, { dark: 0.6 });
        if (outer) {
          // accent moulding along the outer ribs
          if (c.accent) kit.add('paint', archRib(x0, x1, c.springY + (c.ribDepth || 1.1), crown + (c.ribDepth || 1.1), 0.18, z - d / 2 - 0.05, z + d / 2 + 0.05, c.arch), c.accent, { dark: 0.85 });
          // spandrel posts / ring decoration between rib and deck
          for (let x = x0 + 2; x < x1 - 1; x += c.postEvery || 2.4) {
            const y0 = archY(soffit, x) + (c.ribDepth || 1.1);
            if (under - y0 < 0.3) continue;
            kit.add('paint', span(x - 0.12, x + 0.12, y0, under, z - 0.18, z + 0.18), c.color, { dark: 0.75 });
          }
        }
      }
      // cross bracing under the deck so it doesn't look hollow from the foreshore
      kit.add('paint', span(x0, x1, under - 0.6, under, -hw + 0.8, hw - 0.8), shade(c.color, 0.8), { dark: 0.7 });
    }
    // masonry above each pier up to the deck
    if (c.pierToDeck !== false) {
      for (const p of piers) kit.add('stone', span(p.x - p.tx / 2 + 0.4, p.x + p.tx / 2 - 0.4, c.springY + 0.8, under, -hw - 0.6, hw + 0.6), c.pierColor || c.stone || '#a9a393', { dark: 0.75, uv: 3 });
    }
  },

  /** Lattice / Warren trusses (Fulham, Hungerford). `through` = girders stand beside the track. */
  truss(kit, c, edges, piers) {
    const hw = c.width / 2;
    const under = c.deckY - c.deckThick;
    const H = c.trussH || 4;
    const top = c.through ? c.deckY + H : under;
    const bot = c.through ? under : under - H;
    if (c.columnPiers) {
      for (const p of piers) {
        for (const z of [-hw + 1, hw - 1]) kit.add('metal', cyl(1.1, 1.3, bot - BED, p.x, BED, z, 10), c.pierColor || '#5a5f63', { dark: 0.55 });
        kit.add('metal', span(p.x - 1, p.x + 1, bot - 1, bot, -hw, hw), c.pierColor || '#5a5f63');
      }
      for (const p of piers.filter((q) => q.brick)) kit.add('stone', pierGeo(p.x, p.tx, p.wz, BED, bot), '#8a4a35', { dark: 0.6, uv: 3 });
    } else piersFor(kit, c, piers, bot);
    for (let i = 0; i < edges.length - 1; i++) {
      const x0 = edges[i], x1 = edges[i + 1];
      const panels = Math.max(2, Math.round((x1 - x0) / (c.panel || 4)));
      const pw = (x1 - x0) / panels;
      for (const z of [-hw, hw]) {
        kit.add('paint', span(x0, x1, top - 0.5, top, z - 0.3, z + 0.3), c.color);
        kit.add('paint', span(x0, x1, bot, bot + 0.5, z - 0.3, z + 0.3), c.color);
        for (let k = 0; k <= panels; k++) {
          const x = x0 + k * pw;
          kit.add('paint', span(x - 0.12, x + 0.12, bot + 0.5, top - 0.5, z - 0.15, z + 0.15), c.color, { dark: 0.8 });
          if (k < panels) {
            // diagonal
            const len = Math.hypot(pw, top - bot - 1);
            const g = box(len, 0.22, 0.25, 0, 0, 0);
            g.rotateZ((k % 2 ? 1 : -1) * Math.atan2(top - bot - 1, pw));
            g.translate(x + pw / 2, (top + bot) / 2, z);
            kit.add('paint', g, c.color, { dark: 0.8 });
          }
        }
      }
      if (c.through) {
        // overhead bracing every other panel
        for (let k = 0; k <= panels; k += 2) kit.add('paint', span(x0 + k * pw - 0.1, x0 + k * pw + 0.1, top - 0.4, top, -hw, hw), c.color, { dark: 0.85 });
      }
    }
  },

  /** Self-anchored suspension with portal towers (Chelsea). */
  suspension(kit, c, edges, piers, xS, xN) {
    const hw = c.width / 2;
    const under = c.deckY - c.deckThick;
    piersFor(kit, c, piers, under - 0.5);
    const tH = c.deckY + c.towerH;
    for (const p of piers) {
      for (const z of [-hw - 0.6, hw + 0.6]) kit.add('paint', span(p.x - 1, p.x + 1, under - 0.5, tH, z - 0.9, z + 0.9), c.tower, { dark: 0.75 });
      kit.add('paint', span(p.x - 0.9, p.x + 0.9, tH - 1.6, tH, -hw - 0.6, hw + 0.6), c.tower);
      kit.add('paint', span(p.x - 0.9, p.x + 0.9, tH - 5, tH - 4, -hw - 0.6, hw + 0.6), c.tower);
    }
    // stiffening girders along both edges
    for (const z of [-hw - 0.2, hw + 0.2]) kit.add('paint', span(xS - 4, xN + 4, under - 1.4, c.deckY + 0.3, z - 0.35, z + 0.35), c.girder || c.color);
    const pA = piers[0].x, pB = piers[piers.length - 1].x;
    for (const z of [-hw - 0.6, hw + 0.6]) {
      const segs = [
        cablePoints(xS - 2, c.deckY + 1, pA, tH - 0.6, (tH - c.deckY) * 0.12, z, 12),
        cablePoints(pA, tH - 0.6, pB, tH - 0.6, tH - 0.6 - (c.deckY + 1.2), z, 28),
        cablePoints(pB, tH - 0.6, xN + 2, c.deckY + 1, (tH - c.deckY) * 0.12, z, 12),
      ];
      for (const pts of segs) {
        kit.add('paint', tube(pts, 0.32), c.cable, { dark: 0.9 });
        kit.bulbs(pts, 2.2); // Chelsea's cables are lit too
        for (let x = Math.ceil(pts[0][0] / 4) * 4; x < pts[pts.length - 1][0]; x += 4) {
          const y = cableY(pts, x);
          if (y && y - c.deckY > 0.6) kit.add('paint', span(x - 0.05, x + 0.05, c.deckY + 0.2, y, z - 0.05, z + 0.05), c.cable, { dark: 0.9 });
        }
      }
    }
  },

  /** Albert Bridge: ornate cast-iron towers, a fan of straight stays plus suspension chains. */
  albert(kit, c, edges, piers, xS, xN) {
    const hw = c.width / 2;
    const under = c.deckY - c.deckThick;
    const towers = [piers[0], piers[piers.length - 1]];
    piersFor(kit, c, towers, under - 0.5);
    // the 1973 concrete prop pier in the middle
    const mid = (towers[0].x + towers[1].x) / 2;
    kit.add('concrete', pierGeo(mid, 3, c.width, BED, under - 0.6), '#bdb7aa', { dark: 0.6 });
    const tH = c.deckY + c.towerH;
    for (const p of towers) {
      for (const z of [-hw - 0.5, hw + 0.5]) {
        kit.add('paint', cyl(0.9, 1.1, tH - under, p.x, under, z, 8), c.tower, { dark: 0.75 });
        // bulbs running up each tower leg
        for (const dx of [-1.15, 1.15]) kit.bulbs([[p.x + dx, c.deckY + 0.5, z], [p.x + dx, tH + 2, z]], 0.9);
        kit.add('paint', cyl(1.3, 1.3, 0.8, p.x, tH - 1, z, 8), c.trim);
        kit.add('paint', cyl(0.2, 1.1, 2.2, p.x, tH - 0.2, z, 8), c.tower);
        kit.add('paint', box(0.4, 0.4, 0.4, p.x, tH + 2.2, z), c.trim);
      }
      kit.add('paint', span(p.x - 0.5, p.x + 0.5, tH - 3, tH - 2, -hw - 0.5, hw + 0.5), c.trim);
      kit.add('paint', span(p.x - 0.5, p.x + 0.5, c.deckY + 2.5, c.deckY + 3.2, -hw - 0.5, hw + 0.5), c.trim);
    }
    for (const z of [-hw - 0.2, hw + 0.2]) kit.add('paint', span(xS - 4, xN + 4, under - 1.2, c.deckY + 0.3, z - 0.3, z + 0.3), c.girder);
    const [a, b] = towers.map((t) => t.x);
    for (const z of [-hw - 0.5, hw + 0.5]) {
      // suspension chains
      const chains = [
        cablePoints(xS - 2, c.deckY + 1.5, a, tH - 1, (tH - c.deckY) * 0.15, z, 12),
        cablePoints(a, tH - 1, b, tH - 1, tH - 1 - (c.deckY + 1.5), z, 24),
        cablePoints(b, tH - 1, xN + 2, c.deckY + 1.5, (tH - c.deckY) * 0.15, z, 12),
      ];
      for (const pts of chains) {
        kit.add('paint', tube(pts, 0.22, 4), c.cable, { dark: 0.95 });
        // the string of lights the bridge is famous for
        for (let k = 1; k < pts.length - 1; k++) kit.add('lamp', box(0.22, 0.22, 0.22, ...pts[k]), '#fff3c8', { dark: 1 });
        kit.bulbs(pts, 1.1); // thousands of bulbs outline the chains at night
      }
      // straight stays fanning out from each tower top
      for (const tx of [a, b]) {
        for (let k = 1; k <= 6; k++) {
          for (const dir of [-1, 1]) {
            const ex = tx + dir * k * 7.5;
            if (ex < xS - 2 || ex > xN + 2) continue;
            kit.add('paint', tube([[tx, tH - 2, z], [ex, c.deckY + 0.4, z]], 0.07, 4), c.cable, { dark: 0.95 });
            kit.bulbs([[tx, tH - 2, z], [ex, c.deckY + 0.4, z]], 1.6);
          }
        }
      }
    }
  },

  /** Millennium Bridge: a thin blade with cables running low beside the deck on Y-shaped piers. */
  millennium(kit, c, edges, piers, xS, xN) {
    const hw = c.width / 2;
    const arm = hw + 2.2;
    for (const p of piers) {
      kit.add('concrete', pierGeo(p.x, 3, 7, BED, 1.5), '#9c9a94', { dark: 0.6 });
      kit.add('metal', cyl(0.8, 1.1, c.deckY - 3.5, p.x, 1.5, 0, 10), c.color, { dark: 0.6 });
      for (const z of [-arm, arm]) {
        const len = Math.hypot(arm, 2.6);
        const g = box(0.6, len, 0.6, 0, 0, 0);
        g.rotateX(Math.atan2(z, 2.6));
        g.translate(p.x, c.deckY - 3.5 + 1.3 + 0.2, z / 2);
        kit.add('metal', g, c.color, { dark: 0.7 });
      }
    }
    kit.add('metal', span(xS - 2, xN + 2, c.deckY - 0.6, c.deckY, -hw, hw), c.color, { dark: 0.7, solid: true });
    const xs = [xS - 2, ...piers.map((p) => p.x), xN + 2];
    for (const z of [-arm, arm]) {
      for (let i = 0; i < xs.length - 1; i++) {
        const pts = cablePoints(xs[i], c.deckY - 0.6, xs[i + 1], c.deckY - 0.6, (xs[i + 1] - xs[i]) * 0.016, z, 16);
        kit.add('metal', tube(pts, 0.28, 5), c.color, { dark: 0.85 });
      }
      // transverse arms tying the deck to the cables
      for (let x = xS + 4; x < xN - 2; x += 8) kit.add('metal', span(x - 0.15, x + 0.15, c.deckY - 1.1, c.deckY - 0.7, Math.min(0, z), Math.max(0, z)), c.color, { dark: 0.8 });
    }
    for (const z of [-hw + 0.1, hw - 0.1]) {
      kit.add('metal', span(xS - 2, xN + 2, c.deckY + 1.05, c.deckY + 1.15, z - 0.06, z + 0.06), c.color);
      for (let x = xS; x < xN; x += 2) kit.add('metal', box(0.06, 1.05, 0.06, x, c.deckY + 0.55, z), c.color);
    }
  },
};

// ------------------------------------------------------------------ extras
const EXTRAS = {
  /** Bronze figures on the piers (Vauxhall). */
  statues(kit, c, piers) {
    for (const p of piers) {
      for (const z of [-c.width / 2 - 2.6, c.width / 2 + 2.6]) {
        const y = c.springY + 0.8;
        kit.add('metal', box(1.6, 1.2, 1.6, p.x, y + 0.6, z), '#5a4a2f');
        kit.add('metal', cyl(0.55, 0.75, 3.2, p.x, y + 1.2, z, 7), '#4a5a3f');
        kit.add('metal', new THREE.IcosahedronGeometry(0.45, 0).translate(p.x, y + 4.8, z), '#4a5a3f');
      }
    }
  },
  /** Obelisks topped with pineapples at each corner (Lambeth). */
  obelisks(kit, c, piers, xS, xN) {
    for (const x of [xS - 3, xN + 3]) {
      for (const z of [-c.width / 2 - 0.8, c.width / 2 + 0.8]) {
        kit.add('stone', cyl(0.9, 1.3, 6, x, c.deckY, z, 4, Math.PI / 4), c.stone);
        kit.add('stone', new THREE.IcosahedronGeometry(0.75, 0).scale(1, 1.5, 1).translate(x, c.deckY + 6.9, z), '#d8cfb4');
      }
    }
  },
  /** Polished granite columns on the pier fronts (Blackfriars). */
  pierColumns(kit, c, piers) {
    for (const p of piers) {
      for (const z of [-c.width / 2 - 1.5, c.width / 2 + 1.5]) {
        kit.add('stone', cyl(0.9, 0.9, c.deckY - c.springY - 1, p.x, c.springY + 0.8, z, 10), '#8a3a32', { dark: 0.7 });
        kit.add('stone', box(2.6, 1.6, 2.6, p.x, c.deckY - 0.2, z), '#c9bfa8');
      }
    }
  },
  /** Solar roof over the platforms and the red columns of the old bridge beside it (Blackfriars Railway). */
  solarRoof(kit, c, piers, xS, xN) {
    const hw = c.width / 2;
    for (let x = xS + 4; x < xN - 4; x += 10) for (const z of [-hw + 1.5, hw - 1.5]) kit.add('metal', cyl(0.18, 0.18, 6, x, c.deckY, z, 6), '#d8d8d4');
    const a = span(xS + 2, xN - 2, 0, 0.35, -hw + 0.5, 0);
    a.rotateX(-0.12); a.translate(0, c.deckY + 6.4, 0);
    const b = span(xS + 2, xN - 2, 0, 0.35, 0, hw - 0.5);
    b.rotateX(0.12); b.translate(0, c.deckY + 6.4, 0);
    kit.add('glass', a, '#2a3448', { dark: 0.9 });
    kit.add('glass', b, '#2a3448', { dark: 0.9 });
    // old 1864 bridge piers: pairs of red columns standing in the river upstream
    const zOld = -hw - 16;
    for (const p of piers) {
      for (const dz of [-2.2, 2.2]) {
        kit.add('paint', cyl(1.2, 1.2, 12, p.x, -6, zOld + dz, 10), '#a3302a', { dark: 0.6 });
        kit.add('paint', box(2.8, 1.2, 2.8, p.x, 6.6, zOld + dz), '#c9b48a');
      }
    }
    for (const x of [xS + 6, xN - 6]) kit.add('paint', box(3, 2, 6, x, 6.5, zOld), '#a3302a');
  },
  /** The two towers of Cannon Street station at the north end. */
  stationTowers(kit, c, piers, xS, xN) {
    for (const z of [-c.width / 2 - 1, c.width / 2 + 1]) {
      const x = xN + 6;
      kit.add('stone', box(8, 38, 8, x, WALL_TOP + 19 - 0.5, z), '#8f6a52', { dark: 0.7, uv: 3 });
      kit.add('stone', box(9, 1.5, 9, x, WALL_TOP + 36, z), '#c8b9a0');
      kit.add('metal', cyl(0.1, 4.6, 7, x, WALL_TOP + 37.5, z, 4, Math.PI / 4), '#5f6f6a');
      kit.add('metal', box(0.3, 3, 0.3, x, WALL_TOP + 46, z), '#3a3a3a');
    }
  },
  /** Golden Jubilee footbridges either side of Hungerford: decks hung from leaning white pylons. */
  jubilee(kit, c, piers, xS, xN) {
    const hw = c.width / 2;
    for (const side of [-1, 1]) {
      const zc = side * (hw + 6.5);
      const dw = 4.7;
      kit.add('concrete', span(xS - 6, xN + 6, c.deckY - 0.7, c.deckY, zc - dw / 2, zc + dw / 2), '#cfccc4', { solid: true });
      for (const z of [zc - dw / 2 + 0.1, zc + dw / 2 - 0.1]) {
        kit.add('metal', span(xS - 6, xN + 6, c.deckY + 1.1, c.deckY + 1.2, z - 0.06, z + 0.06), '#e8e8e4');
        for (let x = xS - 6; x < xN + 6; x += 2) kit.add('metal', box(0.05, 1.1, 0.05, x, c.deckY + 0.55, z), '#e8e8e4');
      }
      // pylons lean outwards, away from the railway
      const n = 7;
      for (let k = 0; k < n; k++) {
        const x = xS + 10 + (k / (n - 1)) * (xN - xS - 20);
        const h = 24;
        const lean = 0.3 * side;
        const g = cyl(0.25, 0.55, h, 0, 0, 0, 6);
        g.rotateX(lean);
        g.translate(x, c.deckY - 1, zc + side * (dw / 2 + 0.6));
        kit.add('metal', g, '#f2f2ee', { dark: 0.85 });
        const topY = c.deckY - 1 + h * Math.cos(lean), topZ = zc + side * (dw / 2 + 0.6) + h * Math.sin(lean);
        for (const dx of [-14, -7, 7, 14]) {
          kit.add('metal', tube([[x, topY, topZ], [x + dx, c.deckY, zc + side * dw / 2]], 0.05, 3), '#e8e8e4', { dark: 0.95 });
        }
      }
    }
  },
};

// ------------------------------------------------------------------ Tower Bridge
function towerBridge(kit, c, piers, xS, xN) {
  const STONE = '#d3ccb9', SLATE = '#48535f', BLUE = '#7fa8d4', WHITE = '#efefe9', DARK = '#3d3a36';
  const deck = c.deckY;
  const hzT = 14;          // half depth of the towers (along the river)
  const hxT = 9;           // half width of the towers (across)
  const walkY = 44;
  const towers = piers.map((p) => p.x);
  for (const x of towers) {
    kit.add('stone', pierGeo(x, 24, 36, BED, 4), '#a9a393', { dark: 0.5, uv: 3, solid: true });
    // legs either side of the roadway arch, then the full tower above
    for (const s of [-1, 1]) kit.add('stone', span(x - hxT, x + hxT, 4, deck + 8, s * 7.5, s * hzT), STONE, { dark: 0.7, uv: 3, solid: true });
    kit.add('stone', span(x - hxT, x + hxT, deck + 8, 48, -hzT, hzT), STONE, { dark: 0.85, uv: 3, solid: true });
    // pointed arch over the roadway: two sloping blocks
    for (const s of [-1, 1]) {
      const g = box(2 * hxT, 3, 4, 0, 0, 0);
      g.rotateX(s * 0.5);
      g.translate(x, deck + 7.2, s * 5.6);
      kit.add('stone', g, STONE, { dark: 0.8 });
    }
    // corner turrets with slate spires
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const tx = x + sx * hxT, tz = sz * hzT;
        kit.add('stone', cyl(2.4, 2.4, 51 - 4, tx, 4, tz, 8), STONE, { dark: 0.8, uv: 3 });
        kit.add('stone', cyl(2.8, 2.8, 1, tx, 50, tz, 8), '#bfb8a5');
        kit.add('metal', cyl(0, 2.6, 8, tx, 51, tz, 8), SLATE, { dark: 0.8 });
        kit.add('metal', cyl(0, 0.25, 2.5, tx, 59, tz, 4), '#c9a640');
      }
    }
    // main pyramid roof and lantern
    kit.add('metal', new THREE.ConeGeometry(hxT * 1.2, 9, 4, 1).rotateY(Math.PI / 4).scale(1, 1, hzT / hxT).translate(x, 48 + 4.5, 0), SLATE, { dark: 0.8 });
    kit.add('metal', cyl(0, 0.4, 4, x, 57, 0, 4), '#c9a640');
    // window slits on the long faces
    for (const sz of [-1, 1]) {
      for (let row = 0; row < 5; row++) {
        for (let col = -1; col <= 1; col++) {
          const y = deck + 12 + row * 6;
          kit.add('stone', box(1.2, 3, 0.3, x + col * 4.5, y, sz * (hzT + 0.1)), DARK, { dark: 0.9 });
        }
      }
    }
    for (const sx of [-1, 1]) {
      for (let row = 0; row < 5; row++) {
        for (let col = -1; col <= 1; col++) {
          kit.add('stone', box(0.3, 3, 1.2, x + sx * (hxT + 0.1), deck + 12 + row * 6, col * 6), DARK, { dark: 0.9 });
        }
      }
    }
  }
  const [tA, tB] = towers;
  // bascules: the opening roadway between the towers
  kit.add('paint', span(tA + hxT, tB - hxT, deck - 2.2, deck, -7, 7), '#5f6e7a', { dark: 0.6, solid: true });
  kit.add('concrete', span(tA + hxT, tB - hxT, deck, deck + 0.05, -4.5, 4.5), '#3b3a39', { dark: 0.95 });
  for (const z of [-6.8, 6.8]) {
    kit.add('paint', span(tA + hxT, tB - hxT, deck + 1, deck + 1.15, z - 0.1, z + 0.1), BLUE);
    for (let x = tA + hxT; x < tB - hxT; x += 1.5) kit.add('paint', box(0.08, 1, 0.08, x, deck + 0.5, z), BLUE);
  }
  // high-level walkways: lattice girders, blue and white
  for (const z of [-hzT + 2.2, hzT - 2.2]) {
    const x0 = tA + hxT, x1 = tB - hxT;
    kit.add('paint', span(x0, x1, walkY - 0.6, walkY, z - 2, z + 2), BLUE, { dark: 0.85 });
    kit.add('paint', span(x0, x1, walkY + 4, walkY + 4.6, z - 2, z + 2), BLUE, { dark: 0.85 });
    for (const zz of [z - 2, z + 2]) {
      const panels = Math.round((x1 - x0) / 3);
      const pw = (x1 - x0) / panels;
      for (let k = 0; k < panels; k++) {
        const g = box(Math.hypot(pw, 4), 0.25, 0.25, 0, 0, 0);
        g.rotateZ((k % 2 ? 1 : -1) * Math.atan2(4, pw));
        g.translate(x0 + (k + 0.5) * pw, walkY + 2, zz);
        kit.add('paint', g, WHITE, { dark: 0.9 });
        kit.add('paint', box(0.2, 4, 0.2, x0 + k * pw, walkY + 2, zz), BLUE);
      }
    }
  }
  // shore towers and the suspended side spans with their blue chains
  const shores = [xS - 4, xN + 4];
  for (const x of shores) {
    for (const s of [-1, 1]) kit.add('stone', span(x - 5, x + 5, WALL_TOP - 0.5, deck + 6, s * 6.5, s * 11), STONE, { dark: 0.75, uv: 3, solid: true });
    kit.add('stone', span(x - 5, x + 5, deck + 6, 31, -11, 11), STONE, { dark: 0.85, uv: 3 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      kit.add('stone', cyl(1.6, 1.6, 33 - WALL_TOP, x + sx * 5, WALL_TOP, sz * 11, 8), STONE, { dark: 0.8 });
      kit.add('metal', cyl(0, 1.8, 5, x + sx * 5, 33, sz * 11, 8), SLATE);
    }
    kit.add('metal', new THREE.ConeGeometry(6, 5, 4).rotateY(Math.PI / 4).scale(1, 1, 2).translate(x, 33.5, 0), SLATE, { dark: 0.8 });
  }
  const sides = [[shores[0], tA - hxT], [tB + hxT, shores[1]]];
  for (const [x0, x1] of sides) {
    kit.add('paint', span(x0, x1, deck - 1.8, deck, -7, 7), '#5f6e7a', { dark: 0.6, solid: true });
    kit.add('concrete', span(x0, x1, deck, deck + 0.05, -4.5, 4.5), '#3b3a39', { dark: 0.95 });
    for (const z of [-7.6, 7.6]) {
      const fromTower = x1 === tA - hxT;
      const pts = fromTower
        ? cablePoints(x0, 30, x1, walkY - 4, -1, z, 20)
        : cablePoints(x0, walkY - 4, x1, 30, -1, z, 20);
      // the chains dip towards the deck in the middle of the side span
      for (let i = 0; i < pts.length; i++) { const t = i / (pts.length - 1); pts[i][1] -= 4 * 14 * t * (1 - t); }
      kit.add('paint', tube(pts, 0.7, 4), BLUE, { dark: 0.8 });
      for (let i = 1; i < pts.length - 1; i++) {
        const [px, py] = pts[i];
        if (py - deck > 1) kit.add('paint', span(px - 0.12, px + 0.12, deck, py, z - 0.12, z + 0.12), BLUE, { dark: 0.85 });
      }
      kit.add('paint', span(x0, x1, deck + 1, deck + 1.15, z - 0.1, z + 0.1), WHITE);
    }
  }
}

// ------------------------------------------------------------------ the 20 bridges
// deckY = road level (m above the starting water level); width = deck width along the river.
const CONFIGS = {
  'Putney Bridge': { type: 'stoneArch', spans: 5, deckY: 12, width: 14, deckThick: 1.4, springY: 3.2, crownGap: 0.9, arch: 'segmental',
    stone: '#b4ae9f', parapet: 'stone', lamps: true, lampEvery: 24 },
  'Fulham Railway Bridge': { type: 'truss', spans: 5, deckY: 11, width: 9, deckThick: 1, trussH: 4.5, through: false, color: '#3f6052',
    columnPiers: true, pierColor: '#3f6052', parapet: 'rail', rail: '#3f6052', footbridge: true },
  'Wandsworth Bridge': { type: 'girder', spans: 3, deckY: 12, width: 18, deckThick: 1.2, haunch: 5, midDepth: 1.8, material: 'paint',
    color: '#4f7499', pierColor: '#8f8b80', parapet: 'rail', rail: '#4f7499', lamps: true, lampColor: '#3a4f66' },
  'Battersea Railway Bridge': { type: 'ironArch', spans: 5, deckY: 11, width: 9, deckThick: 1, springY: 3.5, crownGap: 0.6, ribs: 4, arch: 'segmental',
    color: '#5c5650', stone: '#9b9586', parapet: 'rail', rail: '#5c5650' },
  'Battersea Bridge': { type: 'ironArch', spans: 5, deckY: 11.5, width: 12, deckThick: 1, springY: 4, crownGap: 0.5, ribs: 6, arch: 'segmental',
    color: '#3f5f45', accent: '#c9a640', stone: '#a7a192', parapet: 'rail', rail: '#3f5f45', lamps: true, lampColor: '#3f5f45' },
  'Albert Bridge': { type: 'albert', spans: 3, deckY: 10.5, width: 12, deckThick: 0.9, towerH: 18,
    tower: '#f2efe8', trim: '#ffffff', girder: '#e6e2da', cable: '#f6f3ec', stone: '#bdb7aa', parapet: 'rail', rail: '#f2efe8' },
  'Chelsea Bridge': { type: 'suspension', spans: 3, deckY: 12, width: 20, deckThick: 1.2, towerH: 18,
    tower: '#e6e3da', cable: '#b8392e', girder: '#e6e3da', color: '#e6e3da', stone: '#a9a393', parapet: 'rail', rail: '#b8392e', lamps: true, lampColor: '#b8392e' },
  'Grosvenor Bridge': { type: 'ironArch', spans: 4, deckY: 11.5, width: 48, deckThick: 1.2, springY: 4, crownGap: 0.5, ribs: 12, arch: 'segmental',
    color: '#d3d1c7', stone: '#a9a393', parapet: 'rail', rail: '#9a9a92' },
  'Vauxhall Bridge': { type: 'ironArch', spans: 5, deckY: 12, width: 24, deckThick: 1.2, springY: 5.2, crownGap: 0.5, ribs: 7, arch: 'segmental',
    color: '#a5392b', accent: '#e8c84a', stone: '#b0aa9a', parapet: 'rail', rail: '#e8c84a', lamps: true, lampColor: '#2a2a2a', extras: ['statues'] },
  'Lambeth Bridge': { type: 'ironArch', spans: 5, deckY: 12, width: 18, deckThick: 1.2, springY: 3.5, crownGap: 0.5, ribs: 6, arch: 'segmental',
    color: '#b4372d', accent: '#d8c9a0', stone: '#b5ae9d', parapet: 'rail', rail: '#b4372d', lamps: true, lampColor: '#2a2a2a', extras: ['obelisks'] },
  'Westminster Bridge': { type: 'ironArch', spans: 7, deckY: 11.5, width: 26, deckThick: 1.1, springY: 3.8, crownGap: 0.4, ribs: 8, arch: 'segmental',
    color: '#3d6a4e', accent: '#c9a640', stone: '#b1ab9b', parapet: 'rail', rail: '#3d6a4e', lamps: true, lampEvery: 18, lampColor: '#2f4a38', postEvery: 1.6 },
  'Hungerford Bridge': { type: 'truss', spans: 9, deckY: 12, width: 14, deckThick: 1, trussH: 4.5, through: true, color: '#5c6166',
    columnPiers: true, pierColor: '#5c6166', parapet: 'rail', rail: '#5c6166', extras: ['jubilee'], brickPiers: true },
  'Waterloo Bridge': { type: 'girder', spans: 5, deckY: 12, width: 25, deckThick: 1.2, haunch: 4.2, midDepth: 1.6, material: 'concrete',
    color: '#ddd6c3', stone: '#cfc8b5', parapet: 'stone', lamps: true, beams: [[-12.5, -5], [-4, 4], [5, 12.5]] },
  'Blackfriars Bridge': { type: 'ironArch', spans: 5, deckY: 12, width: 32, deckThick: 1.2, springY: 4, crownGap: 0.5, ribs: 9, arch: 'elliptical',
    color: '#a3302a', accent: '#e0d2ae', stone: '#b5ae9d', parapet: 'rail', rail: '#a3302a', lamps: true, lampColor: '#2a2a2a', extras: ['pierColumns'] },
  'Blackfriars Railway Bridge': { type: 'ironArch', spans: 5, deckY: 12, width: 26, deckThick: 1.2, springY: 4, crownGap: 0.5, ribs: 6, arch: 'segmental',
    color: '#5a6872', stone: '#a9a393', parapet: 'rail', rail: '#5a6872', extras: ['solarRoof'] },
  'Millennium Bridge': { type: 'millennium', spans: 3, deckY: 10, width: 4, color: '#c9ccce' },
  'Southwark Bridge': { type: 'ironArch', spans: 5, deckY: 12, width: 17, deckThick: 1.1, springY: 4, crownGap: 0.5, ribs: 6, arch: 'segmental',
    color: '#4d6e46', accent: '#d8b43c', stone: '#b5ae9d', parapet: 'rail', rail: '#4d6e46', lamps: true, lampColor: '#2f4a2a' },
  'Cannon Street Railway Bridge': { type: 'girder', spans: 5, deckY: 11.5, width: 30, deckThick: 1.2, haunch: 3, midDepth: 2.4, material: 'paint',
    color: '#7a7f80', pierColor: '#8b877b', parapet: 'rail', rail: '#5a5f60', extras: ['stationTowers'], beams: [[-15, -7], [-6, 6], [7, 15]] },
  'London Bridge': { type: 'girder', spans: 3, deckY: 12, width: 32, deckThick: 1.2, haunch: 5.5, midDepth: 1.8, material: 'concrete',
    color: '#bdb9ae', pierColor: '#a9a598', parapet: 'stone', stone: '#c9c5ba', lamps: true, lampColor: '#2a2a2a',
    pierXs: [-52, 52] }, // a 104 m main span between two 79 m side spans
  'Tower Bridge': { type: 'tower', spans: 3, deckY: 13, width: 14, deckThick: 2 },
};

/** Where the piers go: OpenStreetMap positions when they match the span count, else evenly spaced. */
function piersFor_(b, c, xS, xN) {
  const n = c.spans - 1;
  if (b.piers.length === n) {
    return b.piers.map((p) => ({ x: p.d, tx: Math.max(2.5, p.ld), wz: Math.max(c.width + 2, p.ls - (p.ld * 1.2)) }));
  }
  const out = [];
  if (c.pierXs) return c.pierXs.map((x) => ({ x, tx: c.pierT || 6, wz: c.width + 3 }));
  for (let i = 1; i <= n; i++) out.push({ x: xS + ((xN - xS) * i) / c.spans, tx: c.pierT || 4, wz: c.width + 3 });
  if (c.brickPiers && b.piers.length) {
    // Hungerford: Brunel's brick towers survive as two of the piers
    out[1].brick = true; out[1].tx = 9; out[1].wz = 20;
    out[n - 2].brick = true; out[n - 2].tx = 9; out[n - 2].wz = 20;
  }
  return out;
}

/**
 * Build one bridge (from river.json) and place it in the world.
 * Returns { group, solids, colliders } where colliders are pier footprints on the foreshore.
 */
export function buildBridge(b) {
  const c = { deckThick: 1.2, parapet: 'rail', ...(CONFIGS[b.name] || CONFIGS['London Bridge']) };
  const L = bankAt(b.s, 1), R = bankAt(b.s, -1);
  const xS = -R, xN = L;
  const piers = piersFor_(b, c, xS, xN);
  const edges = [xS, ...piers.map((p) => p.x), xN];
  const kit = new Kit();

  if (c.type === 'tower') {
    towerBridge(kit, c, piers, xS, xN);
  } else {
    TYPES[c.type](kit, c, edges, piers, xS, xN);
    if (c.type !== 'millennium') {
      deckAndParapets(kit, c, xS - APPROACH, xN + APPROACH);
      abutments(kit, c, xS, xN);
    } else {
      for (const [a, z] of [[xS - APPROACH, xS], [xN, xN + APPROACH]]) kit.add('concrete', span(a, z, WALL_TOP - 0.5, c.deckY - 0.6, -3, 3), '#b9b3a2', { solid: true });
    }
    if (c.footbridge) {
      // Fulham: the footway hung off the downstream side
      const z = c.width / 2 + 1.6;
      kit.add('concrete', span(xS - 6, xN + 6, c.deckY - 0.4, c.deckY, z - 1.4, z + 1.4), '#8c8a84');
      kit.add('paint', span(xS - 6, xN + 6, c.deckY + 1.1, c.deckY + 1.2, z + 1.35, z + 1.45), c.color);
    }
    for (const e of c.extras || []) EXTRAS[e](kit, c, piers, xS, xN);
  }

  const { group, solids } = kit.build();
  // place: local x along the bridge (towards the north bank), local z downstream
  const f = frameAt(b.s);
  const ang = b.angle || 0;
  const ax = f.nx * Math.cos(ang) + f.tx * Math.sin(ang);
  const az = f.nz * Math.cos(ang) + f.tz * Math.sin(ang);
  group.position.set(f.x, 0, f.z);
  group.rotation.y = Math.atan2(-az, ax);
  group.updateMatrixWorld(true);

  // pier footprints that stand on the foreshore block walking
  const colliders = [];
  for (const p of piers) {
    const side = p.x >= 0 ? 1 : -1;
    const w = (side > 0 ? L : R) - Math.abs(p.x);
    if (w > 60) continue;
    const r = p.tx / 2 + 0.3;
    for (let dz = -p.wz / 2; dz <= p.wz / 2; dz += r) colliders.push({ s: b.s + dz + p.x * Math.sin(ang), w, side, r });
  }
  if (c.type === 'tower') {
    // Tower Bridge shore towers stand on land; nothing to add
  }
  return { group, solids, colliders, name: b.name };
}

export const BRIDGE_NAMES = Object.keys(CONFIGS);

/** The navigable spans of a bridge as { d, half } (centre across the river and half-width), for boats. */
export function spansOf(b) {
  const c = { ...(CONFIGS[b.name] || CONFIGS['London Bridge']) };
  const xS = -bankAt(b.s, -1), xN = bankAt(b.s, 1);
  const piers = piersFor_(b, c, xS, xN).sort((p, q) => p.x - q.x);
  const out = [];
  for (let i = 0; i <= piers.length; i++) {
    const a = i ? piers[i - 1].x + piers[i - 1].tx / 2 : xS;
    const z = i < piers.length ? piers[i].x - piers[i].tx / 2 : xN;
    out.push({ d: (a + z) / 2, half: (z - a) / 2 });
  }
  return out;
}
