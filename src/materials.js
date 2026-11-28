// Shared materials for small objects (trash, finds), created once.
import * as THREE from 'three';
import { surfaceMaterial } from './geometry.js';
import { makeSoftTexture, makeGrainTexture, makeWoodTexture, makeClothTexture, makePatternTexture } from './textures.js';
import * as F from './finds-textures.js';
import { BRAND_LABELS } from './brands.js';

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
    // minor finds
    flowblue: surfaceMaterial(F.flowBlueTexture(), { roughness: 0.3, side: THREE.DoubleSide }),
    floral: surfaceMaterial(F.floralPrintTexture(), { roughness: 0.3, side: THREE.DoubleSide }),
    keiller: surfaceMaterial(F.keillerTexture(), { roughness: 0.35, side: THREE.DoubleSide }),
    botanic: surfaceMaterial(F.botanicTexture(), { roughness: 0.25, side: THREE.DoubleSide }),
    banded: surfaceMaterial(F.bandedTexture(), { roughness: 0.3, side: THREE.DoubleSide }),
    border: surfaceMaterial(F.borderPrintTexture(), { roughness: 0.3, side: THREE.DoubleSide }),
    majolica: surfaceMaterial(F.majolicaTexture(), { roughness: 0.2, side: THREE.DoubleSide }),
    london: surfaceMaterial(F.letteredTexture('LONDON', '#c9bea5', '#7a6e58'), { roughness: 0.8, side: THREE.DoubleSide }),
    atlas: surfaceMaterial(F.letteredTexture('ATLAS', '#8a4a22', '#d8b48a'), { roughness: 0.35, side: THREE.DoubleSide }),
    pepper: surfaceMaterial(F.pepperTexture(), { roughness: 0.3 }),
    seaglass: surfaceMaterial(soft, { roughness: 0.85, transparent: true, opacity: 0.88 }),
    zebra: surfaceMaterial(F.zebraTexture(), { roughness: 0.6, side: THREE.DoubleSide }),
  };
  // branded litter: one material per parody label
  for (const [k, make] of Object.entries(BRAND_LABELS)) {
    const metal = k.endsWith('Can');
    const bottle = k === 'koolaBottle' || k === 'luckyade';
    cache[`brand_${k}`] = surfaceMaterial(make(), metal
      ? { roughness: 0.4, metalness: 0.45 }
      : bottle ? { roughness: 0.2, transparent: true, opacity: 0.9 } : { roughness: 0.5, side: THREE.DoubleSide });
  }
  return cache;
}
