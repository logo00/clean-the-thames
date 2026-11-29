// Things moored in the river: tiers of rusty lighter barges tied up mid-stream, and the houseboat
// community at Chelsea Reach, where houseboats sit on the mud at low tide and float as it comes in.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeSoftTexture, makeWindowTexture, makeWoodTexture } from './textures.js';
import { RIVER, toWorld, bankAt, headingAt } from './river.js';
import { groundHeight, WALL_TOP } from './terrain.js';
import { mulberry32 } from './noise.js';

const bridgeS = (name) => RIVER.bridges.find((b) => b.name === name)?.s ?? 0;
const jumpS = (name) => RIVER.jumps.find((j) => j.name === name)?.s ?? 0;

// where things are moored (s along the river, side, distance out from the wall)
const SITES = [
  // Cheyne Walk houseboats, Chelsea Reach: upstream of Battersea Bridge on the north bank
  { kind: 'houseboats', side: 1, s0: bridgeS('Battersea Bridge') - 560, s1: bridgeS('Battersea Bridge') - 40, gapAt: jumpS('Beaufort Stairs') },
  // tiers of lighters on their moorings
  { kind: 'barges', side: -1, s: bridgeS('Wandsworth Bridge') + 260, w: 52, n: 4 },
  { kind: 'barges', side: -1, s: bridgeS('Battersea Railway Bridge') - 180, w: 48, n: 5 },
  { kind: 'barges', side: 1, s: bridgeS('Chelsea Bridge') - 220, w: 55, n: 3 },
  { kind: 'barges', side: -1, s: bridgeS('Vauxhall Bridge') - 260, w: 50, n: 4 },
  { kind: 'barges', side: -1, s: bridgeS('Lambeth Bridge') - 300, w: 46, n: 3 },
];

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
    const group = new THREE.Group();
    if (site.kind === 'barges') {
      // a tier: barges tied side by side across the stream, in pairs along it
      for (let k = 0; k < site.n; k++) {
        const b = barge(r);
        const row = k % 2, col = Math.floor(k / 2);
        boats.push({ ...b, s: site.s + col * (b.L + 1.5), w: site.w + row * (b.B + 0.4), side: site.side, draft: 1.2 });
      }
    } else {
      // houseboats moored in two rows along the wall, with a pontoon walkway and gangways up to the street
      let s = site.s0;
      while (s < site.s1) {
        for (const row of [0, 1]) {
          if (Math.abs(s + 10 - site.gapAt) < 24) continue; // keep Beaufort Stairs clear
          const b = houseboat(r);
          boats.push({ ...b, s: s + b.L / 2, w: 7 + row * 7.5, side: site.side, draft: 0.7 });
        }
        s += 26 + r() * 6;
      }
      // pontoon walkway at the foot of the wall
      const deck = [];
      for (let ps = site.s0; ps < site.s1; ps += 4) {
        if (Math.abs(ps - site.gapAt) < 10) continue;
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
    const colliders = [];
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
        const near = Math.abs(mid - playerS) < 650;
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
        }
        if (site.pontoon) site.pontoon.position.y = Math.max(lv, 1.2) + 0.1;
      }
    },
    /** True if a moored boat is in the way at river coordinates (s, w). */
    blocks(s, w, side, pad = 0) {
      for (const site of live.values()) {
        for (const c of site.colliders) if (c.side === side && Math.abs(c.s - s) < c.r + pad && Math.abs(c.w - w) < c.r + pad) return true;
      }
      return false;
    },
  };
}
