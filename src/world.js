// Streams the real river in chunks along the centerline: foreshore on both banks, embankment
// walls and walkways, water, timber remains, debris scatter, trash and river stairs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RIVER, toWorld, toRiver, bankAt, clampS } from './river.js';
import { rawHeight, groundHeight, heightAtRiver, groundColor, WALL_TOP, CELL, DENSE_W, WANDLE } from './terrain.js';
import { surfaceMaterial, boxUV, verticalGradient } from './geometry.js';
import { makeGrainTexture, makeStoneBlockTexture, makePavingTexture, makeWoodTexture } from './textures.js';
import { mulberry32 } from './noise.js';
import { createScatterKit } from './scatter.js';
import { buildAccess, buildWallBin, wallBinSpots, SLIP_HALF } from './stairs.js';
import { pierAt } from './moorings.js';
import { buildLamps } from './lamps.js';

const WALL_BINS = wallBinSpots(pierAt);
import { buildRelics } from './relics.js';
import { buildBridge } from './bridges.js';

const CHUNK = 80;          // metres of river per chunk
let LOAD_R = 520;          // build chunks within this distance (along the river) of the player
let SCATTER_R = 170;       // debris only near the player
const TRASH_R = 230;
const SIDES = [1, -1];     // north, south

const WALL_STOPS = [
  [-1, '#3f4634'], [1.2, '#5d6249'], [2.6, '#8a8676'], [4.0, '#a9a493'], [WALL_TOP, '#bdb7a5'], [WALL_TOP + 1.2, '#c3bdab'],
];
const _c = new THREE.Color();
function stopColor(stops, y, out, k, j = 0) {
  let i = 0;
  while (i < stops.length - 2 && y > stops[i + 1][0]) i++;
  const [y0, c0] = stops[i], [y1, c1] = stops[i + 1];
  const t = Math.max(0, Math.min(1, (y - y0) / (y1 - y0)));
  _c.set(c0).lerp(new THREE.Color(c1), t);
  out[k] = _c.r * (1 + j); out[k + 1] = _c.g * (1 + j); out[k + 2] = _c.b * (1 + j);
}

/** Make an indexed grid mesh geometry from a (cols × rows) vertex lattice, facing up or outwards. */
function gridGeometry(cols, rows, pos, uv, col, extra) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (extra) for (const [n, a] of Object.entries(extra)) g.setAttribute(n, a);
  const idx = [];
  for (let i = 0; i < cols - 1; i++) {
    for (let j = 0; j < rows - 1; j++) {
      const a = i * rows + j, b = (i + 1) * rows + j, c = i * rows + j + 1, d = (i + 1) * rows + j + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  g.setIndex(idx);
  return g;
}
/** Flip triangle winding if the first triangle faces the wrong way. */
function orient(g, wantUp = true, outward = null) {
  const p = g.attributes.position, ix = g.index.array;
  const v = (k) => new THREE.Vector3(p.getX(ix[k]), p.getY(ix[k]), p.getZ(ix[k]));
  const n = new THREE.Vector3().crossVectors(v(1).sub(v(0)), v(2).sub(v(0)));
  const wrong = outward ? n.dot(outward) < 0 : wantUp ? n.y < 0 : n.y > 0;
  if (wrong) for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; }
  g.computeVertexNormals();
  return g;
}

export function createWorld(scene, { waterMaterial, trash, quality = {} }) {
  if (quality.loadR) LOAD_R = quality.loadR;
  if (quality.scatterR) SCATTER_R = quality.scatterR;
  const mats = {
    ground: surfaceMaterial(makeGrainTexture()),
    stone: surfaceMaterial(makeStoneBlockTexture()),
    paving: surfaceMaterial(makePavingTexture()),
    wood: surfaceMaterial(makeWoodTexture()),
  };
  const scatterKit = createScatterKit({ density: quality.scatterDensity ?? 1, lite: quality.name === 'low' });
  const chunks = new Map();
  const stairsActive = [];
  const blockers = [];
  const xz = [0, 0];
  const nChunks = Math.ceil(RIVER.length / CHUNK);

  // ---------------------------------------------------------------- builders
  function buildTerrain(s0, s1, side) {
    const cols = Math.round((s1 - s0) / CELL) + 1;
    const denseRows = Math.round(DENSE_W / CELL) + 1;
    const rows = denseRows + 3;
    const pos = new Float32Array(cols * rows * 3);
    const uv = new Float32Array(cols * rows * 2);
    const col = new Float32Array(cols * rows * 3);
    const rand = mulberry32(Math.round(s0) + (side > 0 ? 1 : 7));
    for (let i = 0; i < cols; i++) {
      const s = s0 + i * CELL;
      const bank = bankAt(s, side);
      for (let j = 0; j < rows; j++) {
        const w = j < denseRows ? j * CELL : DENSE_W + (bank - DENSE_W) * ((j - denseRows + 1) / 3);
        const y = rawHeight(s, w, side);
        toWorld(s, side * (bank - w), xz);
        const k = i * rows + j;
        pos[k * 3] = xz[0]; pos[k * 3 + 1] = y; pos[k * 3 + 2] = xz[1];
        uv[k * 2] = xz[0] / 4; uv[k * 2 + 1] = xz[1] / 4;
        groundColor(s, w, y, side, col, k * 3, (rand() - 0.5) * 0.06);
      }
    }
    const m = new THREE.Mesh(orient(gridGeometry(cols, rows, pos, uv, col)), mats.ground);
    m.receiveShadow = true;
    return m;
  }

  /** A ribbon following the wall line: profile = [[w, y], ...] with w < 0 on the land side. */
  function buildRibbon(s0, s1, side, profile, material, { stepS: stepWanted = 4, uvScale = 3, colorFn }) {
    let stepS = stepWanted;
    const nSeg = Math.max(1, Math.round((s1 - s0) / stepS));
    const cols = nSeg + 1;
    stepS = (s1 - s0) / nSeg;
    const geos = [];
    for (let p = 0; p < profile.length - 1; p++) {
      const [wa, ya] = profile[p], [wb, yb] = profile[p + 1];
      const vertical = Math.abs(yb - ya) > Math.abs(wb - wa);
      const pos = new Float32Array(cols * 2 * 3);
      const uv = new Float32Array(cols * 2 * 2);
      const col = new Float32Array(cols * 2 * 3);
      for (let i = 0; i < cols; i++) {
        const s = s0 + i * stepS;
        const bank = bankAt(s, side);
        [[wa, ya], [wb, yb]].forEach(([w, y], r) => {
          toWorld(s, side * (bank - w), xz);
          const k = i * 2 + r;
          pos[k * 3] = xz[0]; pos[k * 3 + 1] = y; pos[k * 3 + 2] = xz[1];
          uv[k * 2] = s / uvScale; uv[k * 2 + 1] = (vertical ? y : w) / uvScale;
          colorFn(y, w, col, k * 3);
        });
      }
      const g = gridGeometry(cols, 2, pos, uv, col);
      // face away from the wall's solid side: towards the river for vertical faces, up for tops
      const mid = Math.floor(cols / 2);
      const sMid = s0 + mid * stepS;
      const out = new THREE.Vector3();
      if (vertical) {
        const a = toWorld(sMid, side * (bankAt(sMid, side) - Math.min(wa, wb)), [0, 0]);
        const b = toWorld(sMid, side * (bankAt(sMid, side) - Math.min(wa, wb) - 1), [0, 0]);
        // river-facing if the segment is the front of something (w increasing towards river)
        const sign = (wa + wb) / 2 > -0.3 ? 1 : -1;
        out.set((b[0] - a[0]) * sign, 0, (b[1] - a[1]) * sign);
        orient(g, true, out);
      } else orient(g, true);
      geos.push(g);
    }
    return geos.map((g) => {
      const m = new THREE.Mesh(g, material);
      m.receiveShadow = true;
      m.castShadow = true;
      return m;
    });
  }

  /** Pieces of [s0, s1] with the gaps that slipways cut through the wall removed. */
  function wallPieces(s0, s1, side) {
    const sideName = side > 0 ? 'north' : 'south';
    const gaps = RIVER.jumps.filter((j) => j.kind === 'slipway' && j.side === sideName && j.s + SLIP_HALF > s0 && j.s - SLIP_HALF < s1)
      .map((j) => [j.s - SLIP_HALF, j.s + SLIP_HALF]);
    // the mouth of the Wandle breaches the south wall
    if (side < 0 && WANDLE.s + WANDLE.half > s0 && WANDLE.s - WANDLE.half < s1) gaps.push([WANDLE.s - WANDLE.half, WANDLE.s + WANDLE.half]);
    gaps.sort((a, b) => a[0] - b[0]);
    const pieces = [];
    let a = s0;
    for (const [g0, g1] of gaps) { if (g0 - a > 0.3) pieces.push([a, g0]); a = Math.max(a, g1); }
    if (s1 - a > 0.3) pieces.push([a, s1]);
    return pieces;
  }

  function buildWalls(s0, s1, side) {
    const out = { solid: [], other: [] };
    for (const [a, b] of wallPieces(s0, s1, side)) {
      const w = buildWallPiece(a, b, side);
      out.solid.push(...w.solid);
      out.other.push(...w.other);
    }
    // the city ground behind the walkway runs on unbroken
    const landOpts = {
      stepS: 8, uvScale: 4,
      colorFn: (y, w, o, k) => stopColor([[-400, '#7d7a72'], [-16, '#8f8b82']], w, o, k),
    };
    const landAt = (a, b, w0) => buildRibbon(a, b, side, [[w0, WALL_TOP - 0.02], [-400, WALL_TOP - 0.02]], mats.ground, landOpts);
    const land = [];
    // ...except where the Wandle's channel runs inland (the ground there starts beyond its end)
    const wg0 = Math.max(s0, WANDLE.s - WANDLE.half), wg1 = Math.min(s1, WANDLE.s + WANDLE.half);
    if (side < 0 && wg1 - wg0 > 0.3) {
      if (wg0 - s0 > 0.3) land.push(...landAt(s0, wg0, -16));
      land.push(...landAt(wg0, wg1, -WANDLE.len));
      if (s1 - wg1 > 0.3) land.push(...landAt(wg1, s1, -16));
    } else land.push(...landAt(s0, s1, -16));
    for (const m of land) m.castShadow = false;
    out.other.push(...land);
    return out;
  }

  function buildWallPiece(s0, s1, side) {
    const T = WALL_TOP;
    const wallColor = (y, w, out, k) => stopColor(WALL_STOPS, y, out, k);
    const wall = buildRibbon(s0, s1, side, [[0, -1], [0, T]], mats.stone, { colorFn: wallColor });
    // parapet: front face, top, back face
    const parapet = [
      ...buildRibbon(s0, s1, side, [[0, T], [0, T + 1.1]], mats.stone, { colorFn: wallColor }),
      ...buildRibbon(s0, s1, side, [[0, T + 1.1], [-0.6, T + 1.1]], mats.stone, { colorFn: wallColor }),
      ...buildRibbon(s0, s1, side, [[-0.6, T + 1.1], [-0.6, T]], mats.stone, { colorFn: wallColor }),
    ];
    const walk = buildRibbon(s0, s1, side, [[-0.6, T], [-16, T]], mats.paving, {
      uvScale: 2.5,
      colorFn: (y, w, out, k) => stopColor([[-16, '#9d998e'], [0, '#aaa59a']], w, out, k),
    });
    return { solid: [...wall, ...parapet], other: walk };
  }

  function buildWater(s0, s1) {
    const stepS = 4;
    const cols = Math.round((s1 - s0) / stepS) + 1;
    // rows across: dense near each bank, sparse in mid-river
    // fine spacing across the whole band where the water's edge can fall (wide beaches reach ~50 m)
    const near = [-1.5, 0];
    for (let w = 1.5; w <= 76; w += 1.5) near.push(w);
    near.push(84, 94);
    const mid = 6;
    const rows = near.length * 2 + mid;
    const pos = new Float32Array(cols * rows * 3);
    const ground = new Float32Array(cols * rows);
    for (let i = 0; i < cols; i++) {
      const s = s0 + i * stepS;
      const L = bankAt(s, 1), R = bankAt(s, -1);
      const ds = [];
      for (const w of near) ds.push({ d: L - w, side: 1, w });
      const a = L - near[near.length - 1], b = -(R - near[near.length - 1]);
      for (let m = 1; m <= mid; m++) ds.push({ d: a + (b - a) * (m / (mid + 1)), side: 0 });
      for (let n = near.length - 1; n >= 0; n--) ds.push({ d: -(R - near[n]), side: -1, w: near[n] });
      ds.forEach((r, j) => {
        toWorld(s, r.d, xz);
        const k = i * rows + j;
        pos[k * 3] = xz[0]; pos[k * 3 + 1] = 0; pos[k * 3 + 2] = xz[1];
        ground[k] = r.side === 0 ? heightAtRiver(s, r.d) : r.w < 0 ? 3 : groundHeight(s, r.w, r.side);
      });
    }
    const g = gridGeometry(cols, rows, pos, null, null, { aGround: new THREE.BufferAttribute(ground, 1) });
    const m = new THREE.Mesh(g, waterMaterial);
    m.renderOrder = 1;
    return m;
  }

  /** Old timber: lines of jetty stumps and low campshed frames, placed at random along the bank. */
  function buildTimber(s0, s1, side) {
    const group = new THREE.Group();
    const r = mulberry32(Math.round(s0) * 7 + (side > 0 ? 3 : 11));
    // every post in this stretch is merged into a single mesh (one draw call instead of dozens)
    const geos = [];
    const tmp = new THREE.Object3D();
    const post = (s, w, h, radius) => {
      if (stairsAt(s, w, side)) return;
      const g = new THREE.CylinderGeometry(radius * 0.85, radius, h, 6);
      g.translate(0, h / 2 - 0.25, 0);
      boxUV(g, 1.2);
      verticalGradient(g, '#2f2a22', '#6e604c', 0.05);
      toWorld(s, side * (bankAt(s, side) - w), xz);
      tmp.position.set(xz[0], groundHeight(s, w, side), xz[1]);
      tmp.rotation.set((r() - 0.5) * 0.12, r() * Math.PI, (r() - 0.5) * 0.15);
      tmp.updateMatrix();
      g.applyMatrix4(tmp.matrix);
      geos.push(g.index ? g.toNonIndexed() : g);
    };
    if (r() < 0.45) {
      const sJ = s0 + 8 + r() * (s1 - s0 - 16);
      const n = 5 + Math.floor(r() * 7);
      for (let i = 0; i < n; i++) if (r() > 0.15) post(sJ + (r() - 0.5) * 0.6, 5 + i * 3.1, 0.5 + r() * 1.4, 0.15 + r() * 0.06);
    }
    if (r() < 0.3) {
      const sC = s0 + 5 + r() * (s1 - s0 - 30);
      const len = 12 + r() * 12;
      for (let s = sC; s < sC + len; s += 1.8) post(s, 2.2, 0.9 + r() * 0.3, 0.12);
    }
    if (geos.length) {
      const m = new THREE.Mesh(mergeGeometries(geos), mats.wood);
      m.geometry.computeVertexNormals();
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
    return group;
  }

  const relicColliders = new Set(); // arrays of colliders, one per loaded chunk-side
  const relicAt = (s, w, side, pad = 0) => {
    for (const list of relicColliders) {
      for (const c of list) if (c.side === side && Math.hypot(c.s - s, c.w - w) < c.r + pad) return true;
    }
    return false;
  };
  const stairsAt = (s, w, side, pad = 0) => stairsActive.some((st) => st.blocks(s, w, side, pad));

  // ---------------------------------------------------------------- chunk lifecycle
  function createChunk(idx) {
    const s0 = idx * CHUNK;
    const s1 = Math.min(RIVER.length, s0 + CHUNK);
    const ch = { idx, s0, s1, group: new THREE.Group(), solid: [], scatter: { 1: null, '-1': null }, trash: { 1: false, '-1': false }, stairs: [] };
    // stairs first so other things can avoid them
    for (const j of RIVER.jumps) {
      if (j.s >= s0 && j.s < s1) {
        const st = buildAccess(j);
        ch.stairs.push(st);
        stairsActive.push(st);
        ch.group.add(st.group);
        ch.solid.push(...st.blockers);
      }
    }
    // extra BAG DROP bins along the wall between access points
    for (const b of WALL_BINS) {
      if (b.s >= s0 && b.s < s1) {
        const st = buildWallBin(b.s, b.side);
        ch.stairs.push(st);
        stairsActive.push(st);
        ch.group.add(st.group);
      }
    }
    for (const b of RIVER.bridges) {
      if (b.s >= s0 && b.s < s1) {
        const br = buildBridge(b);
        ch.group.add(br.group);
        ch.solid.push(...br.solids);
        ch.relics = ch.relics || [];
        ch.relics.push(br.colliders);
        relicColliders.add(br.colliders);
      }
    }
    for (const side of SIDES) {
      ch.group.add(buildTerrain(s0, s1, side));
      const walls = buildWalls(s0, s1, side);
      ch.solid.push(...walls.solid);
      ch.group.add(...walls.solid, ...walls.other);
      ch.group.add(buildTimber(s0, s1, side));
      ch.group.add(buildLamps(s0, s1, side));
      const relics = buildRelics(s0, s1, side, (s, w, sd, r) => !stairsAt(s, w, sd, r + 1));
      ch.group.add(relics.group);
      ch.relics = ch.relics || [];
      ch.relics.push(relics.colliders);
      relicColliders.add(relics.colliders);
    }
    ch.group.add(buildWater(s0, s1));
    scene.add(ch.group);
    chunks.set(idx, ch);
    return ch;
  }

  function disposeChunk(ch) {
    scene.remove(ch.group);
    ch.group.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      else if (o.isMesh && !o.geometry.userData.shared) o.geometry.dispose();
    });
    for (const side of SIDES) if (ch.trash[side]) trash.removeChunk(`${ch.idx}:${side}`);
    for (const st of ch.stairs) stairsActive.splice(stairsActive.indexOf(st), 1);
    for (const list of ch.relics || []) relicColliders.delete(list);
    chunks.delete(ch.idx);
  }

  function sideCentre(ch, side) {
    const s = (ch.s0 + ch.s1) / 2;
    return toWorld(s, side * (bankAt(s, side) - 10), [0, 0]);
  }

  // ---------------------------------------------------------------- per-frame
  const queue = [];
  let queued = new Set();
  function update(playerPos, playerS, budgetMs = 6) {
    const want = new Set();
    const lo = Math.max(0, Math.floor((playerS - LOAD_R) / CHUNK));
    const hi = Math.min(nChunks - 1, Math.floor((playerS + LOAD_R) / CHUNK));
    for (let i = lo; i <= hi; i++) want.add(i);
    for (const [idx, ch] of chunks) if (!want.has(idx)) disposeChunk(ch);
    // nearest chunks first
    const missing = [...want].filter((i) => !chunks.has(i) && !queued.has(i))
      .sort((a, b) => Math.abs(a * CHUNK - playerS) - Math.abs(b * CHUNK - playerS));
    for (const i of missing) { queue.push(i); queued.add(i); }
    queue.sort((a, b) => Math.abs(a * CHUNK - playerS) - Math.abs(b * CHUNK - playerS));

    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < budgetMs) {
      const i = queue.shift();
      queued.delete(i);
      if (want.has(i) && !chunks.has(i)) createChunk(i);
    }

    // debris and trash near the player; visibility by distance
    for (const ch of chunks.values()) {
      for (const side of SIDES) {
        const [cx, cz] = sideCentre(ch, side);
        const dist = Math.hypot(cx - playerPos.x, cz - playerPos.z);
        const key = `${ch.idx}:${side}`;
        if (dist < SCATTER_R && !ch.scatter[side] && performance.now() - t0 < budgetMs) {
          ch.scatter[side] = scatterKit.buildChunk(ch.s0, ch.s1, side);
          ch.group.add(...ch.scatter[side]);
        } else if (dist > SCATTER_R + 80 && ch.scatter[side]) {
          for (const m of ch.scatter[side]) { ch.group.remove(m); m.dispose(); }
          ch.scatter[side] = null;
        }
        if (dist < TRASH_R && !ch.trash[side]) { trash.addChunk(key, ch.s0, ch.s1, side); ch.trash[side] = true; }
        else if (dist > TRASH_R + 80 && ch.trash[side]) { trash.removeChunk(key); ch.trash[side] = false; }
        if (ch.scatter[side]) {
          const half = (ch.s1 - ch.s0) / 2;
          for (const m of ch.scatter[side]) m.visible = dist - half < m.userData.view;
        }
      }
    }

    // camera blockers: walls and stairs in and next to the player's chunk
    blockers.length = 0;
    const pc = Math.floor(playerS / CHUNK);
    for (let i = pc - 1; i <= pc + 1; i++) { const ch = chunks.get(i); if (ch) blockers.push(...ch.solid); }
  }

  /** Build everything near the start position immediately (before the first frame). */
  function preload(playerPos, playerS) {
    update(playerPos, playerS, Infinity);
    update(playerPos, playerS, Infinity);
  }

  const rp = {};
  return {
    blockers,
    stairs: stairsActive,
    update,
    preload,
    get pending() { return queue.length; },
    riverPos: (x, z) => toRiver(x, z, {}),
    heightAt(x, z) {
      toRiver(x, z, rp);
      return heightAtRiver(clampS(rp.s), rp.d);
    },
    isBlocked: (s, w, side, pad = 0) => stairsAt(s, w, side, pad) || relicAt(s, w, side, pad),
    nearestBin(x, z) {
      let best = null, bd = Infinity;
      for (const st of stairsActive) {
        const d = Math.hypot(x - st.bin.x, z - st.bin.z);
        if (d < bd) { bd = d; best = st; }
      }
      return { stairs: best, dist: bd };
    },
  };
}
