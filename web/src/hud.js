// DOM HUD: bars, loadout with locked slots, cards + reroll, altar guide, minimap, banners, damage numbers.
import { WEAPONS, TOMES, RARITY, BOSS_NAMES, BOSS_TIPS, EV, PLAYER_COLORS, SHRINES, BLESSINGS } from './content.js';
import { sfx } from './sfx.js';

const $ = (id) => document.getElementById(id);
const fmtTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const COIN = '<i class="coin" aria-label="koin"></i>';
const cardDef = (kind, id) => (kind === 0 ? WEAPONS[id] : kind === 1 ? TOMES[id] : kind === 3 ? BLESSINGS[id] : { name: 'Pemulihan', icon: '✚', desc: 'HP penuh + koin' });
const GACHA_TILES = 30, GACHA_TARGET = 24, GACHA_MS = 1500;
// Mirrors config.rs WEAPON_SLOTS / TOME_SLOTS: [player level, slots].
const WEAPON_SLOTS = [[1, 2], [5, 3], [15, 4]];
const TOME_SLOTS = [[1, 2], [10, 3], [20, 4]];

/** Screen-space angle (radians, clockwise from up) from the hero to a world point, for the camera yaw. */
function bearing(me, x, z, camYaw) {
  const dx = x - me[0], dz = z - me[2];
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
  const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
  return Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
}

export class Hud {
  /** opts.onReveal(rarity) lets the renderer add camera feel to a gacha result; opts.reduceMotion() skips the reel. */
  constructor(onPick, onReroll, opts = {}) {
    this.onPick = onPick;
    this.onReroll = onReroll;
    this.onReveal = opts.onReveal ?? (() => {});
    this.reduceMotion = opts.reduceMotion ?? (() => false);
    this.chestAt = 0;
    this.gacha = null;
    this.offerKey = '';
    this.prevLevels = {};
    this.nums = [];
    this.bannerUntil = 0;
    this.cardKey = '';
    this.slotKey = '';
    this.vignette = 0;
    this.radius = 110;
    this.mini = $('minimap').getContext('2d');
  }

  show(on) {
    $('hud').classList.toggle('hidden', !on);
    document.body.classList.toggle('playing', on);
  }

  banner(html, secs) {
    $('banner').innerHTML = html;
    $('banner').classList.remove('hidden');
    this.bannerUntil = performance.now() + secs * 1000;
  }

  /** New map: remember its size and announce it. */
  stage(biome, radius) {
    this.radius = radius ?? this.radius;
    this.biome = biome;
    this.pendingStage = true;
  }

  /** h: parsed Game.hud() JSON. */
  update(h, dt, opts) {
    if (!h) return;
    const me = h.players.find((p) => p.id === h.me);
    if (this.pendingStage && h.started) {
      this.pendingStage = false;
      this.banner(h.phase === 1 ? 'ARENA BOSS<small>Kalahkan bossnya bersama!</small>' : `STAGE ${h.stage + 1}<small>${esc(this.biome?.name ?? '')}</small>`, 2.5);
    }
    $('timer').textContent = fmtTime(h.stageTime);
    $('stageinfo').textContent = `${h.phase === 1 ? 'Arena Boss' : `Stage ${h.stage + 1} · ${this.biome?.name ?? ''}`} · Bahaya ×${h.mult.toFixed(2)}`;
    $('lvl').textContent = `LV ${h.level ?? 1}`;
    $('xpfill').style.width = `${Math.min(100, ((h.xp ?? 0) / (h.xpNeed ?? 1)) * 100)}%`;
    $('score').textContent = h.score.toLocaleString('id-ID');
    $('kills').textContent = me?.kills ?? 0;
    $('gold').textContent = h.gold ?? 0;
    if (opts.me) {
      const e = opts.me[12] ?? 100;
      $('energyfill').style.width = `${e}%`;
      $('energy').classList.toggle('low', e < 35);
    }
    $('speedval').textContent = h.speed.toFixed(1);
    $('gait').textContent = opts.sprint ? 'SPRINT' : 'jalan';
    $('gait').classList.toggle('on', !!opts.sprint);
    if (me) {
      $('hpfill').style.width = `${Math.max(0, (me.hp / me.maxHp) * 100)}%`;
      $('hptext').textContent = me.downed ? (h.players.length > 1 && !h.over ? `TUMBANG — tunggu teman revive ${Math.round(Math.min(1, me.revive / 3) * 100)}%` : 'TUMBANG') : `${Math.ceil(me.hp)} / ${Math.round(me.maxHp)}`;
    }

    // Help tags over downed teammates (only a teammate standing close can revive).
    $('tags').innerHTML = (opts.tags ?? []).map((t) => `<div class="tag ${t.near ? 'near' : ''}" style="left:${t.at[0]}px;top:${t.at[1]}px">${t.near ? 'MEREVIVE' : 'TOLONG!'} ${esc(t.name)}<div><i style="width:${Math.min(100, (t.pct / 3) * 100)}%"></i></div></div>`).join('');

    // Teammates.
    $('team').innerHTML = h.players.filter((p) => p.id !== h.me).map((p) => {
      const status = p.downed ? `TUMBANG ${p.revive > 0 ? Math.round(p.revive * 100) + '%' : ''}` : `${Math.ceil(p.hp)}`;
      return `<div class="mate ${p.downed ? 'down' : ''}"><span style="color:${hex(PLAYER_COLORS[p.id % 4])}">${esc(p.name)}</span> <small>Lv ${p.level}</small> ${status}<div><i style="width:${(p.hp / p.maxHp) * 100}%"></i></div></div>`;
    }).join('');

    // Boss.
    const boss = h.boss;
    $('bossbar').classList.toggle('hidden', !boss);
    if (boss) {
      $('bossname').textContent = BOSS_NAMES[boss[0]] ?? 'BOSS';
      $('bossfill').style.width = `${(boss[1] / boss[2]) * 100}%`;
    }
    if (performance.now() > this.bannerUntil) $('banner').classList.add('hidden');

    // Altar guide: where to go, who is on it, overtime pressure.
    const alive = h.players.filter((p) => !p.downed);
    const onAltar = alive.filter((p) => Math.hypot(p.x, p.z) < 5).length;
    let altar = '', altarCls = '';
    if (h.started && !h.over && h.phase === 0) {
      if (h.altarReady) {
        const ang = opts.me ? bearing(opts.me, 0, 0, opts.camYaw) : 0;
        const dist = opts.me ? Math.hypot(opts.me[0], opts.me[2]) : 0;
        altarCls = h.overtime > 0 ? 'ready overtime' : 'ready';
        altar = `<i style="transform:rotate(${ang}rad)">➤</i><div><b>ALTAR SIAP</b> — semua ke tengah (${onAltar}/${alive.length}) · ${Math.round(dist)} m<div class="bar"><i style="width:${h.altar * 100}%"></i></div>${h.overtime > 0 ? `<small>OVERTIME: musuh +${Math.round(h.overtime * 100)}% ganas</small>` : ''}</div>`;
      } else {
        altar = `<div>Boss berikutnya saat level rata-rata tim <b>${h.bossLevel}</b></div>`;
      }
    } else if (h.phase === 1 && !h.boss && h.exit > 0) {
      altarCls = 'ready';
      altar = `<div><b>MENANG!</b> Ambil hadiah — stage berikutnya dalam ${Math.ceil(h.exit)} detik</div>`;
    }
    $('altar').classList.toggle('hidden', !altar);
    $('altar').className = altar ? altarCls : 'hidden';
    if (altar) $('altar').innerHTML = altar;

    // Loadout: unlocked slots, locked slots with the level that opens them, skill caps.
    const slotKey = JSON.stringify([h.weapons, h.tomes, h.slots, h.caps]);
    if (slotKey !== this.slotKey && h.weapons) {
      this.slotKey = slotKey;
      // MAX only at the absolute cap (7 / 10); below that the cap just follows the player's level.
      const slot = (list, defs, open, table, cap, tag, top) => Array.from({ length: 4 }, (_, i) => {
        const x = list[i];
        if (x) {
          const key = `${tag}${x[0]}`, grew = this.prevLevels[key] !== undefined && this.prevLevels[key] < x[1] || this.prevLevels[key] === undefined && this.slotKey0;
          this.prevLevels[key] = x[1];
          const max = x[1] >= top;
          return `<div class="slot${grew ? ' pop' : ''}${max ? ' max' : ''}" title="${defs[x[0]].name}: level ${x[1]}, batas sekarang ${cap} (naik bersama level kamu)">${defs[x[0]].icon}<small>${max ? 'MAX' : `Lv ${x[1]}/${cap}`}</small></div>`;
        }
        if (i < open) return '<div class="slot empty"></div>';
        const at = table.find(([, n]) => n > i)?.[0];
        return `<div class="slot locked" title="Slot terbuka di level ${at}"><small>Lv ${at}</small></div>`;
      }).join('');
      $('wslots').innerHTML = slot(h.weapons, WEAPONS, h.slots[0], WEAPON_SLOTS, h.caps[0], 'w', 7);
      $('tslots').innerHTML = slot(h.tomes, TOMES, h.slots[1], TOME_SLOTS, h.caps[1], 't', 10);
      this.slotKey0 = true;
    }

    // Interaction prompt.
    let prompt = '';
    if (h.started && !h.over) {
      if (h.nearChest) prompt = (h.gold ?? 0) >= h.chestCost ? `<kbd>E</kbd> Buka chest ${h.chestCost} ${COIN}` : `Chest butuh ${h.chestCost} ${COIN} <span class="dim">punya ${h.gold ?? 0}</span>`;
      else if (h.nearShrine >= 0) prompt = `${SHRINES[h.nearShrine].name}: ${esc(SHRINES[h.nearShrine].tip)}`;
    }
    $('prompt').classList.toggle('hidden', !prompt);
    if ($('prompt').innerHTML !== prompt) $('prompt').innerHTML = prompt;

    // Upgrade cards (gacha reel when they come from a chest).
    this.cards(h);

    // Lobby / game over.
    $('lobby').classList.toggle('hidden', h.started || !opts.online);
    if (!h.started) {
      $('lobby-code').textContent = opts.code;
      $('lobby-list').innerHTML = h.players.map((p) => `<li style="color:${hex(PLAYER_COLORS[p.id % 4])}">${esc(p.name)}${p.id === h.me ? ' (kamu)' : ''}</li>`).join('');
    }
    $('over').classList.toggle('hidden', !h.over);
    if (h.over) {
      const best = Math.max(...h.players.map((p) => p.level));
      this.build(h);
      $('over-stats').innerHTML = `Skor tim <b style="color:#ffd23f">${h.score.toLocaleString('id-ID')}</b><br>Stage ${h.stage + 1} · ${fmtTime(h.time)} · Level tertinggi ${best} · ${h.bosses} boss · ${h.kills} kill${opts.online ? '<br><small>Skor sesi tersimpan di leaderboard</small>' : '<br><small>Mode offline tidak masuk leaderboard</small>'}`;
    }
    $('scoreboard').classList.toggle('hidden', !opts.tab);
    if (opts.tab) {
      $('scoreboard').innerHTML = `<table><tr><th>Pemain</th><th>Lv</th><th>Kill</th><th>HP</th></tr>${h.players.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.level}</td><td>${p.kills}</td><td>${p.downed ? 'KO' : Math.ceil(p.hp)}</td></tr>`).join('')}</table><p>Skor tim ${h.score.toLocaleString('id-ID')}</p>`;
    }

    this.minimap(h, opts);
    this.vignette = Math.max(0, this.vignette - dt * 2);
    const low = me && !me.downed && me.hp / me.maxHp < 0.3 ? 0.35 : 0;
    $('vignette').style.opacity = Math.max(this.vignette, low);
  }

  /** Upgrade offer: build cards, run the chest reel, stagger the reveal, animate the pick. */
  cards(h) {
    const cards = h.cards ?? [];
    const key = JSON.stringify(cards);
    const panel = $('cards');
    if (key !== this.offerKey) {
      const fresh = this.offerKey === '[]' || this.offerKey === '';
      this.offerKey = key;
      if (!cards.length) {
        // Offer closed: short exit, then hide.
        this.stopGacha();
        panel.classList.add('closing');
        clearTimeout(this.closeT);
        this.closeT = setTimeout(() => { panel.classList.add('hidden'); panel.classList.remove('closing'); }, 180);
      } else {
        clearTimeout(this.closeT);
        panel.classList.remove('hidden', 'closing');
        const fromChest = performance.now() - this.chestAt < 2000;
        this.chestAt = 0;
        const best = Math.max(...cards.map((c) => c[2]));
        $('cards-title').textContent = fromChest ? 'Chest terbuka' : cards.every((c) => c[0] === 2) ? 'Slot penuh' : 'Naik level';
        $('card-row').innerHTML = cards.map(([kind, id, rar, mult], i) => {
          const def = cardDef(kind, id);
          const owned = kind === 0 ? h.weapons.find((w) => w[0] === id) : kind === 1 ? h.tomes.find((t) => t[0] === id) : null;
          const type = kind === 0 ? 'Senjata' : kind === 1 ? 'Tome' : kind === 3 ? 'Berkah' : 'Pulih';
          const tag = owned ? `Lv ${owned[1]} → ${owned[1] + 1}` : kind === 0 || kind === 1 ? 'Baru' : 'Sekali pakai';
          const r = RARITY[rar];
          return `<button class="card r${rar} k${kind}" style="--rc:${r.color};--d:${i * 70}ms" data-i="${i}">
            <span class="rar">${r.name}<em>${type}</em></span>
            <span class="ic">${def.icon}</span>
            <span class="nm">${def.name}</span>
            <span class="lvl">${tag}</span>
            <span class="desc">${def.desc}</span>
            ${kind === 0 || kind === 1 || kind === 3 ? `<span class="q">Kekuatan ×${mult.toFixed(2)}</span>` : ''}
            <kbd>${i + 1}</kbd></button>`;
        }).join('');
        $('card-row').querySelectorAll('.card').forEach((b) => b.addEventListener('click', () => this.choose(Number(b.dataset.i))));
        if (fromChest && fresh && !this.reduceMotion()) this.spin(cards, best);
        else this.reveal(best, !fresh);
      }
    }
    const free = h.rerollCost === 0;
    const can = free || (h.gold ?? 0) >= h.rerollCost;
    const label = `<kbd>R</kbd> Acak ulang ${free ? '<span class="dim">gratis</span>' : `${h.rerollCost} ${COIN}`}`;
    if ($('reroll').innerHTML !== label) $('reroll').innerHTML = label;
    $('reroll').disabled = !can || !!this.gacha;
    $('reroll').onclick = () => this.onReroll();
    $('card-more').textContent = h.queued > 1 ? `${h.queued - 1} upgrade lagi menunggu` : '';
  }

  /** Slot-machine reel that decelerates onto the best rarity of the offer. */
  spin(cards, best) {
    const strip = $('gacha-strip'), wrap = $('gacha');
    const pool = [...WEAPONS, ...TOMES];
    const tiles = Array.from({ length: GACHA_TILES }, (_, i) => {
      let rar = Math.random() < 0.55 ? 0 : Math.random() < 0.6 ? 1 : Math.random() < 0.7 ? 2 : 3;
      let icon = pool[(Math.random() * pool.length) | 0].icon;
      if (i === GACHA_TARGET) {
        rar = best;
        const c = cards.find((x) => x[2] === best);
        icon = cardDef(c[0], c[1]).icon;
      }
      return `<span class="tile r${rar}" style="--rc:${RARITY[rar].color}">${icon}</span>`;
    });
    strip.innerHTML = tiles.join('');
    wrap.classList.remove('hidden', 'landed');
    $('card-row').classList.add('waiting');
    const tile = 84; // px incl. gap, matches CSS
    const end = -(GACHA_TARGET * tile) + wrap.clientWidth / 2 - tile / 2 + (Math.random() - 0.5) * 30;
    strip.style.transition = 'none';
    strip.style.transform = 'translateX(0)';
    void strip.offsetWidth;
    strip.style.transition = `transform ${GACHA_MS}ms cubic-bezier(.08,.82,.17,1)`;
    strip.style.transform = `translateX(${end}px)`;
    // Ticks slow down with the reel.
    const ticks = [];
    for (let k = 0, t = 0; t < GACHA_MS - 150; k++) { t += 40 + k * k * 1.4; ticks.push(setTimeout(() => sfx('tick'), t)); }
    const done = setTimeout(() => this.land(best), GACHA_MS);
    this.gacha = { ticks, done, best };
  }

  land(best) {
    if (!this.gacha) return;
    this.gacha.ticks.forEach(clearTimeout);
    clearTimeout(this.gacha.done);
    const strip = $('gacha-strip');
    // Skipped: drop the transition so the reel snaps to its end position.
    strip.style.transition = 'none';
    $('gacha').classList.add('landed');
    this.gacha = null;
    this.reveal(best, false);
    setTimeout(() => $('gacha').classList.add('hidden'), 420);
  }

  stopGacha() {
    if (!this.gacha) return;
    this.gacha.ticks.forEach(clearTimeout);
    clearTimeout(this.gacha.done);
    this.gacha = null;
    $('gacha').classList.add('hidden');
  }

  /** Flip the cards in; the effect scales with the best rarity (quiet common → beam legendary). */
  reveal(best, quiet) {
    const row = $('card-row');
    row.classList.remove('waiting', 'revealed');
    void row.offsetWidth;
    row.classList.add('revealed');
    const panel = $('cards');
    panel.dataset.best = best;
    panel.classList.remove('flash');
    void panel.offsetWidth;
    if (!quiet && best > 0) panel.classList.add('flash');
    sfx(`reveal${best}`);
    if (!quiet) this.onReveal(best);
  }

  /** Card clicked or number key: during the reel this skips it, otherwise it picks with a short exit. */
  choose(i) {
    if (this.gacha) { this.land(this.gacha.best); return; }
    const all = [...$('card-row').querySelectorAll('.card')];
    if (!all[i] || all.some((c) => c.classList.contains('chosen'))) return;
    all.forEach((c, j) => c.classList.add(j === i ? 'chosen' : 'gone'));
    this.onPick(i);
  }

  /** Game over: everything this player took, scrollable. */
  build(h) {
    const key = JSON.stringify([h.weapons, h.tomes]);
    if (key === this.buildKey) return;
    this.buildKey = key;
    const item = (defs, [id, lvl]) => `<li><span class="ic">${defs[id].icon}</span><span>${defs[id].name}</span><b>Lv ${lvl}</b></li>`;
    const st = h.stats ?? {};
    $('over-build').innerHTML = `
      <section><h3>Senjata</h3><ul>${(h.weapons ?? []).map((w) => item(WEAPONS, w)).join('') || '<li class="dim">-</li>'}</ul></section>
      <section><h3>Tome</h3><ul>${(h.tomes ?? []).map((t) => item(TOMES, t)).join('') || '<li class="dim">-</li>'}</ul></section>
      <section><h3>Statistik</h3><ul class="stats">
        <li>Damage <b>×${(st.dmg ?? 1).toFixed(2)}</b></li><li>Cooldown <b>×${(st.cd ?? 1).toFixed(2)}</b></li>
        <li>Area <b>×${(st.area ?? 1).toFixed(2)}</b></li><li>Proyektil <b>+${st.proj ?? 0}</b></li>
        <li>HP maks <b>${Math.round(st.maxHp ?? 100)}</b></li><li>Crit <b>${Math.round((st.crit ?? 0) * 100)}%</b></li>
        <li>Armor <b>${Math.round((st.armor ?? 0) * 100)}%</b></li><li>Luck <b>${(st.luck ?? 0).toFixed(2)}</b></li>
      </ul></section>`;
  }

  /** Top-right radar, rotated so "up" is where the camera looks. */
  minimap(h, opts) {
    const g = this.mini, W = g.canvas.width, c = W / 2;
    const me = opts.me;
    if (!me) return;
    const range = h.phase === 1 ? 45 : 70;
    const k = (c - 6) / range;
    const yaw = opts.camYaw;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const toScreen = (x, z) => {
      const dx = x - me[0], dz = z - me[2];
      return [c + (dx * rx + dz * rz) * k, c - (dx * fx + dz * fz) * k];
    };
    const dot = (x, z, r, color, clamp = false) => {
      let [sx, sy] = toScreen(x, z);
      const ox = sx - c, oy = sy - c, l = Math.hypot(ox, oy);
      if (l > c - 8) {
        if (!clamp) return;
        sx = c + (ox / l) * (c - 8);
        sy = c + (oy / l) * (c - 8);
      }
      g.beginPath();
      g.arc(sx, sy, r, 0, Math.PI * 2);
      g.fillStyle = color;
      g.fill();
    };
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath();
    g.arc(c, c, c - 2, 0, Math.PI * 2);
    g.fillStyle = 'rgba(8,12,24,0.7)';
    g.fill();
    g.clip();
    const [ex, ey] = toScreen(0, 0);
    g.beginPath();
    g.arc(ex, ey, this.radius * k, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(127,230,255,0.5)';
    g.lineWidth = 2;
    g.stroke();
    if (h.phase === 0) dot(0, 0, h.altarReady ? 6 : 4, h.altarReady ? '#ff4a7a' : '#8a6bff', h.altarReady);
    for (const [x, z, free] of h.chests) dot(x, z, 3.5, free ? '#ffffff' : '#ffd23f');
    for (const [kind, x, z, used] of h.shrines) if (!used) dot(x, z, 3, hex(SHRINES[kind].color));
    if (h.boss) dot(h.boss[3], h.boss[4], 7, '#ff2d55', true);
    for (const p of h.players) if (p.id !== h.me) dot(p.x, p.z, 4, p.downed ? '#ff5050' : hex(PLAYER_COLORS[p.id % 4]), true);
    g.restore();
    // Me: arrow at the centre pointing where the camera looks.
    g.beginPath();
    g.moveTo(c, c - 7); g.lineTo(c + 5, c + 5); g.lineTo(c - 5, c + 5);
    g.closePath();
    g.fillStyle = '#fff';
    g.fill();
  }

  events(ev, meId, project) {
    for (let i = 0; i < ev.length; i += 8) {
      const k = ev[i], v = ev[i + 7];
      if (k === EV.HIT || k === EV.CRIT) this.num(project(ev[i + 1], ev[i + 2], ev[i + 3]), v, k === EV.CRIT ? 'crit' : '');
      else if (k === EV.HURT && v === meId) this.vignette = 0.6;
      else if (k === EV.LEVEL && v >> 12 === meId) this.banner(`LEVEL ${v & 4095}`, 1.2);
      else if (k === EV.CHEST && v === meId) this.chestAt = performance.now();
      else if (k === EV.BOSS_WARN) this.banner(`${BOSS_NAMES[v]} DATANG<small>${BOSS_TIPS[v]}</small>`, 3);
      else if (k === EV.BOSS_DEAD) this.banner('BOSS TUMBANG!<small>Hadiah epic untuk semua · menuju stage berikutnya</small>', 3);
      else if (k === EV.SWARM) this.banner('GEROMBOLAN!', 1.5);
      else if (k === EV.ALTAR) this.banner('ALTAR AKTIF!<small>Semua pemain berdiri di altar tengah untuk memanggil boss</small>', 3);
      else if (k === EV.OVERTIME) this.banner('OVERTIME!<small>Musuh makin ganas — segera ke altar</small>', 3);
      else if (k === EV.CHALLENGE) this.banner(v > 0 ? `TANTANGAN! ${v} elite datang` : 'TANTANGAN SELESAI! Chest gratis muncul', 2);
      else if (k === EV.SHRINE && v === meId) {
        const id = ev[i + 4];
        this.banner(id === 255 ? 'Keserakahan: +koin, musuh +15% kuat' : id === 254 ? 'Mata air: HP pulih' : `Shrine: ${TOMES[id]?.name.replace('Tome of ', '+') ?? ''}`, 1.8);
      } else if (k === EV.DOWNED && v === meId) this.banner('KAMU TUMBANG', 2);
      else if (k === EV.REVIVE && v === meId) this.banner('BANGKIT LAGI!', 1.5);
    }
  }

  num(at, v, cls) {
    if (!at || v <= 0) return;
    let n;
    if (this.nums.length >= 60) n = this.nums.shift();
    else { n = { el: document.createElement('div') }; $('nums').appendChild(n.el); }
    n.el.className = `num ${cls}`;
    n.el.textContent = v;
    n.x = at[0] + (Math.random() - 0.5) * 20;
    n.y = at[1];
    n.t = 0;
    this.nums.push(n);
  }

  tickNums(dt) {
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i];
      n.t += dt;
      if (n.t > 0.7) { n.el.style.opacity = 0; continue; }
      n.el.style.opacity = String(1 - n.t / 0.7);
      n.el.style.transform = `translate(${n.x}px, ${n.y - n.t * 60}px) translate(-50%, -50%) scale(${1 + Math.max(0, 0.3 - n.t)})`;
    }
  }
}
