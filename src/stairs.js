// River stairs down the embankment wall, each with a BAG DROP bin at the foot.
// Built in a local frame: +x downstream along the wall, +z out towards the river.
import * as THREE from 'three';
import { boxUV, heightGradient, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeStoneBlockTexture, makeSoftTexture } from './textures.js';
import { WALL_TOP, groundHeight } from './terrain.js';
import { toWorld, headingAt, bankAt } from './river.js';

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

  // steps descend along +x from the top of the wall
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
    const step = new THREE.Mesh(g, m.stone);
    step.castShadow = step.receiveShadow = true;
    group.add(step);
    x += TREAD;
    i++;
  }
  const x1 = x;

  // iron handrail on the river side
  const railLen = Math.hypot(x1, WALL_TOP - top);
  const rail = new THREE.Mesh(verticalGradient(boxUV(new THREE.BoxGeometry(railLen, 0.05, 0.05), 0.5), '#1f2622', '#3a4640'), m.metal);
  rail.position.set(x1 / 2, (WALL_TOP + top) / 2 + 0.95, WIDTH - 0.05);
  rail.rotation.z = -Math.atan2(WALL_TOP - top, x1);
  group.add(rail);
  for (let px = 0.4; px < x1; px += 1.4) {
    const y = WALL_TOP + (top - WALL_TOP) * (px / x1);
    const post = new THREE.Mesh(verticalGradient(boxUV(new THREE.BoxGeometry(0.05, 1, 0.05), 0.5), '#1f2622', '#3a4640'), m.metal);
    post.position.set(px, y + 0.45, WIDTH - 0.05);
    group.add(post);
  }

  // BAG DROP bin at the foot of the stairs
  const bx = x1 + 1.6, bz = 1.1;
  const bin = new THREE.Group();
  const body = new THREE.Mesh(verticalGradient(boxUV(new THREE.BoxGeometry(0.7, 1.05, 0.75), 0.6), '#173d26', '#2f7046'), m.soft);
  body.position.y = 0.55;
  const lid = new THREE.Mesh(
    verticalGradient(boxUV(new THREE.BoxGeometry(0.76, 0.08, 0.82).translate(0, 0, 0.41), 0.6), '#12301e', '#245a37'),
    m.soft,
  );
  lid.position.set(0, 1.12, -0.41); // hinge along the back edge
  bin.add(body, lid);
  for (const sx of [-1, 1]) {
    const wheel = new THREE.Mesh(
      verticalGradient(boxUV(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 8).rotateZ(Math.PI / 2), 0.3), '#111111', '#333333'),
      m.soft,
    );
    wheel.position.set(0.32 * sx, 0.12, -0.32);
    bin.add(wheel);
  }
  const post = new THREE.Mesh(verticalGradient(boxUV(new THREE.BoxGeometry(0.08, 1.6, 0.08), 0.5), '#2b2b2b', '#4a4a4a'), m.metal);
  post.position.set(0.75, 0.8, 0);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.4), m.sign);
  sign.position.set(0.75, 1.5, 0.05);
  if (side < 0) sign.scale.x = -1; // undo the mirror below so the lettering reads correctly
  bin.add(post, sign);
  bin.position.set(bx, ground(bx, bz), bz);
  bin.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  group.add(bin);

  // place the local frame on the wall: origin on the wall line at s0, +z towards the river
  const wallD = side * bankAt(s0, side);
  const [wx, wz] = toWorld(s0, wallD);
  group.position.set(wx, 0, wz);
  group.rotation.y = headingAt(s0);
  if (side < 0) group.scale.z = -1; // on the south bank the river lies to the north (local -z)
  group.updateMatrixWorld(true);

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
