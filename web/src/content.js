// Display names only. IDs and numbers live in crates/sim/src/content.rs — keep the order in sync.

export const WEAPONS = [
  { name: 'Bolt Wand', icon: '✦', desc: 'Tembak bolt ke musuh terdekat. Level naik: lebih banyak bolt & tembus.' },
  { name: 'Orbit Blades', icon: '◎', desc: 'Pisau berputar di sekitarmu.' },
  { name: 'Shock Aura', icon: '◌', desc: 'Kejutan terus-menerus di sekeliling tubuh.' },
  { name: 'Boomerang Axe', icon: '⟲', desc: 'Kapak terbang lalu kembali, menembus semua musuh.' },
  { name: 'Chain Spark', icon: 'ϟ', desc: 'Petir melompat dari musuh ke musuh.' },
  { name: 'Frost Nova', icon: '❄', desc: 'Ledakan es besar yang memperlambat musuh.' },
  { name: 'Slide Saw', icon: '⚙', desc: 'Gergaji berputar saat kamu slide. Makin cepat, makin sakit.' },
  { name: 'Thunder Stomp', icon: '⚡', desc: 'Petir dari langit menyambar musuh. Slam memanggil petir ekstra.' },
  { name: 'Ember Trail', icon: '♨', desc: 'Jejak api di belakangmu selama bergerak.' },
  { name: 'Crystal Shards', icon: '⟡', desc: 'Semburan pecahan kristal jarak dekat berbentuk kipas.' },
  { name: 'Seeker Darts', icon: '➹', desc: 'Panah melengkung yang mengejar musuh sendiri.' },
  { name: 'Meteor Call', icon: '☄', desc: 'Meteor jatuh ke musuh acak di sekitar. Area ditandai dulu.' },
  { name: 'Spore Cloud', icon: '✺', desc: 'Awan racun: damage berkala dan memperlambat musuh.' },
];

export const TOMES = [
  { name: 'Tome of Might', icon: '⚔', desc: '+Damage' },
  { name: 'Tome of Haste', icon: '⏱', desc: '-Cooldown senjata' },
  { name: 'Tome of Reach', icon: '⬤', desc: '+Area efek' },
  { name: 'Tome of Plenty', icon: '⁂', desc: '+1 proyektil' },
  { name: 'Tome of Wind', icon: '➶', desc: '+Kecepatan lari' },
  { name: 'Tome of Wisdom', icon: '✧', desc: '+XP didapat' },
  { name: 'Tome of Vigor', icon: '❤', desc: '+Max HP' },
  { name: 'Tome of Mending', icon: '✚', desc: '+Regen HP' },
  { name: 'Tome of Pull', icon: '⊛', desc: '+Radius magnet' },
  { name: 'Tome of Fury', icon: '✹', desc: '+Crit chance' },
  { name: 'Tome of Fortune', icon: '☘', desc: '+Luck (rarity lebih tinggi)' },
  { name: 'Tome of Iron', icon: '⛨', desc: '-Damage diterima' },
  { name: 'Tome of Spring', icon: '⤒', desc: '+Tinggi lompatan' },
  { name: 'Tome of Glide', icon: '⇶', desc: '+Dorongan slide' },
  { name: 'Tome of Greed', icon: '¤', desc: '+Koin didapat' },
  { name: 'Tome of Thorns', icon: '✶', desc: 'Musuh yang menyentuhmu kena balik damage' },
  { name: 'Tome of Leech', icon: '♁', desc: 'Peluang pulih HP tiap membunuh' },
  { name: 'Tome of Reflex', icon: '↯', desc: '+Isi ulang energi dodge' },
  { name: 'Tome of Slayer', icon: '♛', desc: '+Damage ke elite dan boss' },
  { name: 'Tome of Ruin', icon: '✕', desc: '+Damage critical' },
];

// One-off cards (content.rs B_*): no slot, applied immediately.
export const BLESSINGS = [
  { name: 'Kantong Emas', icon: '¤', desc: 'Koin instan (naik tiap stage)' },
  { name: 'Darah Baja', icon: '+', desc: '+10 HP maks permanen' },
  { name: 'Tarikan Bintang', icon: '◉', desc: 'Semua orb dan koin di map terbang ke kamu' },
  { name: 'Pemulihan', icon: '✚', desc: 'HP penuh sekarang' },
];

export const RARITY = [
  { name: 'Common', color: '#cfd6e0' },
  { name: 'Rare', color: '#4da3ff' },
  { name: 'Epic', color: '#c45cff' },
  { name: 'Legendary', color: '#ffb02e' },
];

export const ENEMY_MODELS = {
  0: 'grunt', 1: 'runner', 2: 'brute', 3: 'spitter', 4: 'bomber', 5: 'leaper', 6: 'wisp', 7: 'shield',
  10: 'golem', 11: 'queen', 12: 'warden', 13: 'treant',
};
export const FLYERS = new Set([6, 11]);
export const BOSS_NAMES = { 10: 'Stone Golem', 11: 'Hive Queen', 12: 'The Warden', 13: 'Elder Treant' };
export const BOSS_TIPS = {
  10: 'Lompat untuk menghindari gelombang kejut!',
  11: 'Ia memanggil pasukan — tetap bergerak!',
  12: 'Ia akan menyeruduk — slide ke samping!',
  13: 'Akar muncul di bawah kakimu — jangan diam!',
};
export const DEBRIS_COLOR = { 0: 0x6fbf4a, 1: 0xff8a26, 2: 0xc0392b, 3: 0x26b3a6, 4: 0x2a2a30, 5: 0x8e5cd9, 6: 0xffb347, 7: 0x5b6b8a, 10: 0x7d7a74, 11: 0x8e44ad, 12: 0x2c3e70, 13: 0x6b4a2a };

// Elite affix bits (content.rs A_*) → tint and label.
export const AFFIXES = [
  { bit: 1, name: 'Cepat', color: [0.6, 1.6, 1.8] },
  { bit: 2, name: 'Berlapis', color: [1.2, 1.25, 1.4] },
  { bit: 4, name: 'Meledak', color: [2.0, 0.9, 0.3] },
  { bit: 8, name: 'Regenerasi', color: [0.6, 1.9, 0.7] },
  { bit: 16, name: 'Pemanggil', color: [1.5, 0.6, 1.9] },
];

export const SHRINES = [
  { name: 'Shrine Charge', color: 0x6fd6ff, tip: 'Berdiri di dalam lingkaran untuk buff gratis' },
  { name: 'Shrine Tantangan', color: 0xff4a5a, tip: '[E] Panggil gelombang elite → chest gratis' },
  { name: 'Shrine Keserakahan', color: 0xffd23f, tip: '[E] Koin untuk semua, tapi musuh lebih kuat' },
  { name: 'Mata Air', color: 0x6fff8a, tip: '[E] Pulihkan HP semua yang di dekat' },
];

export const PLAYER_COLORS = [0x3fd0ff, 0xff5a7a, 0x7dff6a, 0xffc93f];

// Event kinds (crates/sim/src/world.rs `ev`).
export const EV = {
  HIT: 0, CRIT: 1, KILL: 2, CHAIN: 3, NOVA: 4, SLAM: 5, LEVEL: 6, BOSS_WARN: 7, BOSS_SPAWN: 8, BOSS_DEAD: 9,
  CHEST: 10, SHRINE: 11, HURT: 12, REVIVE: 13, EXPLODE: 14, GAME_OVER: 15, DOWNED: 16, SWARM: 17, PICKUP: 18,
  RING: 19, TELEPORT: 20, ALTAR: 21, OVERTIME: 22, STRIKE: 23, STAGE_CLEAR: 24, CHALLENGE: 25, METEOR: 26, DODGE: 27,
};
