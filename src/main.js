import * as THREE from 'three';
import { createWaterMaterial } from './water.js';
import { buildPlayer, SKIN_TONES, HAIR_COLOURS, BODIES, GLOVES, DEFAULT_LOOK } from './player.js';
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
import { createMoorings } from './moorings.js';
import { createTraffic } from './traffic.js';
import { createSunbathers } from './sunbathers.js';
import { newlyCompletedSets } from './sets.js';
import { BIRD_BY_ID } from './birds.js';
import { blankStats, placeName, ACHIEVEMENTS, today, makeDaily, dailyEvent } from './goals.js';
import { createAudio } from './audio.js';
import { createFx, createFpsMeter } from './fx.js';
import { createDaylight } from './daylight.js';
import { createEvents } from './events.js';
import { createEndFog } from './endfog.js';
import { buildPutney } from './putney.js';
import { buildRiverside } from './riverside.js';
import { buildRiverside2 } from './riverside2.js';
import { createLadders } from './ladders.js';
import { setNightLevel } from './lamps.js';
import { resolveQuality, getQualityChoice, setQualityChoice } from './settings.js';
import { TRASH_BY_ID } from './items.js';
import {
  BAG_CAPACITY, findChance, rollFind, regionBias, loadProgress, saveProgress, bagFill,
  PERMITS, permitFor, REPORT_REP, MUST_REPORT, rollCondition,
} from './loot.js';
import { verticalGradient } from './geometry.js';

const quality = resolveQuality();
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality.name === 'high' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.pixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = quality.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
// shadows are redrawn every other frame: half the cost, and you can't tell the difference
renderer.shadowMap.autoUpdate = false;
let frameNo = 0;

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
const sunOff = new THREE.Vector3();
const lampGlow = new THREE.Color();

// ---------------------------------------------------------------- world
const tide = createTide();
const daylight = createDaylight();
const weather = createWeather(scene, {
  sky: scene.userData.sky, sun, hemi, fog: scene.fog, daylight,
  onChange: (st) => { if (st === 2) ui.toast('A spot of drizzle…'); },
});
const audio = createAudio();
const water = createWaterMaterial({ pixel: 0.4, level: tide.level });
const progress = loadProgress();
const trash = createTrashField(scene, { isBlocked: (...a) => world.isBlocked(...a) || moorings.blocks(...a), level: () => tide.level });
const world = createWorld(scene, { waterMaterial: water.material, trash, quality });
const city = createCity(scene, { loadR: quality.loadR, lite: quality.name === 'low' });
const endFog = createEndFog(scene, { fogNear: quality.fogNear, fogFar: quality.fogFar });

// boat wakes: each one lifts the water at the shore for a few seconds
const wakes = [];
const boats = createBoats(scene, {
  level: () => tide.level,
  onWake: (amp, delay) => wakes.push({ t0: clock.elapsedTime + delay, amp }),
});
const wildlife = createWildlife(scene, { level: () => tide.level });
const moorings = createMoorings(scene, { level: () => tide.level });
const traffic = createTraffic(scene);
const sunbathers = createSunbathers(scene, { level: () => tide.level, sunny: () => weather.label === 'sunny' });
const ladders = createLadders(scene);
const mudlarks = createMudlarks(scene, { level: () => tide.level, onGreet: (msg) => ui.toast(msg) });
// how busy it sounds: the middle of town (Westminster to London Bridge) is loudest, road bridges
// add their own traffic, trains rumble over railway bridges, and the Putney reach has rowing crews
const ROAD_BRIDGES = RIVER.bridges.filter((b) => !/Railway|Hungerford|Grosvenor|Millennium/.test(b.name));
const sWestminster = RIVER.bridges.find((b) => b.name === 'Westminster Bridge')?.s ?? 9400;
function soundOfPlace(s) {
  const central = Math.max(0, 1 - Math.abs(s - (sWestminster + 1200)) / 3200);
  let bridge = 0;
  for (const b of ROAD_BRIDGES) bridge = Math.max(bridge, 1 - Math.abs(b.s - s) / 160);
  const traffic = Math.min(1, 0.25 + central * 0.6 + bridge * 0.45 + (Math.abs(s - sWestminster) < 300 ? 0.2 : 0));
  const rowing = boats.boats.some((b) => b.small && Math.abs(b.s - s) < 350) ? 1 : 0;
  return { traffic, train: trafficTrain(), rowing };
}
const trafficTrain = () => traffic.trainNear;
// ---------------------------------------------------------------- tide safety
// As the tide comes in you're told to leave the foreshore by the stairs, a slipway or a ladder.
// Near one of those you can climb out and wait on the embankment until the water drops. Anyone
// still down there at high water gets cut off and rescued by the RNLI, and loses all their reputation.
const climbBtn = document.getElementById('btn-climb');
const tideEl = document.querySelector('.tide-row');
const fadeEl = document.getElementById('fade');
function exitsNear() {
  const out = [];
  for (const st of world.stairs) {
    if (st.kind === 'bin' || !st.arrival) continue;
    const [x, z] = toWorld(st.arrival.s, st.side * (bankAt(st.arrival.s, st.side) - st.arrival.w));
    out.push({ x, z, s: st.arrival.s, w: st.arrival.w, side: st.side, name: st.name });
  }
  for (const l of ladders.exits) out.push({ x: l.x, z: l.z, s: l.s, w: 1.2, side: l.side, name: 'a ladder' });
  return out;
}
function nearestExit(maxD = Infinity) {
  let best = null, bd = maxD;
  for (const e of exitsNear()) { const d = Math.hypot(e.x - state.x, e.z - state.z); if (d < bd) { bd = d; best = e; } }
  return best;
}
/** Skip the clock on until the tide has turned and dropped back a way (while you wait up top). */
function waitForTide() {
  const secs = (tide.falling ? 0 : tide.untilTurn) + 380;
  tide.update(secs);
  daylight.update(secs);
}
function fadeThrough(fn) {
  fadeEl.classList.add('on');
  setTimeout(() => { fn(); setTimeout(() => fadeEl.classList.remove('on'), 350); }, 700);
}
function climbOut() {
  const e = nearestExit(8);
  if (!e || state.rescuing) return;
  climbBtn.classList.add('hidden');
  fadeThrough(() => {
    waitForTide();
    placeAt(e.s, e.w, e.side);
    ui.toast('You wait up on the embankment with a cup of tea until the tide turns and the foreshore reappears.', 'good');
  });
}
climbBtn.addEventListener('click', climbOut);
window.addEventListener('keydown', (e) => { if (e.code === 'KeyC' && !climbBtn.classList.contains('hidden')) climbOut(); });

function rnliRescue() {
  state.rescuing = true;
  climbBtn.classList.add('hidden');
  audio.find('georgian');
  fadeThrough(() => {
    const lost = progress.rep || 0;
    progress.rep = 0;
    stats.rescues = (stats.rescues || 0) + 1;
    waitForTide();
    const j0 = RIVER.jumps[0];
    const e = nearestExit() || { s: j0.s + 4, w: 2, side: j0.side === 'north' ? 1 : -1 };
    placeAt(e.s, e.w, e.side);
    updateRepLine();
    saveProgress(progress);
    state.rescuing = false;
    ui.showInfo({
      tag: 'RNLI rescue', color: '#f07a1e', title: 'Cut off by the tide',
      sub: `The lifeboat crew from Tower station brought you ashore · −${lost} reputation`,
      text: 'The Thames rises up to seven metres here, fast, and the foreshore disappears. An RNLI crew picked you up and landed you safely, but you’ve lost all your reputation (your permits stay). Always know your way off before the tide turns. In real life, if you or someone else is in trouble on the river, call 999 and ask for the Coastguard.',
      button: 'Lesson learned',
    });
  });
}

function tideSafety(time, f) {
  const rising = !tide.falling;
  const frac = tide.fraction;
  const onBeach = !!f && !state.rescuing && !modalOpen();
  const exit = onBeach ? nearestExit(8) : null;
  climbBtn.classList.toggle('hidden', !(onBeach && exit && rising && frac > 0.45));
  tideEl.classList.toggle('danger', rising && frac > 0.75);
  if (!onBeach || !rising) { state.tideWarned = 0; return; }
  const mins = Math.max(1, Math.round(tide.untilTurn / 60));
  if (frac > 0.55 && time - (state.lastTideWarn || -99) > (frac > 0.78 ? 15 : 45)) {
    state.lastTideWarn = time;
    ui.toast(frac > 0.78
      ? `Leave the foreshore now! High water in ${mins} min. Get to stairs, a slipway or a ladder.`
      : 'The tide is coming in. Start making your way towards stairs, a slipway or a ladder.', 'warn');
  }
  // still down here as high water arrives: cut off
  if (frac > 0.93 && !exit) rnliRescue();
}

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
buildPutney(scene);
buildRiverside(scene);
buildRiverside2(scene);
const look = { ...DEFAULT_LOOK, ...(progress.look || {}) };
const player = buildPlayer(scene, look);
const controls = createControls({
  stick: document.getElementById('stick'),
  knob: document.getElementById('stick-knob'),
});

const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);
// on Low, don't draw anything past the fog: it can't be seen anyway
if (quality.name === 'low') camera.far = quality.fogFar + 80;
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

const ui = createUI({
  // washing a find at home: a splash, a little reputation, and its full ID card
  onWash: (def) => { audio.wake(0.12); addRep(1); saveProgress(progress); ui.toast(`Washed the ${def.name.toLowerCase()}: it comes up beautifully.`, 'good'); },
  onChange: () => saveProgress(progress),
});
const fx = createFx();
const fpsMeter = createFpsMeter(renderer);
const events = createEvents(scene, {
  level: () => tide.level, tide, placeName,
  toast: (m, k) => ui.toast(m, k), showInfo: (i) => ui.showInfo(i), addRep: (n) => addRep(n),
});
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
  const gloveEl = document.getElementById('look-gloves');
  gloveEl.innerHTML = '';
  for (const gl of GLOVES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = gl.label;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(look.gloves === gl.id));
    btn.classList.toggle('on', look.gloves === gl.id);
    btn.addEventListener('click', () => setLook({ gloves: gl.id }));
    gloveEl.appendChild(btn);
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
  explainRules();
});

// ---------------------------------------------------------------- the rules of the foreshore
// Anyone may pick up litter. Taking anything else home (anything you'd put in your pocket) needs a
// foreshore permit from the Port of London Authority. New players apply when they first arrive, and
// the permit comes through once they've shown willing by clearing two bags of litter.
const BAGS_FOR_PERMIT = 2;
const hasSearchPermit = () => (progress.permit || 0) >= 1;
// players from before the rule who have already emptied two bags simply have one; a Standard Permit
// that reputation alone handed out early (an old rule) is taken back until the two bags are done
if ((progress.stats?.bags || 0) >= BAGS_FOR_PERMIT) progress.permit = Math.max(progress.permit || 0, 1);
else progress.permit = 0;
progress.permit = Math.min(progress.permit || 0, 1); // one permit: the Standard Foreshore Permit
progress.searchPermit = hasSearchPermit() ? (progress.searchPermit || Date.now()) : null;
function explainRules() {
  // holders who never saw the permit card (e.g. granted it by an update) get it now, once
  if (hasSearchPermit()) { if (!progress.permitCardShown) grantSearchPermit(); return; }
  if (progress.permitApplied) return;
  progress.permitApplied = Date.now();
  saveProgress(progress);
  ui.showInfo({
    tag: 'The rules of the foreshore', color: '#5f9fd0', title: 'You’ve applied for a foreshore permit',
    sub: 'Issued by the Port of London Authority',
    text: 'Anyone can come down to the Thames foreshore and pick up litter: thank you! But taking anything else home, anything you’d put in your pocket, needs a permit, and anything over 300 years old must be reported. '
      + `Your application is in. While it’s processed, clear ${BAGS_FOR_PERMIT} bags of litter (empty your bag at a green BAG DROP bin) and your permit will arrive. Until then, if something glints in the mud, admire it and leave it where it lies.`,
    button: 'Understood',
  });
}
function grantSearchPermit() {
  progress.searchPermit = progress.searchPermit || Date.now();
  progress.permitCardShown = Date.now();
  progress.permit = Math.max(progress.permit || 0, 1);
  updateRepLine();
  saveProgress(progress);
  audio.find('elizabethan');
  ui.showInfo({
    tag: 'Permit granted', color: '#d8b45a', title: 'Your Standard Permit has arrived',
    sub: 'Port of London Authority foreshore permit',
    text: 'Thank you for clearing the litter. Your Standard Foreshore Permit covers all searching: you may pick up finds and take them home for your cabinet, scrape the surface (press X, or Scrape) and dig (press G, or Dig), backfilling every hole. Report anything significant to the Finds Liaison Officer for the Portable Antiquities Scheme. Not on the City of London’s north bank, where it’s eyes only, and not right beside the bridges. The PLA also issues a handful of Creative Permits, for collecting finds of no value to use in artwork, but that’s a story for another day.',
    button: 'Thank you',
  });
}
document.getElementById('set-help').addEventListener('click', () => { document.getElementById('settings').classList.add('hidden'); showTitle(); });
document.getElementById('hud-toggle').addEventListener('click', (e) => {
  const hud = document.getElementById('hud');
  hud.classList.toggle('collapsed');
  e.currentTarget.setAttribute('aria-expanded', String(!hud.classList.contains('collapsed')));
});
if (window.matchMedia('(max-height: 500px)').matches) document.getElementById('hud').classList.add('collapsed');
showTitle();
// what can be aimed at: litter, finds and curiosities, plus the birds around you (for birdwatching)
const aimField = {
  get items() {
    const birds = wildlife.birds.map((c) => ({ kind: 'bird', species: c.species, mesh: c.root, get x() { return c.root.position.x; }, get z() { return c.root.position.z; } }));
    return birds.length ? trash.items.concat(birds) : trash.items;
  },
  nearest: (...a) => trash.nearest(...a),
};
// running: you don't see or pick up anything until you slow to a walk
const isRunning = () => controls.running && state.speed > 3.3;
const targeting = createTargeting({ camera, canvas, field: aimField, isTouch, blind: isRunning, onPick: (it) => (it.kind === 'bird' ? watchBird(it) : requestPickup(it)) });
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
  if (world.isBlocked(r.s, w, side, 0.25) || moorings.blocks(r.s, w, side, 0.2) || sunbathers.blocks(r.s, w, side, 0.2)) return null;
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
  ui.toast('Bag full: empty it at a green BAG DROP bin at the foot of the wall', 'warn');
  audio.full();
}

function requestPickup(item) {
  if (modalOpen() || state.pick) return;
  if (isRunning()) return;
  if (item.kind === 'find' && !hasSearchPermit()) {
    const left = Math.max(0, BAGS_FOR_PERMIT - (stats.bags || 0));
    ui.toast(`No permit yet: leave it where it lies. Clear ${left} more bag${left === 1 ? '' : 's'} of litter and your permit will arrive.`, 'warn');
    return;
  }
  if (!bagHasRoomFor(item)) { warnBagFull(clock.elapsedTime); return; }
  state.goal = item;
}

// ---------------------------------------------------------------- goals: stats, achievements, daily challenges
progress.stats = { ...blankStats(), ...(progress.stats || {}) };
progress.achievements = progress.achievements || {};
if (!progress.daily || progress.daily.date !== today()) progress.daily = makeDaily(today());
const stats = progress.stats;
function goalEvent(ev) {
  for (const c of dailyEvent(progress.daily, ev)) {
    ui.toast(`Daily challenge complete: ${c.text}! +10 reputation`, 'good');
    audio.glint();
    addRep(10);
  }
}
function checkAchievements() {
  for (const a of ACHIEVEMENTS) {
    if (progress.achievements[a.id] || !a.test(progress, stats)) continue;
    progress.achievements[a.id] = Date.now();
    ui.toast(`Achievement: ${a.name}`, 'good');
    audio.find('georgian');
  }
}
let goalTimer = 0;
let lastFalling = null;
/** Per-frame bookkeeping for stats that build up over time. */
function trackGoals(dt) {
  if (state.speed > 0.3) stats.distance += state.speed * dt;
  if (weather.rain > 0.3) stats.drizzle += dt;
  if (lastFalling !== null && lastFalling !== tide.falling) stats.tides += 1;
  lastFalling = tide.falling;
  if (tide.fraction < 0.03) stats.lowWater = true;
  for (const j of RIVER.jumps) {
    if (!stats.visited[j.name] && (j.side === 'north') === (state.side > 0) && Math.abs(j.s - state.s) < 20) {
      stats.visited[j.name] = Date.now();
      ui.toast(`Visited ${j.name}`);
    }
  }
  for (const b of RIVER.bridges) if (!stats.bridges[b.name] && Math.abs(b.s - state.s) < 25) stats.bridges[b.name] = Date.now();
  goalTimer -= dt;
  if (goalTimer <= 0) { goalTimer = 2; checkAchievements(); }
}

// ---------------------------------------------------------------- reputation and permits
const repLine = document.getElementById('rep-line');
function updateRepLine() {
  const p = progress.permit || 0;
  const bagsLeft = Math.max(0, BAGS_FOR_PERMIT - (progress.stats?.bags || 0));
  repLine.textContent = p === 0
    ? `No permit yet · ${bagsLeft} bag${bagsLeft === 1 ? '' : 's'} of litter to go · reputation ${progress.rep || 0}`
    : `Standard Permit · reputation ${progress.rep || 0}`;
  document.body.classList.toggle('permit-1', p >= 1);
}
function addRep(n) {
  if (!n) return;
  progress.rep = (progress.rep || 0) + n;
  const p = permitFor(progress.rep, progress.permit || 0);
  if (p > (progress.permit || 0)) {
    progress.permit = p;
    const P = PERMITS[p];
    ui.showInfo({
      tag: 'Permit granted', color: '#d8b45a', title: P.name,
      sub: 'A foreshore permit, as issued by the Port of London Authority',
      text: `Your litter-picking and careful recording have earned you a ${P.name}. You may now ${P.can.charAt(0).toLowerCase()}${P.can.slice(1)} `
        + 'Press G, or the Dig button, to dig. '
        + 'Not on the City of London’s north bank, where it’s eyes only, and not right beside the bridges.',
      button: 'Thank you',
    });
    audio.find('roman');
  }
  updateRepLine();
}
updateRepLine();

function collect(item) {
  trash.remove(item);
  if (item.kind === 'trash') {
    progress.bag.push(item.type.id);
    progress.totalTrash += 1;
    addRep(1 + events.onLitter()); // double while helping a clean-up crew
    stats.cleared += 1;
    stats.litter[item.type.id] = (stats.litter[item.type.id] || 0) + 1;
    const place = placeName(item.s);
    stats.byPlace[place] = (stats.byPlace[place] || 0) + 1;
    goalEvent({ type: 'litter', id: item.type.id, s: item.s, side: item.side });
    audio.pickup(item.type.id);
    // the low-tide mud holds the best finds
    const lowBonus = item.h < 0 ? 1.6 : 1;
    if (Math.random() < Math.min(0.5, findChance(progress.totalTrash) * lowBonus * events.findBoost)) {
      const find = rollFind(progress.totalTrash, Math.random, regionBias(item.s, item.side, LANDMARKS));
      audio.glint();
      // reveal it in the mud just beside where the trash was
      const s = item.s + (Math.random() - 0.5) * 0.7;
      const w = Math.max(0.8, item.w + (Math.random() - 0.5) * 0.7);
      trash.spawnFind(s, w, item.side, item.key, find);
      ui.toast(hasSearchPermit() ? 'Something is glinting in the mud…' : 'Something is glinting in the mud… but without a permit, you must leave it.', 'good');
    } else {
      ui.toast(item.type.note ? `+ ${item.type.name}: ${item.type.note}` : `+ ${item.type.name}`);
    }
  } else {
    const f = item.find;
    const rec = progress.found[f.id] || { count: 0, first: Date.now(), where: `${placeName(item.s)}, ${item.side > 0 ? 'north' : 'south'} bank` };
    rec.count += 1;
    const condition = rollCondition(Math.random, item.depth || 0);
    rec.best = Math.max(rec.best ?? -1, condition);
    progress.found[f.id] = rec;
    stats.eras[f.tier] = (stats.eras[f.tier] || 0) + 1;
    if (f.complete) stats.completes += 1;
    goalEvent({ type: 'find', tier: f.tier });
    addRep(f.tier === 'georgian' ? REPORT_REP.georgian : MUST_REPORT.has(f.tier) ? 0 : 1);
    ui.showFind(f, {
      condition,
      onReport: () => {
        rec.reported = (rec.reported || 0) + 1;
        addRep(REPORT_REP[f.tier]);
        ui.toast(`Recorded by the Finds Liaison Officer: +${REPORT_REP[f.tier]} reputation`, 'good');
        saveProgress(progress);
      },
    });
    audio.find(f.tier, fx.celebrate(f));
    // finishing a collection set
    for (const st of newlyCompletedSets(progress)) {
      progress.sets[st.id] = Date.now();
      addRep(st.reward);
      setTimeout(() => ui.showInfo({ tag: 'Set complete', color: '#c9a640', title: st.name, sub: `${st.finds.length} finds collected · +${st.reward} reputation`, text: st.text, button: 'Wonderful' }), 400);
    }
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
  if (rec.count === 1) addRep(2);
  goalEvent({ type: 'curio', id: c.id });
  saveProgress(progress);
  ui.showCurio(c, rec.count === 1);
}

/** Birdwatching: look at a bird through your binoculars for its card, and tick it off your list. */
function watchBird(item) {
  if (modalOpen()) return;
  const def = BIRD_BY_ID[item.species];
  if (!def) return;
  if (Math.hypot(item.x - state.x, item.z - state.z) > 60) { ui.toast('Too far away to make out properly.'); return; }
  progress.birds = progress.birds || {};
  const rec = progress.birds[def.id] || { count: 0, first: Date.now() };
  rec.count += 1;
  progress.birds[def.id] = rec;
  if (rec.count === 1) addRep(2);
  saveProgress(progress);
  ui.showBird(def, rec.count === 1);
}

// ---------------------------------------------------------------- scraping and digging
const holes = [];
const holeMat = new THREE.MeshStandardMaterial({ color: '#3b3026', roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
const spoilMat = new THREE.MeshStandardMaterial({ color: '#5a4a38', roughness: 1, flatShading: true });
const SCRAPE_LINES = ['Just mud and oyster shell this time.', 'Nothing but gravel.', 'A bit of brick, nothing more.', 'Only coal and bone fragments.'];

/** Why you can't scrape or dig here, or null if you can. */
function noDigReason(f) {
  const bridgeS = (n) => RIVER.bridges.find((b) => b.name === n)?.s ?? -1e9;
  if (f.h < tide.level + 0.05) return 'You can’t dig under water.';
  if (f.side > 0 && f.s > bridgeS('Blackfriars Bridge') - 60 && f.s < bridgeS('Tower Bridge') + 100) {
    return 'City of London foreshore: eyes only here, no scraping or digging.';
  }
  if (RIVER.bridges.some((b) => Math.abs(b.s - f.s) < 25)) return 'Too close to the bridge to scrape or dig.';
  if (holes.some((h) => Math.hypot(h.x - state.x, h.z - state.z) < 1.3)) return 'You’ve already searched this spot.';
  return null;
}

function startWork(depth) {
  if (modalOpen() || state.pick || state.work) return;
  if ((progress.permit || 0) < 1) {
    ui.toast(depth === 1 ? `Scraping needs a Standard Permit: clear ${BAGS_FOR_PERMIT} bags of litter first.` : `Digging needs a Standard Permit: clear ${BAGS_FOR_PERMIT} bags of litter first.`, 'warn');
    return;
  }
  const f = footing(state.x, state.z);
  if (!f) return;
  const why = noDigReason(f);
  if (why) { ui.toast(why, 'warn'); return; }
  state.goal = null;
  state.work = { t: 0, dur: depth === 1 ? 2.2 : 3.6, depth, f, tick: 0 };
}

function finishWork(w) {
  const { depth, f } = w;
  if (depth === 1) { stats.scrapes += 1; goalEvent({ type: 'scrape' }); } else stats.digs += 1;
  // leave a scrape or a hole (holes are backfilled after a while)
  const r = depth === 1 ? 0.38 : 0.55;
  const hole = new THREE.Mesh(new THREE.CircleGeometry(r, 10).rotateX(-Math.PI / 2), holeMat);
  hole.scale.z = depth === 1 ? 1.6 : 1;
  hole.position.set(state.x, f.h + 0.02, state.z);
  hole.rotation.y = state.heading;
  scene.add(hole);
  const parts = [hole];
  if (depth === 2) {
    const spoil = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 0).scale(1.2, 0.45, 1), spoilMat);
    spoil.position.set(state.x + Math.cos(state.heading) * 0.8, f.h + 0.05, state.z - Math.sin(state.heading) * 0.8);
    scene.add(spoil);
    parts.push(spoil);
  }
  holes.push({ x: state.x, z: state.z, parts, until: clock.elapsedTime + (depth === 2 ? 45 : 90) });

  const chance = depth === 1 ? 0.3 : 0.48;
  if (Math.random() < chance) {
    const find = rollFind(progress.totalTrash, Math.random, regionBias(f.s, f.side, LANDMARKS), depth);
    const fx = state.x + Math.sin(state.heading) * 0.5, fz = state.z + Math.cos(state.heading) * 0.5;
    const ff = footing(fx, fz) || f;
    trash.spawnFind(ff.s, Math.max(0.8, ff.w), f.side, 'dig', find, depth);
    audio.glint();
    ui.toast(depth === 1 ? 'Something turned up in the scrape!' : 'Something in the hole!', 'good');
  } else {
    ui.toast(SCRAPE_LINES[Math.floor(Math.random() * SCRAPE_LINES.length)]);
  }
}

function updateHoles(time) {
  for (let i = holes.length - 1; i >= 0; i--) {
    const h = holes[i];
    if (time > h.until) {
      for (const m of h.parts) { scene.remove(m); m.geometry.dispose(); }
      holes.splice(i, 1);
    }
  }
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyX') startWork(1);
  if (e.code === 'KeyG') startWork(2);
});
// ---------------------------------------------------------------- whistling and humming
const whistleBtn = document.getElementById('btn-whistle');
let tuneUntil = 0;
const REPLIES = ['Someone along the beach joins in.', 'A mudlark picks up the tune.', '“Lovely! I know that one,” calls a mudlark.', 'Another mudlark carries it on.'];
function floatNote(sym) {
  // a little note rising from the player's head
  const v = player.root.position.clone();
  v.y += 2;
  v.project(camera);
  if (v.z > 1) return;
  const el = document.createElement('div');
  el.className = 'fx-note';
  el.textContent = sym;
  el.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth + (Math.random() - 0.5) * 30}px`;
  el.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight}px`;
  document.body.appendChild(el);
  el.animate([{ transform: 'translate(-50%, 0)', opacity: 0 }, { transform: 'translate(-50%, -20px)', opacity: 1, offset: 0.2 }, { transform: 'translate(-30%, -70px)', opacity: 0 }],
    { duration: 1600, easing: 'ease-out' }).onfinish = () => el.remove();
}
function playTune(kind) {
  const now = performance.now() / 1000;
  if (now < tuneUntil || modalOpen()) return;
  const t = audio.tune(kind, null, look.body);
  if (!t) return;
  const len = t.len;
  tuneUntil = now + len + 0.3;
  const btn = kind === 'whistle' ? whistleBtn : humBtn;
  btn.classList.add('on');
  setTimeout(() => btn.classList.remove('on'), (len + 0.3) * 1000);
  const title = t.name.startsWith('the ') ? t.name : `“${t.name}”`;
  ui.toast(`♪ You ${kind === 'whistle' ? 'whistle' : 'hum'} ${title}`);
  const syms = kind === 'whistle' ? ['♪', '♫', '♬'] : ['♩', '♪'];
  for (let i = 0; i < Math.ceil(len / 0.45); i++) setTimeout(() => floatNote(syms[i % syms.length]), i * 450);
  // a mudlark nearby sometimes joins in with the same tune
  const near = mudlarks.figures.some((f) => Math.hypot(f.root.position.x - state.x, f.root.position.z - state.z) < 30);
  if (near && Math.random() < 0.5) {
    setTimeout(() => { audio.tune(kind, t.name, ['woman', 'man', 'other'][Math.floor(Math.random() * 3)]); ui.toast(REPLIES[Math.floor(Math.random() * REPLIES.length)]); }, (len + 0.8) * 1000);
  }
}
window.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyH') playTune('whistle');
  if (e.code === 'KeyJ') playTune('hum');
});
const humBtn = document.getElementById('btn-hum');
// Run: hold the Run button on touch screens (keyboards hold Shift); the other thumb steers
const runBtn = document.getElementById('btn-run');
const setRun = (on) => { controls.runToggle = on; runBtn.classList.toggle('on', on); runBtn.setAttribute('aria-pressed', String(on)); };
runBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); setRun(true); try { runBtn.setPointerCapture(e.pointerId); } catch { /* keep running until release */ } });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) runBtn.addEventListener(ev, () => setRun(false));
runBtn.addEventListener('contextmenu', (e) => e.preventDefault());
whistleBtn.addEventListener('click', () => playTune('whistle'));
humBtn.addEventListener('click', () => playTune('hum'));
document.getElementById('btn-scrape').addEventListener('click', () => startWork(1));
document.getElementById('btn-dig').addEventListener('click', () => startWork(2));

function emptyBagIfAtBin(time) {
  if (!progress.bag.length) return;
  const { stairs, dist } = world.nearestBin(state.x, state.z);
  if (!stairs || dist > 1.7) return;
  const n = progress.bag.length;
  progress.emptied += n;
  addRep(3);
  stats.bags += 1;
  updateRepLine();
  if (!hasSearchPermit() && stats.bags >= BAGS_FOR_PERMIT) setTimeout(grantSearchPermit, 900);
  else if (!hasSearchPermit()) ui.toast(`${BAGS_FOR_PERMIT - stats.bags} more bag${BAGS_FOR_PERMIT - stats.bags === 1 ? '' : 's'} of litter and your permit will come through.`);
  goalEvent({ type: 'bag' });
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
  fpsMeter.tick(rawDt);
  tide.update(dt);
  daylight.update(dt);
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

  if (state.work) {
    // scraping or digging: stay put, stooped, with the sound of the trowel
    wantSpeed = 0;
    state.work.t += dt;
    state.work.tick -= dt;
    if (state.work.tick <= 0) { state.work.tick = 0.4; audio.step(true); }
    if (state.work.t >= state.work.dur) { const w = state.work; state.work = null; finishWork(w); }
  } else if (state.pick) {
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
  if (fNow && fNow.deep && !state.pick && !state.rescuing) {
    const [x, z] = toWorld(fNow.s, fNow.side * (bankAt(fNow.s, fNow.side) - Math.max(0.8, fNow.w - 1.6 * dt)));
    state.x = x; state.z = z;
  }
  tideSafety(time, fNow);

  // footsteps
  state.stepDist = (state.stepDist || 0) + state.speed * dt;
  if (state.stepDist > 0.72) {
    state.stepDist = 0;
    // mostly a squelch; on dry, gravelly ground, now and then a crunch
    if (fNow) {
      const gravel = mudAt(fNow.s, fNow.w, fNow.side) < 0.25 && fNow.h > tide.level + 0.6;
      audio.step(!(gravel && Math.random() < 0.35));
    }
  }
  weather.update(dt, time, camera.position);
  if (fNow) audio.update(dt, Math.max(0, Math.min(1, 1 - (fNow.h - tide.level) / 1.5)), weather.rain);
  updateTideGauge();

  emptyBagIfAtBin(time);
  updateHoles(time);
  trackGoals(dt);

  let bend = 0;
  if (state.work) bend = 0.85 + Math.sin(state.work.t * 9) * 0.12;
  else if (state.pick) {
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
    moorings.update(state.s, time);
    ladders.update(state.s);
    traffic.update(time, state.s);
    sunbathers.update(state.s);
    mudlarks.update(dt, { s: state.s, side: state.side, x: state.x, z: state.z }, 1 - tide.fraction);
    events.update(dt, { s: state.s, side: state.side, x: state.x, z: state.z });
    audio.setPlace(soundOfPlace(state.s));
  }
  city.update(state.s);
  endFog.update(state.s);
  // eyes on the path while running: small things fade from view and come back as you slow
  trash.look = THREE.MathUtils.clamp(trash.look + (isRunning() ? -dt * 4 : dt * 2), 0, 1);
  if (isRunning() && state.goal) state.goal = null; // and you won't stop to pick things up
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

  // the sun sinks towards the west as the day goes on
  const dl = daylight.state;
  sunOff.set(SUN_OFFSET.x * (1.6 - dl.elev * 0.6), 6 + (SUN_OFFSET.y - 6) * dl.elev, SUN_OFFSET.z * (0.4 + dl.elev * 0.6));
  sun.position.copy(player.root.position).add(sunOff);
  setNightLevel(dl.lights);
  lampGlow.setRGB(1, 0.75, 0.4).multiplyScalar(dl.lights * 0.35);
  water.setLight(dl.water, lampGlow);
  sun.target.position.copy(player.root.position);
  scene.userData.sky.position.copy(camera.position);

  water.update(time);
  // shadows only need redrawing every other frame (every fourth on Low)
  if ((frameNo++ & (quality.name === 'low' ? 3 : 1)) === 0) renderer.shadowMap.needsUpdate = true;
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
  } else if (t.kind === 'bird') {
    tLabel.className = 'curio';
    tName.textContent = BIRD_BY_ID[t.species]?.name || 'A bird';
    tKind.textContent = 'click to watch it';
  } else {
    const room = BAG_CAPACITY - bagFill(progress, volumeOf);
    const fits = t.type.volume <= room;
    tLabel.className = fits ? '' : 'toobig';
    tName.textContent = t.type.name;
    tKind.textContent = t.type.volume === 0 ? `${t.type.classLabel} · takes no space`
      : fits ? `${t.type.classLabel} · ${t.type.volume} of ${BAG_CAPACITY}` : `${t.type.classLabel} · bag too full`;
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
  tideText.textContent = (tide.falling ? `going out · low in ${mins} min` : `coming in · high in ${mins} min`) + ` · ${weather.label}${daylight.label !== 'day' ? ' · ' + daylight.label : ''}`;
}

// settings panel: sound and quality
{
  const panel = document.getElementById('settings');
  const soundBtn = document.getElementById('set-sound');
  const note = document.getElementById('set-note');
  const seg = document.getElementById('set-quality');
  const dayBtn = document.getElementById('set-day');
  dayBtn.addEventListener('click', () => { daylight.enabled = !daylight.enabled; refresh(); });
  const refresh = () => {
    soundBtn.textContent = audio.muted ? 'Off' : 'On';
    dayBtn.textContent = daylight.enabled ? 'Changes' : 'Always day';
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
ui.onPickupButton(() => { const t = targeting.target; if (t) (t.kind === 'bird' ? watchBird(t) : requestPickup(t)); });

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
window.__game = { scene, camera, player, state, world, trash, renderer, progress, targeting, travelTo, tide, audio, quality, city, weather, boats, wildlife, mudlarks, moorings, traffic, sunbathers, fx, daylight, events };
