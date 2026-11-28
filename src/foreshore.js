// Milestone 1 test stretch: a straight piece of north-bank foreshore.
// Coordinates: x runs along the river, z runs from the river wall (z = 0) out into the river (+z).
// y is height in metres; y = 0 is the starting water level.
import * as THREE from 'three';
import { createNoise2D, fbm, smoothstep, clamp, mulberry32 } from './noise.js';
import { boxUV, heightGradient, surfaceMaterial, verticalGradient } from './geometry.js';
import {
  makeGrainTexture, makeStoneBlockTexture, makePavingTexture, makeWoodTexture,
} from './textures.js';

export const STRETCH = {
  length: 400,      // metres along the river (x from -200 to 200)
  depth: 90,        // metres of modelled bank out from the wall
  riverWidth: 240,  // distance to the far wall
  cell: 2,          // terrain polygon size in metres (big enough to read as low-poly facets)
  wallTop: 7,
};

const noise = createNoise2D(7);
const noise2 = createNoise2D(13);

/** Analytic bank height before it is baked into the polygon grid. */
function bankHeight(x, z) {
  // Profile: a slightly raised gravel shelf by the wall, a long gentle slope, then a steeper drop.
  let base;
  if (z < 4) base = 1.75 - z * 0.03;
  else if (z < 46) base = 1.63 - (z - 4) * 0.072;
  else base = 1.63 - 42 * 0.072 - (z - 46) * 0.12;
  base = Math.max(base, -5.5);

  // Broad undulations (ridges and shallow hollows), fading in from the wall.
  const broad = fbm(noise, x * 0.035, z * 0.05, 4) * 0.6;
  // Small lumps and pebble banks.
  const small = noise2(x * 0.3, z * 0.3) * 0.13;
  const wallFade = smoothstep(0, 3, z);
  return base + (broad + small) * wallFade;
}

export function buildForeshore(scene) {
  const { length, depth, riverWidth, cell, wallTop } = STRETCH;
  const nx = Math.round(length / cell);
  const nz = Math.round(depth / cell);
  const group = new THREE.Group();

  // ---------- Terrain grid ----------
  const heights = new Float32Array((nx + 1) * (nz + 1));
  const geo = new THREE.PlaneGeometry(length, depth, nx, nz);
  geo.rotateX(-Math.PI / 2);          // plane now lies in XZ, facing up
  geo.translate(0, 0, depth / 2);     // z from 0 (wall) to depth (river)
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = bankHeight(x, z);
    pos.setY(i, h);
    const gx = Math.round((x + length / 2) / cell);
    const gz = Math.round(z / cell);
    heights[gz * (nx + 1) + gx] = h;
  }
  boxUV(geo, 4);

  // Vertex colours: material patches + a wet-to-dry gradient.
  const colors = new Float32Array(pos.count * 3);
  const C = {
    mud: new THREE.Color('#6b5a45'),
    wetMud: new THREE.Color('#4a3e31'),
    gravel: new THREE.Color('#a0937c'),
    sand: new THREE.Color('#bba57f'),
    chalk: new THREE.Color('#d4cfc1'),
    weed: new THREE.Color('#58613f'),
  };
  const tmp = new THREE.Color();
  const rand = mulberry32(3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const patch = fbm(noise2, x * 0.06 + 40, z * 0.08, 3);
    const fine = noise(x * 0.5 + 9, z * 0.5);
    // gravel near the wall and on ridges, mud lower down, sand in streaks
    const gravelness = clamp(smoothstep(0.6, -0.6, (z - 18) / 18) + patch * 0.8, 0, 1);
    tmp.copy(C.mud).lerp(C.gravel, gravelness);
    if (patch < -0.32) tmp.lerp(C.sand, smoothstep(-0.32, -0.5, patch));
    if (fine > 0.62 && z < 30) tmp.lerp(C.chalk, 0.5);
    // weed line just above the water and darker wet mud near / below it
    tmp.lerp(C.weed, smoothstep(0.9, 0.3, y) * smoothstep(-0.4, 0.2, y) * 0.35);
    tmp.lerp(C.wetMud, smoothstep(0.7, -1.2, y) * 0.75);
    // gentle overall gradient: lighter towards the wall
    const lift = 0.9 + smoothstep(30, 0, z) * 0.15 + (rand() - 0.5) * 0.06;
    colors[i * 3] = tmp.r * lift;
    colors[i * 3 + 1] = tmp.g * lift;
    colors[i * 3 + 2] = tmp.b * lift;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const grain = makeGrainTexture();
  const terrain = new THREE.Mesh(geo, surfaceMaterial(grain));
  terrain.receiveShadow = true;
  group.add(terrain);

  // Riverbed beyond the modelled bank, out to the far wall.
  const bedGeo = new THREE.PlaneGeometry(length, riverWidth - depth + 2, 40, 20);
  bedGeo.rotateX(-Math.PI / 2);
  bedGeo.translate(0, -5.5, depth - 1 + (riverWidth - depth + 2) / 2);
  boxUV(bedGeo, 4);
  heightGradient(bedGeo, [[-6, '#3d342a'], [-5, '#4a3e31']]);
  group.add(new THREE.Mesh(bedGeo, surfaceMaterial(grain)));

  // ---------- River wall (embankment) ----------
  const stone = makeStoneBlockTexture();
  const wallStops = [
    [-1, '#3f4634'],   // slimy green-black at the foot
    [1.2, '#5d6249'],  // algae band
    [2.6, '#8a8676'],  // tide mark
    [4.0, '#a9a493'],
    [wallTop, '#bdb7a5'],
  ];
  const wallGeo = new THREE.PlaneGeometry(length, wallTop + 1, 80, 8);
  wallGeo.translate(0, (wallTop + 1) / 2 - 1, 0); // y from -1 to wallTop, facing +z
  boxUV(wallGeo, 3);
  heightGradient(wallGeo, wallStops, 0.04);
  const wall = new THREE.Mesh(wallGeo, surfaceMaterial(stone));
  wall.receiveShadow = true;
  group.add(wall);

  // Walkway on top of the embankment.
  const paving = makePavingTexture();
  const walkGeo = new THREE.PlaneGeometry(length, 14, 40, 2);
  walkGeo.rotateX(-Math.PI / 2);
  walkGeo.translate(0, wallTop, -7);
  boxUV(walkGeo, 2.5);
  heightGradient(walkGeo, [[wallTop - 1, '#9d998e'], [wallTop + 1, '#aaa59a']], 0.05);
  group.add(new THREE.Mesh(walkGeo, surfaceMaterial(paving)));

  // Parapet along the top of the wall.
  const parGeo = new THREE.BoxGeometry(length, 1.1, 0.6, 80, 1, 1);
  parGeo.translate(0, wallTop + 0.55, -0.3);
  boxUV(parGeo, 3);
  heightGradient(parGeo, [[wallTop, '#8f8a7b'], [wallTop + 1.1, '#c3bdab']], 0.04);
  const parapet = new THREE.Mesh(parGeo, surfaceMaterial(stone));
  parapet.castShadow = true;
  group.add(parapet);

  // ---------- Far bank wall (seen across the water) ----------
  const farGeo = new THREE.PlaneGeometry(length, wallTop + 7, 40, 4);
  farGeo.translate(0, (wallTop + 7) / 2 - 6, 0);
  boxUV(farGeo, 3);
  heightGradient(farGeo, wallStops, 0.04);
  const far = new THREE.Mesh(farGeo, surfaceMaterial(stone));
  far.rotation.y = Math.PI;
  far.position.z = riverWidth;
  group.add(far);

  // ---------- Old timber: jetty stumps and campshed frames ----------
  // (Small loose debris lives in scatter.js.)
  const props = new THREE.Group();
  const r = mulberry32(17);
  const wood = makeWoodTexture();
  const woodMat = surfaceMaterial(wood);
  const addPost = (x, z, h, radius) => {
    const g = new THREE.CylinderGeometry(radius * 0.85, radius, h, 6);
    g.translate(0, h / 2 - 0.25, 0);
    boxUV(g, 1.2);
    verticalGradient(g, '#2f2a22', '#6e604c', 0.05);
    const m = new THREE.Mesh(g, woodMat);
    m.position.set(x, sampleGrid(heights, nx, x, z), z);
    m.rotation.set((r() - 0.5) * 0.12, r() * Math.PI, (r() - 0.5) * 0.15);
    m.castShadow = true;
    props.add(m);
  };
  // lines of jetty stumps running out from the wall
  for (const x0 of [-150, -84, -22, 38, 97, 160]) {
    const n = 6 + Math.floor(r() * 7);
    for (let i = 0; i < n; i++) {
      if (r() < 0.15) continue; // some have rotted away
      addPost(x0 + (r() - 0.5) * 0.6, 5 + i * 3.1, 0.5 + r() * 1.4, 0.15 + r() * 0.06);
    }
  }
  // low timber frames along the foot of the wall (campsheds), with a horizontal board
  for (const x0 of [-120, 10, 125]) {
    const len = 14 + r() * 10;
    for (let x = x0; x < x0 + len; x += 1.8) addPost(x, 2.2, 0.9 + r() * 0.3, 0.12);
    const g = new THREE.BoxGeometry(len, 0.28, 0.1);
    boxUV(g, 1.5);
    verticalGradient(g, '#3a3226', '#6a5c48', 0.05);
    const board = new THREE.Mesh(g, woodMat);
    board.position.set(x0 + len / 2, sampleGrid(heights, nx, x0 + len / 2, 2.2) + 0.35, 2.05);
    board.castShadow = true;
    props.add(board);
  }
  group.add(props);

  const blockers = [wall, parapet, far];

  scene.add(group);

  /** Ground height at any point (bilinear over the polygon grid). */
  function heightAt(x, z) {
    return sampleGrid(heights, nx, x, z);
  }

  /** Bake ground heights into a texture for the water shader (foam / depth). */
  function makeHeightTexture(res = 0.5) {
    const w = Math.round(length / res);
    const h = Math.round(riverWidth / res);
    const data = new Float32Array(w * h);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const x = -length / 2 + (i + 0.5) * res;
        const z = (j + 0.5) * res;
        data[j * w + i] = z <= depth ? heightAt(x, z) : -5.5;
      }
    }
    const tex = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.FloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    return { texture: tex, origin: new THREE.Vector2(-length / 2, 0), size: new THREE.Vector2(length, riverWidth) };
  }

  return { group, heightAt, makeHeightTexture, blockers };

  /** Exact height on the rendered triangles (matches PlaneGeometry's diagonal split). */
  function sampleGrid(hs, n, x, z) {
    const gx = clamp((x + length / 2) / cell, 0, n - 0.001);
    const gz = clamp(z / cell, 0, nz - 0.001);
    const ix = Math.floor(gx), iz = Math.floor(gz);
    const fx = gx - ix, fz = gz - iz;
    const row = n + 1;
    const h00 = hs[iz * row + ix];
    const h10 = hs[iz * row + ix + 1];
    const h01 = hs[(iz + 1) * row + ix];
    const h11 = hs[(iz + 1) * row + ix + 1];
    if (fx + fz <= 1) return h00 + (h10 - h00) * fx + (h01 - h00) * fz;
    return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  }
}
