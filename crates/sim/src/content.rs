//! Enemy, weapon and tome tables. IDs must match web/src/content.js (names/descriptions).

pub struct EnemyDef {
    pub hp: f32,
    pub speed: f32,
    pub dmg: f32,
    pub radius: f32,
    pub xp: f32,
    pub score: f64,
}

pub const GRUNT: u8 = 0;
pub const RUNNER: u8 = 1;
pub const BRUTE: u8 = 2;
pub const SPITTER: u8 = 3;
pub const BOMBER: u8 = 4;
/// Jumps up ledges at you.
pub const LEAPER: u8 = 5;
/// Flies: ignores water, hovers.
pub const WISP: u8 = 6;
/// Takes much less damage from the front.
pub const SHIELD: u8 = 7;
pub const NORMAL_KINDS: u8 = 8;
/// Mini-boss: fires four map-wide lasers after a telegraph. Not a boss (does not end the arena).
pub const SENTINEL: u8 = 8;
pub const GOLEM: u8 = 10;
pub const QUEEN: u8 = 11;
pub const WARDEN: u8 = 12;
/// Roots erupt under players, summons grunts.
pub const TREANT: u8 = 13;
/// Golem family (v4): lobs mortars and erupts at half HP.
pub const MAGMA: u8 = 14;
/// Shatters crystal novas in every direction.
pub const CRYSTAL: u8 = 15;
/// Charges and leaves double shockwaves.
pub const COLOSSUS: u8 = 16;
/// Bone spears, raises skeletons, gets back up once.
pub const BONE: u8 = 17;
/// Claw lanes, bubble mortars, wave rings, spray fans. Also the anti-cheat Guardian (MOD_PUNISH).
pub const CRAB: u8 = 18;
/// Arena order: a golem between each of the originals, the crab last.
pub const BOSSES: [u8; 9] = [GOLEM, MAGMA, QUEEN, CRYSTAL, WARDEN, COLOSSUS, TREANT, BONE, CRAB];
/// Boss variations: one rolled per arena boss (Enemy::mods). REVIVED is internal (Bone Golem).
pub const MOD_FURY: u8 = 1;
pub const MOD_TWIN: u8 = 2;
pub const MOD_SHIELD: u8 = 4;
pub const MOD_STORM: u8 = 8;
pub const MOD_REVIVED: u8 = 128;
/// Anti-cheat Guardian crab: endless HP, every hit kills, giant.
pub const MOD_PUNISH: u8 = 64;
/// Guardian size against a normal crab (visual and contact reach).
pub const PUNISH_SCALE: f32 = 3.0;

pub fn enemy(kind: u8) -> &'static EnemyDef {
    const T: [EnemyDef; 18] = [
        EnemyDef {
            hp: 14.0,
            speed: 3.4,
            dmg: 6.0,
            radius: 0.6,
            xp: 1.0,
            score: 10.0,
        },
        EnemyDef {
            hp: 10.0,
            speed: 5.6,
            dmg: 5.0,
            radius: 0.45,
            xp: 1.0,
            score: 8.0,
        },
        EnemyDef {
            hp: 110.0,
            speed: 2.3,
            dmg: 18.0,
            radius: 1.1,
            xp: 6.0,
            score: 40.0,
        },
        EnemyDef {
            hp: 28.0,
            speed: 3.0,
            dmg: 7.0,
            radius: 0.6,
            xp: 2.0,
            score: 15.0,
        },
        EnemyDef {
            hp: 16.0,
            speed: 4.4,
            dmg: 22.0,
            radius: 0.55,
            xp: 2.0,
            score: 12.0,
        },
        EnemyDef {
            hp: 22.0,
            speed: 4.2,
            dmg: 9.0,
            radius: 0.55,
            xp: 2.0,
            score: 14.0,
        },
        EnemyDef {
            hp: 12.0,
            speed: 4.8,
            dmg: 6.0,
            radius: 0.5,
            xp: 1.5,
            score: 12.0,
        },
        EnemyDef {
            hp: 60.0,
            speed: 2.6,
            dmg: 12.0,
            radius: 0.8,
            xp: 4.0,
            score: 25.0,
        },
        EnemyDef {
            hp: 900.0,
            speed: 2.6,
            dmg: 24.0,
            radius: 2.2,
            xp: 0.0,
            score: 0.0,
        },
        EnemyDef {
            hp: 750.0,
            speed: 3.4,
            dmg: 20.0,
            radius: 1.8,
            xp: 0.0,
            score: 0.0,
        },
        EnemyDef {
            hp: 800.0,
            speed: 3.0,
            dmg: 35.0,
            radius: 1.8,
            xp: 0.0,
            score: 0.0,
        },
        EnemyDef {
            hp: 850.0,
            speed: 2.4,
            dmg: 26.0,
            radius: 2.0,
            xp: 0.0,
            score: 0.0,
        },
        // MAGMA
        EnemyDef { hp: 820.0, speed: 2.6, dmg: 26.0, radius: 2.2, xp: 0.0, score: 0.0 },
        // CRYSTAL
        EnemyDef { hp: 760.0, speed: 2.8, dmg: 22.0, radius: 2.0, xp: 0.0, score: 0.0 },
        // COLOSSUS
        EnemyDef { hp: 1000.0, speed: 2.4, dmg: 34.0, radius: 2.6, xp: 0.0, score: 0.0 },
        // BONE
        EnemyDef { hp: 700.0, speed: 3.0, dmg: 24.0, radius: 2.0, xp: 0.0, score: 0.0 },
        // SENTINEL (mini-boss)
        EnemyDef {
            hp: 420.0,
            speed: 2.2,
            dmg: 28.0,
            radius: 1.3,
            xp: 60.0,
            score: 600.0,
        },
        // CRAB
        EnemyDef { hp: 900.0, speed: 3.2, dmg: 30.0, radius: 2.6, xp: 0.0, score: 0.0 },
    ];
    &T[match kind {
        SENTINEL => 16,
        CRAB => 17,
        k if k >= GOLEM => (k - GOLEM + NORMAL_KINDS) as usize,
        k => k as usize,
    }]
}

pub fn is_boss(kind: u8) -> bool {
    kind >= GOLEM
}

// ---- weapons ----
pub const W_BOLT: u8 = 0;
pub const W_ORBIT: u8 = 1;
pub const W_AURA: u8 = 2;
pub const W_AXE: u8 = 3;
pub const W_CHAIN: u8 = 4;
pub const W_NOVA: u8 = 5;
/// Saw ring that only spins while sliding.
pub const W_SAW: u8 = 6;
/// Lightning strikes on nearby enemies; bigger slams.
pub const W_STOMP: u8 = 7;
/// Burning trail behind you while moving.
pub const W_EMBER: u8 = 8;
/// Short-range cone of crystal shards.
pub const W_SHARDS: u8 = 9;
/// Homing darts.
pub const W_DARTS: u8 = 10;
/// Telegraphed meteors on random nearby enemies.
pub const W_METEOR: u8 = 11;
/// Poison clouds that damage and slow.
pub const W_SPORE: u8 = 12;
/// Banana boomerang: flies out and back, and drops a slippery peel where it was aimed.
pub const W_BANANA: u8 = 13;
pub const WEAPON_COUNT: u8 = 14;

/// (base damage, base cooldown seconds)
pub const WEAPON_BASE: [(f32, f32); 14] = [
    (15.0, 0.75),
    (10.0, 0.3),
    (6.0, 0.5),
    (22.0, 1.8),
    (18.0, 1.3),
    (20.0, 3.2),
    (9.0, 0.15),
    (24.0, 2.2),
    (7.0, 0.25),
    (8.0, 1.1),
    (11.0, 1.0),
    (40.0, 3.0),
    (6.0, 2.4),
    (16.0, 1.6),
];

// ---- tomes ----
pub const T_DAMAGE: u8 = 0;
pub const T_COOLDOWN: u8 = 1;
pub const T_AREA: u8 = 2;
pub const T_PROJECTILE: u8 = 3;
pub const T_SPEED: u8 = 4;
pub const T_XP: u8 = 5;
pub const T_VITALITY: u8 = 6;
pub const T_REGEN: u8 = 7;
pub const T_MAGNET: u8 = 8;
pub const T_CRIT: u8 = 9;
pub const T_LUCK: u8 = 10;
pub const T_ARMOR: u8 = 11;
pub const T_JUMP: u8 = 12;
pub const T_SLIDE: u8 = 13;
pub const T_GOLD: u8 = 14;
/// Contact damage is reflected to the attacker.
pub const T_THORNS: u8 = 15;
/// Chance to heal on kill.
pub const T_VAMP: u8 = 16;
/// Faster dodge-energy regen.
pub const T_DODGE: u8 = 17;
/// Bonus damage to elites and bosses.
pub const T_SLAYER: u8 = 18;
/// Bigger critical hits.
pub const T_CRITDMG: u8 = 19;
/// Chance per hit to chill (slow) the enemy.
pub const T_FROST: u8 = 20;
/// Chance that a weapon fires again almost at once.
pub const T_ECHO: u8 = 21;
/// Non-boss enemies left under this share of HP die outright.
pub const T_EXECUTE: u8 = 22;
pub const TOME_COUNT: u8 = 23;

// ---- blessings: one-off cards that use no slot ----
pub const B_GOLD: u8 = 0;
pub const B_MAXHP: u8 = 1;
pub const B_MAGNET: u8 = 2;
pub const B_RESTORE: u8 = 3;
pub const BLESSING_COUNT: u8 = 4;

// ---- projectile / hazard / pickup kinds ----
pub const P_BOLT: u8 = 0;
pub const P_AXE: u8 = 1;
pub const P_SHARD: u8 = 2;
pub const P_DART: u8 = 3;
pub const P_BANANA: u8 = 4;
pub const H_SPIT: u8 = 0;
pub const H_RING: u8 = 1;
/// Treant root: telegraphed, then erupts.
pub const H_ROOT: u8 = 2;
/// Player-owned fire patch (Ember Trail): hurts enemies.
pub const H_FIRE: u8 = 3;
/// Player-owned meteor: pos.y is the falling rock's height, impact when life runs out.
pub const H_METEOR: u8 = 4;
/// Player-owned poison cloud: damages and slows enemies.
pub const H_POISON: u8 = 5;
/// Enemy mortar: falls on a marked spot (vel = impact point), hurts players.
pub const H_MORTAR: u8 = 6;
/// Sentinel laser: two full lines through `pos` (a cross), angle in `vel.x`. Warns while
/// `life > LASER_FIRE`, then hits every player on a line once, at light speed (no travel).
/// Sent to clients with pos.y = angle and r = seconds of warning left (0 = firing).
pub const H_LASER: u8 = 7;
/// Boss attack telegraph (no damage): bright red marker where the attack will land, lives for the wind-up.
/// vel.x = angle, vel.y = line count (0 = ring of radius r, 1 = charge lane, 2..7 = fan, 8+ = star), r = reach.
/// Sent with pos.y = angle + 10 × lines, or −(seconds left) for a ring.
pub const H_MARK: u8 = 8;
/// Banana peel on the ground: enemies on it slip (slowed) and take damage every half second.
pub const H_PEEL: u8 = 9;
/// Map event hazards (DESIGN-v7). Vine: marked for VINE_TELL, then binds for VINE_BIND
/// (snapshot r < 0 while only marked). Sand: quicksand pool. Tornado: roams after players.
pub const H_VINE: u8 = 10;
pub const H_SAND: u8 = 11;
pub const H_TORNADO: u8 = 12;

// ---- map events ----
pub const EVT_NONE: u8 = 0;
pub const EVT_VINES: u8 = 1;
pub const EVT_QUICKSAND: u8 = 2;
pub const EVT_TORNADO: u8 = 3;
pub const EVT_SANDSTORM: u8 = 4;
pub const EVT_BLIZZARD: u8 = 5;
pub const EVT_GOLD: u8 = 6;
pub const K_XP: u8 = 0;
pub const K_COIN: u8 = 1;
pub const K_HEAL: u8 = 2;
pub const K_MAGNET: u8 = 3;

/// Elite affixes (bit flags).
pub const A_FAST: u8 = 1;
pub const A_ARMORED: u8 = 2;
pub const A_VOLATILE: u8 = 4;
pub const A_REGEN: u8 = 8;
pub const A_SUMMONER: u8 = 16;
pub const AFFIX_COUNT: u32 = 5;

pub fn is_flyer(kind: u8) -> bool {
    kind == WISP || kind == QUEEN
}
