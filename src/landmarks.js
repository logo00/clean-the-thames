// Hand-built landmarks that OpenStreetMap footprints can't describe.
// Currently: the London Eye on the South Bank.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeSoftTexture, makeGlassFacadeTexture } from './textures.js';
import { RIVER, toRiver, frameAt, bankAt, toWorld } from './river.js';
import { WALL_TOP } from './terrain.js';

const ORIGIN = { lat: 51.49, lon: -0.15 };
const KX = 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const KZ = 110574;
const proj = (lat, lon) => [(lon - ORIGIN.lon) * KX, -(lat - ORIGIN.lat) * KZ];

function prep(g, a, b) {
  boxUV(g, 2);
  verticalGradient(g, a, b, 0.03);
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) n.deleteAttribute(k);
  return n;
}
const strut = (a, b, r, seg = 5) => {
  const d = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.CylinderGeometry(r, r, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
};

/** The London Eye: 120 m rim, 32 capsules, held up by an A-frame from the land side. */
function londonEye() {
  const R = 60, HUB = 69 + WALL_TOP;
  const white = [];
  // the wheel is built in the local x/y plane; local z points inland
  for (const z of [-3, 3]) white.push(prep(new THREE.TorusGeometry(R, 0.7, 5, 64).translate(0, HUB, z), '#c9ccce', '#f2f3f2'));
  for (const z of [-3, 3]) white.push(prep(new THREE.TorusGeometry(R - 4, 0.35, 4, 64).translate(0, HUB, z), '#c9ccce', '#f2f3f2'));
  white.push(prep(new THREE.CylinderGeometry(3.5, 3.5, 12, 12).rotateX(Math.PI / 2).translate(0, HUB, 0), '#a9adb0', '#e6e8e8'));
  const hub = new THREE.Vector3(0, HUB, 0);
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    for (const z of [-3, 3]) white.push(prep(strut(new THREE.Vector3(0, HUB, z * 0.6), new THREE.Vector3(Math.cos(a) * R, HUB + Math.sin(a) * R, z), 0.12, 3), '#d9dbdc', '#f2f3f2'));
    // cross-bracing between the two rims
    white.push(prep(strut(new THREE.Vector3(Math.cos(a) * R, HUB + Math.sin(a) * R, -3), new THREE.Vector3(Math.cos(a) * R, HUB + Math.sin(a) * R, 3), 0.25, 4), '#d9dbdc', '#f2f3f2'));
  }
  // A-frame legs from the ground, inland, up to the hub, plus back-stay cables
  for (const x of [-22, 22]) white.push(prep(strut(new THREE.Vector3(x, WALL_TOP, 58), hub.clone().setZ(4), 1.4, 8), '#c9ccce', '#eeeeec'));
  white.push(prep(strut(new THREE.Vector3(-22, WALL_TOP + 20, 50), new THREE.Vector3(22, WALL_TOP + 20, 50), 0.8, 6), '#c9ccce', '#eeeeec'));
  for (const x of [-30, 30]) white.push(prep(strut(hub.clone().setZ(5), new THREE.Vector3(x, WALL_TOP, 95), 0.15, 3), '#9a9ea0', '#c9ccce'));
  // the boarding platform at the bottom
  white.push(prep(new THREE.BoxGeometry(40, 1.2, 14).translate(0, WALL_TOP + 2, -2), '#8a8e90', '#c9ccce'));

  const caps = [];
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2 + 0.05;
    const r = R + 2.6;
    caps.push(prep(new THREE.IcosahedronGeometry(1, 1).scale(4, 2.4, 2.4).rotateY(Math.PI / 2).translate(Math.cos(a) * r, HUB + Math.sin(a) * r - 1, 0), '#7f95a6', '#d6e2ea'));
  }
  const soft = makeSoftTexture();
  const g = new THREE.Group();
  const frame = new THREE.Mesh(mergeGeometries(white), surfaceMaterial(soft, { roughness: 0.5, metalness: 0.3 }));
  const pods = new THREE.Mesh(mergeGeometries(caps), surfaceMaterial(makeGlassFacadeTexture(), { roughness: 0.25, metalness: 0.2 }));
  for (const m of [frame, pods]) { m.geometry.computeVertexNormals(); m.castShadow = true; g.add(m); }
  return g;
}

export function buildLandmarks(scene) {
  // London Eye: hub just behind the South Bank wall, wheel facing across the river
  const [ex, ez] = proj(51.5033, -0.1196);
  const r = toRiver(ex, ez, {});
  const s = r.s;
  const f = frameAt(s);
  const [x, z] = toWorld(s, -(bankAt(s, -1) + 8));
  const eye = londonEye();
  eye.position.set(x, 0, z);
  // local x along the river, local z inland (south bank: inland = -north normal)
  eye.rotation.y = Math.atan2(-f.tz, f.tx);
  if (RIVER.length) scene.add(eye);
  return { eye, s };
}
