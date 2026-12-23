// Display names only. IDs and numbers live in crates/sim/src/content.rs — keep the order in sync.
import { t } from './i18n.js';

export const WEAPONS = [
  { name: 'Bolt Wand', icon: '✦', desc: t('Tembak bolt ke musuh terdekat. Level naik: lebih banyak bolt & tembus.', 'Fires bolts at the nearest enemy. Level up: more bolts & pierce.') },
  { name: 'Orbit Blades', icon: '◎', desc: t('Pisau berputar di sekitarmu.', 'Blades spin around you.') },
  { name: 'Shock Aura', icon: '◌', desc: t('Kejutan terus-menerus di sekeliling tubuh.', 'Constant shocks all around you.') },
  { name: 'Boomerang Axe', icon: '⟲', desc: t('Kapak terbang lalu kembali, menembus semua musuh.', 'An axe flies out and returns, piercing every enemy.') },
  { name: 'Chain Spark', icon: 'ϟ', desc: t('Petir melompat dari musuh ke musuh.', 'Lightning jumps from enemy to enemy.') },
  { name: 'Frost Nova', icon: '❄', desc: t('Ledakan es besar yang memperlambat musuh.', 'A big ice blast that slows enemies.') },
  { name: 'Slide Saw', icon: '⚙', desc: t('Gergaji berputar saat kamu slide. Makin cepat, makin sakit.', 'A saw spins while you slide. The faster, the harder it hits.') },
  { name: 'Thunder Stomp', icon: '⚡', desc: t('Petir dari langit menyambar musuh. Slam memanggil petir ekstra.', 'Lightning strikes enemies from the sky. Slams call extra bolts.') },
  { name: 'Ember Trail', icon: '♨', desc: t('Jejak api di belakangmu selama bergerak.', 'Leaves a fire trail behind you as you move.') },
  { name: 'Crystal Shards', icon: '⟡', desc: t('Semburan pecahan kristal jarak dekat berbentuk kipas.', 'A short-range fan of crystal shards.') },
  { name: 'Seeker Darts', icon: '➹', desc: t('Panah melengkung yang mengejar musuh sendiri.', 'Curving darts that home in on enemies.') },
  { name: 'Meteor Call', icon: '☄', desc: t('Meteor jatuh ke musuh acak di sekitar. Area ditandai dulu.', 'Meteors fall on random nearby enemies. The area is marked first.') },
  { name: 'Spore Cloud', icon: '✺', desc: t('Awan racun: damage berkala dan memperlambat musuh.', 'Poison cloud: damage over time and slows enemies.') },
  { name: t('Pisang', 'Banana'), icon: '☾', desc: t('Bumerang pisang yang kembali ke tanganmu, meninggalkan kulit pisang licin: musuh terpeleset (lambat) dan kena damage.', 'A banana boomerang that comes back, leaving a slippery peel: enemies slip (slowed) and take damage.') },
];

export const TOMES = [
  { name: 'Tome of Might', icon: '⚔', desc: '+Damage' },
  { name: 'Tome of Haste', icon: '⏱', desc: t('-Cooldown senjata', '-Weapon cooldown') },
  { name: 'Tome of Reach', icon: '⬤', desc: t('+Area efek', '+Effect area') },
  { name: 'Tome of Plenty', icon: '⁂', desc: t('+1 proyektil', '+1 projectile') },
  { name: 'Tome of Wind', icon: '➶', desc: t('+Kecepatan lari', '+Move speed') },
  { name: 'Tome of Wisdom', icon: '✧', desc: t('+XP didapat', '+XP gained') },
  { name: 'Tome of Vigor', icon: '❤', desc: '+Max HP' },
  { name: 'Tome of Mending', icon: '✚', desc: '+Regen HP' },
  { name: 'Tome of Pull', icon: '⊛', desc: '+Radius magnet' },
  { name: 'Tome of Fury', icon: '✹', desc: '+Crit chance' },
  { name: 'Tome of Fortune', icon: '☘', desc: t('+Luck (rarity lebih tinggi)', '+Luck (higher rarity)') },
  { name: 'Tome of Iron', icon: '⛨', desc: t('-Damage diterima', '-Damage taken') },
  { name: 'Tome of Spring', icon: '⤒', desc: t('+Tinggi lompatan', '+Jump height') },
  { name: 'Tome of Glide', icon: '⇶', desc: t('+Dorongan slide', '+Slide boost') },
  { name: 'Tome of Greed', icon: '¤', desc: t('+Koin didapat', '+Coins gained') },
  { name: 'Tome of Thorns', icon: '✶', desc: t('Musuh yang menyentuhmu kena balik damage', 'Enemies that touch you take damage back') },
  { name: 'Tome of Leech', icon: '♁', desc: t('Peluang pulih HP tiap membunuh', 'Chance to heal HP on each kill') },
  { name: 'Tome of Reflex', icon: '↯', desc: t('+Isi ulang energi dodge', '+Dodge energy recharge') },
  { name: 'Tome of Slayer', icon: '♛', desc: t('+Damage ke elite dan boss', '+Damage to elites and bosses') },
  { name: 'Tome of Ruin', icon: '✕', desc: t('+Damage critical', '+Critical damage') },
  { name: 'Tome of Frost', icon: '❅', desc: t('Peluang tiap hit memperlambat musuh', 'Chance per hit to slow the enemy') },
  { name: 'Tome of Echo', icon: '⟳', desc: t('Peluang senjata langsung menembak lagi', 'Chance a weapon fires again at once') },
  { name: 'Tome of Execution', icon: '☠', desc: t('Musuh biasa dengan HP rendah langsung mati', 'Regular enemies on low HP die outright') },
];

// One-off cards (content.rs B_*): no slot, applied immediately.
export const BLESSINGS = [
  { name: t('Kantong Emas', 'Gold Pouch'), icon: '¤', desc: t('Koin instan (naik tiap stage)', 'Instant coins (more each stage)') },
  { name: t('Darah Baja', 'Steel Blood'), icon: '+', desc: t('+10 HP maks permanen', '+10 max HP, permanent') },
  { name: t('Tarikan Bintang', 'Star Pull'), icon: '◉', desc: t('Semua orb dan koin di map terbang ke kamu', 'All orbs and coins on the map fly to you') },
  { name: t('Pemulihan', 'Recovery'), icon: '✚', desc: t('HP penuh sekarang', 'Full HP now') },
];

export const RARITY = [
  { name: 'Common', color: '#cfd6e0' },
  { name: 'Rare', color: '#4da3ff' },
  { name: 'Epic', color: '#c45cff' },
  { name: 'Legendary', color: '#ffb02e' },
];

export const ENEMY_MODELS = {
  0: 'grunt', 1: 'runner', 2: 'brute', 3: 'spitter', 4: 'bomber', 5: 'leaper', 6: 'wisp', 7: 'shield',
  8: 'warden', // Prism Sentinel mini-boss: a small, tinted Warden
  10: 'golem', 11: 'queen', 12: 'warden', 13: 'treant',
  14: 'golem', 15: 'golem', 16: 'golem', 17: 'golem', // golem family: tinted (render.js GOLEM_TINT)
};
/** Golem family tint (linear RGB multipliers) and scale. */
export const GOLEM_TINT = { 14: [[2.4, 0.9, 0.45], 1], 15: [[0.8, 1.6, 2.6], 0.95], 16: [[0.85, 0.95, 1.25], 1.2], 17: [[1.9, 1.8, 1.45], 0.95] };
/** Boss variations (sim MOD_*): rolled per arena boss. */
export const BOSS_MODS = { 1: [t('Murka', 'Fury'), t('serangan lebih cepat', 'faster attacks')], 2: [t('Kembar', 'Twin'), t('dua boss, 60% HP masing-masing', 'two bosses, 60% HP each')], 4: [t('Berlapis', 'Shielded'), t('perisai 30% HP dulu', '30% HP shield first')], 8: [t('Badai', 'Storm'), t('mortir jatuh ke semua pemain', 'mortars rain on every player')] };
/** Weapon evolution names, one path per weapon (index = weapon id), evo 1..3 → I/II/III. */
export const EVOLUTIONS = [
  ['Railgun', t('1 tembakan tembus semua musuh, damage besar', '1 shot pierces every enemy, huge damage')],
  [t('Cincin Badai', 'Storm Ring'), t('+2 pedang orbit, radius lebih lebar', '+2 orbit blades, wider radius')],
  [t('Medan Petir', 'Thunder Field'), t('aura lebih luas dan lebih sakit', 'wider, stronger aura')],
  [t('Kapak Kembar', 'Twin Axes'), t('+1 kapak, damage lebih berat', '+1 axe, heavier damage')],
  [t('Petir Berantai', 'Chain Lightning'), t('+3 lompatan, jangkauan lebih jauh', '+3 jumps, longer reach')],
  [t('Nol Mutlak', 'Absolute Zero'), t('nova lebih besar, beku lebih lama', 'bigger nova, longer freeze')],
  [t('Gergaji Abadi', 'Eternal Saw'), t('berputar juga saat berdiri', 'spins even while standing')],
  [t('Langit Runtuh', 'Falling Sky'), t('+2 sambaran petir', '+2 lightning strikes')],
  [t('Jejak Neraka', 'Hellfire Trail'), t('api lebih lebar dan lebih lama', 'wider, longer-lasting fire')],
  [t('Hujan Kristal', 'Crystal Rain'), t('+2 serpihan, tembus musuh', '+2 shards, pierce enemies')],
  [t('Kawanan Dart', 'Dart Swarm'), t('+2 dart pencari', '+2 seeker darts')],
  [t('Meteor Tunggal', 'Lone Meteor'), t('1 meteor raksasa, lebih jarang: area ×1,8 / ×2,2 / ×2,6, damage ×3 / ×4 / ×5,5', '1 giant meteor, slower: area ×1.8 / ×2.2 / ×2.6, damage ×3 / ×4 / ×5.5')],
  [t('Wabah', 'Plague'), t('awan spora lebih besar, +1 awan', 'bigger spore cloud, +1 cloud')],
  [t('Tandan Pisang', 'Banana Bunch'), t('+1 pisang, kulit lebih lebar', '+1 banana, wider peels')],
];
export const FLYERS = new Set([6, 11]);
export const BOSS_NAMES = { 10: 'Stone Golem', 11: 'Hive Queen', 12: 'The Warden', 13: 'Elder Treant', 14: 'Magma Golem', 15: 'Crystal Golem', 16: 'Iron Colossus', 17: 'Bone Golem', 18: 'Tide Crab' };
export const BOSS_TIPS = {
  10: t('Lompat untuk menghindari gelombang kejut!', 'Jump to dodge the shockwave!'),
  11: t('Ia memanggil pasukan — tetap bergerak!', 'It summons minions — keep moving!'),
  12: t('Ia akan menyeruduk — slide ke samping!', 'It will charge — slide to the side!'),
  13: t('Akar muncul di bawah kakimu — jangan diam!', 'Roots burst under your feet — don\'t stand still!'),
  14: t('Mortir jatuh di tempatmu berdiri — terus bergerak!', 'Mortars land where you stand — keep moving!'),
  15: t('Lingkaran kristal menyebar — cari celahnya!', 'Crystal rings spread out — find the gap!'),
  16: t('Menyeruduk lalu gelombang ganda — slide lalu lompat!', 'Charge, then a double wave — slide, then jump!'),
  17: t('Tombak tulang dan pasukan — ia bangkit sekali lagi!', 'Bone spears and minions — it rises once more!'),
  18: t('Capit menyapu, gelembung jatuh, ombak melingkar — baca marker merah!', 'Claw sweeps, falling bubbles, ring waves — read the red markers!'),
};
export const DEBRIS_COLOR = { 0: 0x6fbf4a, 1: 0xff8a26, 2: 0xc0392b, 3: 0x26b3a6, 4: 0x2a2a30, 5: 0x8e5cd9, 6: 0xffb347, 7: 0x5b6b8a, 10: 0x7d7a74, 11: 0x8e44ad, 12: 0x2c3e70, 13: 0x6b4a2a, 14: 0xff5a1a, 15: 0x6ad8ff, 16: 0x8a94a8, 17: 0xe8e0c8, 18: 0xe8743b };

// Elite affix bits (content.rs A_*) → tint and label.
export const AFFIXES = [
  { bit: 1, name: t('Cepat', 'Swift'), color: [0.6, 1.6, 1.8] },
  { bit: 2, name: t('Berlapis', 'Armored'), color: [1.2, 1.25, 1.4] },
  { bit: 4, name: t('Meledak', 'Explosive'), color: [2.0, 0.9, 0.3] },
  { bit: 8, name: t('Regenerasi', 'Regenerating'), color: [0.6, 1.9, 0.7] },
  { bit: 16, name: t('Pemanggil', 'Summoner'), color: [1.5, 0.6, 1.9] },
];

export const SHRINES = [
  { name: 'Shrine Charge', color: 0x6fd6ff, tip: t('Berdiri di dalam lingkaran untuk buff gratis', 'Stand inside the circle for a free buff') },
  { name: t('Shrine Tantangan', 'Challenge Shrine'), color: 0xff4a5a, tip: t('[E] Panggil gelombang elite → chest gratis', '[E] Summon an elite wave → free chest') },
  { name: t('Shrine Keserakahan', 'Greed Shrine'), color: 0xffd23f, tip: t('[E] Koin untuk semua, tapi musuh lebih kuat', '[E] Coins for everyone, but enemies get stronger') },
  { name: t('Mata Air', 'Spring'), color: 0x6fff8a, tip: t('[E] Pulihkan HP semua yang di dekat', '[E] Heal everyone nearby') },
  { name: t('Mesin Slot', 'Slot Machine'), color: 0xff8a3d, tip: t('[E] Putar 3 gulungan', '[E] Spin 3 reels') },
];

// "One more go" loop (docs/DESIGN-v3-loop.md); must match crates/sim/src/config.rs.
export const RARITY_CHANCE = [0.03, 0.10, 0.30];
export const CHEST_LUCK = 0.6;
export const CHEST_PITY = 10;
export const CHEST_JACKPOT = 0.03;
export const SLOT_COST = 0.5;
export const SLOT_SPINS = 8;
export const SLOT_WEIGHTS = [30, 22, 22, 14, 9, 3];
export const SLOT_SYMBOLS = [
  { icon: '◉', name: t('Koin', 'Coins'), color: '#ffd23f', pay3: t('Koin 6×', 'Coins 6×'), pay2: t('Koin 2,5×', 'Coins 2.5×') },
  { icon: '♥', name: t('Hati', 'Heart'), color: '#ff5a7a', pay3: t('HP penuh', 'Full HP'), pay2: 'Heal 30%' },
  { icon: '◆', name: t('Kristal', 'Crystal'), color: '#7dfcff', pay3: 'XP 1 level', pay2: 'XP ¼ level' },
  { icon: '★', name: t('Bintang', 'Star'), color: '#c45cff', pay3: t('Kartu Rare+', 'Rare+ card'), pay2: t('Kartu', 'Card') },
  { icon: '☠', name: t('Tengkorak', 'Skull'), color: '#d0d6e0', pay3: t('Kutukan: elite 20 dtk, bertahan = koin 3×', 'Curse: elites for 20 s, survive = coins 3×'), pay2: '—' },
  { icon: '7', name: t('Tujuh', 'Seven'), color: '#ff8a3d', pay3: t('JACKPOT: Legendary + koin 10×', 'JACKPOT: Legendary + coins 10×'), pay2: t('Koin 3×', 'Coins 3×') },
];
// Chest tiers (sim CHEST_TIERS): visible colour on the map; price multiplier shown in the prompt.
export const CHEST_TIERS = [
  { name: t('Kayu', 'Wooden'), color: '#c08a4a', hex: 0xc08a4a },
  { name: t('Perak', 'Silver'), color: '#d8e2ee', hex: 0xd8e2ee },
  { name: t('Emas', 'Gold'), color: '#ffd23f', hex: 0xffd23f },
  { name: t('Pelangi', 'Rainbow'), color: '#ff5ad2', hex: 0xff5ad2 },
];
// Gacha ranks E..SSR: swarm tiers (sim SWARM_TIERS) and kill milestones share them.
export const RANKS = [
  { name: 'E', color: '#9aa3ad' }, { name: 'D', color: '#5ad26a' }, { name: 'C', color: '#4da3ff' }, { name: 'B', color: '#c45cff' },
  { name: 'A', color: '#ff4a5a' }, { name: 'S', color: '#ffd23f' }, { name: 'SS', color: '#ff5ad2', rainbow: true }, { name: 'SSR', color: '#ffffff', rainbow: true, shine: true },
];
/** Boss telegraph fan spread (sim BOSS_FAN_SPREAD). */
export const BOSS_FAN_SPREAD = 0.2;
/** H_MARK hazard (kind 8): y = angle + 10 × lines, or −seconds left for a ring (lines 0). */
export const markLines = (y) => (y < 0 ? 0 : Math.round(y / 10));
export const KILL_RANKS = [100, 200, 300, 500, 700, 1000, 2000, 5000];
export const ENEMY_NAMES = ['Grunt', 'Runner', 'Brute', 'Spitter', 'Bomber', 'Leaper', 'Wisp', 'Shield', 'Prism Sentinel'];
// Difficulty presets: names only; numbers live in crates/sim/src/config.rs DIFFICULTIES.
export const DIFFICULTIES = ['Easy', 'Normal', 'Hard', 'Hardcore'];
export const LASER_WIDTH = 0.9;
export const MINI_BOSSES = { 8: { name: 'Prism Sentinel', tip: t('4 laser lintas map: menjauh dari garis merah atau lompat', '4 map-wide lasers: move off the red lines or jump') } };
export const COMBO_TIERS = [[10, 1.25], [25, 1.5], [50, 2], [100, 3]];
/** Map events (sim EVT_*): name, tip. Index = event id. */
export const MAP_EVENTS = [
  null,
  [t('Akar Penjerat', 'Binding Vines'), t('Lingkaran hijau = akar akan muncul. Lari atau dodge keluar!', 'Green circle = vines erupt. Run or dodge out!')],
  [t('Lumpur Hisap', 'Quicksand'), t('Hindari kolam coklat; pancing musuh ke sana', 'Avoid the brown pools; lure enemies in')],
  [t('Tornado', 'Tornado'), t('Kena = terlempar (pakai glider!). Pancing ke gerombolan musuh', 'Touch = thrown up (glide!). Lure it into the horde')],
  [t('Badai Pasir', 'Sandstorm'), t('Pandangan pendek, angin mendorong. Bertahan = +25 koin', 'Short sight, wind pushes. Survive = +25 coins')],
  [t('Badai Salju', 'Blizzard'), t('Tanah licin, musuh melambat', 'Slippery ground, enemies slowed')],
  [t('Hujan Emas', 'Gold Rain'), t('Koin berjatuhan di sekitar, kumpulkan!', 'Coins rain around you, grab them!')],
];
/** Seconds of event after its warning (sim EVENT_LEN). */
export const EVENT_LEN = 22;
/** Combo needed for each rank E..SSR (RANKS). */
export const COMBO_RANKS = [3, 10, 25, 40, 60, 100, 150, 250];

export const PLAYER_COLORS = [0x3fd0ff, 0xff5a7a, 0x7dff6a, 0xffc93f, 0xc77dff, 0xff9a3d, 0x3dffd2, 0xf5f5f5];

// Event kinds (crates/sim/src/world.rs `ev`).
/** Boss call → teleport countdown; matches BOSS_TELEPORT_DELAY in crates/sim/src/config.rs. */
export const BOSS_TELEPORT_DELAY = 10;

export const EV = {
  HIT: 0, CRIT: 1, KILL: 2, CHAIN: 3, NOVA: 4, SLAM: 5, LEVEL: 6, BOSS_WARN: 7, BOSS_SPAWN: 8, BOSS_DEAD: 9,
  CHEST: 10, SHRINE: 11, HURT: 12, REVIVE: 13, EXPLODE: 14, GAME_OVER: 15, DOWNED: 16, SWARM: 17, PICKUP: 18,
  RING: 19, TELEPORT: 20, ALTAR: 21, STRIKE: 23, STAGE_CLEAR: 24, CHALLENGE: 25, METEOR: 26, DODGE: 27,
  SLOT: 28, COMBO: 29, COMBO_END: 30, CURSE: 31, LASER: 32, MINIBOSS: 33, SWARM_ROLL: 34, SWARM_CLEAR: 35, PUNISH: 36, MAP_EVENT: 37,
};
