import * as THREE from 'three';
import { createWaterMaterial } from './water.js';
import { buildPlayer, SKIN_TONES, HAIR_COLOURS, BODIES, DEFAULT_LOOK } from './player.js';
import { createLookPreview } from './preview.js';
import { createControls } from './controls.js';
import { createOrbitCamera, PRESETS as VIEWS } from './camera.js';
import { createTrashField } from './trashfield.js';
import { createTargeting, REACH } from './interact.js';
import { createUI } from './ui.js';
import { createWorld } from './world.js';
import { createCity } from './city.js';
import { buildLandmarks } from './landmarks.js';
import { createMap, describePosition } from './map.js';
import { RIVER, toWorld, bankAt, frameAt } from './river.js';
import { groundHeight, mudAt } from './terrain.js';
import { createTide } from './tide.js';
import { createWeather } from './weather.js';
import { createBoats } from './boats.js';
import { createWildlife } from './wildlife.js';
import { createMudlarks } from './npcs.js';
import { createAudio } from './audio.js';
import { resolveQuality, getQualityChoice, setQualityChoice } from './settings.js';
import { TRASH_BY_ID } from './items.js';
import {
  BAG_CAPACITY, findChance, rollFind, regionBias, loadProgress, saveProgress, bagFill,
} from './loot.js';
import { verticalGradient } from './geometry.js';

const quality = resolveQuality();
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality.name === 'high' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.pixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = quality.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;

const scene = new THREE.Scene();
const HORIZON = '#c4ccc9';
scene.fog = new THREE.Fog(HORIZON, quality.fogNear, quality.fogFar);
scene.background = new THREE.Color(HORIZON);

// Sky dome with a soft gradient (overcast London).
{
  const g = new THREE.SphereGeometry(900, 24, 12);
  verticalGradient(g, HORIZON, '#7f9bb3', 0);
  const sky = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
  scene.add(sky);
  scene.userData.sky = sky;
}

// Lighting: soft sky fill plus a low sun from the south-west.
const hemi = new THREE.HemisphereLight('#dfe6ea', '#5b5446', 1.4);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff2dc', 2.1);
sun.castShadow = true;
sun.shadow.mapSize.set(quality.shadowMap, quality.shadowMap);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 140 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);
const SUN_OFFSET = new THREE.Vector3(-25, 40, 35);

// ---------------------------------------------------------------- world
const tide = createTide();
const weather = createWeather(scene, {
  sky: scene.userData.sky, sun, hemi, fog: scene.fog,
  onChange: (st) => { if (st === 2) ui.toast('A spot of drizzle…'); },
});
const audio = createAudio();
const water = createWaterMaterial({ pixel: 0.4, level: tide.level });
const progress = loadProgress();
const trash = createTrashField(scene, { isBlocked: (...a) => world.isBlocked(...a), level: () => tide.level });
const world = createWorld(scene, { waterMaterial: water.material, trash, quality });
const city = createCity(scene, { loadR: quality.loadR });

// boat wakes: each one lifts the water at the shore for a few seconds
const wakes = [];
const boats = createBoats(scene, {
  level: () => tide.level,
  onWake: (amp, delay) => wakes.push({ t0: clock.elapsedTime + delay, amp }),
});
const wildlife = createWildlife(scene, { level: () => tide.level });
const mudlarks = createMudlarks(scene, { level: () => tide.level, onGreet: (msg) => ui.toast(msg) });
function wakeLevel(time) {
  let extra = 0;
  for (let i = wakes.length - 1; i >= 0; i--) {
    const w = wakes[i];
    const t = time - w.t0;
    if (t > 14) { wakes.splice(i, 1); continue; }
    if (t < 0) continue;
    if (!w.heard) { w.heard = true; audio.wake(w.amp); }
    extra += w.amp * Math.sin((t / 2.6) * Math.PI * 2) * Math.exp(-t / 4.5);
  }
  return extra;
}
const landmarks = buildLandmarks(scene);
const look = { ...DEFAULT_LOOK, ...(progress.look || {}) };
const player = buildPlayer(scene, look);
const controls = createControls({
  stick: document.getElementById('stick'),
  knob: document.getElementById('stick-knob'),
});

const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);
const orbit = createOrbitCamera({
  camera,
  canvas,
  stick: document.getElementById('stick'),
  blockers: world.blockers,
  groundAt: (x, z) => world.heightAt(x, z),
});

// ---------------------------------------------------------------- game state
const volumeOf = (id) => TRASH_BY_ID[id]?.volume ?? 1;
const isTouch = () => document.body.classList.contains('touch');
const LANDMARKS = {
  londonBridge: RIVER.bridges.find((b) => b.name === 'London Bridge')?.s,
  bankside: RIVER.jumps.find((j) => j.name === 'Bankside Beach, Tate Modern')?.s,
  queenhithe: (RIVER.bridges.find((b) => b.name === 'Southwark Bridge')?.s ?? 0) - 100, // Queenhithe dock
  westminster: RIVER.bridges.find((b) => b.name === 'Westminster Bridge')?.s,
};

const ui = createUI();
const map = createMap({ onTravel: travelTo });
// title screen / how to play: shown on every visit, reopened from settings
const titleEl = document.getElementById('title');
const titleOpen = () => !titleEl.classList.contains('hidden');
const modalOpen = () => ui.modalOpen || map.open || titleOpen();
function showTitle() {
  const found = Object.keys(progress.found).length;
  const startBtn = document.getElementById('title-start');
  const stats = document.getElementById('title-stats');
  if (progress.totalTrash > 0) {
    startBtn.textContent = 'Carry on mudlarking';
    stats.textContent = `So far: ${progress.totalTrash} pieces of litter cleared, ${found} find${found === 1 ? '' : 's'} in your cabinet.`;
  } else {
    startBtn.textContent = 'Start mudlarking';
    stats.textContent = '';
  }
  titleEl.classList.remove('hidden');
  renderChooser();
  lookPreview.show(look);
  titleEl.querySelector('.panel').scrollTop = 0;
  startBtn.focus({ preventScroll: true });
}
// character chooser: skin tone, Woman / Man / Other (non-gendered), hair colour
const lookPreview = createLookPreview(document.getElementById('look-preview'));
function setLook(change) {
  Object.assign(look, change);
  progress.look = { ...look };
  saveProgress(progress);
  player.setLook(look);
  lookPreview.show(look);
  renderChooser();
}
function renderChooser() {
  const bodyEl = document.getElementById('look-body');
  bodyEl.innerHTML = '';
  for (const b of BODIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = b.label;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(look.body === b.id));
    btn.classList.toggle('on', look.body === b.id);
    btn.addEventListener('click', () => setLook({ body: b.id }));
    bodyEl.appendChild(btn);
  }
  for (const [id, list, key, label] of [['look-skin', SKIN_TONES, 'skin', 'Skin tone'], ['look-hair', HAIR_COLOURS, 'hair', 'Hair colour']]) {
    const el = document.getElementById(id);
    el.innerHTML = '';
    list.forEach((hex, i) => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'swatch';
      sw.style.background = hex;
      sw.setAttribute('role', 'radio');
      sw.setAttribute('aria-label', `${label} ${i + 1}`);
      sw.setAttribute('aria-checked', String(look[key] === hex));
      sw.addEventListener('click', () => setLook({ [key]: hex }));
      el.appendChild(sw);
    });
  }
}
document.getElementById('title-start').addEventListener('click', () => {
  titleEl.classList.add('hidden');
  lookPreview.stop();
  progress.look = { ...look };
  saveProgress(progress);
});
document.getElementById('set-help').addEventListener('click', () => { document.getElementById('settings').classList.add('hidden'); showTitle(); });
document.getElementById('hud-toggle').addEventListener('click', (e) => {
  const hud = document.getElementById('hud');
  hud.classList.toggle('collapsed');
  e.currentTarget.setAttribute('aria-expanded', String(!hud.classList.contains('collapsed')));
});
if (window.matchMedia('(max-height: 500px)').matches) document.getElementById('hud').classList.add('collapsed');
showTitle();
const targeting = createTargeting({ camera, canvas, field: trash, isTouch, onPick: requestPickup });
scene.add(targeting.ring);

const state = {
  x: 0, z: 0, s: 0, side: 1, heading: 0, speed: 0,
  goal: null,      // item we're walking to
  pick: null,      // { item, t } while bending down
  lastFullWarn: -10,
  lastSave: 0,
};
const MAX_WADE = 0.35; // how deep the walker will step into the water
const PICK_TIME = 0.55;
const PICK_GRAB = 0.3;
const rp = {};

function placeAt(s, w, side) {
  const [x, z] = toWorld(s, side * (bankAt(s, side) - w));
  Object.assign(state, { x, z, s, side, goal: null, pick: null });
}

/** Swing the camera round to the wall side, looking out across the river. */
function faceRiver(snap) {
  const f = frameAt(state.s);
  orbit.lookFrom(f.nx * state.side, f.nz * state.side, snap);
}

// start where we left off, or at Queenhithe in the City of London
const startJump = RIVER.jumps.find((j) => j.name === 'Trig Lane Stairs') || RIVER.jumps[0];
if (progress.position && progress.position.v === RIVER.version) {
  // the tide restarts each session, so make sure the saved spot is above the water
  const { s, side } = progress.position;
  let w = progress.position.w;
  while (w > 1.5 && groundHeight(s, w, side) < tide.level + 0.2) w -= 0.5;
  placeAt(s, w, side);
}
else placeAt(startJump.s + 12, 9, startJump.side === 'north' ? 1 : -1);

function refreshStats() {
  const fill = bagFill(progress, volumeOf);
  ui.setStats(progress, fill);
  player.setBagFill(Math.min(1, fill / BAG_CAPACITY));
}
refreshStats();

/** Where (x, z) is in river terms, or null if it isn't foreshore you can stand on. */
function footing(x, z) {
  const r = world.riverPos(x, z);
  if (r.s < 25 || r.s > RIVER.length - 25) return null;
  const side = r.d >= 0 ? 1 : -1;
  const w = bankAt(r.s, side) - Math.abs(r.d);
  if (w < 0.6) return null;
  if (world.isBlocked(r.s, w, side, 0.25)) return null;
  const h = groundHeight(r.s, w, side);
  return { s: r.s, w, side, h, deep: h < tide.level - MAX_WADE };
}

function bagHasRoomFor(item) {
  if (item.kind !== 'trash') return true;
  return bagFill(progress, volumeOf) + item.type.volume <= BAG_CAPACITY;
}

function warnBagFull(time) {
  if (time - state.lastFullWarn < 2.5) return;
  state.lastFullWarn = time;
  ui.toast('Bag full: empty it at a BAG DROP bin by the river stairs', 'warn');
  audio.full();
}

function requestPickup(item) {
  if (modalOpen() || state.pick) return;
  if (!bagHasRoomFor(item)) { warnBagFull(clock.elapsedTime); return; }
  state.goal = item;
}

function collect(item) {
  trash.remove(item);
  if (item.kind === 'trash') {
    progress.bag.push(item.type.id);
    progress.totalTrash += 1;
    audio.pickup(item.type.id);
    // the low-tide mud holds the best finds
    const lowBonus = item.h < 0 ? 1.6 : 1;
    if (Math.random() < Math.min(0.5, findChance(progress.totalTrash) * lowBonus)) {
      const find = rollFind(progress.totalTrash, Math.random, regionBias(item.s, item.side, LANDMARKS));
      audio.glint();
      // reveal it in the mud just beside where the trash was
      const s = item.s + (Math.random() - 0.5) * 0.7;
      const w = Math.max(0.8, item.w + (Math.random() - 0.5) * 0.7);
      trash.spawnFind(s, w, item.side, item.key, find);
      ui.toast('Something is glinting in the mud…', 'good');
    } else {
      ui.toast(item.type.note ? `+ ${item.type.name}: ${item.type.note}` : `+ ${item.type.name}`);
    }
  } else {
    const f = item.find;
    const rec = progress.found[f.id] || { count: 0, first: Date.now() };
    rec.count += 1;
    progress.found[f.id] = rec;
    ui.showFind(f);
    audio.find(f.tier);
  }
  saveProgress(progress);
  refreshStats();
}

/** Look at a curiosity: an info card, a note in the cabinet, and it stays where it is. */
function inspect(item) {
  const c = item.curio;
  progress.spotted = progress.spotted || {};
  const rec = progress.spotted[c.id] || { count: 0, first: Date.now() };
  rec.count += 1;
  progress.spotted[c.id] = rec;
  saveProgress(progress);
  ui.showCurio(c, rec.count === 1);
}

function emptyBagIfAtBin(time) {
  if (!progress.bag.length) return;
  const { stairs, dist } = world.nearestBin(state.x, state.z);
  if (!stairs || dist > 1.7) return;
  const n = progress.bag.length;
  progress.emptied += n;
  progress.bag = [];
  saveProgress(progress);
  refreshStats();
  ui.toast(`Emptied ${n} piece${n === 1 ? '' : 's'} into the bin. Thank you!`, 'good');
  audio.bin();
  stairs.bin.lidOpenUntil = time + 0.8;
}

function travelTo(jump) {
  const side = jump.side === 'north' ? 1 : -1;
  ui.toast(`Travelling to ${jump.name}…`);
  // arrive at the foot of the stairs
  const arriveS = jump.s + (jump.kind === 'slipway' ? 7 : 10);
  let arriveW = 9;
  while (arriveW > 2 && groundHeight(arriveS, arriveW, side) < tide.level + 0.3) arriveW -= 0.5;
  placeAt(arriveS, arriveW, side);
  player.root.position.set(state.x, groundHeight(state.s, arriveW, side), state.z);
  faceRiver(true);
  showLoading(true);
  requestAnimationFrame(() => {
    world.preload(player.root.position, state.s);
    orbit.update(0, player.root.position, true);
    showLoading(false);
    savePosition(true);
  });
}

function savePosition(force = false) {
  const now = performance.now();
  if (!force && now - state.lastSave < 3000) return;
  state.lastSave = now;
  const f = footing(state.x, state.z);
  if (f) { progress.position = { s: f.s, w: f.w, side: f.side, v: RIVER.version }; saveProgress(progress); }
}

const loading = document.getElementById('loading');
function showLoading(on) { loading.classList.toggle('done', !on); }

// ---------------------------------------------------------------- loop helpers
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 70 : 55; // wider view on portrait phones
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const fwd = new THREE.Vector3();
const right = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const clock = new THREE.Clock();

function turnTowards(dx, dz, dt) {
  const targetHeading = Math.atan2(dx, dz);
  let diff = targetHeading - state.heading;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  state.heading += diff * Math.min(1, dt * 12);
}

function tryMove(dx, dz, step) {
  const candidates = [[state.x + dx * step, state.z + dz * step], [state.x + dx * step, state.z], [state.x, state.z + dz * step]];
  const here = footing(state.x, state.z);
  for (const [nx, nz] of candidates) {
    const f = footing(nx, nz);
    // deep water is off limits, unless it's a step up out of water the tide has risen over
    if (f && (!f.deep || (here && f.h > here.h))) { state.x = nx; state.z = nz; state.s = f.s; state.side = f.side; return true; }
  }
  return false;
}

// On "Auto" quality, if the game is struggling, step detail down: resolution first, then shadows.
const perf = { t: 0, frames: 0, step: 0 };
function watchPerformance(rawDt) {
  if (!quality.auto || document.hidden || modalOpen()) { perf.t = 0; perf.frames = 0; return; }
  perf.t += rawDt;
  perf.frames++;
  if (perf.t < 5) return;
  const fps = perf.frames / perf.t;
  perf.t = 0; perf.frames = 0;
  if (fps >= 26 || perf.step >= 2) return;
  perf.step++;
  if (perf.step === 1) renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1));
  else { renderer.shadowMap.enabled = false; scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); }
  resize();
  if (perf.step === 1) ui.toast('Lowered graphics detail to keep things smooth (change it in ⚙)');
}

function tick() {
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.05);
  const time = clock.elapsedTime;
  watchPerformance(rawDt);
  tide.update(dt);
  water.setLevel(tide.level + wakeLevel(time));

  // Movement relative to the camera's view.
  const input = modalOpen() ? { x: 0, y: 0 } : controls.vector;
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  fwd.normalize();
  right.crossVectors(fwd, UP).normalize();
  const mag = Math.min(1, Math.hypot(input.x, input.y));
  const maxSpeed = controls.running ? 5.5 : 3.2;
  let wantSpeed = mag * maxSpeed;

  if (state.pick) {
    wantSpeed = 0;
    state.pick.t += dt;
    if (!state.pick.done && state.pick.t >= PICK_GRAB) {
      state.pick.done = true;
      if (trash.items.includes(state.pick.item)) collect(state.pick.item);
    }
    if (state.pick.t >= PICK_TIME) state.pick = null;
  } else if (mag > 0.05) {
    state.goal = null; // manual control cancels walk-to
    const dx = (right.x * input.x + fwd.x * input.y) / mag;
    const dz = (right.z * input.x + fwd.z * input.y) / mag;
    tryMove(dx, dz, state.speed * dt);
    turnTowards(dx, dz, dt);
  } else if (state.goal) {
    const g = state.goal;
    if (!trash.items.includes(g)) {
      state.goal = null;
    } else {
      const dx = g.x - state.x, dz = g.z - state.z;
      const d = Math.hypot(dx, dz);
      if (d <= REACH * 0.8) {
        turnTowards(dx, dz, 1);
        state.goal = null;
        if (g.kind === 'curio') inspect(g);
        else if (bagHasRoomFor(g)) state.pick = { item: g, t: 0, done: false };
        else warnBagFull(time);
      } else {
        wantSpeed = 3.2;
        turnTowards(dx, dz, dt);
        if (!tryMove(dx / d, dz / d, Math.max(state.speed, 1) * dt)) {
          state.goal = null;
          ui.toast("Can't reach that from here", 'warn');
        }
      }
    }
  }
  state.speed = THREE.MathUtils.lerp(state.speed, wantSpeed, 0.15);

  // if the incoming tide has covered where you stand, it nudges you up the beach
  const fNow = footing(state.x, state.z);
  if (fNow && fNow.deep && !state.pick) {
    const [x, z] = toWorld(fNow.s, fNow.side * (bankAt(fNow.s, fNow.side) - Math.max(0.8, fNow.w - 1.6 * dt)));
    state.x = x; state.z = z;
    if (time - (state.lastTideWarn || -10) > 6) { state.lastTideWarn = time; ui.toast('The tide is coming in!', 'warn'); }
  }

  // footsteps
  state.stepDist = (state.stepDist || 0) + state.speed * dt;
  if (state.stepDist > 0.72) {
    state.stepDist = 0;
    if (fNow) audio.step(mudAt(fNow.s, fNow.w, fNow.side) > 0.5 || fNow.h < tide.level + 0.3);
  }
  weather.update(dt, time, camera.position);
  if (fNow) audio.update(dt, Math.max(0, Math.min(1, 1 - (fNow.h - tide.level) / 1.5)), weather.rain);
  updateTideGauge();

  emptyBagIfAtBin(time);

  let bend = 0;
  if (state.pick) {
    const t = state.pick.t / PICK_TIME;
    bend = t < 0.45 ? t / 0.45 : 1 - (t - 0.45) / 0.55;
  }

  const f = footing(state.x, state.z);
  player.root.position.set(state.x, f ? f.h : world.heightAt(state.x, state.z), state.z);
  player.body.rotation.y = state.heading;
  player.animate(dt, state.speed / 3.2, Math.max(0, bend));

  for (const st of world.stairs) {
    const open = st.bin.lidOpenUntil && time < st.bin.lidOpenUntil;
    st.bin.lid.rotation.x = THREE.MathUtils.lerp(st.bin.lid.rotation.x, open ? -1.1 : 0, 0.2);
  }

  world.update(player.root.position, state.s);
  {
    const rpNow = world.riverPos(state.x, state.z);
    boats.update(dt, time, { s: rpNow.s, d: rpNow.d });
    wildlife.update(dt, time, { s: state.s, side: state.side, x: state.x, z: state.z });
    mudlarks.update(dt, { s: state.s, side: state.side, x: state.x, z: state.z }, 1 - tide.fraction);
  }
  city.update(state.s);
  trash.update(dt, time, player.root.position);
  orbit.update(dt, player.root.position, false, state.heading, state.speed / 3.2);
  if (window.__camOverride) {
    // debug: free camera for inspecting the world from the console
    const o = window.__camOverride;
    camera.position.set(...o.pos);
    camera.lookAt(...o.look);
  }
  targeting.update(time, player.root.position);
  updateTargetLabel();
  ui.setPickupEnabled(!!targeting.target && !modalOpen());
  const where = describePosition(state.s, state.side);
  whereEl.textContent = where;
  map.setPlayer(state.x, state.z, where);
  savePosition();

  sun.position.copy(player.root.position).add(SUN_OFFSET);
  sun.target.position.copy(player.root.position);
  scene.userData.sky.position.copy(camera.position);

  water.update(time);
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

const whereEl = document.getElementById('where');

// preset views: keys 1-4, or the View button on touch screens
let viewIndex = 0;
function setView(n) {
  viewIndex = n;
  orbit.preset(n, state.heading);
  ui.toast(`View ${n + 1}: ${VIEWS[n].name}`);
}
window.addEventListener('keydown', (e) => {
  if (modalOpen()) return;
  const m = /^(Digit|Numpad)([1-4])$/.exec(e.code);
  if (m) setView(Number(m[2]) - 1);
});
document.getElementById('btn-view').addEventListener('click', () => setView((viewIndex + 1) % VIEWS.length));
const tLabel = document.getElementById('target-label');
const tName = document.getElementById('tl-name');
const tKind = document.getElementById('tl-kind');
const tmpV = new THREE.Vector3();
let labelFor = null;
/** Name the item you're aiming at (trash is identified; finds stay a mystery until picked up). */
function updateTargetLabel() {
  const t = targeting.target;
  if (!t || modalOpen()) { tLabel.classList.add('hidden'); labelFor = null; return; }
  tmpV.copy(t.mesh.position);
  tmpV.y += 0.45;
  tmpV.project(camera);
  if (tmpV.z > 1) { tLabel.classList.add('hidden'); return; }
  tLabel.style.left = `${((tmpV.x + 1) / 2) * window.innerWidth}px`;
  tLabel.style.top = `${((1 - tmpV.y) / 2) * window.innerHeight}px`;
  tLabel.classList.remove('hidden');
  if (labelFor === t && t.kind === 'find') return;
  labelFor = t;
  if (t.kind === 'find') {
    tLabel.className = 'find';
    tName.textContent = 'Something glinting…';
    tKind.textContent = 'pick it up to find out';
  } else if (t.kind === 'curio') {
    tLabel.className = 'curio';
    tName.textContent = t.curio.name;
    tKind.textContent = 'leave it be · look closer';
  } else {
    const room = BAG_CAPACITY - bagFill(progress, volumeOf);
    const fits = t.type.volume <= room;
    tLabel.className = fits ? '' : 'toobig';
    tName.textContent = t.type.name;
    tKind.textContent = fits ? `${t.type.classLabel} · ${t.type.volume} of ${BAG_CAPACITY}` : `${t.type.classLabel} · bag too full`;
  }
}
const tideFill = document.getElementById('tide-fill');
const tideText = document.getElementById('tide-text');
let lastGauge = -1;
function updateTideGauge() {
  const now = performance.now();
  if (now - lastGauge < 1000) return;
  lastGauge = now;
  tideFill.style.width = `${(tide.fraction * 100).toFixed(0)}%`;
  const mins = Math.max(1, Math.round(tide.untilTurn / 60));
  tideText.textContent = (tide.falling ? `going out · low in ${mins} min` : `coming in · high in ${mins} min`) + ` · ${weather.label}`;
}

// settings panel: sound and quality
{
  const panel = document.getElementById('settings');
  const soundBtn = document.getElementById('set-sound');
  const note = document.getElementById('set-note');
  const seg = document.getElementById('set-quality');
  const refresh = () => {
    soundBtn.textContent = audio.muted ? 'Off' : 'On';
    const choice = getQualityChoice();
    for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', b.dataset.q === choice);
    note.textContent = choice === 'auto' ? `Auto chose ${quality.name} for this device.` : 'Changing quality reloads the game.';
  };
  document.getElementById('btn-settings').addEventListener('click', () => { panel.classList.toggle('hidden'); refresh(); });
  soundBtn.addEventListener('click', () => { audio.setMuted(!audio.muted); refresh(); });
  seg.addEventListener('click', (e) => {
    const q = e.target.dataset?.q;
    if (!q || q === getQualityChoice()) return;
    setQualityChoice(q);
    savePosition(true);
    location.reload();
  });
}
ui.onPickupButton(() => { if (targeting.target) requestPickup(targeting.target); });

// first load: build the river around the start point before showing it
requestAnimationFrame(() => {
  player.root.position.set(state.x, world.heightAt(state.x, state.z), state.z);
  world.preload(player.root.position, state.s);
  faceRiver(true);
  orbit.update(0, player.root.position, true);
  showLoading(false);
  clock.getDelta();
  requestAnimationFrame(tick);
});

// Handy for debugging in the browser console.
window.__game = { scene, camera, player, state, world, trash, renderer, progress, targeting, travelTo, tide, audio, quality, city, weather, boats, wildlife, mudlarks };
