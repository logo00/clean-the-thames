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
    const go = () => { close(); onTravel(j); };
    g.addEventListener('click', go);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    stairsLayer.appendChild(g);
  });

  const you = el('circle', { r: 80, class: 'map-you' });
  svg.appendChild(you);
  holder.appendChild(svg);

  let lastPos = null;
  function setPlayer(x, z, label) {
    lastPos = { x, z, label };
    if (!modal.classList.contains('hidden')) draw();
  }
  function draw() {
    if (!lastPos) return;
    you.setAttribute('cx', lastPos.x);
    you.setAttribute('cy', lastPos.z);
    info.textContent = `You are ${lastPos.label}. Tap river stairs (circles) or a slipway (squares) to travel there.`;
  }
  function open() { draw(); modal.classList.remove('hidden'); onModalChange?.(); }
  function close() { modal.classList.add('hidden'); onModalChange?.(); }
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
