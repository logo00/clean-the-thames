// Shared materials for small objects (trash, finds), created once.
import * as THREE from 'three';
import { surfaceMaterial } from './geometry.js';
import { makeSoftTexture, makeGrainTexture, makeWoodTexture, makeClothTexture, makePatternTexture } from './textures.js';

let cache = null;

export function sharedMaterials() {
  if (cache) return cache;
  const soft = makeSoftTexture();
  cache = {
    soft: surfaceMaterial(soft),
    plastic: surfaceMaterial(soft, { roughness: 0.55 }),
    glossy: surfaceMaterial(soft, { roughness: 0.3 }),
    glass: surfaceMaterial(soft, { roughness: 0.15, transparent: true, opacity: 0.82 }),
    metal: surfaceMaterial(soft, { roughness: 0.45, metalness: 0.55 }),
    grain: surfaceMaterial(makeGrainTexture()),
    wood: surfaceMaterial(makeWoodTexture()),
    cloth: surfaceMaterial(makeClothTexture()),
    blueware: surfaceMaterial(makePatternTexture('#2c4f8f', 71), { roughness: 0.35, side: THREE.DoubleSide }),
    delft: surfaceMaterial(makePatternTexture('#3a5fa8', 83), { roughness: 0.4, side: THREE.DoubleSide }),
    pottery: surfaceMaterial(soft, { roughness: 0.6, side: THREE.DoubleSide }),
    glaze: surfaceMaterial(soft, { roughness: 0.25, side: THREE.DoubleSide }),
  };
  return cache;
}
