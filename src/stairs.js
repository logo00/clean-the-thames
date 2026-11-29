// River stairs down the embankment wall, each with a BAG DROP bin at the foot.
// Built in a local frame: +x downstream along the wall, +z out towards the river.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, heightGradient, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeStoneBlockTexture, makeSoftTexture } from './textures.js';
import { WALL_TOP, groundHeight } from './terrain.js';
import { RIVER, toWorld, headingAt, bankAt } from './river.js';

const RISE = 0.24;
const TREAD = 0.32;
const WIDTH = 1.8;

function signTexture(text) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1f5e3a';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#e8e2cf';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 240, 112);
  ctx.fillStyle = '#f3eedd';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  text.split('\n').forEach((line, i, all) => ctx.fillText(line, 128, 64 + (i - (all.length - 1) / 2) * 38));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let mats = null;
function materials() {
  if (!mats) {
    mats = {
      stone: surfaceMaterial(makeStoneBlockTexture()),
      soft: surfaceMaterial(makeSoftTexture()),
      metal: surfaceMaterial(makeSoftTexture(), { metalness: 0.5, roughness: 0.5 }),
      sign: new THREE.MeshStandardMaterial({ map: signTexture('BAG DROP\nempty here'), roughness: 0.8, side: THREE.DoubleSide }),
    };
  }
  return mats;
}

/** A green wheelie bin with a BAG DROP sign; the lid hinges open when you empty your bag. */
function makeBin(m, side) {
  const bin = new THREE.Group();
  // body, wheels and sign post merged into one mesh (one draw call); the lid moves on its own
  const fixed = [
    verticalGradient(boxUV(new THREE.BoxGeometry(0.7, 1.05, 0.75).translate(0, 0.55, 0), 0.6), '#173d26', '#2f7046'),
    ...[-1, 1].map((sx) => verticalGradient(boxUV(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 8).rotateZ(Math.PI / 2).translate(0.32 * sx, 0.12, -0.32), 0.3), '#111111', '#333333')),
    verticalGradient(boxUV(new THREE.BoxGeometry(0.08, 1.6, 0.08).translate(0.75, 0.8, 0), 0.5), '#2b2b2b', '#4a4a4a'),
  ].map((g) => (g.index ? g.toNonIndexed() : g));
  const body = new THREE.Mesh(mergeGeometries(fixed), m.soft);
  body.geometry.computeVertexNormals();
  const lid = new THREE.Mesh(
    verticalGradient(boxUV(new THREE.BoxGeometry(0.76, 0.08, 0.82).translate(0, 0, 0.41), 0.6), '#12301e', '#245a37'),
    m.soft,
  );
  lid.position.set(0, 1.12, -0.41); // hinge along the back edge
  bin.add(body, lid);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.4), m.sign);
  sign.position.set(0.75, 1.5, 0.05);
  if (side < 0) sign.scale.x = -1; // undo the mirror of the south-bank frame so the lettering reads correctly
  bin.add(sign);
  bin.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { bin, lid };
}

/** Put a local-frame group on the river wall at s: origin on the wall line, +z towards the river. */
function placeOnWall(group, s0, side) {
  const [wx, wz] = toWorld(s0, side * bankAt(s0, side));
  group.position.set(wx, 0, wz);
  group.rotation.y = headingAt(s0);
  if (side < 0) group.scale.z = -1; // on the south bank the river lies to the north (local -z)
  group.updateMatrixWorld(true);
}

/** Stairs or slipway, whichever the access point is. */
export function buildAccess(jump) {
  return jump.kind === 'slipway' ? buildSlipway(jump) : buildStairs(jump);
}

/**
 * jump = { name, side: 'north'|'south', s }. Returns the group (already placed in the world),
 * the bin, and a footprint test in river coordinates.
 */
export function buildStairs(jump) {
  const m = materials();
  const side = jump.side === 'north' ? 1 : -1;
  const s0 = jump.s;
  const group = new THREE.Group();
  const ground = (lx, lz) => groundHeight(s0 + lx, lz, side);

  // steps descend along +x from the top of the wall (all merged into one mesh)
  const stepGeos = [];
  let x = 0;
  let top = WALL_TOP;
  let i = 0;
  while (i < 60) {
    top -= RISE;
    const g0 = ground(x + TREAD / 2, WIDTH / 2);
    if (top < g0 + 0.05) break;
    const h = top - (g0 - 0.3);
    const g = new THREE.BoxGeometry(TREAD + 0.02, h, WIDTH);
    g.translate(x + TREAD / 2, top - h / 2, WIDTH / 2);
    boxUV(g, 1.6);
    heightGradient(g, [[g0, '#4b5040'], [g0 + 1.2, '#7d7b6c'], [WALL_TOP, '#b9b3a1']], 0.05, i + 1);
    stepGeos.push(g.toNonIndexed());
    x += TREAD;
    i++;
  }
  const x1 = x;
  const steps = new THREE.Mesh(mergeGeometries(stepGeos), m.stone);
  steps.geometry.computeVertexNormals();
  steps.castShadow = steps.receiveShadow = true;
  group.add(steps);

  // iron handrail on the river side
  const railLen = Math.hypot(x1, WALL_TOP - top);
  const rail = new THREE.Mesh(verticalGradient(boxUV(new THREE.BoxGeometry(railLen, 0.05, 0.05), 0.5), '#1f2622', '#3a4640'), m.metal);
  rail.position.set(x1 / 2, (WALL_TOP + top) / 2 + 0.95, WIDTH - 0.05);
  rail.rotation.z = -Math.atan2(WALL_TOP - top, x1);
  group.add(rail);
  const postGeos = [];
  for (let px = 0.4; px < x1; px += 1.4) {
    const y = WALL_TOP + (top - WALL_TOP) * (px / x1);
    postGeos.push(verticalGradient(boxUV(new THREE.BoxGeometry(0.05, 1, 0.05).translate(px, y + 0.45, WIDTH - 0.05), 0.5), '#1f2622', '#3a4640').toNonIndexed());
  }
  if (postGeos.length) group.add(new THREE.Mesh(mergeGeometries(postGeos), m.metal));

  // BAG DROP bin at the foot of the stairs
  const bx = x1 + 1.6, bz = 1.1;
  const { bin, lid } = makeBin(m, side);
  bin.position.set(bx, ground(bx, bz), bz);
  group.add(bin);

  placeOnWall(group, s0, side);

  const binWorld = new THREE.Vector3();
  bin.getWorldPosition(binWorld);

  return {
    group,
    name: jump.name,
    side,
    s: s0,
    bin: { x: binWorld.x, z: binWorld.z, radius: 0.65, lid },
    // foot of the stairs, where travellers arrive
    arrival: { s: s0 + x1 + 3.2, w: 2.2 },
    blockers: group.children.filter((c) => c.isMesh),
    /** Footprint test in river coordinates (s along, w out from the wall). */
    blocks(s, w, sideQ, pad = 0) {
      if (sideQ !== side) return false;
      const ls = s - s0;
      if (ls > -0.1 - pad && ls < x1 + 0.1 + pad && w < WIDTH + 0.15 + pad) return true;
      return Math.hypot(ls - bx, w - bz) < 0.65 + pad;
    },
  };
}

/**
 * A BAG DROP bin on its own at the foot of the river wall, between access points, so there's
 * always one within a short walk. Same shape as a stairs entry so it slots into the same lists.
 */
export function buildWallBin(s0, side) {
  const m = materials();
  const group = new THREE.Group();
  const bz = 1.0;
  const { bin, lid } = makeBin(m, side);
  bin.position.set(0, groundHeight(s0, bz, side), bz);
  group.add(bin);
  placeOnWall(group, s0, side);
  const binWorld = new THREE.Vector3();
  bin.getWorldPosition(binWorld);
  return {
    group,
    name: 'BAG DROP bin',
    side,
    s: s0,
    kind: 'bin',
    bin: { x: binWorld.x, z: binWorld.z, radius: 0.65, lid },
    blockers: [],
    blocks(s, w, sideQ, pad = 0) {
      return sideQ === side && Math.hypot(s - s0, w - bz) < 0.65 + pad;
    },
  };
}

/** Where the extra wall bins go: every ~150 m along each bank, where no stairs bin is close. */
export function wallBinSpots(skip = () => false) {
  const out = [];
  const EVERY = 150;
  const bad = (s, side) => s < 40 || s > RIVER.length - 40
    || RIVER.bridges.some((b) => Math.abs(b.s - s) < 35) // not tucked under a bridge
    || skip(s, side);
  for (const side of [1, -1]) {
    const name = side > 0 ? 'north' : 'south';
    const fixed = [Math.max(40, RIVER.sPutney - 250), ...RIVER.jumps.filter((j) => j.side === name).map((j) => j.s), RIVER.length - 40].sort((a, z) => a - z);
    // fill each gap between existing bins with evenly spaced ones, nudged clear of bridges and piers
    for (let i = 0; i < fixed.length - 1; i++) {
      const a = fixed[i], z = fixed[i + 1];
      const n = Math.ceil((z - a) / EVERY) - 1;
      for (let k = 1; k <= n; k++) {
        const s = a + ((z - a) * k) / (n + 1);
        for (const off of [0, 12, -12, 24, -24, 36, -36, 50, -50, 65, -65]) {
          if (!bad(s + off, side)) { out.push({ s: s + off, side }); break; }
        }
      }
    }
  }
  return out;
}

export const SLIP_HALF = 2.8; // half-width of a slipway (the gap it cuts in the river wall)

/**
 * A slipway / drawdock: a sett-paved ramp running down from street level, through a gap in the
 * river wall, onto the foreshore, with retaining walls either side and a bin at the bottom.
 * Local frame: x along the river (centred on the slipway), z out towards the river.
 */
export function buildSlipway(jump) {
  const m = materials();
  const side = jump.side === 'north' ? 1 : -1;
  const s0 = jump.s;
  const group = new THREE.Group();
  const ground = (lx, lz) => groundHeight(s0 + lx, Math.max(0, lz), side);
  const HW = SLIP_HALF, START = -16, SLOPE = 0.2;
  const rampY = (z) => WALL_TOP - (z - START) * SLOPE;
  // where the ramp meets the beach
  let zFoot = 0;
  for (let z = 0; z < 60; z += 0.25) { if (rampY(z) <= ground(0, z) + 0.05) { zFoot = z; break; } zFoot = z; }

  const pos = [], col = [], uv = [];
  const c = new THREE.Color();
  const push = (p, hex, u, v) => { pos.push(...p); c.set(hex); col.push(c.r, c.g, c.b); uv.push(u, v); };
  const quad = (a, b, cc, d, hexA, hexB, us = 2) => {
    // a-b bottom edge, d-c top edge
    const U = (p) => [(p[0] + p[2]) / us, p[1] / us];
    for (const [p, h] of [[a, hexA], [b, hexA], [cc, hexB], [a, hexA], [cc, hexB], [d, hexB]]) push(p, h, ...U(p));
  };
  const zs = [];
  for (let z = START; z < zFoot; z += 1) zs.push(z);
  zs.push(zFoot);
  // ramp surface: dry setts up top, darker and slimier towards the bottom
  for (let i = 0; i < zs.length - 1; i++) {
    const z0 = zs[i], z1 = zs[i + 1];
    const tone = (z) => (z < 0 ? '#8d8a80' : rampY(z) > 2.6 ? '#6f6d64' : '#4f5444');
    const a = [-HW, rampY(z0), z0], b = [HW, rampY(z0), z0], cc = [HW, rampY(z1), z1], d = [-HW, rampY(z1), z1];
    for (const [p, h] of [[a, tone(z0)], [d, tone(z1)], [cc, tone(z1)], [a, tone(z0)], [cc, tone(z1)], [b, tone(z0)]]) push(p, h, p[0] / 1.5, p[2] / 1.5);
  }
  // retaining walls (land side) and kerbs (beach side) along both edges
  for (const x of [-HW - 0.3, HW + 0.3]) {
    for (let i = 0; i < zs.length - 1; i++) {
      const z0 = zs[i], z1 = zs[i + 1];
      const top0 = z0 < 0 ? WALL_TOP + 1.1 : rampY(z0) + 0.6, top1 = z1 < 0 ? WALL_TOP + 1.1 : rampY(z1) + 0.6;
      const bot0 = Math.min(rampY(z0), ground(x, z0)) - 0.3, bot1 = Math.min(rampY(z1), ground(x, z1)) - 0.3;
      for (const dx of [-0.3, 0.3]) {
        const X = x + dx;
        quad([X, bot0, z0], [X, bot1, z1], [X, top1, z1], [X, top0, z0], '#5d6249', '#b4ae9d');
      }
      // cap
      quad([x - 0.3, top0, z0], [x + 0.3, top0, z0], [x + 0.3, top1, z1], [x - 0.3, top1, z1], '#c3bdab', '#c3bdab');
    }
  }
  // face of the ramp's end and the wall returns either side of the gap
  quad([-HW, ground(0, zFoot) - 0.4, zFoot], [HW, ground(0, zFoot) - 0.4, zFoot], [HW, rampY(zFoot), zFoot], [-HW, rampY(zFoot), zFoot], '#4f5444', '#6f6d64');
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const mat = m.slip || (m.slip = surfaceMaterial(makeStoneBlockTexture(), { side: THREE.DoubleSide }));
  const mesh = new THREE.Mesh(g, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);

  const bx = HW + 1.5, bz = Math.max(1.2, zFoot - 1.5);
  const { bin, lid } = makeBin(m, side);
  bin.position.set(bx, ground(bx, bz), bz);
  group.add(bin);
  placeOnWall(group, s0, side);
  const binWorld = new THREE.Vector3();
  bin.getWorldPosition(binWorld);

  return {
    group,
    name: jump.name,
    side,
    s: s0,
    kind: 'slipway',
    bin: { x: binWorld.x, z: binWorld.z, radius: 0.65, lid },
    arrival: { s: s0 + HW + 4, w: zFoot + 2 },
    blockers: [mesh],
    blocks(s, w, sideQ, pad = 0) {
      if (sideQ !== side) return false;
      const ls = s - s0;
      if (Math.abs(ls) < HW + 0.6 + pad && w < zFoot + 0.2 + pad) return true;
      return Math.hypot(ls - bx, w - bz) < 0.65 + pad;
    },
  };
}
