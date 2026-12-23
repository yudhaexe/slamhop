// Player settings (graphics look, comfort, controls), persisted in localStorage.
import { t } from './i18n.js';
const KEY = 'slamhop.settings';
const coarse = matchMedia('(pointer: coarse)').matches;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

export const PRESETS = {
  stylized: t('Stylized — warna cerah, bloom, flat', 'Stylized — bright colours, bloom, flat'),
  realism: t('Realism — PBR, ambient occlusion, refleksi lingkungan', 'Realism — PBR, ambient occlusion, environment reflections'),
  retro: t('Retro — piksel besar, warna tajam', 'Retro — big pixels, sharp colours'),
};

export const DEFAULTS = {
  preset: 'stylized',
  quality: coarse ? 0 : 2,
  bloom: 1,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  vignette: true,
  chroma: true,
  shake: reduced ? 0.3 : 1,
  reduceMotion: reduced,
  sprintMode: 'toggle',
  volume: 0.8,
  showFps: true,
  grass: true,
  /** Mouse look speed multiplier and inverted vertical look. */
  mouseSens: 1,
  invertY: false,
  /** Popup see-through, 0..0.8 (0.35 = 35% transparent). */
  popupClear: 0.35,
};

/** Popup backgrounds read --pop (opacity) from the root. */
export function applyPopup(s) {
  document.documentElement.style.setProperty('--pop', String(1 - Math.min(0.8, Math.max(0, s.popupClear))));
}

export function loadSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage[KEY] ?? '{}'); } catch { /* corrupt: defaults */ }
  // Migrate the two values v2 kept under their own keys.
  if (localStorage.shake != null && saved.shake == null) saved.shake = Number(localStorage.shake);
  if (localStorage.quality != null && saved.quality == null) saved.quality = Number(localStorage.quality);
  const s = { ...DEFAULTS, ...saved };
  if (!(s.preset in PRESETS)) s.preset = DEFAULTS.preset;
  return s;
}

export function saveSettings(s) {
  localStorage[KEY] = JSON.stringify(s);
}
