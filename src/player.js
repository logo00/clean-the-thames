// Low-poly mudlark: boots, waterproof trousers, jacket, hi-vis vest, beanie, and a sack on the back.
import * as THREE from 'three';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeClothTexture, makeSoftTexture } from './textures.js';

function part(geo, bottom, top, mat, uvScale = 0.5) {
  boxUV(geo, uvScale);
  verticalGradient(geo, bottom, top, 0.04);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

export function buildPlayer(scene) {
  const cloth = surfaceMaterial(makeClothTexture());
  const soft = surfaceMaterial(makeSoftTexture());

  const root = new THREE.Group();     // positioned on the ground
  const body = new THREE.Group();     // rotates to face the walking direction
  body.rotation.order = 'YXZ';        // yaw first, then lean forward in its own frame
  root.add(body);

  // Legs pivot at the hip so they can swing.
  const legs = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(0.11 * side, 0.86, 0);
    const leg = part(new THREE.BoxGeometry(0.16, 0.62, 0.18), '#2e3a2c', '#3f4d3a', cloth);
    leg.position.y = -0.31 - 0.08;
    hip.add(leg);
    const boot = part(new THREE.BoxGeometry(0.18, 0.2, 0.3), '#1d1f1c', '#3a3b34', soft);
    boot.position.set(0, -0.78, 0.05);
    hip.add(boot);
    body.add(hip);
    legs.push(hip);
  }

  const torso = part(new THREE.BoxGeometry(0.44, 0.58, 0.26), '#2f4256', '#3d556d', cloth);
  torso.position.y = 1.15;
  body.add(torso);
  const vest = part(new THREE.BoxGeometry(0.46, 0.34, 0.28), '#c9a61c', '#e8cf3a', cloth);
  vest.position.y = 1.2;
  body.add(vest);

  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.29 * side, 1.4, 0);
    const arm = part(new THREE.BoxGeometry(0.13, 0.56, 0.14), '#2a3b4d', '#3d556d', cloth);
    arm.position.y = -0.28;
    shoulder.add(arm);
    const glove = part(new THREE.BoxGeometry(0.12, 0.12, 0.12), '#5a3d1f', '#7a5a33', soft);
    glove.position.y = -0.6;
    shoulder.add(glove);
    body.add(shoulder);
    arms.push(shoulder);
  }

  const head = part(new THREE.BoxGeometry(0.24, 0.26, 0.24), '#c99a7a', '#e0b494', soft);
  head.position.y = 1.59;
  body.add(head);
  const hat = part(new THREE.BoxGeometry(0.27, 0.13, 0.27), '#7a2323', '#a63a32', cloth);
  hat.position.y = 1.73;
  body.add(hat);

  // The collecting sack on the back (it will fill up in milestone 2).
  const bag = part(new THREE.IcosahedronGeometry(0.22, 0), '#6f6142', '#a8966a', cloth, 0.4);
  bag.scale.set(1, 1.2, 0.75);
  bag.position.set(0, 1.12, -0.25);
  body.add(bag);

  scene.add(root);

  let phase = 0;
  return {
    root,
    body,
    bag,
    /**
     * speed01: 0 = standing, 1 = full walk.
     * bend01: 0 = upright, 1 = fully bent to pick something up.
     */
    animate(dt, speed01, bend01 = 0) {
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
      const s = 0.65 + f * 0.75;
      bag.scale.set(s, 1.2 * s, 0.75 * s);
      bag.position.z = -0.2 - f * 0.08;
    },
  };
}
