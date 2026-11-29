// Night lights: everything that lights up at dusk goes through here. Lights are drawn as glowing
// point sprites (one draw call per batch, no real light sources, so they cost almost nothing),
// faded in by setNightLevel() as the sun goes down.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, verticalGradient, surfaceMaterial } from './geometry.js';
import { makeSoftTexture } from './textures.js';
import { toWorld, bankAt, headingAt, RIVER } from './river.js';
import { WALL_TOP } from './terrain.js';

let sprite = null;
function glowSprite() {
  if (!sprite) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    sprite = new THREE.CanvasTexture(c);
  }
  return sprite;
}

const glowMats = new Map();
/** A shared glowing-point material: kind picks colour and size. */
export function glowMaterial(kind = 'lamp') {
  if (!glowMats.has(kind)) {
    const spec = {
      lamp: { color: '#ffd890', size: 3.2 },     // street lamps
      bulb: { color: '#fff4d8', size: 1.3 },     // strings of bulbs (Albert Bridge)
      eye: { color: '#6fc4ff', size: 6 },        // the London Eye's blue rim
      eyepod: { color: '#f0f8ff', size: 5 },
      warm: { color: '#ffc070', size: 1.4 },     // houseboat portholes, pier lights
    }[kind];
    const m = new THREE.PointsMaterial({
      color: spec.color, size: spec.size, map: glowSprite(), transparent: true, opacity: Math.min(1, level * 1.1),
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false,
    });
    glowMats.set(kind, m);
  }
  return glowMats.get(kind);
}

/** A batch of glowing points at the given [x, y, z] positions (in the parent's local space). */
export function glowPoints(positions, kind = 'lamp') {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions.flat(), 3));
  const p = new THREE.Points(g, glowMaterial(kind));
  p.frustumCulled = false;
  p.renderOrder = 3;
  p.visible = level > 0.01;
  points.add(p);
  p.userData.glow = true;
  p.addEventListener?.('removed', () => points.delete(p));
  return p;
}

const points = new Set();
const extraFns = [];
let level = 0;
/** Register something else to fade with the night level (window glow, the Eye's rim...). */
export function onNightLevel(fn) { extraFns.push(fn); fn(level); }
/** 0 = broad daylight, 1 = fully lit dusk. */
export function setNightLevel(L) {
  if (Math.abs(L - level) < 0.004) return;
  level = L;
  for (const m of glowMats.values()) m.opacity = Math.min(1, L * 1.1);
  for (const p of points) {
    if (!p.parent) { points.delete(p); continue; }
    p.visible = L > 0.01;
  }
  for (const fn of extraFns) fn(L);
}
export const nightLevel = () => level;

// ------------------------------------------------------------------ embankment lamps
let postMat = null;
const lampSpots = (s0, s1, side) => {
  const out = [];
  const EVERY = 28;
  for (let s = Math.ceil(s0 / EVERY) * EVERY; s < s1; s += EVERY) {
    if (RIVER.bridges.some((b) => Math.abs(b.s - s) < 30)) continue;
    out.push(s);
  }
  return out;
};

/**
 * Cast-iron lamp standards along the top of the river wall for one stretch of one bank,
 * merged into one mesh, plus their glowing lanterns. (Victoria Embankment's are the famous ones.)
 */
export function buildLamps(s0, s1, side) {
  if (!postMat) postMat = surfaceMaterial(makeSoftTexture(), { roughness: 0.5, metalness: 0.4 });
  const parts = [];
  const lights = [];
  const xz = [0, 0];
  for (const s of lampSpots(s0, s1, side)) {
    toWorld(s, side * (bankAt(s, side) + 0.7), xz);
    const yaw = headingAt(s);
    const post = [
      new THREE.CylinderGeometry(0.11, 0.2, 4.2, 6).translate(0, WALL_TOP + 2.1, 0),
      new THREE.CylinderGeometry(0.26, 0.3, 0.5, 6).translate(0, WALL_TOP + 0.25, 0),
      new THREE.BoxGeometry(0.42, 0.55, 0.42).translate(0, WALL_TOP + 4.5, 0),
      new THREE.ConeGeometry(0.34, 0.35, 4).rotateY(Math.PI / 4).translate(0, WALL_TOP + 4.95, 0),
    ];
    for (const g of post) {
      g.rotateY(yaw).translate(xz[0], 0, xz[1]);
      boxUV(g, 0.6);
      verticalGradient(g, '#1a1f1c', '#3a4440', 0.03);
      parts.push(g.index ? g.toNonIndexed() : g);
    }
    lights.push([xz[0], WALL_TOP + 4.5, xz[1]]);
  }
  const group = new THREE.Group();
  if (!parts.length) return group;
  const mesh = new THREE.Mesh(mergeGeometries(parts), postMat);
  mesh.geometry.computeVertexNormals();
  mesh.castShadow = true;
  group.add(mesh, glowPoints(lights, 'lamp'));
  return group;
}
