// Hand-built landmarks that OpenStreetMap footprints can't describe.
// Currently: the London Eye on the South Bank.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeSoftTexture, makeGlassFacadeTexture } from './textures.js';
import { RIVER, toRiver, frameAt, bankAt, toWorld } from './river.js';
import { WALL_TOP } from './terrain.js';
import { glowPoints, onNightLevel } from './lamps.js';
import { addMoreLandmarks } from './landmarks2.js';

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
  for (const m of [frame, pods]) { m.geometry.computeVertexNormals(); m.castShadow = false; g.add(m); }
  // at dusk the rim glows blue and the capsules light up
  const rim = [], podLights = [];
  for (let i = 0; i < 160; i++) {
    const a = (i / 160) * Math.PI * 2;
    for (const z of [-3, 3]) rim.push([Math.cos(a) * R, HUB + Math.sin(a) * R, z]);
  }
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2 + 0.05;
    podLights.push([Math.cos(a) * (R + 2.6), HUB + Math.sin(a) * (R + 2.6) - 1, 0]);
  }
  g.add(glowPoints(rim, 'eye'), glowPoints(podLights, 'eyepod'));
  // the white frame washes blue with its LED lighting after dark
  frame.material.emissive = new THREE.Color('#2f7fd8');
  pods.material.emissive = new THREE.Color('#d8ecff');
  onNightLevel((L) => { frame.material.emissiveIntensity = L * 0.9; pods.material.emissiveIntensity = L * 0.5; });
  return g;
}

/** The Shard: a tapering glass spire of eight leaning facets, splitting open at the top. */
function shard() {
  const g = new THREE.Group();
  const H = 306, R = 30;
  const body = new THREE.ConeGeometry(R, H * 0.92, 8, 6, true);
  body.translate(0, (H * 0.92) / 2, 0);
  body.scale(1, 1, 0.8);
  boxUV(body, 4);
  verticalGradient(body, '#7f95a6', '#cfdde6', 0.03);
  const glass = surfaceMaterial(makeGlassFacadeTexture(), { roughness: 0.25, metalness: 0.3, side: THREE.DoubleSide });
  const m = new THREE.Mesh(body, glass);
  m.castShadow = false;
  g.add(m);
  // the shards at the top lean outwards and don't quite meet
  const tips = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const t = new THREE.ConeGeometry(3.2, 34, 3).translate(0, 17, 0);
    t.rotateZ(Math.cos(a) * 0.06).rotateX(Math.sin(a) * 0.06);
    t.translate(Math.cos(a) * 3, H * 0.86, Math.sin(a) * 2.4);
    tips.push(prep(t, '#9fb4c4', '#e6eef2'));
  }
  const tm = new THREE.Mesh(mergeGeometries(tips), glass);
  g.add(tm);
  return g;
}

/** Four clock faces for Elizabeth Tower (Big Ben): white dials, gilded surrounds, black hands. */
function clockFaces(tangentAngle) {
  const g = new THREE.Group();
  const soft = makeSoftTexture();
  const mat = surfaceMaterial(soft, { roughness: 0.5 });
  const lit = new THREE.MeshBasicMaterial({ color: '#f4efdc' });
  // the dials glow warm amber after dark
  const day = new THREE.Color('#f4efdc'), night = new THREE.Color('#ffd680');
  onNightLevel((L) => lit.color.copy(day).lerp(night, L));
  const parts = [];
  const dials = [];
  const now = new Date();
  const hA = ((now.getHours() % 12) + now.getMinutes() / 60) / 12 * Math.PI * 2;
  const mA = (now.getMinutes() / 60) * Math.PI * 2;
  for (let k = 0; k < 4; k++) {
    const yaw = tangentAngle + (k * Math.PI) / 2;
    const face = new THREE.Group();
    face.rotation.y = yaw;
    // gilded square surround and the dial, set just proud of the tower face (tower ~12 m wide)
    parts.push({ g: new THREE.BoxGeometry(8.4, 8.4, 0.3).translate(0, 0, 6.15), yaw, a: '#8a6a1f', b: '#d8b04a' });
    dials.push({ g: new THREE.CircleGeometry(3.5, 24).translate(0, 0, 6.32), yaw });
    parts.push({ g: new THREE.BoxGeometry(0.35, 2.4, 0.1).translate(0, 1.1, 6.4).rotateZ(-hA), yaw, a: '#141414', b: '#2a2a2a', pivot: true });
    parts.push({ g: new THREE.BoxGeometry(0.22, 3.2, 0.1).translate(0, 1.5, 6.42).rotateZ(-mA), yaw, a: '#141414', b: '#2a2a2a', pivot: true });
  }
  const geo = parts.map((p) => prep(p.g.rotateY(p.yaw), p.a, p.b));
  g.add(new THREE.Mesh(mergeGeometries(geo), mat));
  g.add(new THREE.Mesh(mergeGeometries(dials.map((d) => d.g.rotateY(d.yaw))), lit));
  return g;
}

/**
 * The SIS Building at Vauxhall Cross ("MI6"): a stepped, ziggurat-like pile in cream stone with
 * bands of deep green glass, rising in terraces from the river with twin towers either side.
 * Built with local x along the river and the river at local -z.
 */
function sisBuilding() {
  const CREAM = ['#cfc3a2', '#efe6cc'];
  const GLASS = ['#1f4a3f', '#3f7a66'];
  const stone = [], glass = [];
  const B = (list, w, h, d, x, y, z, c) => list.push(prep(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), c[0], c[1]));
  // the river-front podium and terrace
  B(stone, 96, 6, 26, 0, 0, -26, CREAM);
  // central terraces stepping up and back from the river
  for (let i = 0; i < 6; i++) {
    const w = 64 - i * 7, z0 = -20 + i * 6.5, h = 10 + i * 6.5;
    B(stone, w, h, 40 - z0, 0, 0, (z0 + 40) / 2, CREAM);
    // a band of green glass across each terrace front, and a cornice above it
    B(glass, w - 3, 2.6, 0.6, 0, h - 4.2, z0 - 0.2, GLASS);
    B(stone, w + 0.8, 0.7, 1.4, 0, h - 0.7, z0 + 0.4, CREAM);
  }
  // twin side towers with their own stepped tops
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const w = 20 - i * 3, h = 30 + i * 6, x = sx * (34 - i * 1.5);
      B(stone, w, h, 34 - i * 4, x, 0, 18 + i * 2, CREAM);
      B(glass, w - 2, 2.4, 0.6, x, h - 4, 1 + i * 4 - 0.2, GLASS);
    }
    // tall green-glazed slots up the tower corners
    B(glass, 1.2, 36, 1.2, sx * 44, 4, 2, GLASS);
  }
  // rows of green windows on the river-facing walls of the podium
  for (let x = -44; x <= 44; x += 4) B(glass, 2.2, 3, 0.4, x, 1.6, -39.2, GLASS);
  const g = new THREE.Group();
  const sm = new THREE.Mesh(mergeGeometries(stone), surfaceMaterial(makeSoftTexture(), { roughness: 0.75 }));
  const gm = new THREE.Mesh(mergeGeometries(glass), surfaceMaterial(makeGlassFacadeTexture(), { roughness: 0.2, metalness: 0.35 }));
  for (const m of [sm, gm]) { m.geometry.computeVertexNormals(); m.castShadow = false; m.receiveShadow = true; g.add(m); }
  return g;
}
export const SIS = { lat: 51.48718, lon: -0.12422 };

export function buildLandmarks(scene) {
  // MI6, on the south bank by Vauxhall Bridge
  {
    const [mx, mz] = proj(SIS.lat, SIS.lon);
    const r = toRiver(mx, mz, {});
    const f = frameAt(r.s);
    // set it back from the wall a little, facing straight across the river
    const [x, z] = toWorld(r.s, -(bankAt(r.s, -1) + 42));
    const sis = sisBuilding();
    sis.position.set(x, WALL_TOP - 0.3, z);
    sis.rotation.y = Math.atan2(-f.tz, f.tx);
    scene.add(sis);
  }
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

  // the Shard, by London Bridge
  const [sx, sz] = proj(51.5045, -0.0865);
  const sh = shard();
  sh.position.set(sx, WALL_TOP - 0.5, sz);
  sh.rotation.y = 0.35;
  scene.add(sh);

  // Big Ben's clock faces, about 55 m up Elizabeth Tower, squared to the river
  const [bx, bz] = proj(51.50073, -0.12465);
  const br = toRiver(bx, bz, {});
  const bf = frameAt(br.s);
  const clocks = clockFaces(Math.atan2(bf.tx, bf.tz));
  clocks.position.set(bx, WALL_TOP + 55, bz);
  scene.add(clocks);

  // St Paul's, Tate Modern, Oxo Tower, Parliament + Elizabeth Tower, Battersea, Somerset House, the Gherkin
  addMoreLandmarks(scene);

  return { eye, s };
}
