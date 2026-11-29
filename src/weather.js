// A nice day on the foreshore, mostly: blue sky, sun and a few fair-weather clouds.
// Now and then the cloud thickens for a while, and occasionally there's a spell of light drizzle.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from './noise.js';

const CLEAR = { horizon: new THREE.Color('#d6e4ec'), zenith: new THREE.Color('#4f8cc8'), sun: 2.7, hemi: 1.25 };
const WHITE = new THREE.Color('#ffffff');
const GREY = { horizon: new THREE.Color('#b9bfc3'), zenith: new THREE.Color('#8a959e'), sun: 0.85, hemi: 1.75 };

export function createWeather(scene, { sky, sun, hemi, fog, onChange, daylight }) {
  const rand = mulberry32((Date.now() / 60000) | 0);
  // state: 0 = clear, 1 = cloudy, 2 = drizzle
  let state = 0;
  let timer = 120 + rand() * 180; // a good spell of sunshine to start
  let cloud = 0.15;  // 0..1 cloud cover (smoothed)
  let rain = 0;      // 0..1 drizzle strength (smoothed)
  const tmp = new THREE.Color();

  // ---------- sky dome colours ----------
  const skyGeo = sky.geometry;
  const pos = skyGeo.attributes.position;
  skyGeo.computeBoundingBox();
  const { min, max } = skyGeo.boundingBox;
  const colors = skyGeo.attributes.color;
  function paintSky() {
    const h = tmp.copy(CLEAR.horizon).lerp(GREY.horizon, cloud);
    const z = new THREE.Color().copy(CLEAR.zenith).lerp(GREY.zenith, cloud);
    // time of day tints the sky (a little less under heavy cloud, except at dusk)
    if (daylight) {
      const d = daylight.state;
      const k = d.amt * (1 - cloud * 0.35 * (1 - d.lights));
      h.lerp(d.hor, k);
      z.lerp(d.zen, k);
    }
    for (let i = 0; i < pos.count; i++) {
      const t = Math.max(0, (pos.getY(i) - 0) / (max.y - 0));
      const c = new THREE.Color().copy(h).lerp(z, Math.pow(t, 0.6));
      colors.setXYZ(i, c.r, c.g, c.b);
    }
    colors.needsUpdate = true;
    fog.color.copy(h);
    scene.background.copy(h);
  }

  // ---------- clouds: low-poly puffs drifting high over the river ----------
  const puffs = [];
  const r = mulberry32(77);
  for (let i = 0; i < 26; i++) {
    const parts = [];
    const n = 3 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) {
      const g = new THREE.IcosahedronGeometry(14 + r() * 12, 1);
      g.scale(1.4, 0.55, 1);
      g.translate((k - n / 2) * 18 + r() * 8, r() * 6, (r() - 0.5) * 18);
      parts.push(g);
    }
    const geo = mergeGeometries(parts);
    // bright white tops, soft grey undersides (unlit, so they read as clouds, not rocks)
    geo.computeBoundingBox();
    const cp = geo.attributes.position, cc = new Float32Array(cp.count * 3);
    const lo = new THREE.Color('#c9d2da'), hi = new THREE.Color('#ffffff');
    for (let v = 0; v < cp.count; v++) {
      const t = (cp.getY(v) - geo.boundingBox.min.y) / (geo.boundingBox.max.y - geo.boundingBox.min.y || 1);
      const c = new THREE.Color().copy(lo).lerp(hi, Math.min(1, t * 1.4));
      cc.set([c.r, c.g, c.b], v * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true, transparent: true, opacity: 0.92, fog: false });
    const m = new THREE.Mesh(geo, mat);
    const a = r() * Math.PI * 2, d = 250 + r() * 450;
    m.userData = { a, d, y: 170 + r() * 90, speed: 0.004 + r() * 0.004, order: r() };
    puffs.push(m);
    scene.add(m);
  }
  puffs.sort((p, q) => p.userData.order - q.userData.order);

  // ---------- drizzle: thin falling streaks around the camera ----------
  const DROPS = 1400, BOX = 40;
  const rainPos = new Float32Array(DROPS * 6);
  const seeds = new Float32Array(DROPS * 3);
  for (let i = 0; i < DROPS; i++) { seeds[i * 3] = rand() * BOX - BOX / 2; seeds[i * 3 + 1] = rand() * 30; seeds[i * 3 + 2] = rand() * BOX - BOX / 2; }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: '#c9d4dc', transparent: true, opacity: 0, depthWrite: false });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  scene.add(rainLines);

  function next() {
    if (state === 0) { state = rand() < 0.7 ? 1 : 0; timer = state ? 60 + rand() * 90 : 150 + rand() * 200; }
    else if (state === 1) { state = rand() < 0.35 ? 2 : 0; timer = state === 2 ? 40 + rand() * 60 : 150 + rand() * 200; }
    else { state = 1; timer = 40 + rand() * 50; }
    onChange?.(state);
  }

  let paintTimer = 0;
  return {
    get rain() { return rain; },
    /** Debug: jump straight to a weather state (0 clear, 1 cloudy, 2 drizzle). */
    force(st) { state = st; timer = 120; cloud = st === 0 ? 0.12 : st === 1 ? 0.62 : 0.85; rain = st === 2 ? 0.7 : 0; paintTimer = 0; },
    get state() { return state; },
    get label() { return rain > 0.25 ? 'light drizzle' : cloud > 0.5 ? 'cloudy' : cloud > 0.3 ? 'some cloud' : 'sunny'; },
    update(dt, time, camPos) {
      timer -= dt;
      if (timer <= 0) next();
      const wantCloud = state === 0 ? 0.12 : state === 1 ? 0.62 : 0.85;
      const wantRain = state === 2 ? 0.7 : 0;
      cloud += (wantCloud - cloud) * Math.min(1, dt * 0.06);
      rain += (wantRain - rain) * Math.min(1, dt * 0.15);

      const d = daylight?.state;
      sun.intensity = (CLEAR.sun + (GREY.sun - CLEAR.sun) * cloud) * (d ? d.sun : 1);
      if (d) sun.color.copy(d.sunCol);
      hemi.intensity = (CLEAR.hemi + (GREY.hemi - CLEAR.hemi) * cloud) * (d ? d.hemi : 1);
      paintTimer -= dt;
      if (paintTimer <= 0) { paintTimer = 0.5; paintSky(); }

      // more and greyer clouds as cover builds
      const showN = Math.round(4 + cloud * (puffs.length - 4));
      // clouds pick up the sunset and go dark at dusk
      const shade = (1 - cloud * 0.4) * (d ? 0.35 + 0.65 * Math.min(1, d.hemi * 1.2) : 1);
      puffs.forEach((m, i) => {
        const u = m.userData;
        u.a += u.speed * dt * 0.1;
        m.position.set(camPos.x + Math.cos(u.a) * u.d, u.y, camPos.z + Math.sin(u.a) * u.d);
        m.visible = i < showN;
        if (d && d.amt > 0.5) m.material.color.copy(d.hor).lerp(WHITE, 0.45).multiplyScalar(shade);
        else m.material.color.setRGB(shade, shade, shade * 1.02);
      });

      rainMat.opacity = rain * 0.45;
      rainLines.visible = rain > 0.02;
      if (rainLines.visible) {
        for (let i = 0; i < DROPS; i++) {
          const x = camPos.x + seeds[i * 3];
          const z = camPos.z + seeds[i * 3 + 2];
          const y = camPos.y + 15 - ((seeds[i * 3 + 1] + time * 9) % 30);
          rainPos.set([x, y, z, x + 0.05, y - 0.55, z], i * 6);
        }
        rainGeo.attributes.position.needsUpdate = true;
      }
    },
  };
}
