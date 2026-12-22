import init, { Game } from './pkg/client.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { WEAPONS, DEBRIS_COLOR, EV } from './content.js';
import { sfx } from './sfx.js';
import { createPhysics } from './physics.js';
import { createTouch, goFullscreen } from './touch.js';
import { MapView } from './mapview.js';
import { settingsPanel } from './settingsui.js';

const $ = (id) => document.getElementById(id);
const screens = ['loading', 'menu', 'board'];
const showScreen = (s) => screens.forEach((x) => $(x).classList.toggle('hidden', x !== s));

await init();
const renderer = new Renderer($('c'));
await renderer.load((k) => { $('loadbar').style.width = `${k * 90}%`; });
renderer.applyLook();
const mapView = new MapView();
const settings = settingsPanel(renderer);
const physics = await createPhysics();
$('loadbar').style.width = '100%';
const STEP = 1 / 120;

// Menu backdrop: a random map, generated locally.
let menuGame = new Game(true, 'menu', 0, (Math.random() * 2 ** 32) >>> 0);
renderer.setMap(menuGame);
physics.buildMap(menuGame);

// ---------------------------------------------------------------- menu
let weapon = Number(localStorage.weapon ?? 0);
$('name').value = localStorage.name ?? '';
$('weapons').innerHTML = WEAPONS.map((w, i) => `<button data-w="${i}" aria-pressed="${i === weapon}" title="${w.desc}"><b>${w.icon}</b>${w.name}</button>`).join('');
$('weapons').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  weapon = Number(b.dataset.w);
  localStorage.weapon = weapon;
  $('weapons').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
});
const playerName = () => {
  const n = $('name').value.trim().slice(0, 16) || `Hopper${Math.floor(Math.random() * 900 + 100)}`;
  localStorage.name = n;
  return n;
};
const roomCode = () => Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');

$('btn-solo').onclick = () => play({ online: true, code: roomCode(), autostart: true });
$('btn-create').onclick = () => play({ online: true, code: roomCode() });
$('btn-join').onclick = () => {
  const code = $('code').value.trim().toUpperCase();
  if (!/^[A-Z0-9]{3,8}$/.test(code)) { $('menu-msg').textContent = 'Kode room 3–8 huruf/angka.'; return; }
  play({ online: true, code });
};
$('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-join').click(); });
$('btn-offline').onclick = () => play({ online: false, code: 'OFFLINE', autostart: true });
$('btn-board').onclick = showBoard;
$('btn-settings').onclick = () => settings.toggle(true);
$('btn-hud-settings').onclick = () => settings.toggle(true);
$('btn-board-back').onclick = () => showScreen('menu');
$('btn-menu').onclick = () => leave();
$('btn-again').onclick = () => session?.game.start();
$('btn-start').onclick = () => session?.game.start();
$('btn-lobby-leave').onclick = () => leave();

async function showBoard() {
  showScreen('board');
  $('board-rows').innerHTML = '<tr><td colspan="9">Memuat…</td></tr>';
  try {
    const rows = await (await fetch('/api/leaderboard')).json();
    const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    $('board-rows').innerHTML = rows.length
      ? rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.team)}</td><td>${r.players.map(esc).join(', ')}</td><td>${r.score.toLocaleString('id-ID')}</td><td>${r.stage || '-'}</td><td>${r.level}</td><td>${fmt(r.time)}</td><td>${r.bosses}</td><td>${r.kills}</td></tr>`).join('')
      : '<tr><td colspan="9">Belum ada sesi. Jadilah yang pertama!</td></tr>';
  } catch {
    $('board-rows').innerHTML = '<tr><td colspan="9">Leaderboard tidak bisa dimuat (server offline?).</td></tr>';
  }
}

// ---------------------------------------------------------------- input (keyboard only)
// WASD move (walk) · Shift sprint (toggle or hold, see settings) · F dodge · Space jump · C slide · arrows camera
// E chest/shrine · 1-3 upgrade · R reroll · M map · O settings · Enter start · Esc close panel / leave (lobby/game over) · Tab team
// Touch: see touch.js
const keys = new Set();
let camYaw = 0, camPitch = 0.3, tab = false, sprint = false;
// Hold mode: Shift held. The touch Sprint button stays a toggle in both modes (holding it while steering is awkward).
const sprinting = () => sprint || (renderer.fx.settings.sprintMode === 'hold' && (keys.has('ShiftLeft') || keys.has('ShiftRight')));
const toggleSprint = () => { sprint = !sprint; $('t-sprint').setAttribute('aria-pressed', sprint); };
const touch = createTouch({ onSprint: toggleSprint, onUse: () => session?.game.interact(), onMap: () => mapView.toggle() });
const GAME_KEYS = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.code === 'KeyO' && !e.repeat) { settings.toggle(); return; }
  if (e.code === 'Escape' && (settings.open || mapView.open)) { settings.toggle(false); mapView.toggle(false); return; }
  if (settings.open) return;
  if (!session) return;
  if (e.code === 'KeyM' && !e.repeat) mapView.toggle();
  keys.add(e.code);
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Tab') tab = true;
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && renderer.fx.settings.sprintMode === 'toggle') toggleSprint();
  if (e.code === 'KeyE') session.game.interact();
  if (e.code === 'KeyR') { session.game.reroll(); sfx('pick'); }
  if (/^Digit[1234]$/.test(e.code)) hud.choose(Number(e.code.slice(5)) - 1);
  if (e.code === 'Enter') { e.preventDefault(); session.game.start(); }
  if (e.code === 'Escape' && session.h && (session.h.over || !session.h.started)) leave();
});
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'Tab') tab = false; });
addEventListener('blur', () => keys.clear());

function pick(i) {
  if (!session) return;
  session.game.pick(i);
  sfx('choose');
}

// ---------------------------------------------------------------- session
let session = null;
const hud = new Hud(pick, () => { session?.game.reroll(); sfx('pick'); }, {
  // Gacha results: camera feel grows with rarity (legendary gets a small hit-stop).
  onReveal: (r) => { if (r >= 2) renderer.fx.shake(r === 3 ? 0.35 : 0.15); if (r === 3) renderer.fx.stop(0.08); },
  reduceMotion: () => renderer.fx.settings.reduceMotion,
});

function play(opts) {
  const name = playerName();
  const game = new Game(!opts.online, name, weapon, (Math.random() * 2 ** 32) >>> 0);
  session = { ...opts, game, ws: null, retries: 0, acc: 0, h: null, air: false, vy: 0, launches: 0, swim: false, dodges: 0 };
  if (opts.online) connect();
  goFullscreen();
  touch.reset();
  document.activeElement?.blur();
  showScreen(null);
  hud.show(true);
}

function connect() {
  const s = session;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/api/room/${s.code}/ws`);
  ws.binaryType = 'arraybuffer';
  s.ws = ws;
  ws.onopen = () => { s.retries = 0; };
  ws.onmessage = (e) => s.game.on_message(new Uint8Array(e.data), performance.now());
  ws.onclose = () => {
    if (session !== s) return;
    if (s.game.is_full()) return leave('Room penuh (maks 4 pemain).');
    if (s.retries++ < 3) {
      // A new socket is a new player slot; the server already freed the old one.
      s.game = new Game(false, playerName(), weapon, 1);
      setTimeout(() => session === s && connect(), 500 * s.retries);
    } else leave('Koneksi ke server putus.');
  };
}

function leave(msg = '') {
  const s = session;
  session = null;
  if (s?.ws) { s.ws.onclose = null; s.ws.close(); }
  s?.game.free();
  keys.clear();
  touch.reset();
  hud.show(false);
  mapView.toggle(false);
  renderer.setMap(menuGame);
  physics.buildMap(menuGame);
  $('menu-msg').textContent = msg;
  showScreen('menu');
}

// ---------------------------------------------------------------- loop
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const s = session;
  if (!s) {
    // Menu backdrop: slow orbit over the map's altar plaza.
    camYaw += dt * 0.08;
    const y = menuGame.height(0, 0);
    renderer.render({ me: { id: -1, x: 0, y: y + 5, z: 0, facing: 0, state: 'idle' }, camYaw, camPitch: 0.45, speed: 0, players: [], enemies: [], projs: [], hazards: [], pickups: [], fx: [], height: (x, z) => menuGame.height(x, z) }, dt);
    return;
  }
  const g = s.game;
  // New map (stage start, boss arena, next stage): rebuild visuals and colliders before moving.
  if (g.take_map_change()) {
    const b = renderer.setMap(g);
    physics.buildMap(g);
    mapView.bake(g);
    hud.stage(b, renderer.world.info.radius);
  }
  // Camera stays locked behind the hero; arrows swing it (and the hero) around and tilt it.
  camYaw += ((keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0)) * 2.6 * dt;
  camPitch = Math.max(-0.3, Math.min(1.1, camPitch + ((keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0)) * 1.2 * dt));
  const [lookYaw, lookPitch] = touch.takeLook();
  camYaw += lookYaw;
  camPitch = Math.max(-0.3, Math.min(1.1, camPitch + lookPitch));
  const fwd = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) + touch.fwd;
  const right = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + touch.right;
  const slide = keys.has('KeyC') || touch.slide;
  const blocked = settings.open;
  g.set_input(blocked ? 0 : fwd, blocked ? 0 : right, camYaw, !blocked && (keys.has('Space') || touch.jump), !blocked && slide, sprinting(), !blocked && (keys.has('KeyF') || touch.dodge));

  // Jolt moves the hero at a fixed 120 Hz; Rust decides the velocity before and reads the result after.
  if (g.take_teleport()) {
    const p = g.local_player();
    physics.teleport(p[0], p[1], p[2]);
  }
  s.acc = Math.min(s.acc + dt, 0.1);
  while (s.acc >= STEP) {
    s.acc -= STEP;
    const r = physics.moveCharacter(g.steer(STEP), STEP);
    g.after_physics(r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9]);
  }
  physics.step(dt);
  g.frame(dt, now);
  // Keep queued messages (e.g. Hello) until the socket is open.
  if (s.ws?.readyState === 1) for (let m; (m = g.take_outgoing());) s.ws.send(m);
  if (!g.has_snapshot()) return;

  const h = JSON.parse(g.hud());
  s.h = h;
  if (s.autostart && !h.started && !h.over && h.me >= 0) { g.start(); s.autostart = false; }

  const lp = g.local_player();
  const speed = Math.hypot(lp[3], lp[5]);
  const ev = g.take_events();
  for (let i = 0; i < ev.length; i += 8) {
    if (ev[i] === EV.KILL) {
      const kind = ev[i + 7] & 255;
      physics.spawnDebris(ev[i + 1], ev[i + 2], ev[i + 3], DEBRIS_COLOR[kind] ?? 0xffffff, kind >= 10 ? 40 : 3, kind >= 10 ? 10 : 5);
    }
  }
  const names = Object.fromEntries(h.players.map((p) => [p.id, p.name]));
  const me = localState(lp, s);
  renderer.events(ev, h.me, me);
  hud.events(ev, h.me, (x, y, z) => renderer.project(x, y, z));
  playSounds(ev, h.me, lp, s);
  renderer.render({
    me: { id: h.me, facing: camYaw + Math.PI, ...me },
    camYaw, camPitch, speed, names,
    players: g.players(now), enemies: g.enemies(now), projs: g.projectiles(now), hazards: g.hazards(), pickups: g.pickups(), fx: g.weapon_fx(now),
    hud: h, physics, height: (x, z) => g.height(x, z),
  }, dt);
  // Downed teammates get a floating "help" tag with revive progress.
  const tags = h.players.filter((p) => p.downed && p.id !== h.me).map((p) => {
    const r = renderer.players.get(p.id)?.root.position;
    return r && { at: renderer.project(r.x, r.y + 2.2, r.z), name: p.name, pct: p.revive, near: Math.hypot(r.x - lp[0], r.z - lp[2]) < 2.5 };
  }).filter((t) => t?.at);
  hud.update(h, dt, { online: s.online, code: s.code, tab, tags, me: lp, camYaw, sprint: sprinting() });
  mapView.draw(h, lp);
  hud.tickNums(dt);
}
requestAnimationFrame(loop);

/** Local hero animation state + camera feel (landing dip, pad launch kick). */
function localState(lp, s) {
  const [x, y, z, vx, vy, vz, sliding, onGround, downed, swimming, launches, dodging, , dodges, prot] = lp;
  const speed = Math.hypot(vx, vz);
  const air = !onGround && !swimming;
  let impact = 0;
  if (s.air && !air && !swimming) {
    impact = Math.max(0, -s.vy);
    if (impact > 6) { renderer.fx.land(impact); sfx('land'); }
    if (impact > 14) renderer.fx.shake(Math.min(0.5, impact / 60));
  }
  if (!s.air && air && vy > 3) sfx('jump');
  if (launches !== s.launches) { renderer.fx.kick(14); renderer.fx.shake(0.15); sfx('pad'); }
  if (swimming && !s.swim) { sfx('splash'); renderer.burst(x, y + 0.6, z, 0xcff6ff, 14, 5, true); }
  if (dodges !== s.dodges) { renderer.fx.kick(8); sfx('dodge'); renderer.burst(x, y + 0.5, z, 0xcff6ff, 10, 3, true); }
  s.dodges = dodges;
  s.air = air; s.vy = vy; s.launches = launches; s.swim = swimming > 0;
  const state = downed ? 'downed' : dodging ? 'roll' : swimming ? 'swim' : sliding ? 'slide' : air ? (vy > 0 ? 'jump' : 'fall') : speed > 6 ? 'run' : speed > 0.5 ? 'walk' : 'idle';
  return { x, y, z, state, speed, impact, protected: prot > 0 };
}

function playSounds(ev, me, lp, s) {
  let hits = 0;
  for (let i = 0; i < ev.length; i += 8) {
    const k = ev[i], v = ev[i + 7];
    if (k <= 1) hits++;
    else if (k === 2) sfx(v >= 10 ? 'boss' : 'kill');
    else if (k === 6 && v >> 12 === me) sfx('level');
    else if (k === 7) sfx('warn');
    else if (k === 12 && v === me) sfx('hurt');
    else if (k === 5 || k === 14) sfx('boom');
    else if (k === 3) sfx('zap');
    else if (k === 10 || k === 11) sfx('chest');
    else if (k === 18) sfx(v === 2 ? 'heal' : 'coin');
    else if (k === EV.ALTAR) sfx('altar');
    else if (k === EV.TELEPORT) sfx('teleport');
    else if (k === EV.STRIKE) sfx('zap');
  }
  if (hits) sfx('hit');
  if (lp[6] > 0 && !s.wasSliding) { sfx('slide'); renderer.fx.kick(6); }
  s.wasSliding = lp[6] > 0;
}

showScreen('menu');
// Console debugging handle.
window.slamhop = { renderer, physics, hud, session: () => session };
