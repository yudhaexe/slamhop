// Full-screen map (M / map button): terrain image baked once per map, live markers on top,
// zoom with wheel / + - / pinch, pan with drag. Rotates with nothing: north (−Z) is up.
import { BIOMES } from './world3d.js';
import { PLAYER_COLORS, SHRINES, CHEST_TIERS } from './content.js';
import { t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const ZOOM_MIN = 1, ZOOM_MAX = 6;

export class MapView {
  constructor() {
    this.el = $('mapview');
    this.cv = $('mapcanvas');
    this.g = this.cv.getContext('2d');
    this.zoom = 1.6;
    this.pan = [0, 0]; // world offset of the view centre from the hero
    this.follow = true;
    this.img = null;
    this.drag = null;
    this.pinch = null;

    this.cv.addEventListener('wheel', (e) => { e.preventDefault(); this.setZoom(this.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); }, { passive: false });
    this.cv.addEventListener('pointerdown', (e) => { this.drag = [e.clientX, e.clientY]; this.cv.setPointerCapture(e.pointerId); });
    this.cv.addEventListener('pointermove', (e) => {
      if (!this.drag || this.pinch) return;
      const k = this.scale();
      this.pan[0] -= (e.clientX - this.drag[0]) / k;
      this.pan[1] -= (e.clientY - this.drag[1]) / k;
      this.drag = [e.clientX, e.clientY];
      this.follow = false;
    });
    this.cv.addEventListener('pointerup', () => { this.drag = null; });
    this.cv.addEventListener('touchstart', (e) => { if (e.touches.length === 2) this.pinch = this.span(e); }, { passive: true });
    this.cv.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 2 || !this.pinch) return;
      const d = this.span(e);
      this.setZoom(this.zoom * (d / this.pinch));
      this.pinch = d;
    }, { passive: true });
    this.cv.addEventListener('touchend', () => { this.pinch = null; });
    $('map-in').onclick = () => this.setZoom(this.zoom * 1.4);
    $('map-out').onclick = () => this.setZoom(this.zoom / 1.4);
    $('map-centre').onclick = () => { this.pan = [0, 0]; this.follow = true; };
    $('map-close').onclick = () => this.toggle(false);
  }

  span(e) { return Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); }
  setZoom(z) { this.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)); }
  get open() { return !this.el.classList.contains('hidden'); }
  toggle(on = !this.open) {
    this.el.classList.toggle('hidden', !on);
    if (on) { this.pan = [0, 0]; this.follow = true; }
  }
  /** Pixels per world metre: zoom 1 fits the whole map. */
  scale() { return (Math.min(this.cv.width, this.cv.height) / (this.half * 2)) * this.zoom; }

  /** Bake the terrain image for a new map (heights, water, trees). */
  bake(game) {
    const info = game.map_info();
    const [radius, water, biomeF, gridF, cell, half] = info;
    const grid = gridF | 0, b = BIOMES[biomeF | 0] ?? BIOMES[0];
    this.half = half;
    this.radius = radius;
    const h = game.map_heights();
    const c = document.createElement('canvas');
    c.width = c.height = grid;
    const g = c.getContext('2d');
    const img = g.createImageData(grid, grid);
    const rgb = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    const [gr, top, cliff, sand, deep] = [rgb(b.grass[0]), rgb(b.top), rgb(b.cliff), rgb(b.sand), rgb(b.water[0])];
    let lo = Infinity, hi = -Infinity;
    for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let zi = 0; zi < grid; zi++) {
      for (let xi = 0; xi < grid; xi++) {
        const i = zi * grid + xi, y = h[i];
        const slope = Math.abs(h[zi * grid + Math.min(grid - 1, xi + 1)] - y) + Math.abs(h[Math.min(grid - 1, zi + 1) * grid + xi] - y);
        let col;
        if (y < water) col = deep.map((v) => v * (0.75 + 0.25 * Math.max(0, 1 - (water - y) / 6)));
        else if (y < water + 0.6) col = sand;
        else if (slope > cell * 0.9) col = cliff;
        else {
          const k = Math.min(1, Math.max(0, (y - water - 4) / 14));
          col = gr.map((v, j) => v + (top[j] - v) * k);
        }
        // Hill shading: light from the north-west.
        const shade = 1 + (h[Math.max(0, zi - 1) * grid + Math.max(0, xi - 1)] - y) * -0.06;
        const x = (xi - grid / 2) * cell, z = (zi - grid / 2) * cell;
        const out = Math.hypot(x, z) > radius ? 0.35 : 1;
        img.data.set([col[0] * shade * out, col[1] * shade * out, col[2] * shade * out, 255], i * 4);
      }
    }
    g.putImageData(img, 0, 0);
    // Trees as dark specks.
    const trees = game.map_trees();
    g.fillStyle = 'rgba(10,30,10,0.55)';
    for (let i = 0; i < trees.length; i += 4) {
      g.fillRect((trees[i] + half) / cell - 0.6, (trees[i + 2] + half) / cell - 0.6, 1.3, 1.3);
    }
    this.img = c;
    this.cell = cell;
  }

  /** Draw markers. me = local_player() array; h = HUD JSON. */
  draw(h, me) {
    if (!this.open || !this.img || !me) return;
    const cv = this.cv, g = this.g;
    const w = cv.clientWidth, ht = cv.clientHeight;
    if (cv.width !== w * devicePixelRatio) { cv.width = w * devicePixelRatio; cv.height = ht * devicePixelRatio; }
    const dpr = devicePixelRatio;
    const k = this.scale();
    if (this.follow) this.pan = [0, 0];
    const cx = me[0] + this.pan[0], cz = me[2] + this.pan[1];
    const sx = (x) => cv.width / 2 + (x - cx) * k, sy = (z) => cv.height / 2 + (z - cz) * k;
    g.fillStyle = '#070a14';
    g.fillRect(0, 0, cv.width, cv.height);
    g.imageSmoothingEnabled = this.zoom < 2.5;
    g.drawImage(this.img, sx(-this.half), sy(-this.half), this.half * 2 * k, this.half * 2 * k);
    // Map edge.
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 2 * dpr;
    g.beginPath();
    g.arc(sx(0), sy(0), this.radius * k, 0, Math.PI * 2);
    g.stroke();
    const dot = (x, z, r, fill, ring) => {
      g.beginPath();
      g.arc(sx(x), sy(z), r * dpr, 0, Math.PI * 2);
      g.fillStyle = fill;
      g.fill();
      if (ring) { g.strokeStyle = ring; g.lineWidth = 2 * dpr; g.stroke(); }
    };
    const label = (x, z, text, color) => {
      g.font = `700 ${12 * dpr}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.lineWidth = 3 * dpr;
      g.strokeStyle = 'rgba(0,0,0,0.75)';
      g.strokeText(text, sx(x), sy(z) - 10 * dpr);
      g.fillStyle = color;
      g.fillText(text, sx(x), sy(z) - 10 * dpr);
    };
    if (h.phase === 0) {
      dot(0, 0, h.altarReady ? 9 : 6, h.altarReady ? '#ff4a7a' : '#8a6bff', '#fff');
      label(0, 0, h.altarReady ? t('Boss segera', 'Boss soon') : 'Altar', '#fff');
    }
    for (const [x, z, free, tier] of h.chests) dot(x, z, tier >= 2 ? 6.5 : 5, free ? '#ffffff' : CHEST_TIERS[tier]?.color ?? '#ffd23f', '#3a2a00');
    for (const [kind, x, z, used] of h.shrines) if (!used) dot(x, z, 5, hex(SHRINES[kind].color), '#0008');
    if (h.boss) { dot(h.boss[3], h.boss[4], 10, '#ff2d55', '#fff'); label(h.boss[3], h.boss[4], 'BOSS', '#ff6a85'); }
    for (const p of h.players) {
      if (p.id === h.me) continue;
      dot(p.x, p.z, 7, p.downed ? '#ff5050' : hex(PLAYER_COLORS[p.id % PLAYER_COLORS.length]), '#fff');
      label(p.x, p.z, p.downed ? t(`${p.name} (tumbang)`, `${p.name} (down)`) : `${p.name} Lv ${p.level}`, '#fff');
    }
    // Me: arrow pointing where I am heading.
    const heading = Math.hypot(me[3], me[5]) > 0.5 ? Math.atan2(me[3], -me[5]) : 0;
    g.save();
    g.translate(sx(me[0]), sy(me[2]));
    g.rotate(heading);
    g.beginPath();
    g.moveTo(0, -11 * dpr); g.lineTo(8 * dpr, 8 * dpr); g.lineTo(0, 4 * dpr); g.lineTo(-8 * dpr, 8 * dpr);
    g.closePath();
    g.fillStyle = '#fff';
    g.fill();
    g.strokeStyle = hex(PLAYER_COLORS[h.me % PLAYER_COLORS.length]);
    g.lineWidth = 2 * dpr;
    g.stroke();
    g.restore();
    $('map-zoom').textContent = `${this.zoom.toFixed(1)}×`;
  }
}
