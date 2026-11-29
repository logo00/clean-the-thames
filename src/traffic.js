// Life on the bridges: cars, red buses and cyclists on the road bridges, trains on the railway
// bridges, people walking across. Built to be cheap: one InstancedMesh per kind of thing (so a
// handful of draw calls in total), positions computed from time alone (no per-vehicle state),
// and only the bridges near the player are populated.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { verticalGradient } from './geometry.js';
import { RIVER, frameAt, bankAt } from './river.js';
import { mulberry32 } from './noise.js';

const APPROACH = 22; // matches bridges.js: decks carry on this far past each wall
const RAIL = new Set(['Fulham Railway Bridge', 'Battersea Railway Bridge', 'Grosvenor Bridge', 'Hungerford Bridge', 'Blackfriars Railway Bridge', 'Cannon Street Railway Bridge']);
const FOOT_ONLY = new Set(['Millennium Bridge']);
// deck heights and widths, as in bridges.js
const DECK = {
  'Putney Bridge': [12, 14], 'Fulham Railway Bridge': [11, 9], 'Wandsworth Bridge': [12, 18], 'Battersea Railway Bridge': [11, 9],
  'Battersea Bridge': [11.5, 12], 'Albert Bridge': [10.5, 12], 'Chelsea Bridge': [12, 20], 'Grosvenor Bridge': [11.5, 48],
  'Vauxhall Bridge': [12, 24], 'Lambeth Bridge': [12, 18], 'Westminster Bridge': [11.5, 26], 'Hungerford Bridge': [12, 14],
  'Waterloo Bridge': [12, 25], 'Blackfriars Bridge': [12, 32], 'Blackfriars Railway Bridge': [12, 26], 'Millennium Bridge': [10, 4],
  'Southwark Bridge': [12, 17], 'Cannon Street Railway Bridge': [11.5, 30], 'London Bridge': [12, 32], 'Tower Bridge': [13, 9],
};

const boxG = (w, h, d, x, y, z, a, b) => {
  const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  verticalGradient(g, a, b, 0.02);
  g.deleteAttribute('uv');
  return g.toNonIndexed();
};
function geometries() {
  // all built along +x, sitting on y = 0; instance colours tint the white parts
  const car = mergeGeometries([
    boxG(4.2, 0.75, 1.8, 0, 0.45, 0, '#cfcfcf', '#ffffff'),
    boxG(2.2, 0.6, 1.6, -0.2, 1.12, 0, '#3a3e44', '#5a6068'), // glass
    boxG(0.7, 0.35, 1.85, 1.2, 0.2, 0, '#1a1a1a', '#2a2a2a'),   // wheels (as a band)
    boxG(0.7, 0.35, 1.85, -1.3, 0.2, 0, '#1a1a1a', '#2a2a2a'),
  ]);
  const bus = mergeGeometries([
    boxG(11, 3.9, 2.5, 0, 2.25, 0, '#ffffff', '#ffffff'),
    boxG(10.6, 0.9, 2.55, 0, 1.75, 0, '#2a2e34', '#3a3e44'),   // lower windows
    boxG(10.6, 0.9, 2.55, 0, 3.45, 0, '#2a2e34', '#3a3e44'),   // upper windows
    boxG(1.0, 0.5, 2.55, 3.4, 0.25, 0, '#151515', '#222222'),
    boxG(1.0, 0.5, 2.55, -3.4, 0.25, 0, '#151515', '#222222'),
  ]);
  const carriage = mergeGeometries([
    boxG(19.5, 3.0, 2.8, 0, 2.2, 0, '#d8d8d8', '#ffffff'),
    boxG(19, 0.8, 2.85, 0, 2.6, 0, '#26292e', '#33373c'),       // window band
    boxG(19.5, 0.5, 2.6, 0, 0.45, 0, '#1a1a1a', '#2c2c2c'),     // underframe
  ]);
  const person = mergeGeometries([
    boxG(0.42, 0.85, 0.28, 0, 0.42, 0, '#2a2a2a', '#3a3a44'),   // legs
    boxG(0.48, 0.65, 0.3, 0, 1.17, 0, '#ffffff', '#ffffff'),    // coat (tinted)
    boxG(0.24, 0.26, 0.24, 0, 1.63, 0, '#c99a78', '#d8aa88'),   // head
  ]);
  const bike = mergeGeometries([
    boxG(1.7, 0.6, 0.12, 0, 0.35, 0, '#1a1a1a', '#333333'),
    boxG(0.4, 0.8, 0.4, -0.1, 1.05, 0, '#ffffff', '#ffffff'),   // rider (tinted)
    boxG(0.22, 0.24, 0.22, 0.05, 1.6, 0, '#c99a78', '#d8aa88'),
  ]);
  return { car, bus, carriage, person, bike };
}

const CAR_COLOURS = ['#2b2b2e', '#e8e8e6', '#9aa0a6', '#1f3a6a', '#8a1c1c', '#3a4a3a', '#c9c2b0', '#111111', '#5a6a7a', '#e0b020'];
const COAT_COLOURS = ['#2a3a5a', '#7a2a2a', '#3a5a3a', '#c9b48a', '#1a1a1a', '#6a6a6a', '#b84a6a', '#e8e2d0', '#2a6a8a', '#d87a2a'];
const TRAIN_COLOURS = ['#e6e6e6', '#f2f2f2', '#cfd8e0'];

export function createTraffic(scene) {
  const G = geometries();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const make = (geo, n) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = false;
    scene.add(m);
    return m;
  };
  const pools = { car: make(G.car, 220), bus: make(G.bus, 30), carriage: make(G.carriage, 80), person: make(G.person, 260), bike: make(G.bike, 40) };
  const red = new THREE.Color('#c8201e');

  // per bridge: frame, axis and a fixed cast of agents described by (lane, phase, speed)
  const plans = RIVER.bridges.map((b, bi) => {
    const [deckY, width] = DECK[b.name] || [12, 14];
    const f = frameAt(b.s);
    const ang = b.angle || 0;
    let ax = f.nx * Math.cos(ang) + f.tx * Math.sin(ang), az = f.nz * Math.cos(ang) + f.tz * Math.sin(ang);
    const n = Math.hypot(ax, az); ax /= n; az /= n;
    const x0 = -bankAt(b.s, -1) - APPROACH, x1 = bankAt(b.s, 1) + APPROACH;
    const r = mulberry32(bi * 101 + 7);
    const agents = [];
    const hw = width / 2;
    const add = (kind, z, dir, speed, count, colours) => {
      // people stroll at their own pace; vehicles in a lane all keep the same speed so they never overlap
      const walk = kind === 'person';
      for (let i = 0; i < count; i++) agents.push({ kind, z, dir, speed: walk ? speed * (0.8 + r() * 0.4) : speed, phase: (i + r() * 0.5) / count, colour: new THREE.Color(colours[Math.floor(r() * colours.length)]) });
    };
    const rail = RAIL.has(b.name), foot = FOOT_ONLY.has(b.name);
    if (rail) {
      const tracks = b.name === 'Grosvenor Bridge' ? [-9, -4.5, 4.5, 9] : [-2, 2];
      tracks.forEach((z, k) => agents.push({ kind: 'train', z, dir: k % 2 ? -1 : 1, speed: 11 + r() * 5, period: 80 + r() * 70, phase: r(), cars: 4 + Math.floor(r() * 5), colour: new THREE.Color(TRAIN_COLOURS[k % 3]) }));
      if (b.name === 'Hungerford Bridge') for (const zc of [-(hw + 6.5), hw + 6.5]) { add('person', zc - 1, 1, 1.35, 9, COAT_COLOURS); add('person', zc + 1, -1, 1.35, 9, COAT_COLOURS); }
      if (b.name === 'Fulham Railway Bridge') { add('person', hw + 1.2, 1, 1.35, 4, COAT_COLOURS); add('person', hw + 2, -1, 1.35, 4, COAT_COLOURS); }
    } else if (foot) {
      add('person', -0.8, 1, 1.35, 14, COAT_COLOURS);
      add('person', 0.8, -1, 1.35, 14, COAT_COLOURS);
    } else {
      // two directions of traffic, keeping left: +x (northbound) on the -z side
      const lanes = width >= 24 ? [1.8, 5.2] : [Math.min(2.2, hw * 0.3)];
      for (const lz of lanes) {
        for (const dir of [1, -1]) {
          const z = -dir * lz;
          const before = agents.length;
          add('car', z, dir, 8.5, Math.max(2, Math.round(width / 5)), CAR_COLOURS);
          if (r() < 0.75) agents[before].kind = 'bus'; // one slot in the lane is a red bus
        }
      }
      add('bike', -(hw - 2.2), 1, 5, 2, COAT_COLOURS);
      add('bike', hw - 2.2, -1, 5, 2, COAT_COLOURS);
      add('person', -(hw - 0.9), 1, 1.35, 6, COAT_COLOURS);
      add('person', hw - 0.9, -1, 1.35, 6, COAT_COLOURS);
      add('person', -(hw - 1.5), -1, 1.35, 4, COAT_COLOURS);
      add('person', hw - 1.5, 1, 1.35, 4, COAT_COLOURS);
    }
    return { s: b.s, ox: f.x, oz: f.z, ax, az, deckY, x0, x1, agents };
  });

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  function put(pool, p, x, z, dir, colour, sc = 1) {
    if (pool.count >= pool.instanceMatrix.count) return;
    pos.set(p.ox + x * p.ax - z * p.az, p.deckY + 0.05, p.oz + x * p.az + z * p.ax);
    q.setFromAxisAngle(up, Math.atan2(-p.az, p.ax) + (dir > 0 ? 0 : Math.PI));
    scl.setScalar(sc);
    m4.compose(pos, q, scl);
    pool.setMatrixAt(pool.count, m4);
    pool.setColorAt(pool.count, colour);
    pool.count++;
  }

  let frame = 0;
  let trainNear = 0;
  return {
    pools,
    /** 0..1: how close a train on a railway bridge is (for its rumble). */
    get trainNear() { return trainNear; },
    update(time, playerS, camPos) {
      // half rate is plenty for distant traffic
      if ((frame++ & 1) === 1) return;
      for (const k in pools) pools[k].count = 0;
      trainNear = 0;
      for (const p of plans) {
        const dist = Math.abs(p.s - playerS);
        if (dist > 900) continue;
        const L = p.x1 - p.x0;
        const people = dist < 450; // too small to see further away
        for (const a of p.agents) {
          if (a.kind === 'train') {
            // a train crosses now and then: head position runs from off one end to off the other
            const len = a.cars * 20;
            const t = ((time / a.period + a.phase) % 1) * a.period;
            const head = t * a.speed - len; // metres from the entry end
            if (head > L + len) continue;
            for (let c = 0; c < a.cars; c++) {
              const u = head - c * 20 - 10;
              if (u < 0 || u > L) continue;
              const x = a.dir > 0 ? p.x0 + u : p.x1 - u;
              put(pools.carriage, p, x, a.z, a.dir, a.colour);
              if (dist < 350) trainNear = Math.max(trainNear, 1 - dist / 350);
            }
            continue;
          }
          if (a.kind === 'person' && !people) continue;
          const u = ((a.phase + (time * a.speed) / L) % 1) * L;
          const x = a.dir > 0 ? p.x0 + u : p.x1 - u;
          // shrink in and out at the ends of the deck so nothing pops
          const edge = Math.min(u, L - u);
          const sc = edge < 4 ? Math.max(0.01, edge / 4) : 1;
          put(pools[a.kind], p, x, a.z, a.dir, a.kind === 'bus' ? red : a.colour, sc);
        }
      }
      for (const k in pools) {
        pools[k].instanceMatrix.needsUpdate = true;
        if (pools[k].instanceColor) pools[k].instanceColor.needsUpdate = true;
      }
    },
  };
}
