// Time of day: a slow cycle through morning, a long bright day, golden hour, sunset and a blue
// dusk when the lamps, the bridges and the London Eye light up, then dawn again.
// The weather sets the day's sky; this tints it, moves the sun down, and says how lit the lamps are.
import * as THREE from 'three';

export const DAY_LENGTH = 30 * 60; // seconds for a full cycle
const KEY = 'clean-the-thames:daycycle';

// keyframes along the cycle (p = 0..1). amt = how strongly the sky is tinted away from the
// weather's daytime colours; lights = how lit the lamps are.
const KEYS = [
  { p: 0.0, name: 'morning', amt: 0.45, hor: '#ead8c0', zen: '#6f9ccc', sunCol: '#ffe2bc', sun: 0.85, hemi: 0.9, elev: 0.55, lights: 0.1, water: '#e4ddd0' },
  { p: 0.08, name: 'day', amt: 0, hor: '#d6e4ec', zen: '#4f8cc8', sunCol: '#fff2dc', sun: 1, hemi: 1, elev: 1, lights: 0, water: '#ffffff' },
  { p: 0.56, name: 'day', amt: 0, hor: '#d6e4ec', zen: '#4f8cc8', sunCol: '#fff2dc', sun: 1, hemi: 1, elev: 1, lights: 0, water: '#ffffff' },
  { p: 0.67, name: 'golden hour', amt: 0.75, hor: '#f4c88c', zen: '#5f86b8', sunCol: '#ffb266', sun: 0.95, hemi: 0.78, elev: 0.32, lights: 0, water: '#f2d8b0' },
  { p: 0.76, name: 'sunset', amt: 0.95, hor: '#ec8a58', zen: '#3e4c7e', sunCol: '#ff7840', sun: 0.5, hemi: 0.55, elev: 0.12, lights: 0.7, water: '#c99a80' },
  { p: 0.85, name: 'dusk', amt: 1, hor: '#3c4c6e', zen: '#141c38', sunCol: '#7a88b8', sun: 0.14, hemi: 0.36, elev: 0.06, lights: 1, water: '#5a6884' },
  { p: 0.93, name: 'dawn', amt: 0.85, hor: '#dcaaa0', zen: '#4a5c8c', sunCol: '#ffb08a', sun: 0.5, hemi: 0.62, elev: 0.22, lights: 0.4, water: '#c8b0b0' },
  { p: 1.0, name: 'morning', amt: 0.45, hor: '#ead8c0', zen: '#6f9ccc', sunCol: '#ffe2bc', sun: 0.85, hemi: 0.9, elev: 0.55, lights: 0.1, water: '#e4ddd0' },
];
for (const k of KEYS) for (const c of ['hor', 'zen', 'sunCol', 'water']) k[c] = new THREE.Color(k[c]);

export function getDayCycle() { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } }
export function setDayCycle(on) { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* ignore */ } }

export function createDaylight() {
  let p = 0.1; // every session starts on a bright morning
  let on = getDayCycle();
  const out = {
    hor: new THREE.Color(), zen: new THREE.Color(), sunCol: new THREE.Color(), water: new THREE.Color(),
    amt: 0, sun: 1, hemi: 1, elev: 1, lights: 0, name: 'day',
  };
  function sample() {
    const q = on ? p : 0.3;
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].p <= q) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const t = THREE.MathUtils.smoothstep(q, a.p, b.p);
    for (const c of ['hor', 'zen', 'sunCol', 'water']) out[c].copy(a[c]).lerp(b[c], t);
    for (const k of ['amt', 'sun', 'hemi', 'elev', 'lights']) out[k] = a[k] + (b[k] - a[k]) * t;
    out.name = t < 0.5 ? a.name : b.name;
  }
  sample();
  return {
    get state() { return out; },
    get phase() { return p; },
    get enabled() { return on; },
    set enabled(v) { on = v; setDayCycle(v); sample(); },
    /** Debug / testing: jump to a point in the cycle (0..1). */
    set(phase) { p = ((phase % 1) + 1) % 1; sample(); },
    /** Minutes until dusk (lamps fully lit), for the HUD. */
    get label() { return on ? out.name : 'day'; },
    update(dt) {
      if (on) p = (p + dt / DAY_LENGTH) % 1;
      sample();
    },
  };
}
