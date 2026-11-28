// Other mudlarks: people pottering along the lower foreshore, stopping to stoop and look, more of
// them when the tide is low. They give a friendly nod the first time you pass close by.
import { buildPlayer, SKIN_TONES, HAIR_COLOURS, BODIES } from './player.js';
import { RIVER, toWorld, bankAt } from './river.js';
import { groundHeight } from './terrain.js';
import { mulberry32 } from './noise.js';

const STRETCH = 150; // metres of bank per possible mudlark
const GREETINGS = [
  'A fellow mudlark nods hello.',
  '"Morning! Found anything good?"',
  '"Tide’s on its way out, you’ve picked a good time."',
  'Another mudlark gives you a wave.',
  '"Mind the soft mud down there."',
];

export function createMudlarks(scene, { level, onGreet }) {
  const people = new Map(); // key -> person | null
  const xz = [0, 0];

  function make(key, s0, side, lowTide) {
    const r = mulberry32(Math.round(s0) * 7 + (side > 0 ? 3 : 9));
    // more people out when the tide is low
    if (r() > 0.3 + 0.45 * lowTide) { people.set(key, null); return; }
    const look = {
      body: BODIES[Math.floor(r() * BODIES.length)].id,
      skin: SKIN_TONES[Math.floor(r() * SKIN_TONES.length)],
      hair: HAIR_COLOURS[Math.floor(r() * HAIR_COLOURS.length)],
      gloves: r() < 0.5 ? 'yellow' : 'black',
      outfit: 'field',
    };
    const fig = buildPlayer(scene, look);
    fig.setBagFill(r() * 0.8);
    people.set(key, {
      fig, side, s0, s: s0 + 20 + r() * (STRETCH - 40), w: 8 + r() * 10,
      dir: r() < 0.5 ? 1 : -1, speed: 0.55 + r() * 0.35, heading: 0,
      pause: 0, bend: 0, nextStop: 3 + r() * 8, greeted: false, r,
    });
  }
  function drop(key) {
    const p = people.get(key);
    if (p) { scene.remove(p.fig.root); p.fig.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }
    people.delete(key);
  }

  return {
    /** Debug: how many mudlarks are out nearby. */
    get count() { return [...people.values()].filter(Boolean).length; },
    /** Debug: the mudlarks' figures. */
    get figures() { return [...people.values()].filter(Boolean).map((p) => p.fig); },
    update(dt, player, lowTide) {
      const a0 = Math.floor(player.s / STRETCH);
      const want = new Set();
      for (let a = a0 - 2; a <= a0 + 2; a++) if (a >= 0 && a * STRETCH < RIVER.length) want.add(`${a}:${player.side}`);
      for (const k of [...people.keys()]) if (!want.has(k)) drop(k);
      for (const k of want) if (!people.has(k)) make(k, Number(k.split(':')[0]) * STRETCH, player.side, lowTide);

      const lv = level();
      for (const p of people.values()) {
        if (!p) continue;
        let speed = 0;
        if (p.pause > 0) {
          // stooping to look at something
          p.pause -= dt;
          p.bend = Math.min(1, p.bend + dt * 2);
        } else {
          p.bend = Math.max(0, p.bend - dt * 2);
          p.nextStop -= dt;
          if (p.nextStop <= 0) { p.pause = 2 + p.r() * 4; p.nextStop = 4 + p.r() * 10; }
          // walk along the bank, drifting towards the water's edge but never into it
          const ns = p.s + p.dir * p.speed * dt;
          let nw = p.w + Math.sin(ns * 0.08) * 0.02;
          if (groundHeight(ns, nw, p.side) < lv + 0.25) nw -= 0.6 * dt * 4;
          else if (p.r() < 0.01) nw += 0.4;
          if (ns < p.s0 + 5 || ns > p.s0 + STRETCH - 5) p.dir *= -1;
          else { p.s = ns; p.w = Math.max(3, nw); speed = p.speed; }
        }
        toWorld(p.s, p.side * (bankAt(p.s, p.side) - p.w), xz);
        const [ox, oz] = [p.fig.root.position.x, p.fig.root.position.z];
        p.fig.root.position.set(xz[0], groundHeight(p.s, p.w, p.side), xz[1]);
        if (speed > 0) {
          const target = Math.atan2(xz[0] - ox, xz[1] - oz);
          let d = target - p.heading;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          p.heading += d * Math.min(1, dt * 5);
        }
        p.fig.body.rotation.y = p.heading;
        p.fig.animate(dt, speed / 1.6, p.bend * 0.85);
        // sweep the detector from side to side as they go
        if (p.fig.detector) { p.sweep = (p.sweep || 0) + dt; p.fig.detector.rotation.y = Math.sin(p.sweep * 1.8) * 0.5; }

        if (!p.greeted && Math.hypot(xz[0] - player.x, xz[1] - player.z) < 4) {
          p.greeted = true;
          onGreet?.(GREETINGS[Math.floor(p.r() * GREETINGS.length)]);
        }
      }
    },
  };
}
