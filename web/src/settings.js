// Player settings (graphics look, comfort, controls), persisted in localStorage.
const KEY = 'slamhop.settings';
const coarse = matchMedia('(pointer: coarse)').matches;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

export const PRESETS = {
  stylized: 'Stylized — warna cerah, bloom, flat',
  realism: 'Realism — PBR, ambient occlusion, refleksi lingkungan',
  retro: 'Retro — piksel besar, warna tajam',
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
};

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
