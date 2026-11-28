// Orbit camera that follows the mudlark.
// Desktop: right-drag (or middle-drag) to orbit, wheel to zoom, Q/E or PageUp/PageDown to turn,
// R/F to tilt, C to reset, 1–4 to snap to preset views behind the mudlark.
//   (Left mouse is kept free for targeting trash in milestone 2.)
// Touch: drag anywhere outside the control stick to orbit, pinch to zoom.
// The camera is pulled in if a wall or parapet would block the view of the player.
import * as THREE from 'three';

const DEFAULTS = { yaw: 0, pitch: THREE.MathUtils.degToRad(20), dist: 10 };
const deg = THREE.MathUtils.degToRad;
/** Preset views on keys 1–4 (and the View button): all directly behind the mudlark's back. */
export const PRESETS = [
  // low angles to the ground, so you look along the foreshore rather than down on it
  { name: 'Standard', pitch: deg(18), dist: 8.5 },
  { name: 'Over the shoulder', pitch: deg(14), dist: 3.6 },
  { name: 'High behind', pitch: deg(30), dist: 14 },
  { name: 'Far behind', pitch: deg(11), dist: 30 },
];
const LIMITS = {
  pitchMin: THREE.MathUtils.degToRad(8),
  pitchMax: THREE.MathUtils.degToRad(82),
  distMin: 3.5,
  distMax: 45,
};

export function createOrbitCamera({ camera, canvas, stick, blockers = [], groundAt }) {
  const target = { ...DEFAULTS };   // where input wants the camera
  const cur = { ...DEFAULTS };      // smoothed values actually used
  const keys = new Set();
  const focus = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const dir = new THREE.Vector3();
  const desired = new THREE.Vector3();

  const clampAll = () => {
    target.pitch = THREE.MathUtils.clamp(target.pitch, LIMITS.pitchMin, LIMITS.pitchMax);
    target.dist = THREE.MathUtils.clamp(target.dist, LIMITS.distMin, LIMITS.distMax);
  };
  // auto-follow: after the player turns the camera by hand, leave it alone for a moment
  let lastManual = -10;
  const manual = () => { lastManual = performance.now() / 1000; };
  const orbitBy = (dx, dy) => {
    manual();
    target.yaw -= dx * 0.006;
    target.pitch += dy * 0.005;
    clampAll();
  };

  // ----- Mouse -----
  let dragging = false;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && (e.button === 2 || e.button === 1)) {
      dragging = true;
      canvas.setPointerCapture(e.pointerId);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (dragging && e.pointerType === 'mouse') orbitBy(e.movementX, e.movementY);
  });
  canvas.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') dragging = false; });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    target.dist *= Math.exp(e.deltaY * 0.0012);
    clampAll();
  }, { passive: false });

  // ----- Touch: one finger orbits, two fingers pinch-zoom -----
  const touches = new Map();
  let pinchStart = 0;
  let pinchDist0 = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
      pinchDist0 = target.dist;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch' || !touches.has(e.pointerId)) return;
    const prev = touches.get(e.pointerId);
    const now = { x: e.clientX, y: e.clientY };
    touches.set(e.pointerId, now);
    if (touches.size === 1) {
      orbitBy((now.x - prev.x) * 1.3, (now.y - prev.y) * 1.3);
    } else if (touches.size === 2 && pinchStart > 0) {
      const [a, b] = [...touches.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      target.dist = pinchDist0 * (pinchStart / Math.max(d, 1));
      clampAll();
    }
  });
  const endTouch = (e) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinchStart = 0;
  };
  canvas.addEventListener('pointerup', endTouch);
  canvas.addEventListener('pointercancel', endTouch);
  // stop stick touches from also orbiting
  stick?.addEventListener('pointerdown', (e) => e.stopPropagation());

  // ----- Keys -----
  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'PageUp' || e.code === 'PageDown') e.preventDefault();
    if (e.code === 'KeyC') Object.assign(target, DEFAULTS);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  /**
   * heading / speed01: the mudlark's walking direction and pace. While walking, the camera swings
   * round to stay behind them (unless the player has just turned the camera by hand).
   */
  function update(dt, playerPos, snap = false, heading = null, speed01 = 0) {
    const turn = (keys.has('KeyQ') || keys.has('PageUp') ? 1 : 0) - (keys.has('KeyE') || keys.has('PageDown') ? 1 : 0);
    if (turn) manual();
    if (heading !== null && speed01 > 0.15 && performance.now() / 1000 - lastManual > 2) {
      let d = heading - target.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      target.yaw += d * Math.min(1, dt * 1.8 * Math.min(1, speed01));
    }
    const tilt = (keys.has('KeyR') ? 1 : 0) - (keys.has('KeyF') ? 1 : 0);
    target.yaw += turn * dt * 1.8;
    target.pitch += tilt * dt * 1.0;
    clampAll();

    const k = snap ? 1 : 1 - Math.exp(-dt * 10);
    // shortest-path yaw smoothing
    let dy = target.yaw - cur.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    cur.yaw += dy * k;
    cur.pitch += (target.pitch - cur.pitch) * k;
    cur.dist += (target.dist - cur.dist) * k;

    focus.set(playerPos.x, playerPos.y + 1.2, playerPos.z);
    // yaw 0 = camera on the wall side looking out across the river (+z)
    dir.set(
      -Math.sin(cur.yaw) * Math.cos(cur.pitch),
      Math.sin(cur.pitch),
      -Math.cos(cur.yaw) * Math.cos(cur.pitch),
    );

    // Pull in if the wall / parapet is in the way.
    let dist = cur.dist;
    if (blockers.length) {
      raycaster.set(focus, dir);
      raycaster.far = dist;
      const hit = raycaster.intersectObjects(blockers, false)[0];
      if (hit) dist = Math.max(1.2, hit.distance - 0.4);
    }
    desired.copy(focus).addScaledVector(dir, dist);

    // Never dip below the ground.
    if (groundAt) {
      const g = groundAt(desired.x, desired.z) + 0.4;
      if (desired.y < g) desired.y = g;
    }

    camera.position.copy(desired);
    camera.lookAt(focus);
  }

  return {
    update,
    reset: () => Object.assign(target, DEFAULTS),
    /**
     * Snap to preset view n (0-based), behind a mudlark facing `heading`
     * (the walking direction, as used by the player model: forward = (sin h, cos h)).
     */
    preset(n, heading) {
      const p = PRESETS[n];
      if (!p) return;
      target.pitch = cur.pitch = p.pitch;
      target.dist = cur.dist = p.dist;
      // camera sits opposite the way the mudlark faces
      target.yaw = cur.yaw = Math.atan2(Math.sin(heading), Math.cos(heading));
    },
    /** Point the camera from (dx, dz) — a horizontal direction from the player to the camera. */
    lookFrom(dx, dz, snap = false) {
      target.yaw = Math.atan2(-dx, -dz);
      DEFAULTS.yaw = target.yaw;
      if (snap) cur.yaw = target.yaw;
    },
  };
}
