// Screen effects that tell you how special a find is: nothing for everyday things, a glow at the
// edges for Georgian, sparkles for Elizabethan, a glowing card for Medieval, and for the rarest
// (Roman, or a complete object from the older eras) the whole screen pulses in colour.
// Also the frame-rate meter.
import { TIERS } from './items.js';

const LEVEL = { modern: 0, everyday: 0, georgian: 1, elizabethan: 2, medieval: 3, roman: 4 };

/** How rare a find feels, 0 (ordinary) to 4 (screen-pulsing). */
export function rarityLevel(find) {
  const base = LEVEL[find.tier] ?? 0;
  return Math.min(4, base + (find.complete ? 1 : 0));
}

export function createFx() {
  const layer = document.createElement('div');
  layer.id = 'fx-layer';
  document.body.appendChild(layer);
  const card = document.getElementById('find-card');

  function edgeGlow(color, pulses, strength) {
    const el = document.createElement('div');
    el.className = 'fx-glow';
    el.style.boxShadow = `inset 0 0 ${120 * strength}px ${40 * strength}px ${color}`;
    layer.appendChild(el);
    const frames = [];
    for (let i = 0; i < pulses; i++) frames.push({ opacity: 0 }, { opacity: 1 });
    frames.push({ opacity: 0 });
    el.animate(frames, { duration: 900 * pulses, easing: 'ease-in-out' }).onfinish = () => el.remove();
  }

  function sparkles(color, n) {
    const w = window.innerWidth, h = window.innerHeight;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('div');
      s.className = 'fx-spark';
      s.style.background = i % 3 ? color : '#fff8d8';
      s.style.left = `${w / 2}px`;
      s.style.top = `${h * 0.45}px`;
      layer.appendChild(s);
      const a = Math.random() * Math.PI * 2, r = (0.25 + Math.random() * 0.45) * Math.min(w, h);
      const dx = Math.cos(a) * r, dy = Math.sin(a) * r;
      s.animate([
        { transform: 'translate(-50%,-50%) scale(0.4)', opacity: 1 },
        { transform: `translate(calc(${dx}px - 50%), calc(${dy}px - 50%)) scale(1)`, opacity: 1, offset: 0.6 },
        { transform: `translate(calc(${dx}px - 50%), calc(${dy + 40}px - 50%)) scale(0.2)`, opacity: 0 },
      ], { duration: 1200 + Math.random() * 900, delay: Math.random() * 250, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => s.remove();
    }
  }

  function screenPulse(color) {
    const el = document.createElement('div');
    el.className = 'fx-pulse';
    layer.appendChild(el);
    const cols = [color, '#ffd23f', '#ff5fa2', '#5fd0ff', color];
    const frames = [];
    for (let i = 0; i < 6; i++) frames.push({ background: cols[i % cols.length], opacity: 0.08 }, { background: cols[(i + 1) % cols.length], opacity: 0.5 });
    frames.push({ background: color, opacity: 0 });
    el.animate(frames, { duration: 4200, easing: 'ease-in-out' }).onfinish = () => el.remove();
  }

  function cardGlow(color, level) {
    if (!card) return;
    card.style.setProperty('--glow', color);
    card.classList.remove('glow-2', 'glow-3', 'glow-4');
    if (level >= 2) card.classList.add(`glow-${level}`);
  }

  return {
    /** Celebrate a find according to its rarity. */
    celebrate(find) {
      const level = rarityLevel(find);
      const color = TIERS[find.tier]?.color || '#d8b45a';
      cardGlow(color, level);
      if (level >= 1) edgeGlow(color, level >= 3 ? 3 : level, 0.6 + level * 0.25);
      if (level >= 2) sparkles(color, [0, 0, 22, 45, 90][level]);
      if (level >= 4) screenPulse(color);
      return level;
    },
    clearCard() { card?.classList.remove('glow-2', 'glow-3', 'glow-4'); },
  };
}

/** A small frames-per-second readout; click it to hide or show the detail. */
export function createFpsMeter(renderer) {
  const el = document.createElement('div');
  el.id = 'fps';
  el.title = 'Frame rate (click for detail)';
  document.body.appendChild(el);
  let frames = 0, t = 0, worst = 0, detail = false;
  el.addEventListener('click', () => { detail = !detail; });
  return {
    tick(rawDt) {
      frames++;
      t += rawDt;
      worst = Math.max(worst, rawDt);
      if (t < 0.5) return;
      const fps = frames / t;
      el.textContent = detail
        ? `${fps.toFixed(0)} fps · worst ${(worst * 1000).toFixed(0)} ms · ${renderer.info.render.calls} draws · ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris`
        : `${fps.toFixed(0)} fps`;
      el.className = fps >= 50 ? 'good' : fps >= 30 ? 'ok' : 'bad';
      frames = 0; t = 0; worst = 0;
    },
  };
}
