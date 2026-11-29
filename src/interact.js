// Targeting: which item the player means.
// Mouse: hover highlights the item under the cursor, left-click picks it (walking there if needed).
// Touch: tap an item, or the nearest item auto-locks for the Pick up button.
// Keyboard: Space picks the current target.
import * as THREE from 'three';

export const REACH = 1.9; // metres from the player's feet to grab something

export function createTargeting({ camera, canvas, field, isTouch, onPick, blind = () => false }) {
  const ndc = new THREE.Vector2();
  const raycaster = new THREE.Raycaster();
  const tmp = new THREE.Vector3();
  let mouseInside = false;
  let hovered = null;
  let current = null;

  // reticle ring on the ground around the target
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.36, 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffe680', transparent: true, opacity: 0.9, depthTest: false }),
  );
  ring.renderOrder = 5;
  ring.visible = false;

  /** Item whose position is closest to the ray through screen point (px, py). */
  function pickAt(px, py, slack) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const { origin, direction } = raycaster.ray;
    let best = null;
    let bestScore = Infinity;
    for (const it of field.items) {
      if (!it.mesh.visible) continue; // can't aim at what you can't see yet
      tmp.copy(it.mesh.position).sub(origin);
      const along = tmp.dot(direction);
      if (along < 0 || along > 60) continue;
      const perp = Math.sqrt(Math.max(0, tmp.lengthSq() - along * along));
      const limit = slack + along * 0.012;
      if (perp < limit && perp + along * 0.002 < bestScore) { bestScore = perp + along * 0.002; best = it; }
    }
    return best;
  }

  let lastMouse = null;
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    mouseInside = true;
    lastMouse = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointerleave', () => { mouseInside = false; hovered = null; });

  // click / tap detection (short press without much movement)
  let down = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, type: e.pointerType };
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || down.id !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = performance.now() - down.t < 400;
    const type = down.type;
    down = null;
    if (moved > 12 || !quick) return;
    if (blind()) return; // running: not looking
    const item = pickAt(e.clientX, e.clientY, type === 'touch' ? 0.7 : 0.4);
    if (item) onPick(item);
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      if (current) onPick(current);
    }
  });

  return {
    ring,
    get target() { return current; },
    update(time, playerPos) {
      hovered = null;
      if (blind()) { current = null; ring.visible = false; canvas.classList.remove('over-item'); return; }
      if (mouseInside && lastMouse && !isTouch()) hovered = pickAt(lastMouse.x, lastMouse.y, 0.4);
      canvas.classList.toggle('over-item', !!hovered);
      const autoRadius = isTouch() ? 5 : REACH;
      current = hovered || field.nearest(playerPos.x, playerPos.z, autoRadius, (it) => it.mesh.visible);

      if (current) {
        const d = Math.hypot(current.x - playerPos.x, current.z - playerPos.z);
        ring.visible = true;
        ring.position.set(current.x, current.mesh.position.y + 0.02, current.z);
        const s = 1 + Math.sin(time * 6) * 0.08;
        ring.scale.set(s, 1, s);
        ring.material.color.set(current.kind === 'find' ? '#ffd24a' : current.kind === 'curio' ? '#8fd0ff' : current.kind === 'bird' ? '#c8a0ff' : d <= REACH ? '#9df58a' : '#ffffff');
      } else {
        ring.visible = false;
      }
    },
  };
}
