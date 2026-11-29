// The world ends upstream of Putney and just past Tower Bridge. Rather than the river and the city
// simply stopping, a bank of thick river fog rolls in: layered fog curtains at each end, and the
// scene's fog closes right in as you get near.
import * as THREE from 'three';
import { RIVER, frameAt } from './river.js';

const LAYERS = 9;
const SPACING = 2.5; // the fog bank is 20 m deep (9 curtains, 2.5 m apart)

export function createEndFog(scene, { fogNear, fogFar }) {
  const mat = new THREE.MeshBasicMaterial({ color: '#c4ccc9', transparent: true, opacity: 0.32, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const ends = [
    { s: 0, inward: 1 },
    { s: RIVER.length, inward: -1 },
  ];
  const geo = new THREE.PlaneGeometry(2400, 320);
  geo.translate(0, 120, 0);
  for (const e of ends) {
    for (let i = 0; i < LAYERS; i++) {
      // the outermost curtain sits at the very end; the rest step inwards, thinning out
      const s = e.s + e.inward * i * SPACING;
      const f = frameAt(s);
      const m = new THREE.Mesh(geo, i === 0 ? mat.clone() : mat);
      if (i === 0) m.material.opacity = 0.95;
      m.position.set(f.x, -10, f.z);
      m.rotation.y = Math.atan2(f.tx, f.tz); // face along the river
      m.renderOrder = 4;
      scene.add(m);
    }
  }
  const curtains = scene.children.filter((o) => o.geometry === geo);
  return {
    /** Keep the fog curtains matched to the sky. (The scene's own fog stays as normal everywhere.) */
    update() {
      for (const c of curtains) c.material.color.copy(scene.fog.color);
    },
  };
}
