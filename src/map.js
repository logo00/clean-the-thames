// River map: the real Thames outline from Putney to Tower Bridge, bridges, river stairs to travel to,
// and where you are now.
import { RIVER } from './river.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (name, attrs = {}) => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

export function createMap({ onTravel, onModalChange }) {
  const modal = document.getElementById('map');
  const holder = document.getElementById('map-svg');
  const info = document.getElementById('map-info');
  document.getElementById('map-close').addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });

  // bank outlines from the centreline samples
  const S = RIVER.samples;
  const tang = (i) => {
    const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const north = [], south = [];
  S.forEach((p, i) => {
    const [tx, tz] = tang(i);
    north.push([p[0] + tz * p[2], p[1] - tx * p[2]]);
    south.push([p[0] - tz * p[3], p[1] + tx * p[3]]);
  });
  const all = north.concat(south);
  const pad = 250;
  const padX = 900; // room for stair labels at the ends
  const minX = Math.min(...all.map((p) => p[0])) - padX, maxX = Math.max(...all.map((p) => p[0])) + padX;
  const minZ = Math.min(...all.map((p) => p[1])) - pad, maxZ = Math.max(...all.map((p) => p[1])) + pad;

  const FULL = { x: minX, y: minZ, w: maxX - minX, h: maxZ - minZ };
  const vb = { ...FULL };
  const svg = el('svg', { viewBox: `${minX} ${minZ} ${maxX - minX} ${maxZ - minZ}`, class: 'map-svg' });
  const pts = (arr) => arr.map((p) => `${p[0].toFixed(0)},${p[1].toFixed(0)}`).join(' ');
  svg.appendChild(el('polygon', { points: pts(north.concat(south.slice().reverse())), class: 'map-water' }));
  svg.appendChild(el('polyline', { points: pts(north), class: 'map-bank' }));
  svg.appendChild(el('polyline', { points: pts(south), class: 'map-bank' }));

  const at = (s) => {
    const i = Math.max(0, Math.min(S.length - 1, Math.round(s / RIVER.step)));
    return { i, n: north[i], s: south[i], c: S[i] };
  };
  for (const b of RIVER.bridges) {
    const p = at(b.s);
    const line = el('line', { x1: p.n[0], y1: p.n[1], x2: p.s[0], y2: p.s[1], class: 'map-bridge' });
    const t = el('title'); t.textContent = b.name; line.appendChild(t);
    svg.appendChild(line);
  }

  const stairsLayer = el('g');
  svg.appendChild(stairsLayer);
  const markers = [];
  RIVER.jumps.forEach((j) => {
    const p = at(j.s);
    const [x, z] = j.side === 'north' ? p.n : p.s;
    const g = el('g', { class: `map-stairs ${j.kind || 'stairs'}`, tabindex: 0, role: 'button' });
    // circles for river stairs, squares for slipways and drawdocks
    if (j.kind === 'slipway') g.appendChild(el('rect', { x: x - 55, y: z - 55, width: 110, height: 110 }));
    else g.appendChild(el('circle', { cx: x, cy: z, r: 58 }));
    const tip = el('title');
    tip.textContent = `${j.name} (${j.kind === 'slipway' ? 'slipway' : 'river stairs'}, ${j.side} bank)`;
    g.appendChild(tip);
    // alternate label distance so neighbouring names don't sit on top of each other
    const far = (stairsLayer.childNodes.length % 2) * 150;
    const label = el('text', { x, y: z + (j.side === 'north' ? -100 - far : 170 + far), 'text-anchor': 'middle' });
    label.textContent = j.name;
    g.appendChild(label);
    markers.push({ x, z, shape: g.firstChild, label, up: j.side === 'north', far, jump: j, g });
    // taps are handled on the whole map (nearest point wins); keyboard users can tab and press Enter
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter') travel(j); });
    stairsLayer.appendChild(g);
  });

  const you = el('circle', { r: 80, class: 'map-you' });
  svg.appendChild(you);
  holder.appendChild(svg);
  const lines = [...svg.querySelectorAll('.map-bridge, .map-bank')];

  // ---------- zoom and pan: markers and labels keep the same size on screen ----------
  function applyView() {
    vb.w = Math.min(FULL.w, Math.max(FULL.w / 14, vb.w));
    vb.h = vb.w * (FULL.h / FULL.w);
    vb.x = Math.min(FULL.x + FULL.w - vb.w, Math.max(FULL.x, vb.x));
    vb.y = Math.min(FULL.y + FULL.h - vb.h, Math.max(FULL.y, vb.y));
    svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    const zoom = vb.w / FULL.w;
    // markers and labels grow on screen as you zoom in, but more slowly than the map
    const k = Math.pow(zoom, 0.6);
    for (const m of markers) {
      if (m.shape.tagName === 'rect') {
        const h = 55 * k;
        m.shape.setAttribute('x', m.x - h); m.shape.setAttribute('y', m.z - h);
        m.shape.setAttribute('width', 2 * h); m.shape.setAttribute('height', 2 * h);
      } else m.shape.setAttribute('r', 58 * k);
      m.shape.style.strokeWidth = `${16 * k}px`;
      m.label.setAttribute('y', m.z + (m.up ? -(100 + m.far) * k : (170 + m.far) * k));
      m.label.style.fontSize = `${78 * k}px`;
      m.label.style.strokeWidth = `${18 * k}px`;
    }
    you.setAttribute('r', 80 * k);
    you.style.strokeWidth = `${22 * k}px`;
    for (const l of lines) l.style.strokeWidth = `${(l.classList.contains('map-bank') ? 18 : 30) * Math.max(zoom, 0.25)}px`;
  }
  function toSvg(clientX, clientY) {
    const pt = svg.createSVGPoint();
    pt.x = clientX; pt.y = clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }
  function zoomAt(cx, cy, factor) {
    const p = toSvg(cx, cy);
    const nw = Math.min(FULL.w, Math.max(FULL.w / 14, vb.w / factor));
    const f = nw / vb.w;
    vb.x = p.x - (p.x - vb.x) * f;
    vb.y = p.y - (p.y - vb.y) * f;
    vb.w = nw;
    applyView();
  }
  function zoomCentre(factor) {
    const r = svg.getBoundingClientRect();
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor);
  }
  svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  const ptrs = new Map();
  let dragged = false, pinch0 = 0, downAt = null;
  function travel(j) { select(null); close(); onTravel(j); }
  const goBtn = document.getElementById('map-go');
  let selected = null;
  function select(m) {
    selected = m;
    setHover(m);
    if (m) {
      goBtn.textContent = `Travel to ${m.jump.name}`;
      goBtn.classList.remove('hidden');
      info.textContent = `${m.jump.name}: ${m.jump.kind === 'slipway' ? 'slipway' : 'river stairs'}, ${m.jump.side} bank. Tap it again or press Travel.`;
    } else {
      goBtn.classList.add('hidden');
      draw();
    }
  }
  goBtn.addEventListener('click', () => { if (selected) travel(selected.jump); });
  /** The access point nearest a screen position, if it's within a finger's reach (~32 px). */
  function nearestMarker(clientX, clientY, maxPx = 32) {
    const p = toSvg(clientX, clientY);
    const perPx = vb.w / svg.getBoundingClientRect().width;
    let best = null, bd = maxPx * perPx;
    for (const m of markers) {
      const d = Math.hypot(m.x - p.x, m.z - p.y);
      if (d < bd) { bd = d; best = m; }
      // the label counts too
      const ly = Number(m.label.getAttribute('y'));
      const dl = Math.hypot((m.x - p.x) * 0.35, ly - p.y);
      if (dl < bd * 0.6) { bd = dl / 0.6; best = m; }
    }
    return best;
  }
  let hoverM = null;
  function setHover(m) {
    if (hoverM === m) return;
    hoverM?.g.classList.remove('hot');
    hoverM = m;
    hoverM?.g.classList.add('hot');
    svg.style.cursor = m ? 'pointer' : '';
  }
  svg.addEventListener('pointerdown', (e) => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) { dragged = false; downAt = { x: e.clientX, y: e.clientY }; }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  svg.addEventListener('pointermove', (e) => {
    const prev = ptrs.get(e.pointerId);
    if (!prev) { if (e.pointerType === 'mouse') setHover(nearestMarker(e.clientX, e.clientY)); return; }
    const now = { x: e.clientX, y: e.clientY };
    ptrs.set(e.pointerId, now);
    if (ptrs.size === 1) {
      if (!dragged && Math.hypot(now.x - downAt.x, now.y - downAt.y) > 8) {
        dragged = true;
        svg.setPointerCapture(e.pointerId); // only take over the pointer once it's really a drag
        setHover(null);
      }
      if (!dragged) return;
      const a = toSvg(prev.x, prev.y), b = toSvg(now.x, now.y);
      vb.x -= b.x - a.x; vb.y -= b.y - a.y;
      applyView();
    } else if (ptrs.size === 2) {
      dragged = true;
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch0 > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch0);
      pinch0 = d;
    }
  });
  const endPtr = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = 0; if (!ptrs.size) setTimeout(() => { dragged = false; }, 0); };
  svg.addEventListener('pointerup', (e) => {
    const wasTap = !dragged && ptrs.size === 1;
    endPtr(e);
    if (!wasTap) return;
    const touch = e.pointerType !== 'mouse';
    const m = nearestMarker(e.clientX, e.clientY, touch ? 40 : 32);
    if (!m) { if (touch) select(null); return; }
    // mouse: hover already shows which one, so a click goes; touch: first tap selects, second goes
    if (!touch || selected === m) travel(m.jump);
    else select(m);
  });
  svg.addEventListener('pointercancel', endPtr);
  svg.addEventListener('pointerleave', () => setHover(null));
  document.getElementById('map-zin').addEventListener('click', () => zoomCentre(1.8));
  document.getElementById('map-zout').addEventListener('click', () => zoomCentre(1 / 1.8));
  document.getElementById('map-all').addEventListener('click', () => { Object.assign(vb, FULL); applyView(); });
  document.getElementById('map-me').addEventListener('click', () => {
    if (!lastPos) return;
    vb.w = FULL.w / 5; vb.h = vb.w * (FULL.h / FULL.w);
    vb.x = lastPos.x - vb.w / 2; vb.y = lastPos.z - vb.h / 2;
    applyView();
  });
  applyView();

  let lastPos = null;
  function setPlayer(x, z, label) {
    lastPos = { x, z, label };
    if (!modal.classList.contains('hidden')) draw();
  }
  function draw() {
    if (!lastPos) return;
    you.setAttribute('cx', lastPos.x);
    you.setAttribute('cy', lastPos.z);
    if (selected) return; // keep showing the selected access point
    info.textContent = `You are ${lastPos.label}. Tap river stairs (circles) or a slipway (squares) to travel there. Drag to move the map; pinch, scroll or use + and − to zoom.`;
  }
  function open() { draw(); modal.classList.remove('hidden'); onModalChange?.(); }
  function close() { modal.classList.add('hidden'); selected = null; goBtn?.classList.add('hidden'); onModalChange?.(); }
  document.getElementById('btn-map').addEventListener('click', () => (modal.classList.contains('hidden') ? open() : close()));
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyM') modal.classList.contains('hidden') ? open() : close();
    if (e.code === 'Escape') close();
  });

  return { setPlayer, get open() { return !modal.classList.contains('hidden'); } };
}

/** Human description of where you are: nearest bridge and which bank. */
export function describePosition(s, side) {
  let best = null;
  for (const b of RIVER.bridges) if (!best || Math.abs(b.s - s) < Math.abs(best.s - s)) best = b;
  const bank = side > 0 ? 'north bank' : 'south bank';
  if (!best) return `on the ${bank}`;
  const d = Math.abs(best.s - s);
  const rel = d < 60 ? 'by' : best.s > s ? 'upstream of' : 'downstream of';
  return `${rel} ${best.name}, ${bank}`;
}
