// Canvas textures for the minor finds: printed, transfer-decorated and lettered pottery,
// tiles and frosted glass. Based on real Thames foreshore finds (Willow and flow-blue sherds,
// a Keiller marmalade jar, stamped stoneware, majolica tiles, Botanic Garden, banded kitchenware).
import * as THREE from 'three';
import { mulberry32 } from './noise.js';

function tex(size, paint) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  paint(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const glazeBase = (ctx, s, colour = '#f4f1e8') => {
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, s, s);
  // fine crazing in the glaze
  ctx.strokeStyle = 'rgba(120,110,90,0.18)';
  ctx.lineWidth = 1;
  const r = mulberry32(5);
  for (let i = 0; i < 26; i++) {
    ctx.beginPath();
    let x = r() * s, y = r() * s;
    ctx.moveTo(x, y);
    for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; ctx.lineTo(x, y); }
    ctx.stroke();
  }
};

/** Flow blue: the cobalt print deliberately blurred into the glaze. */
export function flowBlueTexture() {
  return tex(128, (ctx, s) => {
    glazeBase(ctx, s, '#eef0f2');
    ctx.filter = 'blur(3px)';
    const r = mulberry32(17);
    ctx.fillStyle = '#2c3f8f';
    for (let i = 0; i < 9; i++) {
      ctx.globalAlpha = 0.5 + r() * 0.4;
      ctx.beginPath();
      ctx.ellipse(r() * s, r() * s, 8 + r() * 18, 6 + r() * 12, r() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
  });
}

/** Asiatic Pheasants-style blue floral transfer print. */
export function floralPrintTexture() {
  return tex(128, (ctx, s) => {
    glazeBase(ctx, s, '#f2f2ee');
    const r = mulberry32(29);
    ctx.fillStyle = '#2f4f96';
    ctx.strokeStyle = '#2f4f96';
    for (let i = 0; i < 7; i++) {
      const x = r() * s, y = r() * s;
      for (let p = 0; p < 6; p++) {
        const a = (p / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * 6, y + Math.sin(a) * 6, 5, 3, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 20, y + 10, x + 30 * (r() - 0.3), y + 30);
      ctx.stroke();
    }
  });
}

/** White stoneware jar printed in black: James Keiller & Son, Dundee marmalade. */
export function keillerTexture() {
  return tex(256, (ctx, s) => {
    glazeBase(ctx, s, '#f3f1ea');
    ctx.fillStyle = '#1c1c1c';
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px Georgia, serif';
    ctx.fillText('JAMES KEILLER & SON', s / 2, 70);
    ctx.font = 'bold 34px Georgia, serif';
    ctx.fillText('DUNDEE', s / 2, 118);
    ctx.font = 'bold 26px Georgia, serif';
    ctx.fillText('MARMALADE', s / 2, 160);
    ctx.font = 'italic 16px Georgia, serif';
    ctx.fillText('GRAND MEDAL OF MERIT', s / 2, 196);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#1c1c1c';
    ctx.strokeRect(14, 30, s - 28, s - 60);
  });
}

/** Portmeirion Botanic Garden-style: green stems and leaves, pink flowers, a little butterfly. */
export function botanicTexture() {
  return tex(128, (ctx, s) => {
    glazeBase(ctx, s, '#fbfaf6');
    ctx.strokeStyle = '#3f7a3a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(20, s);
    ctx.quadraticCurveTo(50, 70, 70, 20);
    ctx.stroke();
    ctx.fillStyle = '#4f8f45';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(30 + i * 7, s - 18 - i * 16, 9, 3, -0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const [x, y, c] of [[74, 22, '#d9567f'], [96, 52, '#e07a9a'], [58, 40, '#5f7fd8']]) {
      ctx.fillStyle = c;
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * 5, y + Math.sin(a) * 5, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#e8c23a';
      ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#7a6a8f';
    ctx.beginPath(); ctx.ellipse(100, 100, 6, 3, 0.5, 0, Math.PI * 2); ctx.ellipse(108, 96, 6, 3, -0.5, 0, Math.PI * 2); ctx.fill();
  });
}

/** Blue-and-white banded kitchenware. */
export function bandedTexture() {
  return tex(64, (ctx, s) => {
    glazeBase(ctx, s, '#f4f4f2');
    ctx.fillStyle = '#2f5fb0';
    ctx.fillRect(0, 0, s, s * 0.42);
    ctx.fillRect(0, s * 0.62, s, s * 0.38);
  });
}

/** Single-colour printed border along one edge (cheap Staffordshire transfer ware). */
export function borderPrintTexture() {
  return tex(128, (ctx, s) => {
    glazeBase(ctx, s, '#f5f3ec');
    ctx.fillStyle = '#2a2a2e';
    ctx.fillRect(0, s * 0.72, s, 3);
    ctx.fillRect(0, s * 0.9, s, 3);
    for (let x = 6; x < s; x += 16) {
      ctx.beginPath(); ctx.arc(x, s * 0.81, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(x + 6, s * 0.77, 2, 9);
    }
  });
}

/** Victorian majolica: moulded leaf scrolls under a glossy green glaze. */
export function majolicaTexture() {
  return tex(128, (ctx, s) => {
    ctx.fillStyle = '#4f9a3a';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#e6dcae';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    for (const [cx, cy, r0] of [[40, 40, 26], [92, 88, 26]]) {
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 3; a += 0.2) {
        const r = r0 * (1 - a / (Math.PI * 3.4));
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        if (a === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.fillStyle = '#e8b85a';
    ctx.beginPath(); ctx.arc(64, 64, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(30,60,20,0.5)';
    ctx.lineWidth = 1;
    for (let i = 0; i < s; i += 6) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 20, s); ctx.stroke(); }
  });
}

/** Stoneware impressed or embossed with lettering. */
export function letteredTexture(text, base, ink) {
  return tex(128, (ctx, s) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    const r = mulberry32(text.length * 7);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(0,0,0,${r() * 0.08})`;
      ctx.fillRect(r() * s, r() * s, 2, 2);
    }
    ctx.fillStyle = ink;
    ctx.font = 'bold 34px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, s / 2, s / 2);
  });
}

/** Zebra mussel: zig-zag dark and cream stripes. */
export function zebraTexture() {
  return tex(64, (ctx, s) => {
    ctx.fillStyle = '#d8ccaa';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#3a2e22';
    ctx.lineWidth = 4;
    for (let y = -s; y < s * 2; y += 12) {
      ctx.beginPath();
      for (let x = 0; x <= s; x += 8) ctx.lineTo(x, y + ((x / 8) % 2 ? 5 : -5) + x * 0.3);
      ctx.stroke();
    }
  });
}

/** Treacle glaze with the darker pierced holes of a pepper-pot top. */
export function pepperTexture() {
  return tex(64, (ctx, s) => {
    ctx.fillStyle = '#6a3018';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#1e0e06';
    for (let i = 0; i < 7; i++) {
      const a = (i / 6) * Math.PI * 2;
      const x = i === 6 ? s / 2 : s / 2 + Math.cos(a) * 14, y = i === 6 ? s / 2 : s / 2 + Math.sin(a) * 14;
      ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
    }
  });
}
