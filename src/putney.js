// Putney, where the game begins: the home of London rowing. Along Putney Embankment, upstream of
// the bridge on the south bank, a row of rowing clubs keep their boats: eights and sculls racked on
// trestles by the river, club flags flying, and a broad gravel "hard" running down to the water
// where crews launch. At either end of Putney Bridge stand the old parish churches: St Mary's,
// Putney, on the south bank and All Saints, Fulham, on the north, beside Bishop's Park.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeSoftTexture, makeStoneBlockTexture, makeClothTexture } from './textures.js';
import { RIVER, toWorld, toRiver, bankAt, headingAt } from './river.js';
import { WALL_TOP, groundHeight } from './terrain.js';
import { mulberry32 } from './noise.js';

const KX = 111320 * Math.cos((51.49 * Math.PI) / 180), KZ = 110574;
const proj = (lat, lon) => [(lon + 0.15) * KX, -(lat - 51.49) * KZ];

const prep = (g, a, b, uv = 1) => { boxUV(g, uv); verticalGradient(g, a, b, 0.03); return g.index ? g.toNonIndexed() : g; };

// club colours (invented clubs, in the spirit of the real ones along the Embankment)
const CLUBS = [['#1f3f8f', '#ffffff'], ['#8a1c1c', '#e8c040'], ['#1f6a3a', '#ffffff'], ['#5a2a7a', '#e8e0d0'],
  ['#0f2a4a', '#c8201e'], ['#c86a1a', '#1a1a1a'], ['#2a7aa0', '#e8e8e0'], ['#7a1a3a', '#2a5a9a']];

/** An eight (or a sculling boat) lying upside down: a long, slim hull with a pale underside. */
function hull(len, beam, col) {
  // a closed, flattened tube along x: slim and shallow, like a racing shell
  const g = new THREE.CylinderGeometry(beam / 2, beam / 2, len, 8, 6, false);
  g.rotateZ(Math.PI / 2);
  g.scale(1, 0.5, 1);
  // pinch the ends to points
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = Math.abs(p.getX(i)) / (len / 2);
    const k = 1 - Math.pow(t, 3) * 0.92;
    p.setY(i, p.getY(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  return prep(g, '#e8e4da', col, 2); // club colour on the upturned hull
}

export function buildPutney(scene) {
  if (!RIVER.length) return null;
  const group = new THREE.Group();
  const soft = surfaceMaterial(makeSoftTexture(), { roughness: 0.55 });
  const stone = surfaceMaterial(makeStoneBlockTexture());
  const cloth = surfaceMaterial(makeClothTexture(), { side: THREE.DoubleSide });
  const r = mulberry32(4711);
  const xz = [0, 0];
  const sBridge = RIVER.sPutney;
  const side = -1; // Putney Embankment is on the south bank
  const at = (s, inland) => toWorld(s, side * (bankAt(s, side) + inland), xz);

  // ---- boats racked on trestles along the top of the Embankment
  const wood = [], hulls = [], flagPoles = [], flags = [];
  for (let s = 70; s < sBridge - 40; s += 9 + r() * 5) {
    if (RIVER.jumps.some((j) => j.side === 'south' && Math.abs(j.s - s) < 10)) continue;
    const club = CLUBS[Math.floor((s / 60) % CLUBS.length)];
    at(s, 3.2);
    const yaw = headingAt(s);
    const eight = r() < 0.6;
    const len = eight ? 17 : 8.2, beam = eight ? 0.6 : 0.32;
    const place = (g) => g.rotateY(yaw).translate(xz[0], WALL_TOP, xz[1]);
    // two trestles (A-frames) and the boat on top
    for (const dx of [-len * 0.28, len * 0.28]) {
      for (const dz of [-0.35, 0.35]) wood.push(place(prep(new THREE.BoxGeometry(0.08, 1.05, 0.08).rotateX(dz > 0 ? -0.3 : 0.3).translate(dx, 0.5, dz), '#5a4a36', '#8a7a5a')));
      wood.push(place(prep(new THREE.BoxGeometry(0.1, 0.08, 0.9).translate(dx, 1.0, 0), '#5a4a36', '#8a7a5a')));
    }
    hulls.push(place(hull(len, beam, club[0]).translate(0, 1.16, 0)));
    // a club flag every few boats
    if (r() < 0.3) {
      at(s + 3, 5.5);
      flagPoles.push(prep(new THREE.CylinderGeometry(0.05, 0.07, 7, 6).translate(xz[0], WALL_TOP + 3.5, xz[1]), '#d8d8d4', '#ffffff'));
      const f = new THREE.PlaneGeometry(1.6, 1).translate(0.8, 0, 0);
      const fc = new Float32Array(f.attributes.position.count * 3);
      const c0 = new THREE.Color(club[0]), c1 = new THREE.Color(club[1]);
      for (let i = 0; i < f.attributes.position.count; i++) {
        const c = f.attributes.position.getY(i) > 0 ? c0 : c1; // two-colour flag, top and bottom
        fc.set([c.r, c.g, c.b], i * 3);
      }
      f.setAttribute('color', new THREE.BufferAttribute(fc, 3));
      f.rotateY(yaw + 1.2).translate(xz[0], WALL_TOP + 6.3, xz[1]);
      flags.push(f);
    }
  }
  const mergeTo = (list, mat) => { if (!list.length) return; const m = new THREE.Mesh(mergeGeometries(list), mat); m.geometry.computeVertexNormals(); m.castShadow = true; m.receiveShadow = true; group.add(m); return m; };
  mergeTo(wood, soft);
  mergeTo(hulls, soft);
  mergeTo(flagPoles, soft);
  const flagMesh = mergeTo(flags, cloth);
  if (flagMesh) flagMesh.castShadow = false;

  // ---- a couple of sculling boats left on the gravel by the slipways, and launching trestles
  const shore = [];
  for (const j of RIVER.jumps.filter((x) => x.side === 'south' && x.s < sBridge + 100)) {
    for (let k = 0; k < 2; k++) {
      const s = j.s + 6 + k * 3, w = 5 + r() * 4;
      toWorld(s, side * (bankAt(s, side) - w), xz);
      const g = hull(8.2, 0.32, CLUBS[Math.floor(r() * CLUBS.length)][0]);
      g.rotateY(headingAt(s) + (r() - 0.5) * 0.4).translate(xz[0], groundHeight(s, w, side) + 0.12, xz[1]);
      shore.push(g);
    }
  }
  mergeTo(shore, soft);

  // ---- the University Boat Race start: a stone post on the Embankment marked U.B.R.
  {
    at(Math.max(40, sBridge - 300), 1.2);
    const post = prep(new THREE.BoxGeometry(0.35, 0.9, 0.35).translate(xz[0], WALL_TOP + 0.45, xz[1]), '#9a958a', '#c9c4b6', 0.5);
    mergeTo([post], stone);
  }

  // ---- the two churches at the ends of Putney Bridge
  // churches stand at either end of the bridge: snapped to their own bank (the map's lat/lon can
  // land in the river), set back a little from the wall
  const church = (lat, lon, h, w, a, b, bank, setback) => {
    const rv = toRiver(...proj(lat, lon), {});
    const [x, z] = toWorld(rv.s, bank * (bankAt(rv.s, bank) + setback));
    const yaw = headingAt(rv.s);
    const parts = [
      new THREE.BoxGeometry(w, h, w).translate(0, h / 2, 0),                    // the tower
      new THREE.BoxGeometry(w + 0.6, 0.8, w + 0.6).translate(0, h, 0),          // parapet
      new THREE.BoxGeometry(w * 0.55, 0.3, w * 0.12).translate(0, h * 0.72, w / 2 + 0.05), // belfry louvres
      new THREE.BoxGeometry(w * 3.2, h * 0.42, w * 1.6).translate(-w * 2, h * 0.21, 0), // the nave
      new THREE.BoxGeometry(w * 3.2, 0.6, w * 1.7).rotateX(0).translate(-w * 2, h * 0.44, 0),
    ];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(new THREE.ConeGeometry(0.35, 2.2, 4).translate(sx * w * 0.45, h + 1.5, sz * w * 0.45)); // pinnacles
    const geo = mergeGeometries(parts.map((g) => prep(g, a, b, 3)));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, stone);
    m.position.set(x, WALL_TOP - 0.4, z);
    m.rotation.y = yaw;
    m.castShadow = true;
    group.add(m);
  };
  church(51.46705, -0.21363, 22, 6, '#8a8272', '#c2b9a4', -1, 22);   // St Mary's, Putney (south)
  church(51.46963, -0.21226, 29, 7, '#7a7466', '#b8b09c', 1, 28);    // All Saints, Fulham (north)

  scene.add(group);
  return group;
}
