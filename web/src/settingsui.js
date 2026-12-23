// Settings panel: graphics preset + colour grading, comfort, controls. Changes apply live.
import { PRESETS, DEFAULTS, applyPopup } from './settings.js';
import { LANG, LANGS, setLang, t } from './i18n.js';
import { setVolume } from './sfx.js';

const $ = (id) => document.getElementById(id);

export function settingsPanel(renderer) {
  const fx = renderer.fx;
  const el = $('settings');
  const body = $('settings-body');

  const row = (label, control, hint = '') => `<label class="set-row"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span>${control}</label>`;
  const range = (key, min, max, step) => `<input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" />`;
  const check = (key) => `<input type="checkbox" data-k="${key}" />`;
  body.innerHTML = `
    <fieldset class="presets"><legend>${t('Gaya grafis', 'Graphics style')}</legend>
      ${Object.entries(PRESETS).map(([k, text]) => {
        const [name, desc] = text.split(' — ');
        return `<label class="preset"><input type="radio" name="preset" value="${k}" /><b>${name}</b><small>${desc}</small></label>`;
      }).join('')}
    </fieldset>
    <fieldset><legend>${t('Gambar', 'Display')}</legend>
      ${row(t('Kualitas', 'Quality'), t('<select data-k="quality"><option value="0">Rendah</option><option value="1">Sedang</option><option value="2">Tinggi</option></select>', '<select data-k="quality"><option value="0">Low</option><option value="1">Medium</option><option value="2">High</option></select>'), t('Turun otomatis jika fps tetap rendah walau resolusi sudah diturunkan', 'Drops automatically if fps stays low even after lowering resolution'))}
      ${row('Bloom', range('bloom', 0, 2, 0.05))}
      ${row(t('Kecerahan', 'Brightness'), range('brightness', -1, 1, 0.05))}
      ${row(t('Kontras', 'Contrast'), range('contrast', -1, 1, 0.05))}
      ${row(t('Saturasi', 'Saturation'), range('saturation', -1, 1, 0.05))}
      ${row(t('Rumput', 'Grass'), check('grass'), t('Matikan jika fps turun', 'Turn off if fps drops'))}
      ${row('Vignette', check('vignette'))}
      ${row(t('Aberasi warna saat terluka', 'Colour aberration when hurt'), check('chroma'))}
    </fieldset>
    <fieldset><legend>${t('Suara', 'Sound')}</legend>
      ${row('Volume', range('volume', 0, 1, 0.05))}
    </fieldset>
    <fieldset><legend>${t('Kenyamanan', 'Comfort')}</legend>
      ${row('Bahasa / Language', `<select id="lang-select">${Object.entries(LANGS).map(([k, v]) => `<option value="${k}"${k === LANG ? ' selected' : ''}>${v}</option>`).join('')}</select>`, 'Memuat ulang halaman / reloads the page')}
      ${row(t('Tampilkan FPS', 'Show FPS'), check('showFps'))}
      ${row(t('Transparansi popup', 'Popup transparency'), range('popupClear', 0, 0.8, 0.05), t('0 = pekat, 0,8 = 80% tembus pandang', '0 = opaque, 0.8 = 80% see-through'))}
      ${row(t('Getaran kamera', 'Camera shake'), range('shake', 0, 1, 0.05))}
      ${row(t('Kurangi gerakan', 'Reduce motion'), check('reduceMotion'), t('Tanpa animasi roll kartu, kick FOV lebih kecil', 'No card roll animation, smaller FOV kick'))}
    </fieldset>
    <fieldset><legend>${t('Kontrol', 'Controls')}</legend>
      ${row(t('Sensitivitas mouse', 'Mouse sensitivity'), range('mouseSens', 0.2, 3, 0.05), t('Klik layar untuk mengunci kursor; Esc melepas', 'Click the screen to lock the cursor; Esc releases it'))}
      ${row(t('Balik sumbu Y mouse', 'Invert mouse Y axis'), check('invertY'))}
      ${row('Sprint', t('<select data-k="sprintMode"><option value="toggle">Toggle (tekan sekali)</option><option value="hold">Tahan</option></select>', '<select data-k="sprintMode"><option value="toggle">Toggle (press once)</option><option value="hold">Hold</option></select>'))}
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
    if (i.id === 'lang-select') return setLang(i.value);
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
    setVolume(s.volume);
    applyPopup(s);
  });
  $('settings-reset').onclick = () => {
    Object.assign(fx.settings, DEFAULTS);
    fx.applySettings();
    setVolume(fx.settings.volume);
    applyPopup(fx.settings);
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
