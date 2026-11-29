// Procedural, tileable, mostly-greyscale detail textures.
// Hue comes from per-vertex colour gradients; these maps add grain and pattern on top.
import * as THREE from 'three';
import { createNoise2D, fbm, mulberry32 } from './noise.js';

function canvasTexture(size, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  paint(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function paintNoise(ctx, size, { seed, cells, base, range, octaves = 4 }) {
  const noise = createNoise2D(seed, cells);
  const img = ctx.createImageData(size, size);
  const rand = mulberry32(seed + 99);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(noise, (x / size) * cells, (y / size) * cells, octaves);
      const v = base + n * range + (rand() - 0.5) * range * 0.35;
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, v));
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Foreshore grain: mottled mud with scattered pebbles. */
export function makeGrainTexture() {
  return canvasTexture(256, (ctx, s) => {
    paintNoise(ctx, s, { seed: 11, cells: 8, base: 215, range: 45 });
    const rand = mulberry32(5);
    for (let i = 0; i < 260; i++) {
      const x = rand() * s;
      const y = rand() * s;
      const r = 1 + rand() * 3.2;
      const shade = 150 + rand() * 105;
      // draw wrapped copies so pebbles tile seamlessly
      for (const dx of [-s, 0, s]) {
        for (const dy of [-s, 0, s]) {
          ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
          ctx.beginPath();
          ctx.ellipse(x + dx, y + dy, r, r * (0.6 + rand() * 0.4), rand() * Math.PI, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(255,255,255,0.25)`;
          ctx.beginPath();
          ctx.arc(x + dx - r * 0.3, y + dy - r * 0.3, r * 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  });
}

/** Dressed granite blocks with mortar joints (embankment walls, bridge piers). */
export function makeStoneBlockTexture() {
  return canvasTexture(256, (ctx, s) => {
    paintNoise(ctx, s, { seed: 21, cells: 16, base: 220, range: 30, octaves: 3 });
    const rand = mulberry32(8);
    const rows = 4;
    const cols = 2;
    const bh = s / rows;
    const bw = s / cols;
    for (let r = 0; r < rows; r++) {
      const offset = r % 2 ? bw / 2 : 0;
      for (let c = -1; c <= cols; c++) {
        const x = c * bw + offset;
        const tone = (rand() - 0.5) * 34;
        ctx.fillStyle = tone > 0 ? `rgba(255,255,255,${tone / 255})` : `rgba(0,0,0,${-tone / 255})`;
        ctx.fillRect(x, r * bh, bw, bh);
      }
    }
    ctx.strokeStyle = 'rgba(70,70,70,0.75)';
    ctx.lineWidth = 3;
    for (let r = 0; r <= rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * bh);
      ctx.lineTo(s, r * bh);
      ctx.stroke();
      const offset = r % 2 ? bw / 2 : 0;
      for (let c = 0; c <= cols; c++) {
        const x = (c * bw + offset) % s;
        ctx.beginPath();
        ctx.moveTo(x, r * bh);
        ctx.lineTo(x, (r + 1) * bh);
        ctx.stroke();
      }
    }
  });
}

/** Paving slabs for the embankment walkway. */
export function makePavingTexture() {
  return canvasTexture(128, (ctx, s) => {
    paintNoise(ctx, s, { seed: 31, cells: 8, base: 210, range: 22, octaves: 3 });
    ctx.strokeStyle = 'rgba(90,90,90,0.6)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, s - 2, s - 2);
    ctx.beginPath();
    ctx.moveTo(s / 2, 0);
    ctx.lineTo(s / 2, s);
    ctx.stroke();
  });
}

/** Weathered timber grain (posts, groynes, later bridge decks). */
export function makeWoodTexture() {
  return canvasTexture(128, (ctx, s) => {
    const noise = createNoise2D(41, 4);
    const img = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const n = fbm(noise, (x / s) * 4, (y / s) * 1, 3);
        const grain = Math.sin((x / s) * Math.PI * 2 * 9 + n * 6) * 0.5 + 0.5;
        const v = 175 + grain * 55 + n * 25;
        const i = (y * s + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}

/** Fine woven fabric for clothes and the bag. */
export function makeClothTexture() {
  return canvasTexture(64, (ctx, s) => {
    paintNoise(ctx, s, { seed: 51, cells: 4, base: 225, range: 20, octaves: 2 });
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let i = 0; i < s; i += 2) {
      ctx.fillRect(i, 0, 1, s);
      ctx.fillRect(0, i, s, 1);
    }
  });
}

/**
 * Glazed ceramic with painted decoration (transfer-printed / Delftware sherds).
 * `ink` is the decoration colour; the base is a warm off-white.
 */
export function makePatternTexture(ink = '#2c4f8f', seed = 71) {
  return canvasTexture(128, (ctx, s) => {
    paintNoise(ctx, s, { seed, cells: 4, base: 240, range: 10, octaves: 2 });
    const rand = mulberry32(seed);
    ctx.strokeStyle = ink;
    ctx.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      ctx.lineWidth = 1 + rand() * 4;
      ctx.globalAlpha = 0.5 + rand() * 0.5;
      ctx.beginPath();
      let x = rand() * s, y = rand() * s;
      ctx.moveTo(x, y);
      for (let k = 0; k < 3; k++) {
        const cx = x + (rand() - 0.5) * 60, cy = y + (rand() - 0.5) * 60;
        x += (rand() - 0.5) * 70; y += (rand() - 0.5) * 70;
        ctx.quadraticCurveTo(cx, cy, x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
}

/**
 * Facade: one window bay (about 3.2 m wide × one 3.4 m storey) that repeats across walls.
 * Light wall, darker glazing with a frame and sill.
 */
export function makeWindowTexture() {
  return canvasTexture(128, (ctx, s) => {
    paintNoise(ctx, s, { seed: 81, cells: 4, base: 232, range: 16, octaves: 2 });
    ctx.fillStyle = 'rgb(205,205,200)';
    ctx.fillRect(s * 0.22, s * 0.2, s * 0.56, s * 0.62);       // frame
    const g = ctx.createLinearGradient(0, s * 0.24, 0, s * 0.78);
    g.addColorStop(0, 'rgb(96,110,124)');
    g.addColorStop(1, 'rgb(58,66,78)');
    ctx.fillStyle = g;
    ctx.fillRect(s * 0.26, s * 0.24, s * 0.48, s * 0.54);      // glass
    ctx.fillStyle = 'rgb(200,200,195)';
    ctx.fillRect(s * 0.49, s * 0.24, s * 0.02, s * 0.54);      // glazing bar
    ctx.fillRect(s * 0.2, s * 0.82, s * 0.6, s * 0.04);        // sill
  });
}

/** Emissive partner to makeWindowTexture: black everywhere except the glass, which glows. */
export function makeLitWindowTexture() {
  return canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, s, s);
    const g = ctx.createLinearGradient(0, s * 0.24, 0, s * 0.78);
    g.addColorStop(0, 'rgb(255,236,190)');
    g.addColorStop(1, 'rgb(200,150,90)');
    ctx.fillStyle = g;
    ctx.fillRect(s * 0.26, s * 0.24, s * 0.48, s * 0.54);
    ctx.fillStyle = '#000';
    ctx.fillRect(s * 0.49, s * 0.24, s * 0.02, s * 0.54);
  });
}

/** Curtain-wall glazing for modern towers: big dark panes and thin mullions. */
export function makeGlassFacadeTexture() {
  return canvasTexture(128, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, 'rgb(150,170,185)');
    g.addColorStop(1, 'rgb(105,122,138)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = 'rgb(215,220,222)';
    ctx.fillRect(0, 0, s, s * 0.05);
    ctx.fillRect(0, 0, s * 0.04, s);
    ctx.fillRect(s * 0.5, 0, s * 0.02, s);
  });
}

/** Very soft mottling, for skin and anything that should look nearly plain. */
export function makeSoftTexture() {
  return canvasTexture(64, (ctx, s) => {
    paintNoise(ctx, s, { seed: 61, cells: 4, base: 238, range: 14, octaves: 2 });
  });
}
