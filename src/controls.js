// Movement input: WASD / arrow keys on desktop, a virtual control stick on touch screens.
// `vector` returns { x, y } in [-1, 1]: x = screen right, y = screen up (away from camera).

const KEYS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  run: ['ShiftLeft', 'ShiftRight'],
};

export function createControls({ stick, knob }) {
  const down = new Set();
  const stickVec = { x: 0, y: 0 };
  let stickPointer = null;
  const RADIUS = 50;

  window.addEventListener('keydown', (e) => {
    down.add(e.code);
    if (e.code.startsWith('Arrow')) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => down.delete(e.code));
  window.addEventListener('blur', () => down.clear());

  const enableTouch = () => document.body.classList.add('touch');
  if (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) enableTouch();
  window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') enableTouch(); });

  function setStick(e) {
    const r = stick.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) { dx *= RADIUS / len; dy *= RADIUS / len; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    stickVec.x = dx / RADIUS;
    stickVec.y = -dy / RADIUS;
  }
  function releaseStick() {
    stickPointer = null;
    stickVec.x = stickVec.y = 0;
    knob.style.transform = '';
  }
  stick.addEventListener('pointerdown', (e) => {
    stickPointer = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    setStick(e);
  });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === stickPointer) setStick(e); });
  stick.addEventListener('pointerup', releaseStick);
  stick.addEventListener('pointercancel', releaseStick);

  const any = (list) => list.some((k) => down.has(k));

  return {
    get vector() {
      let x = (any(KEYS.right) ? 1 : 0) - (any(KEYS.left) ? 1 : 0);
      let y = (any(KEYS.up) ? 1 : 0) - (any(KEYS.down) ? 1 : 0);
      const len = Math.hypot(x, y);
      if (len > 1) { x /= len; y /= len; }
      if (stickPointer !== null) { x = stickVec.x; y = stickVec.y; }
      return { x, y };
    },
    // Shift on a keyboard, or the Run button (a toggle) on touch screens
    runToggle: false,
    get running() { return any(KEYS.run) || this.runToggle; },
  };
}
