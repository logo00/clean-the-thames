import * as THREE from 'three';
import { createWaterMaterial } from './water.js';
import { buildPlayer } from './player.js';
import { createControls } from './controls.js';
import { createOrbitCamera } from './camera.js';
import { createTrashField } from './trashfield.js';
import { createTargeting, REACH } from './interact.js';
import { createUI } from './ui.js';
import { createWorld } from './world.js';
import { createMap, describePosition } from './map.js';
import { RIVER, toWorld, bankAt, frameAt } from './river.js';
import { groundHeight } from './terrain.js';
import { TRASH_BY_ID } from './items.js';
import {
  BAG_CAPACITY, findChance, rollFind, regionBias, loadProgress, saveProgress, bagFill,
} from './loot.js';
import { verticalGradient } from './geometry.js';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const HORIZON = '#c4ccc9';
scene.fog = new THREE.Fog(HORIZON, 90, 480);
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
scene.add(new THREE.HemisphereLight('#dfe6ea', '#5b5446', 1.4));
const sun = new THREE.DirectionalLight('#fff2dc', 2.1);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 140 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);
const SUN_OFFSET = new THREE.Vector3(-25, 40, 35);

// ---------------------------------------------------------------- world
const water = createWaterMaterial({ pixel: 0.4, level: 0 });
const progress = loadProgress();
const trash = createTrashField(scene, { isBlocked: (...a) => world.isBlocked(...a) });
const world = createWorld(scene, { waterMaterial: water.material, trash });
const player = buildPlayer(scene);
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
  bankside: RIVER.jumps.find((j) => j.name === 'Bankside')?.s,
  queenhithe: RIVER.jumps.find((j) => j.name === 'Queenhithe')?.s,
  westminster: RIVER.bridges.find((b) => b.name === 'Westminster Bridge')?.s,
};

const ui = createUI();
const map = createMap({ onTravel: travelTo });
const modalOpen = () => ui.modalOpen || map.open;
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
const startJump = RIVER.jumps.find((j) => j.name === 'Queenhithe') || RIVER.jumps[0];
if (progress.position) placeAt(progress.position.s, progress.position.w, progress.position.side);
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
  if (h < -MAX_WADE) return null;
  return { s: r.s, w, side, h };
}

function bagHasRoomFor(item) {
  if (item.kind !== 'trash') return true;
  return bagFill(progress, volumeOf) + item.type.volume <= BAG_CAPACITY;
}

function warnBagFull(time) {
  if (time - state.lastFullWarn < 2.5) return;
  state.lastFullWarn = time;
  ui.toast('Bag full: empty it at a BAG DROP bin by the river stairs', 'warn');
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
    if (Math.random() < findChance(progress.totalTrash)) {
      const find = rollFind(progress.totalTrash, Math.random, regionBias(item.s, item.side, LANDMARKS));
      // reveal it in the mud just beside where the trash was
      const s = item.s + (Math.random() - 0.5) * 0.7;
      const w = Math.max(0.8, item.w + (Math.random() - 0.5) * 0.7);
      trash.spawnFind(s, w, item.side, item.key, find);
      ui.toast('Something is glinting in the mud…', 'good');
    } else {
      ui.toast(`+ ${item.type.name}`);
    }
  } else {
    const f = item.find;
    const rec = progress.found[f.id] || { count: 0, first: Date.now() };
    rec.count += 1;
    progress.found[f.id] = rec;
    ui.showFind(f);
  }
  saveProgress(progress);
  refreshStats();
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
  stairs.bin.lidOpenUntil = time + 0.8;
}

function travelTo(jump) {
  const side = jump.side === 'north' ? 1 : -1;
  ui.toast(`Travelling to ${jump.name}…`);
  // arrive at the foot of the stairs
  placeAt(jump.s + 10, 9, side);
  player.root.position.set(state.x, groundHeight(state.s, 9, side), state.z);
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
  if (f) { progress.position = { s: f.s, w: f.w, side: f.side }; saveProgress(progress); }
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
  for (const [nx, nz] of candidates) {
    const f = footing(nx, nz);
    if (f) { state.x = nx; state.z = nz; state.s = f.s; state.side = f.side; return true; }
  }
  return false;
}

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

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
        if (bagHasRoomFor(g)) state.pick = { item: g, t: 0, done: false };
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
  trash.update(dt, time, player.root.position);
  orbit.update(dt, player.root.position);
  if (window.__camOverride) {
    // debug: free camera for inspecting the world from the console
    const o = window.__camOverride;
    camera.position.set(...o.pos);
    camera.lookAt(...o.look);
  }
  targeting.update(time, player.root.position);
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
  setTimeout(() => ui.toast('Pick up trash to fill your bag, then empty it at a BAG DROP bin'), 600);
});

// Handy for debugging in the browser console.
window.__game = { scene, camera, player, state, world, trash, renderer, progress, targeting, travelTo };
