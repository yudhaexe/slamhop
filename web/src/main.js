import init, { Game } from './pkg/client.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { WEAPONS, EVOLUTIONS, DEBRIS_COLOR, EV } from './content.js';
import { sfx, setVolume } from './sfx.js';
import { Threats } from './threats.js';
import { applyPopup } from './settings.js';
import { createPhysics } from './physics.js';
import { createTouch, goFullscreen } from './touch.js';
import { MapView } from './mapview.js';
import { settingsPanel } from './settingsui.js';
import { Tutorial } from './tutorial.js';
import { watch as watchCheats, LIVE } from './anticheat.js';
import { translatePage, t } from './i18n.js';

translatePage();

const $ = (id) => document.getElementById(id);
const screens = ['loading', 'menu', 'board'];
const showScreen = (s) => screens.forEach((x) => $(x).classList.toggle('hidden', x !== s));

await init();
const renderer = new Renderer($('c'));
await renderer.load((k) => { $('loadbar').style.width = `${k * 90}%`; });
renderer.applyLook();
const mapView = new MapView();
const settings = settingsPanel(renderer);
setVolume(renderer.fx.settings.volume);
applyPopup(renderer.fx.settings);
const tutorial = new Tutorial();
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
  previewWeapon(weapon);
});
// Left of the menu: what the hovered (or picked) weapon does and what it evolves into.
function previewWeapon(i) {
  const w = WEAPONS[i], evo = EVOLUTIONS[i];
  $('weapon-preview').innerHTML = `<div class="pv-head"><span class="ic">${w.icon}</span><b>${w.name}</b></div><p>${w.desc}</p>`
    + (evo ? `<p class="dim">${t('Evolusi (setelah Lv 7)', 'Evolution (after Lv 7)')}: <b>${evo[0]}</b> — ${evo[1]}</p>` : '');
}
$('weapons').addEventListener('mouseover', (e) => { const b = e.target.closest('button'); if (b) previewWeapon(Number(b.dataset.w)); });
$('weapons').addEventListener('focusin', (e) => { const b = e.target.closest('button'); if (b) previewWeapon(Number(b.dataset.w)); });
$('weapons').addEventListener('mouseleave', () => previewWeapon(weapon));
previewWeapon(weapon);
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
  if (!/^[A-Z0-9]{3,8}$/.test(code)) { $('menu-msg').textContent = t('Kode room 3–8 huruf/angka.', 'Room code: 3–8 letters/digits.'); return; }
  play({ online: true, code });
};
$('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-join').click(); });
$('btn-offline').onclick = () => play({ online: false, code: 'OFFLINE', autostart: true });
$('btn-board').onclick = showBoard;
$('btn-settings').onclick = () => settings.toggle(true);
$('btn-hud-settings').onclick = () => settings.toggle(true);
$('btn-board-back').onclick = () => showScreen('menu');
$('btn-menu').onclick = () => leave();
// Leaving mid-run: two clicks, so a stray click does not end the run.
const exitBtn = $('settings-exit');
const openSettings = settings.toggle;
settings.toggle = (on) => {
  if (on !== false && document.pointerLockElement) document.exitPointerLock();
  // No walking away from the Guardian.
  exitBtn.hidden = !session || !!session.punished;
  exitBtn.textContent = t('Keluar ke menu', 'Exit to menu');
  exitBtn.dataset.armed = '';
  openSettings(on);
};
exitBtn.onclick = () => {
  if (!exitBtn.dataset.armed) { exitBtn.dataset.armed = '1'; exitBtn.textContent = t('Klik lagi: run berakhir', 'Click again: run ends'); return; }
  settings.toggle(false);
  leave();
};
// Boss interval for runs this player starts (solo, offline, or Mulai in a room), sent with Start.
const bossEvery = $('boss-every');
bossEvery.value = localStorage['slamhop.bossEvery'] ?? '5';
bossEvery.onchange = () => { localStorage['slamhop.bossEvery'] = bossEvery.value; };
const difficulty = $('difficulty');
difficulty.value = localStorage['slamhop.difficulty'] ?? '1';
difficulty.onchange = () => { localStorage['slamhop.difficulty'] = difficulty.value; };
const startRun = () => session?.game.start(Number(bossEvery.value) * 60, Number(difficulty.value));
const threats = new Threats($('threats'));
let pingAt = 0;
$('btn-again').onclick = startRun;
$('btn-start').onclick = startRun;
$('btn-lobby-leave').onclick = () => leave();

async function showBoard() {
  showScreen('board');
  $('board-rows').innerHTML = t('<tr><td colspan="9">Memuat…</td></tr>', '<tr><td colspan="9">Loading…</td></tr>');
  try {
    const rows = await (await fetch('/api/leaderboard')).json();
    const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    $('board-rows').innerHTML = rows.length
      ? rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.team)}</td><td>${r.players.map(esc).join(', ')}</td><td>${r.score.toLocaleString(t('id-ID', 'en-US'))}</td><td>${r.stage || '-'}</td><td>${r.level}</td><td>${fmt(r.time)}</td><td>${r.bosses}</td><td>${r.kills}</td></tr>`).join('')
      : t('<tr><td colspan="9">Belum ada sesi. Jadilah yang pertama!</td></tr>', '<tr><td colspan="9">No sessions yet. Be the first!</td></tr>');
  } catch {
    $('board-rows').innerHTML = t('<tr><td colspan="9">Leaderboard tidak bisa dimuat (server offline?).</td></tr>', '<tr><td colspan="9">Could not load the leaderboard (server offline?).</td></tr>');
  }
}

// ---------------------------------------------------------------- input (keyboard only)
// WASD move (walk) · Shift sprint (toggle or hold, see settings) · CapsLock/F dodge · Space jump · C/Ctrl slide · arrows camera
// E chest/shrine · 1-3 upgrade · R reroll · M map · O settings · Enter start · Esc close panel / leave (lobby/game over) · Tab team
// Touch: see touch.js
const keys = new Set();
let camYaw = 0, camPitch = 0.3, tab = false, sprint = false;
// Mouse (pointer lock): move = camera, left button = slide (held), right button = dodge.
let mouseSlide = false, mouseDodge = 0;
const canvas = $('c');
const mouseLocked = () => document.pointerLockElement === canvas;
// Cards keep the lock: the run no longer pauses for them, so the camera must stay live (pick with 1/2/3).
const canLock = () => session?.h?.started && !session.h.over && !settings.open && !mapView.open;
addEventListener('mousedown', (e) => {
  if (!session) return;
  if (!mouseLocked()) {
    if (e.target === canvas && canLock()) canvas.requestPointerLock?.()?.catch?.(() => {});
    return;
  }
  if (e.button === 0) mouseSlide = true;
  if (e.button === 2) mouseDodge = performance.now() + 150;
});
addEventListener('mouseup', (e) => { if (e.button === 0) mouseSlide = false; });
addEventListener('mousemove', (e) => {
  if (!mouseLocked()) return;
  const k = 0.0024 * renderer.fx.settings.mouseSens;
  camYaw -= e.movementX * k;
  camPitch = Math.max(-0.3, Math.min(1.1, camPitch + e.movementY * k * (renderer.fx.settings.invertY ? -1 : 1)));
});
// The browser eats Esc to release the cursor, so losing the lock mid-run opens settings (pause menu).
addEventListener('pointerlockchange', () => {
  mouseSlide = false;
  if (!mouseLocked() && session?.h?.started && !session.h.over && !settings.open) settings.toggle(true);
});
// Hold mode: Shift held. The touch Sprint button stays a toggle in both modes (holding it while steering is awkward).
const sprinting = () => sprint || (renderer.fx.settings.sprintMode === 'hold' && (keys.has('ShiftLeft') || keys.has('ShiftRight')));
const toggleSprint = () => { sprint = !sprint; $('t-sprint').setAttribute('aria-pressed', sprint); };
const touch = createTouch({ onSprint: toggleSprint, onUse: () => { session?.game.interact(); tutorial.mark('use'); }, onMap: () => mapView.toggle() });
let capsDodge = 0;
const GAME_KEYS = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.code === 'KeyO' && !e.repeat) { settings.toggle(); return; }
  if (e.code === 'Escape' && (settings.open || mapView.open)) { settings.toggle(false); mapView.toggle(false); return; }
  // Esc in a run opens settings (with "Keluar ke menu"); on the menu / game-over it still leaves.
  if (e.code === 'Escape' && session?.h?.started && !session.h.over) { settings.toggle(true); return; }
  if (settings.open) return;
  if (!session) return;
  if (e.code === 'KeyM' && !e.repeat) { mapView.toggle(); tutorial.mark('map'); }
  if (e.code === 'KeyH' && !e.repeat) tutorial.toggle();
  // CapsLock is a toggle key (macOS sends no keyup while it is held), so it fires a short dodge pulse instead of a hold.
  if (e.code === 'CapsLock') capsDodge = performance.now() + 150;
  keys.add(e.code);
  // Ctrl is slide: keep Ctrl+R/D/S/F/E/H from reaching the browser (Ctrl+W is covered by the keyboard lock / leave prompt).
  // Alt: alone it focuses the browser menu bar (input stops), Alt+letter opens menus; never wanted in a run.
  if (GAME_KEYS.has(e.code) || e.ctrlKey || e.altKey) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Tab') tab = true;
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && renderer.fx.settings.sprintMode === 'toggle') toggleSprint();
  if (e.code === 'KeyE') { session.game.interact(); tutorial.mark('use'); }
  if (e.code === 'KeyR') { session.game.reroll(); sfx('pick'); }
  if (/^Digit[1234]$/.test(e.code)) hud.choose(Number(e.code.slice(5)) - 1);
  if (e.code === 'Enter') { e.preventDefault(); startRun(); }
  if (e.code === 'Escape' && session.h && (session.h.over || !session.h.started)) leave();
});
addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Tab') tab = false;
  // Releasing Alt is what moves focus to the menu bar on Windows.
  if (session && (e.code === 'AltLeft' || e.code === 'AltRight')) e.preventDefault();
});
// In a run: Ctrl+wheel would zoom the page and right click opens the browser menu.
addEventListener('wheel', (e) => { if (session && e.ctrlKey) e.preventDefault(); }, { passive: false });
addEventListener('contextmenu', (e) => { if (session) e.preventDefault(); });
addEventListener('blur', () => keys.clear());
// Ctrl+W (slide while moving forward) closes the tab and pages cannot cancel it. In fullscreen the
// Keyboard Lock API (Chromium) delivers it to the game; elsewhere the browser asks before leaving a run.
// Fullscreen keyboard lock also swallows browser shortcuts built on these (Ctrl+W, Ctrl+Tab, Alt+Tab-free ones).
const LOCK_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'KeyE', 'KeyF', 'KeyR', 'KeyM', 'KeyH', 'KeyT', 'KeyN', 'Space', 'Tab', 'AltLeft', 'AltRight', 'ControlLeft', 'ControlRight'];
addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) navigator.keyboard?.lock?.(LOCK_KEYS).catch(() => {});
  else navigator.keyboard?.unlock?.();
});
addEventListener('beforeunload', (e) => {
  if (session?.h?.started && !session.h.over) e.preventDefault();
});

function pick(i) {
  if (!session) return;
  session.game.pick(i);
  sfx('choose');
}

// ---------------------------------------------------------------- session
let session = null;
const hud = new Hud(pick, () => { session?.game.reroll(); sfx('pick'); }, {
  // Gacha results: camera feel grows with rarity (legendary gets a small hit-stop).
  onReveal: (r) => { if (r >= 2) renderer.fx.shake(r === 3 ? 0.35 : 0.15); },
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
  tutorial.start(document.body.classList.contains('touch'), renderer.fx.settings.sprintMode);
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
    if (s.game.is_full()) return leave(t('Room penuh (maks 8 pemain).', 'Room is full (max 8 players).'));
    if (s.retries++ < 3) {
      // A new socket is a new player slot; the server already freed the old one.
      s.game = new Game(false, playerName(), weapon, 1);
      setTimeout(() => session === s && connect(), 500 * s.retries);
    } else leave(t('Koneksi ke server putus.', 'Lost connection to the server.'));
  };
}

function leave(msg = '') {
  const s = session;
  session = null;
  document.body.classList.remove('punished');
  $('nocheat').classList.add('hidden');
  $('devwarn').classList.add('hidden');
  if (document.pointerLockElement) document.exitPointerLock();
  if (s?.ws) { s.ws.onclose = null; s.ws.close(); }
  s?.game.free();
  keys.clear();
  touch.reset();
  hud.show(false);
  tutorial.show(false);
  mapView.toggle(false);
  renderer.setMap(menuGame);
  physics.buildMap(menuGame);
  $('menu-msg').textContent = msg;
  showScreen('menu');
}

// ---------------------------------------------------------------- loop
let last = performance.now();
const fpsEl = $('fps');
let fpsFrames = 0, fpsAt = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  // FPS: averaged over half a second so the number is readable.
  fpsFrames++;
  if (now - fpsAt >= 500) {
    const fps = Math.round((fpsFrames * 1000) / (now - fpsAt));
    const ping = session?.online ? Math.round(session.game.ping()) : 0;
    fpsEl.textContent = renderer.fx.settings.showFps ? `${fps} FPS${ping ? ` · ${ping} ms` : ''}` : '';
    fpsEl.classList.toggle('low', fps < 45);
    fpsFrames = 0;
    fpsAt = now;
  }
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
  const slide = keys.has('KeyC') || keys.has('ControlLeft') || keys.has('ControlRight') || touch.slide || mouseSlide;
  // Settings, map or game over need the cursor back.
  if (mouseLocked() && !canLock()) document.exitPointerLock();
  const blocked = settings.open;
  g.set_input(blocked ? 0 : fwd, blocked ? 0 : right, camYaw, !blocked && (keys.has('Space') || touch.jump), !blocked && slide, sprinting(), !blocked && (keys.has('KeyF') || touch.dodge || performance.now() < Math.max(capsDodge, mouseDodge)));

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
  if (s.autostart && !h.started && !h.over && h.me >= 0) { startRun(); s.autostart = false; }
  if (s.punish && h.started) { s.game.punish(); s.punish = false; s.punished = true; document.body.classList.add('punished'); }
  // The Guardian got them: no game-over card, just the message, then back to the menu.
  if (s.punished && h.over && !s.caught) {
    s.caught = true;
    $('nocheat').classList.remove('hidden');
    setTimeout(() => session === s && leave(), 5000);
  }

  const lp = g.local_player();
  const speed = Math.hypot(lp[3], lp[5]);
  if (now - pingAt > 2000) { pingAt = now; g.send_ping(now); }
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
  const hazards = g.hazards();
  renderer.render({
    me: { id: h.me, facing: camYaw + Math.PI, ...me },
    camYaw, camPitch, speed, names,
    players: g.players(now), enemies: g.enemies(now), projs: g.projectiles(now), hazards, pickups: g.pickups(), fx: g.weapon_fx(now),
    hud: h, physics, height: (x, z) => g.height(x, z),
  }, dt);
  threats.update(hazards, lp, renderer.camera, h.started && !h.over);
  // Downed teammates get a floating "help" tag with revive progress.
  const tags = h.players.filter((p) => p.downed && p.id !== h.me).map((p) => {
    const r = renderer.players.get(p.id)?.root.position;
    return r && { at: renderer.project(r.x, r.y + 2.2, r.z), name: p.name, pct: p.revive, near: Math.hypot(r.x - lp[0], r.z - lp[2]) < 2.5 };
  }).filter((t) => t?.at);
  hud.update(h, dt, { online: s.online, code: s.code, tab, tags, me: lp, camYaw, sprint: sprinting(), punished: s.punished });
  // Tutorial: tick off what the player has actually done (works for keyboard and touch alike).
  if (tutorial.on) {
    if (Math.hypot(lp[3], lp[5]) > 0.5) tutorial.mark('move');
    if (sprinting()) tutorial.mark('sprint');
    if (!lp[7] && !lp[9] && lp[4] > 2) tutorial.mark('jump');
    if (lp[6] > 0) tutorial.mark('slide');
    if (lp[13] > 0) tutorial.mark('dodge');
    if (Math.abs(camYaw - (s.tutYaw ??= camYaw)) > 0.6) tutorial.mark('cam');
    if (mapView.open) tutorial.mark('map');
    tutorial.update(dt);
  }
  mapView.draw(h, lp);
  hud.tickNums(dt);
}
requestAnimationFrame(loop);

/** Local hero animation state + camera feel (landing dip, pad launch kick). */
function localState(lp, s) {
  const [x, y, z, vx, vy, vz, sliding, onGround, downed, swimming, launches, dodging, , dodges, prot, glide] = lp;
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
  const out = { x, y, z, state, speed, impact, protected: prot > 0, glide: glide > 0 };
  // The hero faces the camera, except mid-roll: then it faces where the keys sent it (overrides facing).
  if (dodging && speed > 1) out.facing = Math.atan2(vx, vz);
  return out;
}

function playSounds(ev, me, lp, s) {
  let hits = 0;
  // Far-away impacts are quieter (full within 12 m, fades out by ~70 m).
  const near = (i) => Math.min(1, Math.max(0, 1.2 - Math.hypot(ev[i + 1] - lp[0], ev[i + 3] - lp[2]) / 60));
  for (let i = 0; i < ev.length; i += 8) {
    const k = ev[i], v = ev[i + 7];
    if (k <= 1) hits++;
    else if (k === 2) sfx((v & 255) >= 10 ? 'boss' : 'kill', near(i));
    else if (k === 6 && v >> 12 === me) sfx('level');
    else if (k === 7) sfx('warn');
    else if (k === 12 && v === me) sfx('hurt');
    else if (k === 5 || k === 14) sfx('boom', near(i));
    else if (k === EV.LASER) sfx('laser');
    else if (k === EV.MINIBOSS) sfx('warn');
    else if (k === EV.METEOR) sfx('meteor', near(i));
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
// Console debugging handle: dev and localhost only (on a deployed build its presence counts as tampering).
if (!LIVE) window.slamhop = { renderer, physics, hud, session: () => session, punish: () => punishRun() };

// Anti-cheat (DESIGN-v5 §3): DevTools open in a run = 10 s warning; tampering = the Guardian at once.
// Online the cheater leaves the room and meets the Guardian in a local run; teammates play on.
function punishRun() {
  const s = session;
  if (s && !s.online && s.h?.started && !s.h.over) {
    s.game.punish();
    s.punished = true;
    document.body.classList.add('punished');
    return;
  }
  if (s) leave();
  play({ online: false, code: 'OFFLINE', autostart: true, punish: true });
}
watchCheats({
  proto: Game.prototype,
  active: () => !!session?.h?.started && !session.h.over && !session.punished,
  ui: {
    warn: (n) => { $('devwarn').classList.remove('hidden'); $('devwarn-n').textContent = n; },
    clear: () => $('devwarn').classList.add('hidden'),
  },
  onCheat: punishRun,
});
