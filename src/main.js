import * as THREE from 'three';
import { buildForeshore, STRETCH } from './foreshore.js';
import { buildWater } from './water.js';
import { buildPlayer } from './player.js';
import { createControls } from './controls.js';
import { createOrbitCamera } from './camera.js';
import { buildScatter } from './scatter.js';
import { buildRiverStairs } from './stairs.js';
import { createTrashField } from './trashfield.js';
import { createTargeting, REACH } from './interact.js';
import { createUI } from './ui.js';
import { TRASH_BY_ID } from './items.js';
import { BAG_CAPACITY, findChance, rollFind, loadProgress, saveProgress, bagFill } from './loot.js';
import { verticalGradient } from './geometry.js';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const HORIZON = '#c4ccc9';
scene.fog = new THREE.Fog(HORIZON, 70, 260);
scene.background = new THREE.Color(HORIZON);

// Sky dome with a soft gradient (overcast London).
{
  const g = new THREE.SphereGeometry(900, 24, 12);
  verticalGradient(g, HORIZON, '#7f9bb3', 0);
  const sky = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
  scene.add(sky);
  scene.userData.sky = sky;
}

// Lighting: soft sky fill plus a low sun from the south (across the river).
scene.add(new THREE.HemisphereLight('#dfe6ea', '#5b5446', 1.4));
const sun = new THREE.DirectionalLight('#fff2dc', 2.1);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 120 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);
const SUN_OFFSET = new THREE.Vector3(-25, 40, 35);

// ---------------------------------------------------------------- world
const foreshore = buildForeshore(scene);
const water = buildWater(scene, foreshore.makeHeightTexture(0.5), { pixel: 0.4, level: 0 });
const stairs = buildRiverStairs(scene, foreshore, [-60, 90]);
const scatter = buildScatter(scene, foreshore);
const field = createTrashField(scene, foreshore, { isBlocked: stairs.isBlocked });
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
  blockers: [...foreshore.blockers, ...stairs.blockers],
  groundAt: foreshore.heightAt,
});

// ---------------------------------------------------------------- game state
const progress = loadProgress();
const volumeOf = (id) => TRASH_BY_ID[id]?.volume ?? 1;
const isTouch = () => document.body.classList.contains('touch');

const ui = createUI();
const targeting = createTargeting({ camera, canvas, field, isTouch, onPick: requestPickup });
scene.add(targeting.ring);

const state = {
  x: 0, z: 9, heading: 0, speed: 0,
  goal: null,      // item we're walking to
  pick: null,      // { item, t } while bending down
  lastFullWarn: -10,
};
const WATER_LEVEL = 0;
const MAX_WADE = 0.35; // how deep the walker will step into the water
const PICK_TIME = 0.55;
const PICK_GRAB = 0.3;

function refreshStats() {
  const fill = bagFill(progress, volumeOf);
  ui.setStats(progress, fill);
  player.setBagFill(Math.min(1, fill / BAG_CAPACITY));
}
refreshStats();

function walkable(x, z) {
  if (Math.abs(x) > STRETCH.length / 2 - 8) return false;
  if (z < 0.6) return false;
  if (stairs.isBlocked(x, z, 0.25)) return false;
  return foreshore.heightAt(x, z) > WATER_LEVEL - MAX_WADE;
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
  if (ui.modalOpen || state.pick) return;
  if (!bagHasRoomFor(item)) { warnBagFull(clock.elapsedTime); return; }
  state.goal = item;
}

function collect(item) {
  const { x, z } = item;
  field.remove(item);
  if (item.kind === 'trash') {
    progress.bag.push(item.type.id);
    progress.totalTrash += 1;
    if (Math.random() < findChance(progress.totalTrash)) {
      const find = rollFind(progress.totalTrash);
      // reveal it in the mud just beside where the trash was
      const a = Math.random() * Math.PI * 2;
      field.spawnFind(x + Math.cos(a) * 0.35, z + Math.sin(a) * 0.35, find);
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
  const { bin, dist } = stairs.nearestBin(state.x, state.z);
  if (!bin || dist > 1.7) return;
  const n = progress.bag.length;
  progress.emptied += n;
  progress.bag = [];
  saveProgress(progress);
  refreshStats();
  ui.toast(`Emptied ${n} piece${n === 1 ? '' : 's'} into the bin. Thank you!`, 'good');
  bin.lidOpenUntil = time + 0.8;
}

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
  const nx = state.x + dx * step, nz = state.z + dz * step;
  if (walkable(nx, nz)) { state.x = nx; state.z = nz; return true; }
  if (walkable(nx, state.z)) { state.x = nx; return true; }
  if (walkable(state.x, nz)) { state.z = nz; return true; }
  return false;
}

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  // Movement relative to the camera's view.
  const input = ui.modalOpen ? { x: 0, y: 0 } : controls.vector;
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  fwd.normalize();
  right.crossVectors(fwd, UP).normalize();
  const mag = Math.min(1, Math.hypot(input.x, input.y));
  const maxSpeed = controls.running ? 5.5 : 3.2;
  let wantSpeed = mag * maxSpeed;

  if (state.pick) {
    // bending down: no walking
    wantSpeed = 0;
    state.pick.t += dt;
    if (!state.pick.done && state.pick.t >= PICK_GRAB) {
      state.pick.done = true;
      if (field.items.includes(state.pick.item)) collect(state.pick.item);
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
    if (!field.items.includes(g)) {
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

  // bend curve: down quickly, hold, back up
  let bend = 0;
  if (state.pick) {
    const t = state.pick.t / PICK_TIME;
    bend = t < 0.45 ? t / 0.45 : 1 - (t - 0.45) / 0.55;
  }

  player.root.position.set(state.x, foreshore.heightAt(state.x, state.z), state.z);
  player.body.rotation.y = state.heading;
  player.animate(dt, state.speed / 3.2, Math.max(0, bend));

  for (const b of stairs.bins) {
    const open = b.lidOpenUntil && time < b.lidOpenUntil;
    b.lid.rotation.x = THREE.MathUtils.lerp(b.lid.rotation.x, open ? -1.1 : 0, 0.2);
  }

  field.update(dt, time, player.root.position);
  orbit.update(dt, player.root.position);
  targeting.update(time, player.root.position);
  ui.setPickupEnabled(!!targeting.target && !ui.modalOpen);
  scatter.update(player.root.position);
  sun.position.copy(player.root.position).add(SUN_OFFSET);
  sun.target.position.copy(player.root.position);
  scene.userData.sky.position.copy(camera.position);

  water.update(time);
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

ui.onPickupButton(() => { if (targeting.target) requestPickup(targeting.target); });

player.root.position.set(state.x, foreshore.heightAt(state.x, state.z), state.z);
orbit.update(0, player.root.position, true);
requestAnimationFrame(tick);
setTimeout(() => ui.toast('Pick up trash to fill your bag, then empty it at a BAG DROP bin'), 600);

// Handy for debugging in the browser console.
window.__game = { scene, camera, player, state, foreshore, water, scatter, renderer, field, progress, stairs, targeting };
