// Find chances and the saved progress (bag, totals, finds cabinet).
import { FINDS } from './items.js';

const SAVE_KEY = 'clean-the-thames:save:v1';
export const BAG_CAPACITY = 30;

/**
 * Chance that picking up one piece of trash reveals a find underneath.
 * Grows with total trash collected: ~3% at the start, ~17% after 20 pieces, ~24% after 100.
 */
export function findChance(totalTrash) {
  return Math.min(0.32, 0.03 + 0.045 * Math.log1p(totalTrash));
}

/**
 * Pick which find. Rarer tiers become more likely as you collect more.
 * `regionBias` lets milestone 3 favour Roman finds near London Bridge, etc.
 */
export function rollFind(totalTrash, rand = Math.random, regionBias = {}) {
  const luck = Math.log1p(totalTrash);
  const tierWeight = {
    everyday: 1,
    notable: 0.12 + 0.03 * luck,
    elizabethan: (0.008 + 0.01 * luck) * (regionBias.elizabethan ?? 1),
    roman: (0.002 + 0.004 * luck) * (regionBias.roman ?? 1),
  };
  const weighted = FINDS.map((f) => [f, tierWeight[f.tier]]);
  const total = weighted.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [f, w] of weighted) {
    r -= w;
    if (r <= 0) return f;
  }
  return FINDS[0];
}

function blank() {
  return { totalTrash: 0, bag: [], found: {}, emptied: 0 };
}

export function loadProgress() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return blank();
    return { ...blank(), ...JSON.parse(raw) };
  } catch {
    return blank();
  }
}

export function saveProgress(p) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(p));
  } catch {
    /* private mode or storage full: progress just won't persist */
  }
}

export function resetProgress() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

export const bagFill = (p, volumeOf) => p.bag.reduce((s, id) => s + volumeOf(id), 0);
