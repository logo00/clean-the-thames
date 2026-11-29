// Goals: lifetime stats, achievements and daily challenges.
import { RIVER } from './river.js';
import { CURIOS, TRASH_BY_ID, FINDS } from './items.js';
import { mulberry32 } from './noise.js';

export function blankStats() {
  return {
    cleared: 0, litter: {}, byPlace: {}, eras: {}, bags: 0, distance: 0,
    tides: 0, scrapes: 0, digs: 0, drizzle: 0, visited: {}, bridges: {}, lowWater: false, completes: 0,
  };
}

/** The nearest bridge's name: a simple way to group litter by stretch of river. */
export function placeName(s) {
  let best = RIVER.bridges[0];
  for (const b of RIVER.bridges) if (Math.abs(b.s - s) < Math.abs(best.s - s)) best = b;
  return best.name.replace(/ Railway Bridge$| Bridge$/, '');
}

const reportedOf = (p, tier) => FINDS.filter((f) => f.tier === tier).reduce((t, f) => t + (p.found[f.id]?.reported || 0), 0);
const countOf = (st, id) => st.litter[id] || 0;

// ------------------------------------------------------------------ achievements
export const ACHIEVEMENTS = [
  { id: 'first', name: 'First piece', text: 'Clear your first piece of litter.', test: (p, st) => st.cleared >= 1 },
  { id: 'c100', name: 'A good start', text: 'Clear 100 pieces of litter.', test: (p, st) => st.cleared >= 100 },
  { id: 'c1000', name: 'River keeper', text: 'Clear 1,000 pieces of litter.', test: (p, st) => st.cleared >= 1000 },
  { id: 'bags10', name: 'Ten trips to the bin', text: 'Empty your bag 10 times.', test: (p, st) => st.bags >= 10 },
  { id: 'vapes', name: 'Vapes away', text: 'Pick up 25 disposable vapes and pods.', test: (p, st) => countOf(st, 'vape') + countOf(st, 'vapepod') >= 25 },
  { id: 'dogs', name: 'Good dog', text: 'Rescue 5 tennis balls.', test: (p, st) => countOf(st, 'tennisball') >= 5 },
  { id: 'eras', name: 'Through the ages', text: 'Find something from every era.', test: (p, st) => ['modern', 'everyday', 'georgian', 'elizabethan', 'medieval', 'roman'].every((t) => (st.eras[t] || 0) > 0) },
  { id: 'complete', name: 'All in one piece', text: 'Find a complete object.', test: (p, st) => st.completes >= 1 },
  { id: 'record', name: 'For the record', text: 'Report a find to the Finds Liaison Officer.', test: (p) => ['elizabethan', 'medieval', 'roman'].some((t) => reportedOf(p, t) > 0) },
  { id: 'roman', name: 'Londinium', text: 'Report a Roman find.', test: (p) => reportedOf(p, 'roman') > 0 },
  { id: 'nature', name: 'Nature notes', text: 'Spot every natural curiosity: shells, weed, feathers and driftwood.', test: (p) => CURIOS.filter((c) => !c.built).every((c) => p.spotted?.[c.id]) },
  { id: 'rubble', name: 'Reading the rubble', text: 'Spot every kind of brick, bone and ironwork the river turns up.', test: (p) => CURIOS.filter((c) => c.built).every((c) => p.spotted?.[c.id]) },
  { id: 'permit1', name: 'Licensed to scrape', text: 'Earn a Standard Permit.', test: (p) => (p.permit || 0) >= 1 },
  { id: 'rep300', name: 'Well known on the foreshore', text: 'Reach 300 reputation.', test: (p) => (p.rep || 0) >= 300 },
  { id: 'stairs10', name: 'Stair counter', text: 'Visit 10 different ways down to the foreshore.', test: (p, st) => Object.keys(st.visited).length >= 10 },
  { id: 'stairsAll', name: 'Every way down', text: 'Visit every access point from Putney to Tower Bridge.', test: (p, st) => Object.keys(st.visited).length >= RIVER.jumps.length },
  { id: 'bridges', name: 'Under every bridge', text: 'Walk the foreshore past all 20 bridges.', test: (p, st) => Object.keys(st.bridges).length >= RIVER.bridges.length },
  { id: 'walk10', name: 'Ten kilometres of mud', text: 'Walk 10 km on the foreshore.', test: (p, st) => st.distance >= 10000 },
  { id: 'drizzle', name: 'A soft day', text: 'Keep mudlarking through two minutes of drizzle.', test: (p, st) => st.drizzle >= 120 },
  { id: 'low', name: 'Low water', text: 'Be on the foreshore at the very bottom of the tide.', test: (p, st) => st.lowWater },
  { id: 'tides', name: 'Tide watcher', text: 'See the tide turn 4 times.', test: (p, st) => st.tides >= 4 },
];

// ------------------------------------------------------------------ daily challenges
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}
const CLASS_NAMES = { bit: 'plastic bits', can: 'cans', paper: 'pieces of light litter', tiny: 'tiny bits (wipes, butts, foil…)', bottle: 'bottles' };

/** Three challenges for the day, the same for everyone on that date. */
export function makeDaily(date) {
  const seed = date.split('-').reduce((t, x) => t * 37 + Number(x), 7);
  const r = mulberry32(seed);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const cls = pick(Object.keys(CLASS_NAMES));
  const n = cls === 'bottle' ? 8 + Math.floor(r() * 8) : 20 + Math.floor(r() * 30);
  const place = pick(RIVER.jumps);
  const options = [
    { type: 'class', cls, n, text: `Clear ${n} ${CLASS_NAMES[cls]}` },
    { type: 'place', place: place.name, s: place.s, side: place.side === 'north' ? 1 : -1, n: 25, text: `Clear 25 pieces of litter near ${place.name}` },
    { type: 'era', tier: pick(['georgian', 'georgian', 'elizabethan']), n: 1, text: '' },
    { type: 'bags', n: 2 + Math.floor(r() * 3), text: '' },
    { type: 'curio', id: pick(CURIOS).id, n: 1, text: '' },
    { type: 'scrape', n: 5, text: 'Scrape the foreshore 5 times (needs a Standard Permit)' },
  ];
  for (const o of options) {
    if (o.type === 'era') o.text = `Find something ${o.tier === 'georgian' ? 'Georgian' : 'Elizabethan'}`;
    if (o.type === 'bags') o.text = `Empty your bag ${o.n} times`;
    if (o.type === 'curio') o.text = `Spot a ${CURIOS.find((c) => c.id === o.id).name.toLowerCase()}`;
  }
  // always the litter goal, then two others
  const rest = options.slice(1).sort(() => r() - 0.5).slice(0, 2);
  return { date, items: [options[0], ...rest].map((o) => ({ ...o, have: 0, done: false })) };
}

/** Record an event against today's challenges. Returns the challenges just completed. */
export function dailyEvent(daily, ev) {
  const done = [];
  for (const c of daily.items) {
    if (c.done) continue;
    let add = 0;
    if (ev.type === 'litter') {
      if (c.type === 'class' && TRASH_BY_ID[ev.id]?.cls === c.cls) add = 1;
      if (c.type === 'place' && ev.side === c.side && Math.abs(ev.s - c.s) < 300) add = 1;
    }
    if (ev.type === 'find' && c.type === 'era' && ev.tier === c.tier) add = 1;
    if (ev.type === 'bag' && c.type === 'bags') add = 1;
    if (ev.type === 'curio' && c.type === 'curio' && ev.id === c.id) add = 1;
    if (ev.type === 'scrape' && c.type === 'scrape') add = 1;
    if (add) {
      c.have = Math.min(c.n, c.have + add);
      if (c.have >= c.n) { c.done = true; done.push(c); }
    }
  }
  return done;
}
