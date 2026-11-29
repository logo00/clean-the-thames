// Low-poly mudlark: boots, waterproof trousers, jacket, hi-vis vest, beanie, and a sack on the back.
// The look is chosen on the start screen: skin tone, hair colour, and Woman / Man / Other
// (Other is a non-gendered figure: neutral build, hair tucked under the beanie bar a short fringe).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeClothTexture, makeSoftTexture } from './textures.js';

export const SKIN_TONES = ['#f2d3bd', '#e3b58f', '#c9946b', '#a86f4c', '#7d4e33', '#4f3123'];
export const HAIR_COLOURS = ['#1e1b19', '#4a3221', '#7a3a1f', '#c9a45a', '#9a958c'];
export const BODIES = [
  { id: 'woman', label: 'Woman' },
  { id: 'man', label: 'Man' },
  { id: 'other', label: 'Other' },
];
// protective gloves: always worn on the foreshore
export const GLOVES = [
  { id: 'yellow', label: 'Yellow', colors: ['#c9a01f', '#f2d040'] },
  { id: 'black', label: 'Black', colors: ['#141414', '#353535'] },
];
export const DEFAULT_LOOK = { body: 'other', skin: SKIN_TONES[2], hair: HAIR_COLOURS[1], gloves: 'yellow' };

const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();

let MATS = null;
function mats() {
  if (!MATS) MATS = { cloth: surfaceMaterial(makeClothTexture()), soft: surfaceMaterial(makeSoftTexture()) };
  return MATS;
}

function part(geo, bottom, top, mat, uvScale = 0.5) {
  boxUV(geo, uvScale);
  verticalGradient(geo, bottom, top, 0.04);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

// build differences: torso width, shoulder spread, hip spread
const BUILD = {
  woman: { torso: 0.4, shoulder: 0.27, hip: 0.1, legW: 0.15 },
  man: { torso: 0.47, shoulder: 0.305, hip: 0.115, legW: 0.165 },
  other: { torso: 0.43, shoulder: 0.285, hip: 0.11, legW: 0.16 },
};

/** Fill `body` with the figure for this look. Returns the parts the animation needs. */
function buildFigure(body, look) {
  const { cloth, soft } = mats();
  const b = BUILD[look.body] || BUILD.other;
  const skin = look.skin, hair = look.hair;
  // you wear a hi-vis vest over a navy jacket; other mudlarks dress in field greens and browns
  // clean-up volunteers wear green tabards and carry litter pickers; the walk's guide wears tweed
  const field = look.outfit === 'field';
  const volunteer = look.outfit === 'volunteer';
  const guide = look.outfit === 'guide';
  const walker = look.outfit === 'walker'; // people on the guided walk, in everyday coats
  const O = field
    ? { legs: ['#4a3a28', '#6a5438'], jacket: ['#3f4a2a', '#5a6a3a'], sleeve: ['#3a4426', '#54623a'], hat: ['#5a4630', '#7a6040'] }
    : volunteer ? { legs: ['#22262c', '#343a42'], jacket: ['#232a38', '#2f3a4e'], sleeve: ['#232a38', '#2f3a4e'], hat: ['#1f5a32', '#2f7a46'] }
    : walker ? { legs: ['#2a2e36', '#3e4450'], jacket: [shade(look.coat || '#5a6a7a', 0.75), look.coat || '#5a6a7a'], sleeve: [shade(look.coat || '#5a6a7a', 0.7), look.coat || '#5a6a7a'], hat: [shade(look.coat || '#5a6a7a', 0.6), shade(look.coat || '#5a6a7a', 0.85)] }
    : guide ? { legs: ['#3a3428', '#524a3a'], jacket: ['#5a4430', '#7a6046'], sleeve: ['#54402c', '#745a42'], hat: ['#3a2e22', '#5a4a36'] }
    : { legs: ['#2e3a2c', '#3f4d3a'], jacket: ['#2f4256', '#3d556d'], sleeve: ['#2a3b4d', '#3d556d'], hat: ['#7a2323', '#a63a32'] };

  // Legs pivot at the hip so they can swing.
  const legs = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(b.hip * side, 0.86, 0);
    const leg = part(new THREE.BoxGeometry(b.legW, 0.62, 0.18), O.legs[0], O.legs[1], cloth);
    leg.position.y = -0.31 - 0.08;
    hip.add(leg);
    const boot = part(new THREE.BoxGeometry(0.18, 0.2, 0.3), '#1d1f1c', '#3a3b34', soft);
    boot.position.set(0, -0.78, 0.05);
    hip.add(boot);
    body.add(hip);
    legs.push(hip);
  }

  const torso = part(new THREE.BoxGeometry(b.torso, 0.58, 0.26), O.jacket[0], O.jacket[1], cloth);
  torso.position.y = 1.15;
  body.add(torso);
  if (volunteer) {
    const tabard = part(new THREE.BoxGeometry(b.torso + 0.03, 0.46, 0.285), '#2a8a44', '#46b864', cloth);
    tabard.position.y = 1.16;
    body.add(tabard);
  } else if (guide) {
    const scarf = part(new THREE.BoxGeometry(b.torso * 0.8, 0.07, 0.29), '#8a2a2a', '#b84040', cloth);
    scarf.position.y = 1.42;
    body.add(scarf);
  } else if (!field && !walker) {
    const vest = part(new THREE.BoxGeometry(b.torso + 0.02, 0.34, 0.28), '#c9a61c', '#e8cf3a', cloth);
    vest.position.y = 1.2;
    body.add(vest);
  } else {
    // a waxed jacket's pockets and collar
    for (const sx of [-1, 1]) {
      const pocket = part(new THREE.BoxGeometry(0.12, 0.1, 0.02), '#2f3820', '#4a5630', cloth);
      pocket.position.set(sx * b.torso * 0.25, 1.0, 0.135);
      body.add(pocket);
    }
    const collar = part(new THREE.BoxGeometry(b.torso * 0.75, 0.06, 0.28), '#5a4630', '#7a6040', cloth);
    collar.position.y = 1.43;
    body.add(collar);
  }

  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(b.shoulder * side, 1.4, 0);
    const arm = part(new THREE.BoxGeometry(0.13, 0.56, 0.14), O.sleeve[0], O.sleeve[1], cloth);
    arm.position.y = -0.28;
    shoulder.add(arm);
    const gc = (GLOVES.find((g) => g.id === look.gloves) || GLOVES[0]).colors;
    const glove = part(new THREE.BoxGeometry(0.13, 0.14, 0.13), gc[0], gc[1], soft);
    glove.position.y = -0.6;
    shoulder.add(glove);
    body.add(shoulder);
    arms.push(shoulder);
  }

  // neck and head in the chosen skin tone, with simple eyes
  const neck = part(new THREE.BoxGeometry(0.11, 0.06, 0.11), shade(skin, 0.85), shade(skin, 0.9), soft);
  neck.position.y = 1.46;
  body.add(neck);
  const head = part(new THREE.BoxGeometry(0.24, 0.26, 0.24), shade(skin, 0.88), skin, soft);
  head.position.y = 1.59;
  body.add(head);
  for (const side of [-1, 1]) {
    const eye = part(new THREE.BoxGeometry(0.035, 0.03, 0.01), '#1b1b1b', '#2b2b2b', soft);
    eye.position.set(0.055 * side, 1.6, 0.121);
    body.add(eye);
  }

  // hair showing below the beanie
  const H = (w, h, d, x, y, z) => {
    const m = part(new THREE.BoxGeometry(w, h, d), shade(hair, 0.8), hair, soft);
    m.position.set(x, y, z);
    body.add(m);
  };
  if (look.body === 'woman') {
    H(0.25, 0.36, 0.06, 0, 1.52, -0.12);            // long hair down the back
    H(0.035, 0.2, 0.2, -0.125, 1.58, -0.01);        // side locks
    H(0.035, 0.2, 0.2, 0.125, 1.58, -0.01);
  } else if (look.body === 'man') {
    H(0.255, 0.07, 0.255, 0, 1.655, -0.005);        // short back and sides
    H(0.03, 0.08, 0.06, -0.122, 1.6, 0.03);         // sideburns
    H(0.03, 0.08, 0.06, 0.122, 1.6, 0.03);
  } else {
    H(0.24, 0.035, 0.03, 0, 1.675, 0.11);           // a short fringe; the rest tucked under the hat
  }

  const hat = part(new THREE.BoxGeometry(0.27, 0.13, 0.27), O.hat[0], O.hat[1], cloth);
  hat.position.y = 1.73;
  body.add(hat);
  let detector = null;
  if (field) {
    // wide-brimmed hat
    const brim = part(new THREE.CylinderGeometry(0.26, 0.26, 0.02, 10), O.hat[0], O.hat[1], cloth);
    brim.position.y = 1.67;
    body.add(brim);
    // metal detector held out in front: shaft, control box and search coil, swept side to side
    // Built from explicit points so every piece joins up: the group sits at the hand (so it sweeps
    // about the wrist), an arm cuff behind it, the shaft runs from the cuff through the grip down to
    // a yoke on top of the search coil, which lies flat just above the ground.
    detector = new THREE.Group();
    detector.position.set(b.shoulder * 0.9, 0.84, 0.14);
    const P = (x, y, z) => new THREE.Vector3(x, y, z);
    const rod = (a, c, r) => {
      const d = new THREE.Vector3().subVectors(c, a);
      const g = new THREE.CylinderGeometry(r, r, d.length(), 6);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
      g.translate((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2);
      return g;
    };
    const cuff = P(0, 0.1, -0.16);   // rests against the forearm
    const grip = P(0, 0, 0);          // in the hand
    const coilC = P(0, -0.8, 0.72);   // centre of the search coil, a few cm off the ground
    const yokeTop = P(0, -0.74, 0.66);
    const along = (t) => new THREE.Vector3().lerpVectors(cuff, yokeTop, t);
    detector.add(
      part(rod(cuff, yokeTop, 0.013), '#2a2a2a', '#5a5a5a', soft),                                // the shaft, end to end
      part(rod(P(0, 0.05, -0.08), P(0, -0.05, 0.08), 0.022), '#141414', '#2a2a2a', soft),         // foam grip
      part(new THREE.BoxGeometry(0.09, 0.03, 0.11).translate(cuff.x, cuff.y + 0.02, cuff.z), '#1b1b1b', '#3a3a3a', soft), // arm cuff
      part(new THREE.BoxGeometry(0.08, 0.06, 0.12).translate(along(0.22).x, along(0.22).y + 0.035, along(0.22).z), '#1b1b1b', '#3a3a3a', soft), // control box on the shaft
      part(new THREE.BoxGeometry(0.03, 0.08, 0.04).translate(yokeTop.x, (yokeTop.y + coilC.y) / 2 + 0.01, yokeTop.z + 0.02), '#2a2a2a', '#5a5a5a', soft), // yoke down to the coil
      part(new THREE.TorusGeometry(0.13, 0.02, 4, 14).rotateX(Math.PI / 2).translate(coilC.x, coilC.y, coilC.z), '#1b1b1b', '#3a3a3a', soft),  // the coil ring
      part(new THREE.CylinderGeometry(0.115, 0.115, 0.012, 14).translate(coilC.x, coilC.y, coilC.z), '#2a2a2a', '#4a4a4a', soft),              // coil cover plate
      part(rod(along(0.25), P(0, coilC.y + 0.03, coilC.z - 0.1), 0.004), '#111111', '#222222', soft),  // the cable down the shaft
    );
    body.add(detector);
  } else if (volunteer) {
    // a long-handled litter picker, held pointing down at the mud
    detector = new THREE.Group();
    detector.position.set(b.shoulder, 0.85, 0.08);
    detector.add(
      part(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 5).rotateX(0.35).translate(0, -0.35, 0.16), '#8a8a86', '#c9c9c4', soft),
      part(new THREE.BoxGeometry(0.06, 0.08, 0.04).translate(0, 0.1, 0), '#c8601a', '#f0904a', soft),
      part(new THREE.BoxGeometry(0.05, 0.06, 0.02).translate(0, -0.8, 0.32), '#2a2a2a', '#4a4a4a', soft),
    );
    body.add(detector);
  } else if (guide) {
    const brim = part(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 10), O.hat[0], O.hat[1], cloth);
    brim.position.y = 1.67;
    body.add(brim);
    // a little flag on a pole, held up so the group can follow it
    detector = new THREE.Group();
    detector.position.set(b.shoulder, 1.0, 0.05);
    detector.add(
      part(new THREE.CylinderGeometry(0.012, 0.012, 1.4, 5).translate(0, 0.55, 0), '#5a4a36', '#8a7a5a', soft),
      part(new THREE.BoxGeometry(0.02, 0.22, 0.3).translate(0, 1.15, 0.15), '#1f6a9a', '#3f9ad0', cloth),
    );
    body.add(detector);
  }

  // the collecting sack on the back
  const bag = part(new THREE.IcosahedronGeometry(0.22, 0), '#6f6142', '#a8966a', cloth, 0.4);
  bag.scale.set(1, 1.2, 0.75);
  bag.position.set(0, 1.12, -0.25);
  body.add(bag);

  mergeStatic(body, bag);
  return { legs, arms, bag, detector };
}

/** Merge the figure's fixed parts (torso, head, hat, hair…) into one mesh per material. */
function mergeStatic(body, keep) {
  const byMat = new Map();
  for (const c of [...body.children]) {
    if (!c.isMesh || c === keep) continue;
    c.updateMatrix();
    const g = c.geometry.clone().applyMatrix4(c.matrix);
    const list = byMat.get(c.material) || [];
    list.push(g.index ? g.toNonIndexed() : g);
    byMat.set(c.material, list);
    body.remove(c);
    c.geometry.dispose();
  }
  for (const [mat, list] of byMat) {
    const m = new THREE.Mesh(mergeGeometries(list), mat);
    m.castShadow = true;
    body.add(m);
  }
}

export function buildPlayer(scene, look = DEFAULT_LOOK) {
  const root = new THREE.Group();     // positioned on the ground
  const body = new THREE.Group();     // rotates to face the walking direction
  body.rotation.order = 'YXZ';        // yaw first, then lean forward in its own frame
  root.add(body);
  let parts = buildFigure(body, look);
  let bagFill = 0;
  scene.add(root);

  let phase = 0;
  const api = {
    root,
    body,
    get bag() { return parts.bag; },
    get detector() { return parts.detector; },
    /** Change skin / hair / body type. */
    setLook(next) {
      for (const c of [...body.children]) {
        body.remove(c);
        c.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      }
      parts = buildFigure(body, { ...DEFAULT_LOOK, ...next });
      api.setBagFill(bagFill);
    },
    /**
     * speed01: 0 = standing, 1 = full walk.
     * bend01: 0 = upright, 1 = fully bent to pick something up.
     */
    animate(dt, speed01, bend01 = 0) {
      const { legs, arms } = parts;
      phase += dt * (5 + speed01 * 4) * (speed01 > 0.02 ? 1 : 0);
      const swing = Math.sin(phase) * 0.6 * speed01 * (1 - bend01);
      legs[0].rotation.x = swing - bend01 * 0.5;
      legs[1].rotation.x = -swing - bend01 * 0.5;
      arms[0].rotation.x = -swing * 0.8 - bend01 * 1.3;
      arms[1].rotation.x = swing * 0.8 - bend01 * 0.9;
      body.rotation.x = bend01 * 0.75;
      body.position.y = Math.abs(Math.cos(phase)) * 0.04 * speed01 - bend01 * 0.12;
    },
    /** 0 = empty bag, 1 = full */
    setBagFill(f) {
      bagFill = f;
      const s = 0.65 + f * 0.75;
      parts.bag.scale.set(s, 1.2 * s, 0.75 * s);
      parts.bag.position.z = -0.2 - f * 0.08;
    },
  };
  return api;
}
