// Controls card shown at the start of every run. It does not pause the game: each line is struck
// through once the player has used that control, and the card leaves when all are done, after
// 25 s, or with H (H also brings it back).
import { t } from './i18n.js';
const $ = (id) => document.getElementById(id);
const SHOW_FOR = 25;

const ROWS = {
  keys: [
    ['move', 'W A S D', t('Jalan', 'Move')],
    ['sprint', 'Shift', 'Sprint'],
    ['jump', 'Space', t('Lompat · tahan = bunny hop · tahan saat jatuh = glider', 'Jump · hold = bunny hop · hold while falling = glider')],
    ['slide', 'C / Ctrl', t('Slide (saat bergerak)', 'Slide (while moving)')],
    ['dodge', 'Caps / F', t('Dodge · kebal sesaat, pakai energi (bar biru)', 'Dodge · briefly invulnerable, uses energy (blue bar)')],
    ['cam', '← →', t('Putar kamera', 'Turn camera')],
    ['use', 'E', t('Buka chest / pakai shrine', 'Open chest / use shrine')],
    ['map', 'M', t('Peta', 'Map')],
  ],
  touch: [
    ['move', t('Jempol kiri', 'Left thumb'), t('Joystick: jalan', 'Joystick: move')],
    ['cam', t('Geser kanan', 'Swipe right side'), t('Putar kamera', 'Turn camera')],
    ['sprint', 'Sprint', 'Sprint on/off'],
    ['jump', t('Lompat', 'Jump'), t('Tahan = bunny hop · glider saat jatuh', 'Hold = bunny hop · glider when falling')],
    ['slide', 'Slide', t('Saat bergerak', 'While moving')],
    ['dodge', 'Dodge', t('Berguling, kebal sesaat, pakai energi', 'Roll, briefly invulnerable, uses energy')],
    ['use', 'E', 'Chest / shrine'],
    ['map', t('Peta', 'Map'), t('Lihat peta', 'View map')],
  ],
};

export class Tutorial {
  constructor() {
    this.el = $('tutorial');
    this.done = new Set();
    this.t = 0;
    this.on = false;
    this.el.addEventListener('click', (e) => { if (e.target.closest('.tut-x')) this.show(false); });
  }

  start(touch, sprintMode) {
    const rows = ROWS[touch ? 'touch' : 'keys'];
    this.done.clear();
    this.t = 0;
    this.el.innerHTML = `<h3><span>${t('Kontrol', 'Controls')}</span> <small>${touch ? '' : t('<kbd>H</kbd> sembunyikan', '<kbd>H</kbd> hide')}</small><button class="tut-x" aria-label="${t('Tutup', 'Close')}">✕</button></h3><ul>${rows.map(([id, key, text]) => {
      const label = id === 'sprint' && !touch ? `Sprint (${sprintMode === 'hold' ? t('tahan', 'hold') : t('tekan sekali', 'toggle')})` : text;
      return `<li data-id="${id}"><kbd>${key}</kbd><span>${label}</span></li>`;
    }).join('')}</ul>`;
    this.show(true);
  }

  show(on) {
    this.on = on;
    this.el.classList.toggle('hidden', !on);
  }

  toggle() { this.show(!this.on); }

  mark(id) {
    if (this.done.has(id)) return;
    this.done.add(id);
    this.el.querySelector(`[data-id="${id}"]`)?.classList.add('done');
  }

  update(dt) {
    if (!this.on) return;
    this.t += dt;
    const all = this.el.querySelectorAll('li').length;
    if (this.t > SHOW_FOR || (all && this.done.size >= all)) {
      this.el.classList.add('leaving');
      setTimeout(() => { this.el.classList.remove('leaving'); this.show(false); }, 400);
      this.on = false;
    }
  }
}
