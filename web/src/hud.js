// DOM HUD: bars, loadout with locked slots, cards + reroll, altar guide, minimap, banners, damage numbers.
import { BOSS_MODS, EVOLUTIONS, CHEST_TIERS, RANKS, KILL_RANKS, ENEMY_NAMES, DIFFICULTIES, MINI_BOSSES, WEAPONS, TOMES, RARITY, BOSS_NAMES, BOSS_TIPS, EV, PLAYER_COLORS, SHRINES, BLESSINGS, BOSS_TELEPORT_DELAY, RARITY_CHANCE, CHEST_LUCK, CHEST_PITY, CHEST_JACKPOT, SLOT_COST, SLOT_SPINS, SLOT_SYMBOLS, COMBO_TIERS, COMBO_RANKS, MAP_EVENTS, EVENT_LEN } from './content.js';
import { sfx } from './sfx.js';
import { t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const fmtTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const COIN = t('<i class="coin" aria-label="koin"></i>', '<i class="coin" aria-label="coins"></i>');
const cardDef = (kind, id) => (kind === 0 ? WEAPONS[id] : kind === 1 ? TOMES[id] : kind === 3 ? BLESSINGS[id]
  : kind === 4 ? { name: EVOLUTIONS[id][0], icon: WEAPONS[id].icon, desc: EVOLUTIONS[id][1] }
  : kind === 5 ? { name: t(`${WEAPONS[id].name} (tetap)`, `${WEAPONS[id].name} (keep)`), icon: WEAPONS[id].icon, desc: t('Tidak berevolusi: bentuk sama, damage naik', 'No evolution: same form, more damage') }
  : { name: t('Pemulihan', 'Recovery'), icon: '✚', desc: t('HP penuh + koin', 'Full HP + coins') });
const GACHA_TILES = 30, GACHA_TARGET = 24, GACHA_MS = 1500;
// Mirrors config.rs WEAPON_SLOTS / TOME_SLOTS: [player level, slots].
const WEAPON_SLOTS = [[1, 2], [5, 3], [15, 4]];
const TOME_SLOTS = [[1, 2], [10, 3], [20, 4]];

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
    this.slotUntil = 0;
    this.comboN = 0;
    this.chestFloor = 0;
    this.overDone = false;
    this.chestTier = 0;
    this.lastKills = 0;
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
      this.banner(h.phase === 1 ? t('ARENA BOSS<small>Kalahkan bossnya bersama!</small>', 'BOSS ARENA<small>Defeat the boss together!</small>') : `STAGE ${h.stage + 1}<small>${esc(this.biome?.name ?? '')}</small>`, 2.5);
    }
    // Run clock: never resets between stages (the boss clock is the "Boss dalam" line).
    $('timer').textContent = fmtTime(h.time);
    const [evk, evt] = h.event ?? [0, 0];
    const evName = MAP_EVENTS[evk]?.[0];
    const evText = evName ? ` · ⚠ ${evName} ${evt > EVENT_LEN ? t('segera', 'soon') : `${Math.ceil(evt)}s`}` : '';
    $('stageinfo').textContent = `${h.phase === 1 ? t('Arena Boss', 'Boss Arena') : `Stage ${h.stage + 1} · ${this.biome?.name ?? ''}`} · ${DIFFICULTIES[h.diff] ?? ''} · ${t('Bahaya', 'Danger')} ×${h.mult.toFixed(2)}${evText}`;
    $('lvl').textContent = `LV ${h.level ?? 1}`;
    $('xpfill').style.width = `${Math.min(100, ((h.xp ?? 0) / (h.xpNeed ?? 1)) * 100)}%`;
    $('score').textContent = h.score.toLocaleString(t('id-ID', 'en-US'));
    $('kills').textContent = me?.kills ?? 0;
    // Hold the gold readout while slot reels spin so the payout is not spoiled.
    if (performance.now() > this.slotUntil) $('gold').textContent = h.gold ?? 0;
    $('pity').textContent = h.pity != null ? `pity ${h.pity}/${CHEST_PITY}` : '';
    this.combo(h);
    this.milestone(me?.kills ?? 0, h.started && !h.over);
    if (opts.me) {
      const e = opts.me[12] ?? 100;
      $('energyfill').style.width = `${e}%`;
      $('energy').classList.toggle('low', e < 35);
    }
    $('speedval').textContent = h.speed.toFixed(1);
    $('gait').textContent = opts.sprint ? 'SPRINT' : t('jalan', 'walk');
    $('gait').classList.toggle('on', !!opts.sprint);
    if (me) {
      $('hpfill').style.width = `${Math.max(0, (me.hp / me.maxHp) * 100)}%`;
      $('hptext').textContent = me.downed ? (h.players.length > 1 && !h.over ? t(`TUMBANG — tunggu teman revive ${Math.round(Math.min(1, me.revive / 3) * 100)}%`, `DOWN — wait for a teammate to revive ${Math.round(Math.min(1, me.revive / 3) * 100)}%`) : t('TUMBANG', 'DOWN')) : `${Math.ceil(me.hp)} / ${Math.round(me.maxHp)}`;
    }

    // Help tags over downed teammates (only a teammate standing close can revive).
    $('tags').innerHTML = (opts.tags ?? []).map((tg) => `<div class="tag ${tg.near ? 'near' : ''}" style="left:${tg.at[0]}px;top:${tg.at[1]}px">${tg.near ? t('MEREVIVE', 'REVIVING') : t('TOLONG!', 'HELP!')} ${esc(tg.name)}<div><i style="width:${Math.min(100, (tg.pct / 3) * 100)}%"></i></div></div>`).join('');

    // Teammates.
    $('team').innerHTML = h.players.filter((p) => p.id !== h.me).map((p) => {
      const status = p.downed ? `${t('TUMBANG', 'DOWN')} ${p.revive > 0 ? Math.round(p.revive * 100) + '%' : ''}` : `${Math.ceil(p.hp)}`;
      return `<div class="mate ${p.downed ? 'down' : ''}"><span style="color:${hex(PLAYER_COLORS[p.id % PLAYER_COLORS.length])}">${esc(p.name)}</span> <small>Lv ${p.level}</small> ${status}<div><i style="width:${(p.hp / p.maxHp) * 100}%"></i></div></div>`;
    }).join('');

    // Boss.
    const boss = h.boss;
    $('bossbar').classList.toggle('hidden', !boss);
    if (boss) {
      const guardian = opts.punished && boss[0] === 18;
      $('bossname').textContent = guardian ? t('PENJAGA KEPITING · HP ∞', 'GUARDIAN CRAB · HP ∞') : BOSS_NAMES[boss[0]] ?? 'BOSS';
      $('bossfill').style.width = guardian ? '100%' : `${(boss[1] / boss[2]) * 100}%`;
    }
    if (performance.now() > this.bannerUntil) $('banner').classList.add('hidden');

    // Boss clock: time until the boss call, then the teleport countdown (everyone goes, no altar to hold).
    let altar = '', altarCls = '';
    if (h.started && !h.over && h.phase === 0) {
      if (h.altarReady) {
        altarCls = 'ready';
        const left = Math.max(0, Math.ceil((1 - h.altar) * BOSS_TELEPORT_DELAY));
        altar = t(`<div><b>BOSS DATANG</b> — semua pemain diteleport dalam ${left} detik<div class="bar"><i style="width:${h.altar * 100}%"></i></div></div>`, `<div><b>BOSS INCOMING</b> — all players teleport in ${left} s<div class="bar"><i style="width:${h.altar * 100}%"></i></div></div>`);
      } else {
        const m = Math.floor(h.bossIn / 60), s = String(h.bossIn % 60).padStart(2, '0');
        altar = t(`<div>Boss dalam <b>${m}:${s}</b></div>`, `<div>Boss in <b>${m}:${s}</b></div>`);
      }
    } else if (h.phase === 1 && !h.boss && h.exit > 0) {
      altarCls = 'ready';
      const closed = (h.chests ?? []).some((c) => c[2]);
      altar = closed
        ? t('<div><b>MENANG!</b> Buka chest hadiah <kbd>E</kbd> — stage berikutnya setelah semua chest dibuka</div>', '<div><b>VICTORY!</b> Open the reward chests <kbd>E</kbd> — next stage once every chest is open</div>')
        : t(`<div><b>MENANG!</b> Stage berikutnya dalam ${Math.ceil(h.exit)} detik</div>`, `<div><b>VICTORY!</b> Next stage in ${Math.ceil(h.exit)} s</div>`);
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
          const max = x[1] >= top, evo = x[2] ?? 0;
          return `<div class="slot${grew ? ' pop' : ''}${max ? ' max' : ''}${evo ? ' evo' : ''}" title="${t(`${defs[x[0]].name}: level ${x[1]}, batas sekarang ${cap} (naik bersama level kamu)${evo ? `, evolusi ${evo}` : ''}`, `${defs[x[0]].name}: level ${x[1]}, current cap ${cap} (rises with your level)${evo ? `, evolution ${evo}` : ''}`)}">${defs[x[0]].icon}<small>${evo ? `EVO ${'I'.repeat(evo)}` : max ? 'MAX' : `Lv ${x[1]}/${cap}`}</small></div>`;
        }
        // Less clutter: one narrow "+" per open slot, and only the next locked slot (with its level).
        if (i < open) return '<div class="slot empty">+</div>';
        if (i > open) return '';
        const at = table.find(([, n]) => n > i)?.[0];
        return t(`<div class="slot locked" title="Slot terbuka di level ${at}"><small>Lv ${at}</small></div>`, `<div class="slot locked" title="Slot unlocks at level ${at}"><small>Lv ${at}</small></div>`);
      }).join('');
      $('wslots').innerHTML = slot(h.weapons, WEAPONS, h.slots[0], WEAPON_SLOTS, h.caps[0], 'w', 7);
      $('tslots').innerHTML = slot(h.tomes, TOMES, h.slots[1], TOME_SLOTS, h.caps[1], 't', 10);
      this.slotKey0 = true;
    }

    // Interaction prompt.
    let prompt = '';
    if (h.started && !h.over) {
      if (h.nearChest >= 0) {
        const ct = CHEST_TIERS[h.nearChest], name = `<b style="color:${ct.color}">${t(`Chest ${ct.name}`, `${ct.name} Chest`)}</b>`, cost = h.nearChestCost;
        prompt = cost === 0 ? t(`<kbd>E</kbd> Buka ${name} gratis`, `<kbd>E</kbd> Open ${name} free`) : (h.gold ?? 0) >= cost ? t(`<kbd>E</kbd> Buka ${name} ${cost} ${COIN}`, `<kbd>E</kbd> Open ${name} ${cost} ${COIN}`) : t(`${name} butuh ${cost} ${COIN} <span class="dim">punya ${h.gold ?? 0}</span>`, `${name} needs ${cost} ${COIN} <span class="dim">you have ${h.gold ?? 0}</span>`);
      }
      else if (h.nearShrine === 4) prompt = this.slotPrompt(h, me);
      else if (h.nearShrine >= 0) prompt = `${SHRINES[h.nearShrine].name}: ${esc(SHRINES[h.nearShrine].tip)}`;
      if (h.curse > 0) prompt = t(`Kutukan: bertahan ${h.curse} dtk lagi untuk hadiah koin`, `Curse: survive ${h.curse} s more for a coin reward`);
    }
    $('prompt').classList.toggle('hidden', !prompt);
    if ($('prompt').innerHTML !== prompt) $('prompt').innerHTML = prompt;

    // Upgrade cards (gacha reel when they come from a chest).
    this.cards(h);

    // Lobby / game over.
    $('lobby').classList.toggle('hidden', h.started || !opts.online);
    if (!h.started) {
      $('lobby-code').textContent = opts.code;
      $('lobby-list').innerHTML = h.players.map((p) => `<li style="color:${hex(PLAYER_COLORS[p.id % PLAYER_COLORS.length])}">${esc(p.name)}${p.id === h.me ? t(' (kamu)', ' (you)') : ''}</li>`).join('');
    }
    $('over').classList.toggle('hidden', !h.over);
    if (!h.over) this.overDone = false;
    else if (!this.overDone) {
      this.overDone = true;
      this.nearMiss(h);
    }
    if (h.over) {
      const best = Math.max(...h.players.map((p) => p.level));
      this.build(h);
      $('over-stats').innerHTML = t(`Skor tim <b style="color:#ffd23f">${h.score.toLocaleString('id-ID')}</b><br>Stage ${h.stage + 1} · ${fmtTime(h.time)} · Level tertinggi ${best} · ${h.bosses} boss · ${h.kills} kill`, `Team score <b style="color:#ffd23f">${h.score.toLocaleString('en-US')}</b><br>Stage ${h.stage + 1} · ${fmtTime(h.time)} · Highest level ${best} · ${h.bosses} bosses · ${h.kills} kills`)
        + (opts.online ? t('<br><small>Skor sesi tersimpan di leaderboard</small>', '<br><small>Session score saved to the leaderboard</small>') : t('<br><small>Mode offline tidak masuk leaderboard</small>', '<br><small>Offline runs do not count for the leaderboard</small>'));
    }
    $('scoreboard').classList.toggle('hidden', !opts.tab);
    if (opts.tab) {
      $('scoreboard').innerHTML = `<table><tr><th>${t('Pemain', 'Player')}</th><th>Lv</th><th>Kill</th><th>HP</th></tr>${h.players.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.level}</td><td>${p.kills}</td><td>${p.downed ? 'KO' : Math.ceil(p.hp)}</td></tr>`).join('')}</table><p>${t('Skor tim', 'Team score')} ${h.score.toLocaleString(t('id-ID', 'en-US'))}</p>`;
    }

    this.minimap(h, opts);
    this.vignette = Math.max(0, this.vignette - dt * 2);
    const low = me && !me.downed && me.hp / me.maxHp < 0.3 ? 0.35 : 0;
    $('vignette').style.opacity = Math.max(this.vignette, low);
  }

  /** Chest opening before the reel: shakes harder and its light climbs rarity by rarity up to the real best. */
  openChest(best, then) {
    const el = $('chest-open'), row = $('card-row');
    el.classList.remove('hidden', 'burst', 'shake2');
    el.classList.add('shake');
    row.style.visibility = 'hidden';
    const steps = Array.from({ length: best + 1 }, (_, r) => r);
    const at = [0, 420, 720, 900];
    steps.forEach((r) => setTimeout(() => {
      el.style.setProperty('--gc', RARITY[r].color);
      if (r >= 2) el.classList.add('shake2');
      sfx(`reveal${Math.min(r, 1)}`);
    }, at[r]));
    setTimeout(() => {
      el.classList.remove('shake', 'shake2');
      el.classList.add('burst');
      sfx(best >= 3 ? 'jackpot' : `reveal${best}`);
    }, 1150);
    setTimeout(() => {
      el.classList.add('hidden');
      row.style.visibility = '';
      then();
    }, 1450);
  }

  /** Swarm gacha: letters spin E..SSR and stop on the rank the server rolled. */
  swarmReel(tier, kind) {
    const el = $('swarm'), b = el.querySelector('b'), p = el.querySelector('p');
    clearInterval(this.swarmT);
    el.classList.remove('hidden');
    p.textContent = t('GEROMBOLAN DATANG…', 'HORDE INCOMING…');
    const end = performance.now() + (this.reduceMotion() ? 0 : 1400);
    const paint = (r) => {
      b.textContent = RANKS[r].name;
      b.style.color = RANKS[r].color;
      b.className = `${RANKS[r].rainbow ? 'rainbow' : ''} ${RANKS[r].shine ? 'shine' : ''}`;
    };
    this.swarmT = setInterval(() => {
      if (performance.now() < end) { paint((Math.random() * RANKS.length) | 0); sfx('reel', 0.5); return; }
      clearInterval(this.swarmT);
      paint(tier);
      p.textContent = `${ENEMY_NAMES[kind] ?? 'Monster'} · rank ${RANKS[tier].name}${tier >= 6 ? ' + mini-boss' : ''}`;
      sfx(tier >= 5 ? 'jackpot' : tier >= 3 ? 'reveal2' : 'reveal1');
      setTimeout(() => el.classList.add('hidden'), 1800);
    }, 70);
  }

  /** Every 100 kills: rank letter E..SSR in its colour; every 1000 bigger. */
  milestone(kills, on) {
    if (!on || kills < this.lastKills) { this.lastKills = kills; return; }
    const crossed = Math.floor(kills / 100) > Math.floor(this.lastKills / 100);
    this.lastKills = kills;
    if (!crossed) return;
    const at = Math.floor(kills / 100) * 100;
    const rank = Math.max(0, KILL_RANKS.filter((k) => at >= k).length - 1);
    const big = at % 1000 === 0;
    const el = $('milestone'), b = el.querySelector('b');
    b.textContent = RANKS[rank].name;
    b.style.color = RANKS[rank].color;
    b.className = `${RANKS[rank].rainbow ? 'rainbow' : ''} ${RANKS[rank].shine ? 'shine' : ''}`;
    el.querySelector('span').textContent = `${at} KILL`;
    el.classList.toggle('big', big);
    el.classList.remove('hidden');
    el.style.animation = 'none';
    void el.offsetWidth; // restart the entry animation
    el.style.animation = '';
    if (big) this.vignette = 0.4;
    sfx(big ? 'jackpot' : rank >= 4 ? 'reveal3' : 'reveal2');
    clearTimeout(this.msT);
    this.msT = setTimeout(() => el.classList.add('hidden'), big ? 2200 : 1400);
  }

  /** Kill combo: count, coin multiplier, time left; a tick per kill that climbs in pitch. */
  combo(h) {
    const [n, left] = h.combo ?? [0, 0];
    const el = $('combo');
    el.classList.toggle('hidden', n < 3 || h.over);
    if (n !== this.comboN) {
      if (n > this.comboN) sfx('combo', 1, Math.min(2, 2 ** (Math.floor(n / 5) / 12)));
      this.comboN = n;
      const tier = COMBO_TIERS.filter((t) => n >= t[0]).length;
      const next = COMBO_TIERS[tier];
      el.dataset.tier = tier;
      // Combo rank E..SSR (same ladder and colours as hordes and kill milestones).
      const r = RANKS[Math.max(0, COMBO_RANKS.filter((k) => n >= k).length - 1)];
      const b = $('combo-n');
      b.textContent = r.name;
      b.style.color = r.color;
      b.className = `${r.rainbow ? 'rainbow' : ''} ${r.shine ? 'shine' : ''}`;
      $('combo-c').textContent = `${n} COMBO`;
      $('combo-m').textContent = tier ? t(`koin ×${COMBO_TIERS[tier - 1][1]}`, `coins ×${COMBO_TIERS[tier - 1][1]}`) : t(`×1,25 di ${next[0]}`, `×1.25 at ${next[0]}`);
    }
    $('combo-bar').style.width = `${left * 100}%`;
  }

  /** Chest card odds as shown to the player (same formula as the sim's rarity_roll). */
  odds(h) {
    const L = (h.stats?.luck ?? 0) + CHEST_LUCK;
    const c = RARITY_CHANCE.map((x) => Math.min(1, x * (1 + L)));
    const pct = (x) => `${(Math.max(0, x) * 100).toFixed(1).replace('.', t(',', '.'))}%`;
    return t(`Peluang tiap kartu: Common ${pct(1 - c[2])} · Rare ${pct(c[2] - c[1])} · Epic ${pct(c[1] - c[0])} · Legendary ${pct(c[0])} · Jackpot ${pct(CHEST_JACKPOT)} per chest · chest ke-${CHEST_PITY} tanpa Epic+ dijamin Epic+`,
      `Odds per card: Common ${pct(1 - c[2])} · Rare ${pct(c[2] - c[1])} · Epic ${pct(c[1] - c[0])} · Legendary ${pct(c[0])} · Jackpot ${pct(CHEST_JACKPOT)} per chest · chest #${CHEST_PITY} without Epic+ is guaranteed Epic+`);
  }

  slotPrompt(h, me) {
    const near = (h.shrines ?? []).filter((s) => s[0] === 4 && !s[3])
      .sort((a, b) => Math.hypot(a[1] - (me?.x ?? 0), a[2] - (me?.z ?? 0)) - Math.hypot(b[1] - (me?.x ?? 0), b[2] - (me?.z ?? 0)))[0];
    const left = near ? Math.round((1 - near[4]) * SLOT_SPINS) : 0;
    const cost = Math.max(1, Math.round(h.chestCost * SLOT_COST));
    const odds = SLOT_SYMBOLS.map((s) => `<span style="color:${s.color}">${s.icon}</span>×3 ${s.pay3}`).join(' · ');
    const head = (h.gold ?? 0) >= cost ? t(`<kbd>E</kbd> Putar mesin slot ${cost} ${COIN}`, `<kbd>E</kbd> Spin the Slot Machine ${cost} ${COIN}`) : t(`Mesin slot butuh ${cost} ${COIN} <span class="dim">punya ${h.gold ?? 0}</span>`, `Slot Machine needs ${cost} ${COIN} <span class="dim">you have ${h.gold ?? 0}</span>`);
    return t(`${head} <span class="dim">· sisa ${left} putaran</span><br><small>${odds} · dua sama = hadiah kecil</small>`, `${head} <span class="dim">· ${left} spins left</span><br><small>${odds} · two of a kind = small prize</small>`);
  }

  /** Slot reels: spin, stop left to right on the symbols the server rolled, then name the prize. */
  slotSpin(reels) {
    const el = $('slot'), spans = [...el.querySelectorAll('.reels span')];
    const t0 = performance.now(), quick = this.reduceMotion();
    const stops = [600, 950, 1300].map((ms) => t0 + (quick ? 0 : ms));
    const [a, b, c] = reels;
    const [sym, n] = a === b && b === c ? [a, 3] : a === b || a === c ? [a, 2] : b === c ? [b, 2] : [0, 0];
    const prize = n === 3 ? SLOT_SYMBOLS[sym].pay3 : n === 2 && sym !== 4 ? SLOT_SYMBOLS[sym].pay2 : t('Tidak dapat apa-apa', 'Nothing this time');
    clearInterval(this.slotT);
    clearTimeout(this.slotHide);
    el.classList.remove('hidden');
    $('slot-res').textContent = '';
    spans.forEach((s) => { s.dataset.done = ''; });
    this.slotUntil = stops[2] + 100;
    sfx('spin');
    const show = (s, k) => { s.textContent = SLOT_SYMBOLS[k].icon; s.style.color = SLOT_SYMBOLS[k].color; };
    this.slotT = setInterval(() => {
      const now = performance.now();
      spans.forEach((s, i) => {
        if (now < stops[i]) return show(s, (Math.random() * SLOT_SYMBOLS.length) | 0);
        if (!s.dataset.done) { s.dataset.done = '1'; show(s, reels[i]); sfx('reel'); }
      });
      if (now < stops[2]) return;
      clearInterval(this.slotT);
      $('slot-res').textContent = prize;
      if (n === 3 && sym === 5) { this.banner(t('JACKPOT 7-7-7!<small>Legendary + koin 10×</small>', 'JACKPOT 7-7-7!<small>Legendary + 10× coins</small>'), 3); sfx('jackpot'); }
      else if (n === 3 && sym !== 4) sfx('reveal3');
      else if (n === 2 && sym !== 4) sfx('reveal1');
      this.slotHide = setTimeout(() => el.classList.add('hidden'), 1600);
    }, 50);
  }

  /** Game over headline against the personal best kept in this browser (per solo / room). */
  nearMiss(h) {
    const key = `slamhop.best.${h.players.length > 1 ? 'room' : 'solo'}`;
    let best = null;
    try { best = JSON.parse(localStorage[key] ?? 'null'); } catch { /* corrupt record: start over */ }
    let line;
    if (!best || h.score > best.score) {
      line = t(`REKOR BARU!${best ? `<small> sebelumnya ${best.score.toLocaleString('id-ID')}</small>` : ''}`, `NEW RECORD!${best ? `<small> previous ${best.score.toLocaleString('en-US')}</small>` : ''}`);
      localStorage[key] = JSON.stringify({ time: h.time, stage: h.stage, kills: h.kills, score: h.score });
    } else if (h.phase === 0 && h.bossIn > 0 && h.bossIn <= 60) {
      line = t(`Boss berikutnya tinggal ${fmtTime(h.bossIn)}`, `Next boss was only ${fmtTime(h.bossIn)} away`);
    } else if (h.time < best.time) {
      line = t(`Kurang ${fmtTime(best.time - h.time)} dari rekormu (${fmtTime(best.time)})<span class="bar"><i style="width:${(h.time / best.time) * 100}%"></i></span>`, `${fmtTime(best.time - h.time)} short of your record (${fmtTime(best.time)})<span class="bar"><i style="width:${(h.time / best.time) * 100}%"></i></span>`);
    } else {
      line = t(`${Math.floor((h.score / best.score) * 100)}% dari skor rekormu<span class="bar"><i style="width:${(h.score / best.score) * 100}%"></i></span>`, `${Math.floor((h.score / best.score) * 100)}% of your record score<span class="bar"><i style="width:${(h.score / best.score) * 100}%"></i></span>`);
    }
    $('over-best').innerHTML = line;
    $('btn-again').focus();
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
        $('card-preview').classList.add('hidden');
        panel.classList.add('closing');
        clearTimeout(this.closeT);
        this.closeT = setTimeout(() => { panel.classList.add('hidden'); panel.classList.remove('closing'); }, 180);
      } else {
        clearTimeout(this.closeT);
        panel.classList.remove('hidden', 'closing');
        const fromChest = performance.now() - this.chestAt < 2000;
        this.chestAt = 0;
        const best = Math.max(...cards.map((c) => c[2]));
        $('cards-title').textContent = fromChest ? t(`Chest ${CHEST_TIERS[this.chestTier]?.name ?? ''} terbuka${this.chestFloor > 0 ? ` · 1 kartu ${['', 'Rare+', 'Epic+', 'Legendary'][this.chestFloor]} dijamin` : ''}`, `${CHEST_TIERS[this.chestTier]?.name ?? ''} Chest opened${this.chestFloor > 0 ? ` · 1 ${['', 'Rare+', 'Epic+', 'Legendary'][this.chestFloor]} card guaranteed` : ''}`) : cards.every((c) => c[0] === 2) ? t('Slot penuh', 'Slots full') : t('Naik level', 'Level up');
        $('odds').textContent = fromChest ? this.odds(h) : '';
        const previews = [];
        $('card-row').innerHTML = cards.map(([kind, id, rar, mult], i) => {
          const def = cardDef(kind, id);
          const owned = kind === 0 || kind >= 4 ? h.weapons.find((w) => w[0] === id) : kind === 1 ? h.tomes.find((t) => t[0] === id) : null;
          const type = kind === 0 ? t('Senjata', 'Weapon') : kind === 1 ? 'Tome' : kind === 3 ? t('Berkah', 'Blessing') : kind === 4 ? t('Evolusi', 'Evolution') : kind === 5 ? t('Tetap', 'Keep') : t('Pulih', 'Heal');
          const tag = kind === 4 ? `EVO ${'I'.repeat(owned?.[2] ?? 0) || '0'} → ${'I'.repeat((owned?.[2] ?? 0) + 1)}` : kind === 5 ? '+10% damage' : owned ? `Lv ${owned[1]} → ${owned[1] + 1}` : kind === 0 || kind === 1 ? t('Baru', 'New') : t('Sekali pakai', 'One-time');
          const r = RARITY[rar];
          // Left-side preview: the full text, what you have now, and what this pick turns it into.
          const base = kind >= 4 ? WEAPONS[id] : null;
          previews.push(`<span class="rar" style="color:${r.color}">${r.name} · ${type}</span>
            <div class="pv-head"><span class="ic" style="color:${r.color}">${def.icon}</span><b>${def.name}</b></div>
            <p class="lvl">${tag}</p>
            ${base ? `<p class="dim">${t('Dari', 'From')}: ${base.name} — ${base.desc}</p>` : ''}
            <p>${def.desc}</p>
            ${kind === 0 || kind === 1 || kind === 3 || kind === 5 ? `<p class="dim">${t('Kekuatan', 'Power')} ×${mult.toFixed(2)}</p>` : ''}
            <p class="dim">${t(`Tekan ${i + 1} untuk memilih`, `Press ${i + 1} to pick`)}</p>`);
          return `<button class="card r${rar} k${kind}" style="--rc:${r.color};--d:${i * 70}ms" data-i="${i}">
            <span class="rar">${r.name}<em>${type}</em></span>
            <span class="ic">${def.icon}</span>
            <span class="nm">${def.name}</span>
            <span class="lvl">${tag}</span>
            <span class="desc">${def.desc}</span>
            ${kind === 0 || kind === 1 || kind === 3 || kind === 5 ? `<span class="q">${t('Kekuatan', 'Power')} ×${mult.toFixed(2)}</span>` : ''}
            <kbd>${i + 1}</kbd></button>`;
        }).join('');
        const pv = $('card-preview');
        const show = (i) => { pv.innerHTML = previews[i]; pv.classList.remove('hidden'); };
        $('card-row').querySelectorAll('.card').forEach((b) => {
          b.addEventListener('click', () => this.choose(Number(b.dataset.i)));
          b.addEventListener('mouseenter', () => show(Number(b.dataset.i)));
          b.addEventListener('focus', () => show(Number(b.dataset.i)));
        });
        // Until something is hovered, preview the best card on offer.
        show(cards.reduce((bi, c, i) => (c[2] > cards[bi][2] ? i : bi), 0));
        if (fromChest && fresh && !this.reduceMotion()) this.openChest(best, () => { if (this.offerKey === key) this.spin(cards, best); });
        else this.reveal(best, !fresh);
      }
    }
    const free = h.rerollCost === 0;
    const can = free || (h.gold ?? 0) >= h.rerollCost;
    const label = `<kbd>R</kbd> ${t('Acak ulang', 'Reroll')} ${free ? t('<span class="dim">gratis</span>', '<span class="dim">free</span>') : `${h.rerollCost} ${COIN}`}`;
    if ($('reroll').innerHTML !== label) $('reroll').innerHTML = label;
    $('reroll').disabled = !can || !!this.gacha;
    $('reroll').onclick = () => this.onReroll();
    $('card-more').textContent = h.queued > 1 ? t(`${h.queued - 1} upgrade lagi menunggu`, `${h.queued - 1} more upgrades waiting`) : '';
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
    const item = (defs, [id, lvl, evo]) => `<li><span class="ic">${defs[id].icon}</span><span>${evo ? EVOLUTIONS[id][0] : defs[id].name}</span><b>Lv ${lvl}${evo ? ` · EVO ${'I'.repeat(evo)}` : ''}</b></li>`;
    const st = h.stats ?? {};
    $('over-build').innerHTML = `
      <section><h3>${t('Senjata', 'Weapons')}</h3><ul>${(h.weapons ?? []).map((w) => item(WEAPONS, w)).join('') || '<li class="dim">-</li>'}</ul></section>
      <section><h3>Tome</h3><ul>${(h.tomes ?? []).map((x) => item(TOMES, x)).join('') || '<li class="dim">-</li>'}</ul></section>
      <section><h3>${t('Statistik', 'Stats')}</h3><ul class="stats">
        <li>Damage <b>×${(st.dmg ?? 1).toFixed(2)}</b></li><li>Cooldown <b>×${(st.cd ?? 1).toFixed(2)}</b></li>
        <li>Area <b>×${(st.area ?? 1).toFixed(2)}</b></li><li>${t('Proyektil', 'Projectiles')} <b>+${st.proj ?? 0}</b></li>
        <li>${t('HP maks', 'Max HP')} <b>${Math.round(st.maxHp ?? 100)}</b></li><li>Crit <b>${Math.round((st.crit ?? 0) * 100)}%</b></li>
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
    for (const [x, z, free, tier] of h.chests) dot(x, z, tier >= 2 ? 4.5 : 3.5, free ? '#ffffff' : CHEST_TIERS[tier]?.color ?? '#ffd23f', tier === 3);
    for (const [kind, x, z, used] of h.shrines) if (!used) dot(x, z, 3, hex(SHRINES[kind].color));
    if (h.boss) dot(h.boss[3], h.boss[4], 7, '#ff2d55', true);
    for (const p of h.players) if (p.id !== h.me) dot(p.x, p.z, 4, p.downed ? '#ff5050' : hex(PLAYER_COLORS[p.id % PLAYER_COLORS.length]), true);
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
      else if (k === EV.CHEST && v === meId) {
        this.chestAt = performance.now();
        this.chestFloor = ev[i + 5];
        this.chestTier = ev[i + 6];
        if (ev[i + 4] > 0.5) { this.banner(t('JACKPOT!<small>Kartu Legendary + koin 3× harga chest</small>', 'JACKPOT!<small>Legendary card + coins worth 3× the chest price</small>'), 2.5); sfx('jackpot'); }
      } else if (k === EV.SLOT && v === meId) this.slotSpin([ev[i + 4], ev[i + 5], ev[i + 6]]);
      else if (k === EV.COMBO && v === meId) {
        const el = $('combo');
        el.classList.remove('tierup');
        void el.offsetWidth; // restart the pop animation
        el.classList.add('tierup');
        sfx('reveal2');
      } else if (k === EV.COMBO_END && v === meId && ev[i + 4] >= 10) this.banner(`COMBO ${ev[i + 4]}<small>${ev[i + 5] > 0 ? t(`+${ev[i + 5]} koin bonus`, `+${ev[i + 5]} bonus coins`) : t('combo putus', 'combo broken')}</small>`, 1.4);
      else if (k === EV.CURSE && v === meId) {
        const r = ev[i + 4];
        if (r === 0) { this.banner(t('KUTUKAN!<small>Bertahan 20 detik dari gelombang elite → koin 3×</small>', 'CURSE!<small>Survive 20 seconds of elite waves → 3× coins</small>'), 2.5); sfx('curse'); }
        else if (r === 1) { this.banner(t(`KUTUKAN DIPATAHKAN!<small>+${ev[i + 5]} koin</small>`, `CURSE BROKEN!<small>+${ev[i + 5]} coins</small>`), 2); sfx('jackpot'); }
        else this.banner(t('Kutukan gagal<small>Hadiah hangus</small>', 'Curse failed<small>Reward lost</small>'), 1.6);
      }
      else if (k === EV.BOSS_WARN) this.banner(t(`${BOSS_NAMES[v]} DATANG<small>${BOSS_TIPS[v]}</small>`, `${BOSS_NAMES[v]} INCOMING<small>${BOSS_TIPS[v]}</small>`), 3);
      else if (k === EV.BOSS_DEAD) this.banner(t('BOSS TUMBANG!<small>Hadiah epic untuk semua · menuju stage berikutnya</small>', 'BOSS DOWN!<small>Epic reward for everyone · on to the next stage</small>'), 3);
      else if (k === EV.MAP_EVENT && MAP_EVENTS[v]) this.banner(`${MAP_EVENTS[v][0].toUpperCase()}<small>${MAP_EVENTS[v][1]}</small>`, 3);
      else if (k === EV.PUNISH) this.banner(t('JANGAN CURANG<small>Penjaga Kepiting turun dari langit. Satu serangan = mati.</small>', 'DON\'T CHEAT<small>The Guardian Crab falls from the sky. One hit = death.</small>'), 4);
      else if (k === EV.SWARM_ROLL) this.swarmReel(ev[i + 4], ev[i + 5]);
      else if (k === EV.SWARM) this.banner(t(`GEROMBOLAN ${RANKS[ev[i + 4]]?.name ?? ''}!<small>${v} ${ENEMY_NAMES[ev[i + 5]] ?? 'monster'}</small>`, `HORDE ${RANKS[ev[i + 4]]?.name ?? ''}!<small>${v} ${ENEMY_NAMES[ev[i + 5]] ?? 'monster'}</small>`), 1.6);
      else if (k === EV.SWARM_CLEAR) this.banner(t(`GEROMBOLAN ${RANKS[ev[i + 4]]?.name ?? ''} DIBERSIHKAN<small>+${v} koin${ev[i + 4] >= 2 ? ` · chest ${CHEST_TIERS[Math.min(3, ev[i + 4] >> 1)].name} gratis` : ''}</small>`, `HORDE ${RANKS[ev[i + 4]]?.name ?? ''} CLEARED<small>+${v} coins${ev[i + 4] >= 2 ? ` · free ${CHEST_TIERS[Math.min(3, ev[i + 4] >> 1)].name} chest` : ''}</small>`), 2);
      else if (k === EV.MINIBOSS) this.banner(`MINI-BOSS: ${MINI_BOSSES[v]?.name ?? `Mini ${BOSS_NAMES[v] ?? ''}`}<small>${MINI_BOSSES[v]?.tip ?? BOSS_TIPS[v] ?? ''}</small>`, 3);
      else if (k === EV.BOSS_SPAWN && ev[i + 4]) {
        // Mods are bits; from stage 2 a boss carries two.
        const mods = Object.entries(BOSS_MODS).filter(([bit]) => ev[i + 4] & bit).map(([, m]) => m);
        if (mods.length) this.banner(`${BOSS_NAMES[v]} · ${mods.map((m) => m[0].toUpperCase()).join(' + ')}<small>${mods.map((m) => m[1]).join(' · ')}</small>`, 2.5);
      }
      else if (k === EV.ALTAR) this.banner(t(`BOSS DATANG!<small>Semua pemain diteleport ke arena dalam ${BOSS_TELEPORT_DELAY} detik</small>`, `BOSS INCOMING!<small>All players teleport to the arena in ${BOSS_TELEPORT_DELAY} seconds</small>`), 3);
      else if (k === EV.CHALLENGE) this.banner(v > 0 ? t(`TANTANGAN! ${v} elite datang`, `CHALLENGE! ${v} elites incoming`) : t('TANTANGAN SELESAI! Chest gratis muncul', 'CHALLENGE COMPLETE! A free chest appears'), 2);
      else if (k === EV.SHRINE && v === meId) {
        const id = ev[i + 4];
        this.banner(id === 255 ? t('Keserakahan: +koin, musuh +15% kuat', 'Greed: +coins, enemies +15% stronger') : id === 254 ? t('Mata air: HP pulih', 'Spring: HP restored') : `Shrine: ${TOMES[id]?.name.replace('Tome of ', '+') ?? ''}`, 1.8);
      } else if (k === EV.DOWNED && v === meId) this.banner(t('KAMU TUMBANG', 'YOU\'RE DOWN'), 2);
      else if (k === EV.REVIVE && v === meId) this.banner(t('BANGKIT LAGI!', 'REVIVED!'), 1.5);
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
