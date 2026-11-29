// Things moored in the river: tiers of rusty lighter barges tied up mid-stream, and the houseboat
// community at Chelsea Reach, where houseboats sit on the mud at low tide and float as it comes in.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeSoftTexture, makeWindowTexture, makeWoodTexture } from './textures.js';
import { RIVER, toWorld, toRiver, bankAt, headingAt } from './river.js';
import { groundHeight, WALL_TOP } from './terrain.js';
import { mulberry32 } from './noise.js';
import { glowPoints } from './lamps.js';
import { hmsBelfast } from './landmarks2.js';
import { wasteBarge, buildWasteJetty, tattershallCastle, WASTE_SITES } from './riverside2.js';

const bridgeS = (name) => RIVER.bridges.find((b) => b.name === name)?.s ?? 0;
const jumpS = (name) => RIVER.jumps.find((j) => j.name === name)?.s ?? 0;

// where things are moored (s along the river, side, distance out from the wall)
const SITES = [
  // Cheyne Walk houseboats, Chelsea Reach: upstream of Battersea Bridge on the north bank
  { kind: 'houseboats', side: 1, s0: bridgeS('Battersea Bridge') - 560, s1: bridgeS('Battersea Bridge') - 40 },
  // Battersea Reach / Plantation Wharf, downstream of Wandsworth Bridge on the south bank
  { kind: 'houseboats', side: -1, s0: bridgeS('Wandsworth Bridge') + 90, s1: bridgeS('Wandsworth Bridge') + 330 },
  // Chelsea Harbour and Lots Road, just upstream of the railway bridge on the north bank
  { kind: 'houseboats', side: 1, s0: bridgeS('Battersea Railway Bridge') - 330, s1: bridgeS('Battersea Railway Bridge') - 60, rows: 1 },
  // Tideway Village at Nine Elms, downstream of Grosvenor Bridge on the south bank
  { kind: 'houseboats', side: -1, s0: bridgeS('Grosvenor Bridge') + 260, s1: bridgeS('Grosvenor Bridge') + 470 },
  // tiers of lighters on their moorings
  { kind: 'barges', side: -1, s: bridgeS('Wandsworth Bridge') + 260, w: 52, n: 4 },
  { kind: 'barges', side: -1, s: bridgeS('Battersea Railway Bridge') - 180, w: 48, n: 5 },
  { kind: 'barges', side: 1, s: bridgeS('Chelsea Bridge') - 220, w: 55, n: 3 },
  { kind: 'barges', side: -1, s: bridgeS('Vauxhall Bridge') - 260, w: 50, n: 4 },
  { kind: 'barges', side: -1, s: bridgeS('Lambeth Bridge') - 300, w: 46, n: 3 },
];

// River-bus (Thames Clipper) piers at their real positions; which bank comes from where they fall.
const PIERS = [
  ['Putney Pier', 51.4669, -0.2139], ['Wandsworth Riverside Quarter Pier', 51.4598, -0.1986],
  ['Plantation Wharf Pier', 51.4656, -0.1829], ['Chelsea Harbour Pier', 51.4738, -0.1806],
  ['Cadogan Pier', 51.4836, -0.1662], ['Battersea Power Station Pier', 51.4834, -0.1459],
  ['St George Wharf Pier', 51.4866, -0.1272], ['Millbank Pier', 51.4917, -0.1247],
  ['Westminster Pier', 51.5016, -0.1236], ['London Eye Pier', 51.5029, -0.1204],
  ['Embankment Pier', 51.5074, -0.1218], ['Festival Pier', 51.5065, -0.1169],
  ['Blackfriars Pier', 51.5108, -0.1043], ['Bankside Pier', 51.5078, -0.0985],
  ['London Bridge City Pier', 51.5055, -0.0836], ['Tower Pier', 51.5068, -0.0806, 1],
];
{
  const KX = 111320 * Math.cos((51.49 * Math.PI) / 180), KZ = 110574;
  for (const [name, lat, lon, side] of PIERS) {
    const r = toRiver((lon + 0.15) * KX, -(lat - 51.49) * KZ, {});
    if (r.s < 30 || r.s > RIVER.length - 30) continue;
    // keep clear of bridge piers
    const br = RIVER.bridges.find((b) => Math.abs(b.s - r.s) < 40);
    if (br) r.s = br.s + (br.s > r.s ? -40 : 40);
    SITES.push({ kind: 'pier', name, s: r.s, side: side ?? (r.d >= 0 ? 1 : -1) });
  }
}
// HMS Belfast, between London Bridge and Tower Bridge: parallel to the south bank, bow upstream (west)
{
  const KX = 111320 * Math.cos((51.49 * Math.PI) / 180), KZ = 110574;
  const r = toRiver((-0.0813 + 0.15) * KX, -(51.5066 - 51.49) * KZ, {});
  if (r.s > 30 && r.s < RIVER.length - 30) SITES.push({ kind: 'ship', name: 'HMS Belfast', s: r.s, side: -1, w: 52, range: 900 });
}
// waste transfer stations: a jetty with a crane and conveyor, and tiers of lighters loaded with yellow skips
for (const w of WASTE_SITES) SITES.push({ kind: 'wastebarges', name: w.name, s: w.s, side: w.side, w: w.w, range: 800 });
// the Tattershall Castle, a paddle steamer turned floating pub, on Victoria Embankment (north bank)
{
  const KX = 111320 * Math.cos((51.49 * Math.PI) / 180), KZ = 110574;
  const r = toRiver((-0.1225 + 0.15) * KX, -(51.5052 - 51.49) * KZ, {});
  if (r.s > 30 && r.s < RIVER.length - 30) SITES.push({ kind: 'steamer', name: 'Tattershall Castle', s: r.s, side: 1, w: 13.5, range: 900 });
}
export const PIER_SITES =SITES.filter((x) => x.kind === 'pier');
/** True where a river-bus pier and its gangway take up the foot of the wall. */
export function pierAt(s, side) {
  return PIER_SITES.some((x) => x.side === side && Math.abs(x.s - s) < 30);
}

/** A sign board with the pier's name on it. */
function signTexture(name) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#14254a'; x.fillRect(0, 0, 512, 64);
  x.fillStyle = '#e8402a'; x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#fff'; x.font = 'bold 34px sans-serif'; x.textBaseline = 'middle';
  x.fillText('RB', 10, 33);
  x.font = 'bold 26px sans-serif'; x.fillText(name.toUpperCase(), 78, 33, 424);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A floating pier: steel pontoon with a waiting shelter and rails, built along local x. */
function pier(name) {
  const L = 44, B = 9;
  const p = [
    box(L, 1.4, B, 0, 0, 0, '#22262a', '#3a4046'),
    box(L, 0.15, B, 0, 0.78, 0, '#5a5e60', '#7a7e80', 1.5),
  ];
  for (const x of [-9, -3, 3, 9]) for (const z of [-2.4, 2.4]) p.push(box(0.2, 2.6, 0.2, x, 2.1, z, '#14254a', '#1f3a6a'));
  p.push(box(20, 0.3, 5.6, 0, 3.5, 0, '#c9ccce', '#f0f2f2'));
  for (const z of [-B / 2 + 0.1, B / 2 - 0.1]) {
    p.push(box(L, 0.08, 0.08, 0, 1.9, z, '#b0b4b6', '#e0e4e6'));
    for (let x = -L / 2; x <= L / 2; x += 2.2) p.push(box(0.06, 1.1, 0.06, x, 1.35, z, '#b0b4b6', '#e0e4e6'));
  }
  const g = new THREE.Group();
  g.add(mesh(p, mats().paint));
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(14, 1.75), new THREE.MeshLambertMaterial({ map: signTexture(name) }));
  sign.position.set(0, 4.6, 0);
  const back = sign.clone();
  back.rotation.y = Math.PI;
  g.add(sign, back);
  g.add(glowPoints([[-9, 3.2, 0], [0, 3.2, 0], [9, 3.2, 0], [-20, 2.2, -4], [20, 2.2, -4], [-20, 2.2, 4], [20, 2.2, 4]], 'lamp'));
  return { group: g, L, B };
}

let MATS = null;
function mats() {
  if (!MATS) {
    const soft = makeSoftTexture();
    MATS = {
      paint: surfaceMaterial(soft, { roughness: 0.6 }),
      windows: surfaceMaterial(makeWindowTexture(), { roughness: 0.4 }),
      wood: surfaceMaterial(makeWoodTexture()),
    };
  }
  return MATS;
}
const box = (w, h, d, x, y, z, a, b, uv = 2) => {
  const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  boxUV(g, uv);
  verticalGradient(g, a, b, 0.04);
  return g.toNonIndexed();
};
const mesh = (parts, mat) => { const g = mergeGeometries(parts); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m; };

/** One lighter barge: open-topped steel hull with a covered hold, built along local x. */
function barge(r) {
  const L = 26 + r() * 6, B = 8.5;
  const rust = [['#3a2416', '#7a4424'], ['#2a2a2a', '#4a4a48'], ['#4a2a1a', '#8a5030']][Math.floor(r() * 3)];
  const p = [
    box(L, 2.6, B, 0, 0.3, 0, ...rust),
    box(L - 2, 0.5, B - 1.4, 0, 1.7, 0, '#4a3a2a', '#6a5a46'),
    box(0.6, 0.6, 0.6, L / 2 - 1, 2, B / 2 - 0.6, '#2a2a2a', '#3a3a3a'), // bollards
    box(0.6, 0.6, 0.6, -L / 2 + 1, 2, -B / 2 + 0.6, '#2a2a2a', '#3a3a3a'),
  ];
  const g = new THREE.Group();
  g.add(mesh(p, mats().paint));
  return { group: g, L, B };
}

/** A houseboat: a converted barge hull with a painted cabin, windows, a roof garden and a chimney. */
function houseboat(r) {
  const L = 16 + r() * 9, B = 4.2 + r() * 1.2;
  const hull = [['#1b1b1b', '#3a3a3a'], ['#1f2f4a', '#33507a'], ['#3a1f1f', '#6a2f2f']][Math.floor(r() * 3)];
  const cabin = ['#d8c27a', '#7fa58a', '#8fb4d0', '#d88a7a', '#e8e2d0', '#a58ac8', '#c9d8a8'][Math.floor(r() * 7)];
  const cl = L * (0.55 + r() * 0.2);
  const p = [
    box(L, 1.6, B, 0, 0.2, 0, ...hull),
    box(cl, 0.5, B - 0.5, -L * 0.08, 1.2, 0, cabin, cabin),
    box(cl, 0.25, B - 0.3, -L * 0.08, 2.75, 0, '#4a4a46', '#6a6a64'),
    box(0.35, 1.2, 0.35, -L * 0.08 + cl * 0.35, 3.4, B * 0.25, '#2a2a2a', '#4a4a4a'), // stove chimney
  ];
  const win = [box(cl - 0.1, 1.15, B - 0.45, -L * 0.08, 2.05, 0, '#ffffff', '#ffffff', 2.2)];
  const deck = [box(L * 0.2, 0.12, B - 0.6, L * 0.38, 1.05, 0, '#6a5a44', '#8a7a5a', 1.2)];
  const plants = [];
  for (let i = 0; i < 3 + Math.floor(r() * 5); i++) {
    const x = -L * 0.08 + (r() - 0.5) * cl * 0.8, z = (r() - 0.5) * (B - 1);
    const pg = new THREE.IcosahedronGeometry(0.3 + r() * 0.35, 0).translate(x, 3.15, z);
    boxUV(pg, 1);
    verticalGradient(pg, '#2f5a2a', ['#4f8a3a', '#6aa04a', '#c94f6a', '#e0b030'][Math.floor(r() * 4)], 0.05);
    plants.push(pg.toNonIndexed());
  }
  const g = new THREE.Group();
  g.add(mesh(p, mats().paint), mesh(win, mats().windows), mesh(deck, mats().wood), mesh(plants, mats().paint));
  // warm lit windows after dark
  const lights = [];
  for (let x = -L * 0.08 - cl * 0.4; x <= -L * 0.08 + cl * 0.4; x += 2.2) for (const z of [-B / 2 + 0.2, B / 2 - 0.2]) if (r() < 0.75) lights.push([x, 2.05, z]);
  if (lights.length) g.add(glowPoints(lights, 'warm'));
  // tint the cabin glazing towards the cabin colour
  return { group: g, L, B };
}

export function createMoorings(scene, { level }) {
  const live = new Map(); // site index -> { boats: [{ group, s, w, side, L, B }], colliders }
  const xz = [0, 0];

  function build(i) {
    const site = SITES[i];
    const r = mulberry32(i * 977 + 3);
    const boats = [];
    const extra = []; // fixed colliders (jetty piles)
    const group = new THREE.Group();
    if (site.kind === 'pier') {
      const b = pier(site.name);
      const brow = new THREE.Group();
      brow.add(mesh([box(1, 0.3, 2.4, 0.5, 0, 0, '#3a3e42', '#5a5e60', 1),
        box(1, 0.06, 0.06, 0.5, 1.1, 1.2, '#b0b4b6', '#e0e4e6'), box(1, 0.06, 0.06, 0.5, 1.1, -1.2, '#b0b4b6', '#e0e4e6')], mats().paint));
      group.add(brow);
      boats.push({ ...b, s: site.s, w: 24, side: site.side, draft: 0.6, brow });
      // piles that hold the pontoon in place
      const piles = [];
      for (const ds of [-16, 16]) for (const dw of [24 - 5.4, 24 + 5.4]) {
        toWorld(site.s + ds, site.side * (bankAt(site.s + ds, site.side) - dw), xz);
        const c = new THREE.CylinderGeometry(0.45, 0.45, 14, 8).translate(xz[0], WALL_TOP - 5, xz[1]);
        boxUV(c, 1);
        verticalGradient(c, '#1a1c1e', '#4a4e50', 0.04);
        piles.push(c.toNonIndexed());
      }
      group.add(mesh(piles, mats().paint));
    } else if (site.kind === 'ship') {
      // a warship: floats with a 2 m draft, sits on the mud at low tide, and is solid to walk into
      const b = hmsBelfast();
      boats.push({ ...b, s: site.s, w: site.w, side: site.side, draft: 2 });
    } else if (site.kind === 'wastebarges') {
      // a waste transfer jetty, and two tiers of lighters loaded with waste skips alongside its head
      const j = buildWasteJetty(site.s, site.side);
      group.add(j.group);
      extra.push(...j.colliders);
      for (let k = 0; k < 4; k++) {
        const b = wasteBarge(r);
        const row = k % 2, col = Math.floor(k / 2);
        boats.push({ ...b, s: site.s + (col ? 1 : -1) * (b.L / 2 + 0.8), w: site.w + row * (b.B + 0.5), side: site.side, draft: 1.3 });
      }
    } else if (site.kind === 'steamer') {
      // the Tattershall Castle: floats on the tide, with a brow to the Embankment and mooring dolphins
      const b = tattershallCastle();
      const brow = new THREE.Group();
      brow.add(mesh([box(1, 0.3, 2.4, 0.5, 0, 0, '#3a3e42', '#5a5e60', 1),
        box(1, 0.06, 0.06, 0.5, 1.1, 1.2, '#b0b4b6', '#e0e4e6'), box(1, 0.06, 0.06, 0.5, 1.1, -1.2, '#b0b4b6', '#e0e4e6')], mats().paint));
      group.add(brow);
      boats.push({ ...b, s: site.s, w: site.w, side: site.side, draft: 1.6, brow, browDs: 17, browY: 3.7 });
      const piles = [];
      for (const ds of [-b.L / 2 - 3, b.L / 2 + 3]) for (const dw of [site.w - 2, site.w + 2]) {
        toWorld(site.s + ds, site.side * (bankAt(site.s + ds, site.side) - dw), xz);
        const c = new THREE.CylinderGeometry(0.45, 0.45, 14, 8).translate(xz[0], WALL_TOP - 5, xz[1]);
        boxUV(c, 1);
        verticalGradient(c, '#1a1c1e', '#4a4e50', 0.04);
        piles.push(c.toNonIndexed());
      }
      group.add(mesh(piles, mats().paint));
    } else if (site.kind === 'barges') {
      // a tier: barges tied side by side across the stream, in pairs along it
      for (let k = 0; k < site.n; k++) {
        const b = barge(r);
        const row = k % 2, col = Math.floor(k / 2);
        boats.push({ ...b, s: site.s + col * (b.L + 1.5), w: site.w + row * (b.B + 0.4), side: site.side, draft: 1.2 });
      }
    } else {
      // houseboats moored in two rows along the wall, with a pontoon walkway and gangways up to the street
      const sideName = site.side > 0 ? 'north' : 'south';
      const gaps = RIVER.jumps.filter((j) => j.side === sideName && j.s > site.s0 - 30 && j.s < site.s1 + 30).map((j) => j.s);
      const clear = (a, pad) => gaps.every((gs) => Math.abs(a - gs) >= pad);
      let s = site.s0;
      while (s < site.s1) {
        for (const row of site.rows === 1 ? [0] : [0, 1]) {
          if (!clear(s + 10, 24)) continue; // keep the stairs clear
          const b = houseboat(r);
          boats.push({ ...b, s: s + b.L / 2, w: 7 + row * 7.5, side: site.side, draft: 0.7 });
        }
        s += 26 + r() * 6;
      }
      // pontoon walkway at the foot of the wall
      const deck = [];
      for (let ps = site.s0; ps < site.s1; ps += 4) {
        if (!clear(ps, 10)) continue;
        toWorld(ps, site.side * (bankAt(ps, site.side) - 3), xz);
        const g = new THREE.BoxGeometry(4.1, 0.25, 2.2);
        g.rotateY(headingAt(ps));
        g.translate(xz[0], 0, xz[1]);
        boxUV(g, 1.2);
        verticalGradient(g, '#5a4a36', '#8a7a5a', 0.05);
        deck.push(g.toNonIndexed());
      }
      const walk = new THREE.Mesh(mergeGeometries(deck), mats().wood);
      walk.geometry.computeVertexNormals();
      walk.receiveShadow = true;
      walk.userData.pontoon = true;
      group.add(walk);
    }
    for (const b of boats) group.add(b.group);
    scene.add(group);
    // footprints that block walking (houseboats sit on the foreshore)
    const colliders = [...extra];
    for (const b of boats) {
      for (let d = -b.L / 2; d <= b.L / 2; d += b.B / 2) colliders.push({ s: b.s + d, w: b.w, side: b.side, r: b.B / 2 + 0.3 });
    }
    live.set(i, { group, boats, colliders, pontoon: group.children.find((c) => c.userData.pontoon) });
  }
  function drop(i) {
    const site = live.get(i);
    scene.remove(site.group);
    site.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    live.delete(i);
  }

  return {
    update(playerS, time) {
      SITES.forEach((site, i) => {
        const mid = site.s ?? (site.s0 + site.s1) / 2;
        const near = Math.abs(mid - playerS) < (site.range ?? 650) + (site.s1 ? (site.s1 - site.s0) / 2 : 0);
        if (near && !live.has(i)) build(i);
        else if (!near && live.has(i)) drop(i);
      });
      const lv = level();
      for (const site of live.values()) {
        for (const b of site.boats) {
          // float on the tide, or sit on the mud when it's gone out
          const ground = groundHeight(b.s, Math.min(b.w, 80), b.side);
          const y = Math.max(lv - b.draft, ground - 0.15) + Math.sin(time * 0.6 + b.s) * (lv - b.draft > ground ? 0.03 : 0);
          toWorld(b.s, b.side * (bankAt(b.s, b.side) - b.w), xz);
          b.group.position.set(xz[0], y, xz[1]);
          b.group.rotation.y = headingAt(b.s);
          if (b.brow) {
            // the brow runs from the top of the wall down to the inner edge of the pontoon
            const wIn = b.w - b.B / 2 + 0.3;
            const bs = b.s + (b.browDs || 0);
            const top = toWorld(bs, b.side * (bankAt(bs, b.side) + 0.5), [0, 0]);
            const low = toWorld(bs, b.side * (bankAt(bs, b.side) - wIn), [0, 0]);
            const y0 = WALL_TOP + 0.2, y1 = y + (b.browY ?? 0.85);
            const run = Math.hypot(low[0] - top[0], low[1] - top[1]);
            b.brow.position.set(top[0], y0, top[1]);
            b.brow.rotation.set(0, Math.atan2(-(low[1] - top[1]), low[0] - top[0]), Math.atan2(y1 - y0, run), 'YZX');
            b.brow.scale.set(Math.hypot(run, y1 - y0), 1, 1);
          }
        }
        if (site.pontoon) site.pontoon.position.y = Math.max(lv, 1.2) + 0.1;
      }
    },
    piers: PIER_SITES,
    /** True if a moored boat is in the way at river coordinates (s, w). */
    blocks(s, w, side, pad = 0) {
      for (const site of live.values()) {
        for (const c of site.colliders) if (c.side === side && Math.abs(c.s - s) < c.r + pad && Math.abs(c.w - w) < c.r + pad) return true;
      }
      return false;
    },
  };
}
