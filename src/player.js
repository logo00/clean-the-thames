// Low-poly mudlark: boots, waterproof trousers, jacket, hi-vis vest, beanie, and a sack on the back.
// The look is chosen on the start screen: skin tone, hair colour, and Woman / Man / Other
// (Other is a non-gendered figure: neutral build, hair tucked under the beanie bar a short fringe).
import * as THREE from 'three';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeClothTexture, makeSoftTexture } from './textures.js';

export const SKIN_TONES = ['#f2d3bd', '#e3b58f', '#c9946b', '#a86f4c', '#7d4e33', '#4f3123'];
export const HAIR_COLOURS = ['#1e1b19', '#4a3221', '#7a3a1f', '#c9a45a', '#9a958c'];
export const BODIES = [
  { id: 'woman', label: 'Woman' },
  { id: 'man', label: 'Man' },
  { id: 'other', label: 'Other' },
];
export const DEFAULT_LOOK = { body: 'other', skin: SKIN_TONES[2], hair: HAIR_COLOURS[1] };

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

  // Legs pivot at the hip so they can swing.
  const legs = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(b.hip * side, 0.86, 0);
    const leg = part(new THREE.BoxGeometry(b.legW, 0.62, 0.18), '#2e3a2c', '#3f4d3a', cloth);
    leg.position.y = -0.31 - 0.08;
    hip.add(leg);
    const boot = part(new THREE.BoxGeometry(0.18, 0.2, 0.3), '#1d1f1c', '#3a3b34', soft);
    boot.position.set(0, -0.78, 0.05);
    hip.add(boot);
    body.add(hip);
    legs.push(hip);
  }

  const torso = part(new THREE.BoxGeometry(b.torso, 0.58, 0.26), '#2f4256', '#3d556d', cloth);
  torso.position.y = 1.15;
  body.add(torso);
  const vest = part(new THREE.BoxGeometry(b.torso + 0.02, 0.34, 0.28), '#c9a61c', '#e8cf3a', cloth);
  vest.position.y = 1.2;
  body.add(vest);

  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(b.shoulder * side, 1.4, 0);
    const arm = part(new THREE.BoxGeometry(0.13, 0.56, 0.14), '#2a3b4d', '#3d556d', cloth);
    arm.position.y = -0.28;
    shoulder.add(arm);
    const glove = part(new THREE.BoxGeometry(0.12, 0.12, 0.12), '#5a3d1f', '#7a5a33', soft);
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

  const hat = part(new THREE.BoxGeometry(0.27, 0.13, 0.27), '#7a2323', '#a63a32', cloth);
  hat.position.y = 1.73;
  body.add(hat);

  // the collecting sack on the back
  const bag = part(new THREE.IcosahedronGeometry(0.22, 0), '#6f6142', '#a8966a', cloth, 0.4);
  bag.scale.set(1, 1.2, 0.75);
  bag.position.set(0, 1.12, -0.25);
  body.add(bag);

  return { legs, arms, bag };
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
