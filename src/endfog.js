// The world ends upstream of Putney and just past Tower Bridge. Rather than the river and the city
// simply stopping, a bank of thick river fog rolls in: layered fog curtains at each end, and the
// scene's fog closes right in as you get near.
import * as THREE from 'three';
import { RIVER, frameAt } from './river.js';

const LAYERS = 9;
const SPACING = 28;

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
    /** Close the fog in as the player nears either end; keep curtain colours matched to the sky. */
    update(playerS) {
      const end = Math.min(playerS, RIVER.length - playerS);
      const k = THREE.MathUtils.clamp((end - 120) / 600, 0, 1); // 0 right at the end, 1 well away
      scene.fog.near = 30 + (fogNear - 30) * k;
      scene.fog.far = 220 + (fogFar - 220) * k;
      for (const c of curtains) c.material.color.copy(scene.fog.color);
    },
  };
}
