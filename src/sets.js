// Collection sets: groups of finds that make a story together. Completing one earns reputation.
// Also the fuller ID card a find gets once you've washed the mud off it at home.
import { FIND_BY_ID, TIERS } from './items.js';
import { CONDITIONS, MUST_REPORT } from './loot.js';

export const SETS = [
  { id: 'pottery', name: 'Pottery through the ages', reward: 30,
    text: 'Sherds from Roman Samian ware to Victorian transfer prints: two thousand years of London’s tableware.',
    finds: ['samian', 'medieval-jug', 'border-ware', 'delft', 'majolica', 'stoneware', 'willow-sherd', 'flow-blue', 'floral-print', 'border-print'] },
  { id: 'glass', name: 'Glass from the river', reward: 20,
    text: 'Bottles, marbles and frosted fragments, from Roman glass to a fizzy-drink marble.',
    finds: ['sea-glass', 'cobalt-glass', 'bottle-base', 'bottle-neck', 'codd-marble', 'ink-bottle', 'roman-glass'] },
  { id: 'coins', name: 'Small change', reward: 40,
    text: 'Coins and tokens dropped over two thousand years of buying and selling by the river.',
    finds: ['roman-coin', 'edward-penny', 'jetton', 'silver-sixpence', 'georgian-coin', 'lead-token'] },
  { id: 'dress', name: 'Lost from a coat', reward: 30,
    text: 'Pins, buckles, buttons and beads: the little things that fell off Londoners’ clothes.',
    finds: ['fibula', 'strap-end', 'medieval-buckle', 'tudor-pin', 'aglet', 'cloth-seal', 'shoe-buckle', 'button', 'trade-bead'] },
  { id: 'roman', name: 'Londinium', reward: 60,
    text: 'Traces of the Roman city that stood on the north bank: pottery, coins, tiles and brooches.',
    finds: ['samian', 'roman-coin', 'tegula', 'fibula', 'roman-nail', 'roman-glass', 'amphora'] },
  { id: 'complete', name: 'All in one piece', reward: 50,
    text: 'Bottles, jars and pots that came out of the mud whole. They’re much rarer than the broken pieces.',
    finds: ['whole-keiller', 'whole-jar', 'whole-ink', 'whole-bottle', 'whole-poison', 'whole-pepper', 'whole-majolica', 'whole-willow', 'whole-atlas'] },
].map((s) => ({ ...s, finds: s.finds.filter((id) => FIND_BY_ID[id]) }));

/** Sets newly completed by the finds in progress (not already rewarded). */
export function newlyCompletedSets(progress) {
  progress.sets ??= {};
  return SETS.filter((s) => !progress.sets[s.id] && s.finds.every((id) => progress.found[id]));
}

const MATERIAL = {
  soft: 'bone, clay or soft stone', pottery: 'fired clay (earthenware)', blueware: 'transfer-printed earthenware',
  glass: 'glass', seaglass: 'glass, tumbled by the tide', metal: 'metal: copper alloy, iron, lead or silver',
  glaze: 'glazed ceramic', glossy: 'glazed ceramic', grain: 'stone or shell', delft: 'tin-glazed earthenware',
  majolica: 'tin-glazed earthenware', flowblue: 'transfer-printed earthenware', floral: 'printed earthenware',
  border: 'printed earthenware', botanic: 'printed earthenware', banded: 'slipware', keiller: 'white stoneware',
  atlas: 'glass', london: 'stoneware', pepper: 'ceramic',
};
const RARITY = { modern: 'Very common', everyday: 'Common', georgian: 'Uncommon', elizabethan: 'Rare', medieval: 'Very rare', roman: 'Exceptionally rare' };
const TIPS = {
  modern: 'The foreshore is full of things like this: most of what you’ll see down here dates from the last 150 years.',
  everyday: 'Victorian London threw away an astonishing amount, and the river kept a good deal of it.',
  georgian: 'From the 1700s and early 1800s, when the river was crowded with ships and the docks were the busiest in the world.',
  elizabethan: 'From the age of Shakespeare’s Bankside theatres, when London was growing fast around the river.',
  medieval: 'From medieval London, when the river was the city’s main road and the only bridge was London Bridge.',
  roman: 'From Londinium, founded by the Romans around AD 47 on the north bank near today’s London Bridge.',
};

/** Rows for the fuller ID card of a washed find. */
export function idCard(def, rec) {
  const rows = [
    ['Date', def.era],
    ['Period', TIERS[def.tier].label],
    ['Material', MATERIAL[def.mat] || 'mixed'],
    ['Rarity', def.complete ? `${RARITY[def.tier]}, and complete: a rare survivor` : RARITY[def.tier]],
  ];
  if (rec?.best != null) rows.push(['Best condition', CONDITIONS[rec.best]]);
  if (rec?.where) rows.push(['First found', rec.where]);
  rows.push(['Recording', MUST_REPORT.has(def.tier) ? (rec?.reported ? 'Recorded with the Finds Liaison Officer' : 'Should be reported to the Finds Liaison Officer') : 'Not needed: yours to keep']);
  return { rows, tip: TIPS[def.tier] };
}
