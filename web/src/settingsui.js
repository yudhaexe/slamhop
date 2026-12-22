// Settings panel: graphics preset + colour grading, comfort, controls. Changes apply live.
import { PRESETS, DEFAULTS } from './settings.js';

const $ = (id) => document.getElementById(id);

export function settingsPanel(renderer) {
  const fx = renderer.fx;
  const el = $('settings');
  const body = $('settings-body');

  const row = (label, control, hint = '') => `<label class="set-row"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span>${control}</label>`;
  const range = (key, min, max, step) => `<input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" />`;
  const check = (key) => `<input type="checkbox" data-k="${key}" />`;
  body.innerHTML = `
    <fieldset class="presets"><legend>Gaya grafis</legend>
      ${Object.entries(PRESETS).map(([k, text]) => {
        const [name, desc] = text.split(' — ');
        return `<label class="preset"><input type="radio" name="preset" value="${k}" /><b>${name}</b><small>${desc}</small></label>`;
      }).join('')}
    </fieldset>
    <fieldset><legend>Gambar</legend>
      ${row('Kualitas', '<select data-k="quality"><option value="0">Rendah</option><option value="1">Sedang</option><option value="2">Tinggi</option></select>', 'Turun otomatis jika fps &lt; 45')}
      ${row('Bloom', range('bloom', 0, 2, 0.05))}
      ${row('Kecerahan', range('brightness', -1, 1, 0.05))}
      ${row('Kontras', range('contrast', -1, 1, 0.05))}
      ${row('Saturasi', range('saturation', -1, 1, 0.05))}
      ${row('Vignette', check('vignette'))}
      ${row('Aberasi warna saat terluka', check('chroma'))}
    </fieldset>
    <fieldset><legend>Kenyamanan</legend>
      ${row('Getaran kamera', range('shake', 0, 1, 0.05))}
      ${row('Kurangi gerakan', check('reduceMotion'), 'Tanpa animasi roll kartu, kick FOV lebih kecil')}
    </fieldset>
    <fieldset><legend>Kontrol</legend>
      ${row('Sprint', '<select data-k="sprintMode"><option value="toggle">Toggle (tekan sekali)</option><option value="hold">Tahan</option></select>')}
    </fieldset>`;

  const sync = () => {
    const s = fx.settings;
    body.querySelectorAll('[data-k]').forEach((i) => {
      if (i.type === 'checkbox') i.checked = !!s[i.dataset.k];
      else i.value = s[i.dataset.k];
    });
    body.querySelectorAll('input[name=preset]').forEach((r) => { r.checked = r.value === s.preset; });
  };
  body.addEventListener('input', (e) => {
    const i = e.target, s = fx.settings;
    if (i.name === 'preset') {
      s.preset = i.value;
      fx.applySettings();
      renderer.applyLook();
      return;
    }
    const k = i.dataset.k;
    if (!k) return;
    s[k] = i.type === 'checkbox' ? i.checked : i.tagName === 'SELECT' && k === 'sprintMode' ? i.value : Number(i.value);
    fx.applySettings();
  });
  $('settings-reset').onclick = () => {
    Object.assign(fx.settings, DEFAULTS);
    fx.applySettings();
    renderer.applyLook();
    sync();
  };
  $('settings-close').onclick = () => toggle(false);
  const toggle = (on = el.classList.contains('hidden')) => {
    if (on) sync();
    el.classList.toggle('hidden', !on);
    if (on) body.querySelector('input,select')?.focus();
  };
  return { toggle, get open() { return !el.classList.contains('hidden'); } };
}
