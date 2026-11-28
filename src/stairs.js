// River stairs down the embankment wall, each with a clean-up bin at the foot.
// (In milestone 3 these also become jump points between stretches.)
import * as THREE from 'three';
import { boxUV, heightGradient, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeStoneBlockTexture, makeSoftTexture } from './textures.js';
import { STRETCH } from './foreshore.js';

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

export function buildRiverStairs(scene, foreshore, positions = [-60, 90]) {
  const stoneMat = surfaceMaterial(makeStoneBlockTexture());
  const softMat = surfaceMaterial(makeSoftTexture());
  const metalMat = surfaceMaterial(makeSoftTexture(), { metalness: 0.5, roughness: 0.5 });
  const signMat = new THREE.MeshStandardMaterial({ map: signTexture('BAG DROP\nempty here'), roughness: 0.8 });
  const group = new THREE.Group();
  const stairs = [];
  const bins = [];

  for (const x0 of positions) {
    // steps descend along +x from the top of the wall
    let i = 0;
    let x = x0;
    let top = STRETCH.wallTop;
    while (true) {
      top -= RISE;
      const ground = foreshore.heightAt(x + TREAD / 2, WIDTH / 2);
      if (top < ground + 0.05) break;
      const h = top - (ground - 0.3);
      const g = new THREE.BoxGeometry(TREAD + 0.02, h, WIDTH);
      g.translate(x + TREAD / 2, top - h / 2, WIDTH / 2);
      boxUV(g, 1.6);
      heightGradient(g, [[ground, '#4b5040'], [ground + 1.2, '#7d7b6c'], [STRETCH.wallTop, '#b9b3a1']], 0.05, i + 1);
      const step = new THREE.Mesh(g, stoneMat);
      step.castShadow = step.receiveShadow = true;
      group.add(step);
      x += TREAD;
      i++;
    }
    const x1 = x;

    // iron handrail on the river side
    const railLen = Math.hypot(x1 - x0, STRETCH.wallTop - top);
    const rail = new THREE.Mesh(
      verticalGradient(boxUV(new THREE.BoxGeometry(railLen, 0.05, 0.05), 0.5), '#1f2622', '#3a4640'),
      metalMat,
    );
    rail.position.set((x0 + x1) / 2, (STRETCH.wallTop + top) / 2 + 0.95, WIDTH - 0.05);
    rail.rotation.z = -Math.atan2(STRETCH.wallTop - top, x1 - x0);
    group.add(rail);
    for (let px = x0 + 0.4; px < x1; px += 1.4) {
      const t = (px - x0) / (x1 - x0);
      const y = STRETCH.wallTop + (top - STRETCH.wallTop) * t;
      const post = new THREE.Mesh(
        verticalGradient(boxUV(new THREE.BoxGeometry(0.05, 1, 0.05), 0.5), '#1f2622', '#3a4640'),
        metalMat,
      );
      post.position.set(px, y + 0.45, WIDTH - 0.05);
      group.add(post);
    }

    // clean-up bin at the foot of the stairs
    const bx = x1 + 1.6;
    const bz = 1.1;
    const by = foreshore.heightAt(bx, bz);
    const bin = new THREE.Group();
    const body = new THREE.Mesh(
      verticalGradient(boxUV(new THREE.BoxGeometry(0.7, 1.05, 0.75), 0.6), '#173d26', '#2f7046'),
      softMat,
    );
    body.position.y = 0.55;
    const lid = new THREE.Mesh(
      verticalGradient(boxUV(new THREE.BoxGeometry(0.76, 0.08, 0.82).translate(0, 0, 0.41), 0.6), '#12301e', '#245a37'),
      softMat,
    );
    lid.position.set(0, 1.12, -0.41); // hinge along the back edge
    bin.add(body, lid);
    for (const s of [-1, 1]) {
      const wheel = new THREE.Mesh(
        verticalGradient(boxUV(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 8).rotateZ(Math.PI / 2), 0.3), '#111', '#333'),
        softMat,
      );
      wheel.position.set(0.32 * s, 0.12, -0.32);
      bin.add(wheel);
    }
    const post = new THREE.Mesh(
      verticalGradient(boxUV(new THREE.BoxGeometry(0.08, 1.6, 0.08), 0.5), '#2b2b2b', '#4a4a4a'),
      metalMat,
    );
    post.position.set(0.75, 0.8, 0);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.4), signMat);
    sign.position.set(0.75, 1.5, 0.05);
    bin.add(post, sign);
    bin.position.set(bx, by, bz);
    bin.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    group.add(bin);

    stairs.push({ x0: x0 - 0.1, x1: x1 + 0.1, z1: WIDTH + 0.15 });
    bins.push({ x: bx, z: bz, radius: 0.65, mesh: bin, lid });
  }

  scene.add(group);

  return {
    bins,
    stairs,
    blockers: group.children.filter((c) => c.isMesh),
    /** true if (x, z) is inside a stair flight or a bin (with optional padding). */
    isBlocked(x, z, pad = 0) {
      for (const s of stairs) if (x > s.x0 - pad && x < s.x1 + pad && z < s.z1 + pad) return true;
      for (const b of bins) if (Math.hypot(x - b.x, z - b.z) < b.radius + pad) return true;
      return false;
    },
    nearestBin(x, z) {
      let best = null, bd = Infinity;
      for (const b of bins) { const d = Math.hypot(x - b.x, z - b.z); if (d < bd) { bd = d; best = b; } }
      return { bin: best, dist: bd };
    },
  };
}
