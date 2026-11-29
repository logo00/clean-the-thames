// Foreshore events at low water:
//  - a Thames21 clean-up crew sets up on the beach: join them and your litter earns double
//    reputation for a few minutes, with a bonus if you clear 30 pieces together;
//  - a guided mudlarking walk comes along the foreshore: tag along to hear the guide, and they'll
//    point you at a good patch (finds a bit more likely for a while).
import { buildPlayer, SKIN_TONES, HAIR_COLOURS, BODIES } from './player.js';
import { RIVER, toWorld, bankAt } from './river.js';
import { groundHeight } from './terrain.js';

const CREW_GOAL = 30;
const CREW_TIME = 240;   // seconds of double reputation once you join
const BOOST_TIME = 180;  // seconds of better finds after the walk

const GUIDE_LINES = [
  'Everything you see down here was dropped, thrown or washed in by somebody. Every object has a story.',
  'Those thin white sticks? Clay pipe stems. Londoners smoked them by the million, and threw them away like cigarette ends.',
  'Look for the shine of glazed pottery: blue and white is usually Victorian, the browny-yellow lead glaze can be far older.',
  'Red bricks with a hollow in the top, that’s the frog. Some have the maker’s name stamped in it.',
  'Oyster shells everywhere: oysters were cheap street food here, long before they were a luxury.',
  'Remember: you need a permit from the Port of London Authority to search, and anything really old goes to the Finds Liaison Officer.',
  'The tide rises seven metres here. Always know your way off the foreshore before it turns.',
  'Bones on the beach are mostly butchers’ waste: sheep, cow, pig. Centuries of it.',
  'The river’s mud has no oxygen in it, so leather, wood and metal survive down there for hundreds of years.',
  'See the black lumps? Coal, dropped from the colliers and barges that fed London’s fires.',
  'Whatever you find, never dig into the river wall or around the bridges: it’s not safe, and it’s not allowed.',
  'Pins, buttons, buckles: the little everyday things are often the most personal finds of all.',
];

export function createEvents(scene, { level, tide, toast, showInfo, addRep, placeName }) {
  let ev = null;            // the current event
  let next = 70;            // seconds until the next one can start
  let alternate = Math.random() < 0.5;
  let boostUntil = 0;
  let clock = 0;
  let crewDouble = 0;       // seconds of double reputation left
  let crewCount = 0;
  const xz = [0, 0];

  function person(look, s, w, side) {
    const fig = buildPlayer(scene, look);
    return { fig, s, w, side, heading: 0, bend: 0, pause: Math.random() * 3, tw: w, ts: s };
  }
  const randomLook = (outfit) => ({
    body: BODIES[Math.floor(Math.random() * BODIES.length)].id,
    skin: SKIN_TONES[Math.floor(Math.random() * SKIN_TONES.length)],
    hair: HAIR_COLOURS[Math.floor(Math.random() * HAIR_COLOURS.length)],
    gloves: Math.random() < 0.5 ? 'yellow' : 'black',
    outfit,
    coat: ['#7a2a2a', '#2a4a6a', '#3a5a3a', '#c9b48a', '#1a1a1a', '#6a6a6a', '#b84a6a', '#2a6a8a', '#d87a2a'][Math.floor(Math.random() * 9)],
  });

  function start(player) {
    const side = player.side;
    const dir = Math.random() < 0.5 ? -1 : 1;
    const s = Math.max(RIVER.sPutney, Math.min(RIVER.length - 60, player.s + dir * (55 + Math.random() * 40)));
    const place = placeName(s);
    alternate = !alternate;
    if (alternate) {
      const people = [];
      for (let i = 0; i < 5; i++) people.push(person(randomLook('volunteer'), s + (Math.random() - 0.5) * 30, 5 + Math.random() * 14, side));
      ev = { kind: 'crew', s, side, people, life: 360, joined: false };
      toast(`A Thames21 clean-up crew has set up on the foreshore near ${place}, just ${dir > 0 ? 'downstream' : 'upstream'}. Go and say hello to join in!`, 'good');
    } else {
      const people = [person(randomLook('guide'), s, 11, side)];
      for (let i = 0; i < 7; i++) people.push(person(randomLook('walker'), s - dir * (2 + Math.random() * 6), 9 + Math.random() * 6, side));
      ev = { kind: 'walk', s, side, dir: -dir, people, life: 360, joined: false, with: 0, line: 0, nextLine: 0, rewarded: false };
      toast(`A guided mudlarking walk is heading along the foreshore near ${place}. Catch them up to tag along.`, 'good');
    }
  }

  function end(msg) {
    if (!ev) return;
    for (const p of ev.people) { scene.remove(p.fig.root); p.fig.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }
    if (msg) toast(msg);
    ev = null;
    next = 240 + Math.random() * 180;
  }

  function place(p, dt, speed) {
    toWorld(p.s, p.side * (bankAt(p.s, p.side) - p.w), xz);
    const ox = p.fig.root.position.x, oz = p.fig.root.position.z;
    p.fig.root.position.set(xz[0], groundHeight(p.s, p.w, p.side), xz[1]);
    if (speed > 0.05) {
      const target = Math.atan2(xz[0] - ox, xz[1] - oz);
      let d = target - p.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      p.heading += d * Math.min(1, dt * 4);
    }
    p.fig.body.rotation.y = p.heading;
    p.fig.animate(dt, speed / 1.6, p.bend * 0.85);
  }

  return {
    get current() { return ev ? { kind: ev.kind, joined: ev.joined, s: ev.s } : null; },
    /** Debug: the event's figures. */
    get figures() { return ev ? ev.people.map((p) => p.fig) : []; },
    /** Extra reputation for a piece of litter (double while you're with the crew). */
    onLitter() {
      if (crewDouble <= 0) return 0;
      crewCount++;
      if (crewCount === CREW_GOAL) {
        addRep(25);
        toast(`The crew leader shakes your glove: ${CREW_GOAL} pieces cleared together! +25 reputation`, 'good');
      }
      return 1;
    },
    /** Multiplier on the chance of a find (after a guided walk). */
    get findBoost() { return clock < boostUntil ? 1.6 : 1; },
    get crewLeft() { return crewDouble; },
    /** Debug: start an event now ('crew' or 'walk'). */
    force(kind, player) { end(); alternate = kind !== 'crew'; start(player); },
    update(dt, player) {
      clock += dt;
      if (crewDouble > 0) {
        crewDouble -= dt;
        if (crewDouble <= 0) toast(`The clean-up is wrapping up. You cleared ${crewCount} piece${crewCount === 1 ? '' : 's'} with the crew. Thank you!`, 'good');
      }
      if (!ev) {
        next -= dt;
        // events happen when there's beach to work on: the lower half of the tide
        if (next <= 0 && tide.fraction < 0.5) start(player);
        return;
      }
      ev.life -= dt;
      const lv = level();
      // pack up when time's up, the tide's coming in, or the player has wandered far away
      if (ev.life <= 0 || tide.fraction > 0.75 || Math.abs(ev.s - player.s) > 600 || ev.side !== player.side && !ev.joined) {
        end(ev.kind === 'crew' ? 'The clean-up crew packs up their bags and heads home.' : 'The guided walk heads back up the stairs.');
        return;
      }
      let near = Infinity;
      for (const p of ev.people) near = Math.min(near, Math.hypot(p.fig.root.position.x - player.x, p.fig.root.position.z - player.z));

      if (ev.kind === 'crew') {
        // volunteers potter about their patch, stooping to pick things up
        for (const p of ev.people) {
          let speed = 0;
          if (p.pause > 0) { p.pause -= dt; p.bend = Math.min(1, p.bend + dt * 2.5); }
          else {
            p.bend = Math.max(0, p.bend - dt * 2.5);
            const ds = p.ts - p.s, dw = p.tw - p.w, d = Math.hypot(ds, dw);
            if (d < 0.3) { p.pause = 1.5 + Math.random() * 2.5; p.ts = ev.s + (Math.random() - 0.5) * 34; p.tw = 4 + Math.random() * 16; }
            else { const k = Math.min(1, (0.7 * dt) / d); p.s += ds * k; p.w += dw * k; speed = 0.7; }
            if (groundHeight(p.s, p.w, p.side) < lv + 0.2) p.tw = Math.max(3, p.w - 3);
          }
          place(p, dt, speed);
          if (p.fig.detector) p.fig.detector.rotation.x = p.bend * 0.6;
        }
        if (!ev.joined && near < 7) {
          ev.joined = true;
          crewDouble = CREW_TIME;
          crewCount = 0;
          ev.life = Math.max(ev.life, CREW_TIME + 20);
          showInfo({
            tag: 'Thames21 clean-up', color: '#2f9a4f', title: 'You’ve joined the clean-up crew',
            sub: 'Volunteers caring for London’s rivers',
            text: `“Welcome aboard! Grab anything plastic.” For the next ${CREW_TIME / 60} minutes every piece of litter you pick up earns double reputation. Clear ${CREW_GOAL} with the crew for a bonus.`,
            button: 'Let’s go',
          });
        }
      } else {
        // the guide leads the group slowly along the beach; walkers straggle behind
        const guide = ev.people[0];
        const lead = 0.55;
        guide.s += ev.dir * lead * dt;
        guide.w += ((11 + Math.sin(clock * 0.1) * 3) - guide.w) * dt * 0.2;
        if (groundHeight(guide.s, guide.w, guide.side) < lv + 0.3) guide.w -= dt * 0.8;
        if (guide.s < RIVER.sPutney || guide.s > RIVER.length - 40) ev.dir *= -1;
        ev.s = guide.s;
        place(guide, dt, lead);
        ev.people.slice(1).forEach((p, i) => {
          const ts = guide.s - ev.dir * (2.5 + (i % 4) * 1.6), tw = guide.w - 2 + (i % 3) * 2;
          const ds = ts - p.s, dw = tw - p.w, d = Math.hypot(ds, dw);
          let speed = 0;
          if (d > 0.8) { const k = Math.min(1, (0.8 * dt) / d); p.s += ds * k; p.w += dw * k; speed = 0.8; }
          place(p, dt, speed);
        });
        if (near < 9) {
          if (!ev.joined) { ev.joined = true; toast('You tag along with the guided walk.', 'good'); ev.nextLine = 1.5; }
          ev.with += dt;
          ev.nextLine -= dt;
          if (ev.nextLine <= 0) {
            toast(`Guide: “${GUIDE_LINES[ev.line % GUIDE_LINES.length]}”`);
            ev.line++;
            ev.nextLine = 13;
          }
          if (!ev.rewarded && ev.with > 60) {
            ev.rewarded = true;
            addRep(5);
            boostUntil = clock + BOOST_TIME;
            toast('The guide points out a promising patch: finds are a little more likely for the next few minutes. +5 reputation', 'good');
          }
        }
      }
    },
  };
}
