// Find chances and the saved progress (bag, totals, finds cabinet).
import { FINDS } from './items.js';

const SAVE_KEY = 'clean-the-thames:save:v1';
export const BAG_CAPACITY = 200; // 200 paper/foil, 100 plastic bits or cans, or 25 bottles / large plastic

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
export function rollFind(totalTrash, rand = Math.random, regionBias = {}, depth = 0) {
  const luck = Math.log1p(totalTrash);
  // scraping (depth 1) and digging (depth 2) reach older layers
  const older = [1, 2.2, 4.5][depth] ?? 1;
  // Older = rarer, and anything from before the mid-1800s is genuinely rare.
  // Each find carries its era's weight (times its own `w`, default 1).
  const tierWeight = {
    modern: 1,
    everyday: 1,
    georgian: (0.035 + 0.01 * luck) * Math.sqrt(older),
    elizabethan: (0.004 + 0.005 * luck) * (regionBias.elizabethan ?? 1) * older,
    medieval: (0.0025 + 0.0035 * luck) * (regionBias.medieval ?? 1) * older,
    roman: (0.001 + 0.002 * luck) * (regionBias.roman ?? 1) * older,
  };
  const weighted = FINDS.map((f) => [f, tierWeight[f.tier] * (f.w ?? 1)]);
  const total = weighted.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [f, w] of weighted) {
    r -= w;
    if (r <= 0) return f;
  }
  return FINDS[0];
}

/**
 * Where you are changes what turns up. Roman London (Londinium) centred on the north bank
 * around London Bridge; Elizabethan Bankside and the City are richer in Tudor finds; the medieval
 * City waterfront (Queenhithe to Billingsgate), Southwark and Westminster for medieval ones.
 * Upstream reaches (Putney to Chelsea) were villages and fields in those periods.
 */
export function regionBias(s, side, landmarks) {
  const near = (centre, spread) => (centre == null ? 0 : Math.exp(-(((s - centre) / spread) ** 2)));
  return {
    roman: 0.35 + 4.5 * near(landmarks.londonBridge, 900) * (side > 0 ? 1.3 : 0.8),
    elizabethan: 0.6 + 2.4 * near(landmarks.bankside, 1100),
    medieval: 0.4 + 3 * near(landmarks.queenhithe, 1000) * (side > 0 ? 1.2 : 0.9) + 1.2 * near(landmarks.westminster, 500),
  };
}

// ------------------------------------------------------------ reputation and permits
// Modelled loosely on the Port of London Authority's foreshore permits: anyone can help clean up,
// a Standard Permit allows searching and scraping the surface, and an experienced mudlark's permit
// allows digging deeper. Here, reputation earned by cleaning and reporting finds unlocks them.
export const PERMITS = [
  // The Port of London Authority issues two foreshore permits. The Standard Permit comes through once
  // you've cleared two bags of litter, and covers all searching: picking up, scraping and digging.
  // (The PLA also issues a few Creative Permits, for collecting finds of no value to use in artwork;
  // they're mentioned in the game but aren't part of it.)
  { name: 'No permit yet', rep: 0, can: 'Pick up litter. Anything else stays where it lies.' },
  { name: 'Standard Permit', rep: null, can: 'Search the foreshore: pick up finds, scrape and dig. Backfill every hole.' },
];
/** Reputation doesn't earn permits: the Standard Permit comes from clearing litter. */
export function permitFor(rep, held = 0) {
  return Math.min(held, 1);
}

/** Finds over 300 years old are reported to the Finds Liaison Officer. */
export const MUST_REPORT = new Set(['elizabethan', 'medieval', 'roman']);
export const REPORT_REP = { georgian: 4, elizabethan: 12, medieval: 18, roman: 30 };

/** Condition of a find as it comes out of the mud. */
export const CONDITIONS = ['Fragment', 'Worn', 'Good', 'Excellent'];
export function rollCondition(rand = Math.random, depth = 0) {
  // deeper, undisturbed ground keeps things in better shape
  const r = rand() + depth * 0.08;
  return r < 0.35 ? 0 : r < 0.72 ? 1 : r < 0.94 ? 2 : 3;
}

function blank() {
  return { totalTrash: 0, bag: [], found: {}, spotted: {}, emptied: 0, position: null, look: null, rep: 0, permit: 0 };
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
