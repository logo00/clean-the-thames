// Quality presets. "Auto" picks Low on phones/tablets and modest machines, High otherwise.
const KEY = 'clean-the-thames:quality';

export const PRESETS = {
  high: { pixelRatio: 2, shadowMap: 2048, softShadows: true, scatterDensity: 1, loadR: 520, scatterR: 170, fogFar: 480 },
  low: { pixelRatio: 1.25, shadowMap: 1024, softShadows: false, scatterDensity: 0.45, loadR: 340, scatterR: 110, fogFar: 330 },
};

export function getQualityChoice() {
  try { return localStorage.getItem(KEY) || 'auto'; } catch { return 'auto'; }
}

export function setQualityChoice(choice) {
  try { localStorage.setItem(KEY, choice); } catch { /* ignore */ }
}

export function resolveQuality(choice = getQualityChoice()) {
  if (choice === 'high' || choice === 'low') return { name: choice, ...PRESETS[choice] };
  const touch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
  const weak = (navigator.hardwareConcurrency || 8) <= 4;
  const name = touch || weak ? 'low' : 'high';
  return { name, auto: true, ...PRESETS[name] };
}
