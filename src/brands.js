// Parody brand labels for branded litter. Recognisable at a glance, but deliberately not the
// real names or logos: the game is public, so no real trademarks.
import * as THREE from 'three';

function label(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  paint(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const text = (ctx, s, x, y, size, colour, font = 'bold', family = 'Georgia, serif') => {
  ctx.fillStyle = colour;
  ctx.font = `${font} ${size}px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
};

/** Label textures, wrapped around cans/bottles/cups (u = around, v = up) or laid on wrappers. */
export const BRAND_LABELS = {
  // red cola can: white flowing script and a ribbon
  koolaCan: () => label(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#c8101e'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(0, h * 0.78); ctx.bezierCurveTo(w * 0.3, h * 0.6, w * 0.6, h * 0.95, w, h * 0.72); ctx.stroke();
    for (const x of [w * 0.25, w * 0.75]) text(ctx, 'Koola-Kola', x, h * 0.42, 30, '#ffffff', 'italic bold', 'Brush Script MT, cursive');
    ctx.fillStyle = '#d8d8d8'; ctx.fillRect(0, 0, w, 8); ctx.fillRect(0, h - 8, w, 8);
  }),
  // red cola plastic bottle: clear top and bottom, red label band in the middle
  koolaBottle: () => label(256, 256, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(70,40,30,0.9)'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c8101e'; ctx.fillRect(0, h * 0.35, w, h * 0.3);
    for (const x of [w * 0.25, w * 0.75]) text(ctx, 'Koola-Kola', x, h * 0.5, 26, '#ffffff', 'italic bold', 'Brush Script MT, cursive');
  }),
  // blue cola can: blue with a red, white and blue roundel
  popsiCan: () => label(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#103a9a'; ctx.fillRect(0, 0, w, h);
    for (const x of [w * 0.25, w * 0.75]) {
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, h * 0.42, 22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d0202a'; ctx.beginPath(); ctx.arc(x, h * 0.42, 22, Math.PI, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#103a9a'; ctx.fillRect(x - 22, h * 0.42 - 3, 44, 6);
      text(ctx, 'popsi', x, h * 0.8, 22, '#ffffff', 'bold', 'Arial, sans-serif');
    }
  }),
  // something-ade sports drink: orange bottle, bold lettering
  luckyade: () => label(256, 256, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(240,140,30,0.92)'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1b3f8f'; ctx.fillRect(0, h * 0.36, w, h * 0.28);
    for (const x of [w * 0.25, w * 0.75]) text(ctx, 'LUCKY-ADE', x, h * 0.5, 24, '#ffd23a', 'bold', 'Arial Black, Arial, sans-serif');
  }),
  // coffee chains: a maroon cup and a white cup with a green roundel
  costly: () => label(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#7a1630'; ctx.fillRect(0, 0, w, h);
    for (const x of [w * 0.25, w * 0.75]) {
      text(ctx, 'COSTLY', x, h * 0.42, 26, '#ffffff', 'bold', 'Arial, sans-serif');
      text(ctx, 'COFFEE', x, h * 0.66, 14, '#f2d8c0', 'bold', 'Arial, sans-serif');
    }
  }),
  starbrew: () => label(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f4f2ec'; ctx.fillRect(0, 0, w, h);
    for (const x of [w * 0.25, w * 0.75]) {
      ctx.fillStyle = '#0f6a43'; ctx.beginPath(); ctx.arc(x, h * 0.5, 30, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, h * 0.5, 22, 0, Math.PI * 2); ctx.fill();
      text(ctx, '★', x, h * 0.5, 26, '#0f6a43', 'bold', 'Arial, sans-serif');
    }
  }),
  // American fast food: red cup with golden double arches
  mcdougalls: () => label(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#d4161c'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffc72c'; ctx.lineWidth = 8;
    for (const x of [w * 0.25, w * 0.75]) {
      ctx.beginPath();
      ctx.moveTo(x - 26, h * 0.7); ctx.quadraticCurveTo(x - 13, h * 0.1, x, h * 0.7);
      ctx.moveTo(x, h * 0.7); ctx.quadraticCurveTo(x + 13, h * 0.1, x + 26, h * 0.7);
      ctx.stroke();
      text(ctx, "McDougall's", x, h * 0.88, 14, '#ffffff', 'bold', 'Arial, sans-serif');
    }
  }),
  // chocolate wrappers: purple dairy milk and a black-and-red bar
  dairymoo: () => label(256, 96, (ctx, w, h) => {
    ctx.fillStyle = '#4a1a78'; ctx.fillRect(0, 0, w, h);
    text(ctx, "Kadbury's", w / 2, h * 0.3, 22, '#f2e6c8', 'italic bold', 'Brush Script MT, cursive');
    text(ctx, 'DAIRY MOO', w / 2, h * 0.66, 26, '#ffffff', 'bold', 'Arial, sans-serif');
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(w * 0.8, h * 0.2); ctx.quadraticCurveTo(w * 0.9, h * 0.5, w * 0.82, h * 0.85); ctx.lineTo(w * 0.86, h * 0.85); ctx.quadraticCurveTo(w * 0.94, h * 0.5, w * 0.84, h * 0.2); ctx.fill(); // a pour of milk
  }),
  marz: () => label(256, 96, (ctx, w, h) => {
    ctx.fillStyle = '#141414'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#d0202a'; ctx.fillRect(0, h * 0.18, w, 4); ctx.fillRect(0, h * 0.78, w, 4);
    text(ctx, 'MARZ', w / 2, h * 0.52, 44, '#e8232a', 'bold', 'Arial Black, Arial, sans-serif');
  }),
};
