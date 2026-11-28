// Geometry helpers shared by every polygon model: world-space UVs and colour gradients.
import * as THREE from 'three';

const _c = new THREE.Color();

/**
 * Box-project UVs from world-ish coordinates so textures keep a constant scale
 * no matter how big the mesh is. `scale` = metres per texture repeat.
 * Call after the geometry is in its final local position.
 */
export function boxUV(geometry, scale = 2) {
  const pos = geometry.attributes.position;
  geometry.computeVertexNormals();
  const nrm = geometry.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i)), az = Math.abs(nrm.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = x; v = z; }
    else if (ax >= az) { u = z; v = y; }
    else { u = x; v = y; }
    uv[i * 2] = u / scale;
    uv[i * 2 + 1] = v / scale;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/**
 * Vertex-colour gradient by height. `stops` = [[y, hex], ...] sorted by y.
 * `jitter` adds a tiny per-vertex tone variation so big faces aren't flat.
 */
export function heightGradient(geometry, stops, jitter = 0.03, seed = 1) {
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cols = stops.map(([y, hex]) => [y, new THREE.Color(hex)]);
  let s = seed;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    let k = 0;
    while (k < cols.length - 1 && y > cols[k + 1][0]) k++;
    const [y0, c0] = cols[k];
    const [y1, c1] = cols[Math.min(k + 1, cols.length - 1)];
    const t = y1 === y0 ? 0 : Math.max(0, Math.min(1, (y - y0) / (y1 - y0)));
    _c.copy(c0).lerp(c1, t);
    s = (s * 16807) % 2147483647;
    const j = 1 + ((s / 2147483647) - 0.5) * 2 * jitter;
    colors[i * 3] = _c.r * j;
    colors[i * 3 + 1] = _c.g * j;
    colors[i * 3 + 2] = _c.b * j;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Simple bottom-to-top gradient across the geometry's own bounding box. */
export function verticalGradient(geometry, bottomHex, topHex, jitter = 0.03) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  return heightGradient(geometry, [[min.y, bottomHex], [max.y, topHex]], jitter);
}

/**
 * Nudge every vertex by a random offset (shared corners move together, so faces stay closed).
 * Turns perfect boxes / icosahedra into worn, irregular lumps.
 */
export function jitter(geometry, amount, seed = 1) {
  const pos = geometry.attributes.position;
  const offsets = new Map();
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let o = offsets.get(key);
    if (!o) { o = [rnd() * 2 * amount, rnd() * 2 * amount, rnd() * 2 * amount]; offsets.set(key, o); }
    pos.setXYZ(i, pos.getX(i) + o[0], pos.getY(i) + o[1], pos.getZ(i) + o[2]);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

/** Standard flat-shaded material: texture × vertex colours. */
export function surfaceMaterial(map, extra = {}) {
  return new THREE.MeshStandardMaterial({
    map,
    vertexColors: true,
    flatShading: true,
    roughness: 0.95,
    metalness: 0,
    ...extra,
  });
}
