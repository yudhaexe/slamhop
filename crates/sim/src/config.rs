//! Every balancing number lives here.

// ---- movement (metres, seconds) ----
pub const GRAVITY: f32 = 24.0;
pub const JUMP_SPEED: f32 = 8.8;
/// Glider: hold jump while falling faster than a normal hop lands (pads, cliffs) to sink at this speed.
pub const GLIDE_FALL: f32 = 3.0;
/// Glider steering, as a share of run speed (normal air control is AIR_CONTROL).
pub const GLIDE_CONTROL: f32 = 1.1;
pub const RUN_SPEED: f32 = 7.5;
/// Dodge roll: energy pool (only dodging uses it), cost, regen per second, roll time/speed, server i-frames.
pub const ENERGY_MAX: f32 = 100.0;
pub const DODGE_COST: f32 = 35.0;
pub const ENERGY_REGEN: f32 = 20.0;
pub const DODGE_TIME: f32 = 0.28;
pub const DODGE_SPEED: f32 = 16.0;
pub const DODGE_IFRAMES: f32 = 0.4;
/// Level-up or chest opening: a short immunity when the offer appears. The game never stops, and the
/// immunity is not tied to keeping the cards open (that was abusable: a cheap chest as a panic button).
pub const ROLL_PROTECT: f32 = 3.0;
/// At most one such immunity per this many seconds, so chained level-ups / chests cannot stack it.
pub const PROTECT_COOLDOWN: f32 = 12.0;
/// Walking (sprint toggled off) moves at this fraction of RUN_SPEED; still above SLIDE_MIN_SPEED.
pub const WALK_SPEED: f32 = 0.6;
pub const GROUND_ACCEL: f32 = 70.0;
pub const FRICTION: f32 = 9.0;
pub const STOP_SPEED: f32 = 3.0;
pub const AIR_ACCEL: f32 = 24.0;
/// Air steering targets this fraction of run speed along the wish direction. Momentum above it is kept
/// (bunny hop), turning only redirects it.
pub const AIR_CONTROL: f32 = 0.85;
pub const SLIDE_MIN_SPEED: f32 = 4.0;
pub const SLIDE_END_SPEED: f32 = 2.5;
pub const SLIDE_BOOST: f32 = 4.5;
pub const SLIDE_COOLDOWN: f32 = 1.6;
pub const SLIDE_FRICTION: f32 = 0.45;
pub const SLIDE_GRAVITY: f32 = 1.0;
pub const SLIDE_STEER: f32 = 8.0;
pub const BHOP_WINDOW: f32 = 0.1;
pub const JUMP_BUFFER: f32 = 0.12;
pub const MAX_SPEED: f32 = 32.0;
pub const PLAYER_RADIUS: f32 = 0.5;
pub const SLAM_MIN_IMPACT: f32 = 11.0;

// ---- session ----
pub const MAX_PLAYERS: usize = 8;
/// 30 Hz: ~17 ms less delay on hits and pickups than 20 Hz, for 1.5x snapshot bandwidth.
pub const SERVER_TICK: f32 = 1.0 / 30.0;
pub const BASE_HP: f32 = 100.0;
pub const REVIVE_TIME: f32 = 3.0;
pub const REVIVE_RANGE: f32 = 2.5;
/// Invulnerability after taking a hit, so a swarm cannot delete you in one frame.
pub const HURT_IFRAMES: f32 = 0.4;
pub const BOSS_WARN_TIME: f32 = 3.0;
pub const SCORE_PER_SECOND: f64 = 2.0;
pub const SCORE_PER_BOSS_TIER: f64 = 1000.0;

// ---- loadout ----
pub const MAX_WEAPON_LEVEL: u8 = 7;
/// Weapon evolutions after max level (each a stronger, different shape of the same weapon).
pub const MAX_EVO: u8 = 3;
/// Boss / mini-boss ranged attacks stand still and show their red marker this long before firing.
pub const BOSS_TELL: f32 = 0.7;
/// How far a golem shockwave travels (starts at 1 m, grows 12 m/s for 1.4 s): the ring marker radius.
pub const RING_REACH: f32 = 1.0 + 12.0 * 1.4;
/// Crab wave ring reach (1 m + 12 m/s × 1.8 s).
pub const CRAB_WAVE_REACH: f32 = 1.0 + 12.0 * 1.8;
/// Guardian crab: starts this high, falls this fast, its landing rings reach this far.
pub const PUNISH_DROP: f32 = 60.0;
pub const PUNISH_FALL: f32 = 30.0;
pub const PUNISH_LAND_REACH: f32 = 1.0 + 12.0 * 2.6;
/// Fan spread between boss spit/spear lines (radians); clients draw the marker with the same value.
pub const BOSS_FAN_SPREAD: f32 = 0.2;
pub const MAX_TOME_LEVEL: u8 = 10;
/// common, rare, epic, legendary
pub const RARITY_MULT: [f32; 4] = [1.0, 1.4, 1.8, 2.5];
/// Cumulative chance thresholds (before luck) for legendary, epic, rare.
pub const RARITY_CHANCE: [f32; 3] = [0.03, 0.10, 0.30];

// ---- economy ----
pub const PICKUP_RADIUS: f32 = 1.5;
pub const MAGNET_RADIUS: f32 = 6.0;
pub const MAX_PICKUPS: usize = 350;
pub const SHRINE_RADIUS: f32 = 3.0;
pub const SHRINE_CHARGE: f32 = 3.5;
pub const SHRINE_COOLDOWN: f32 = 60.0;

// ---- director ----
pub const SWARM_EVERY: f32 = 60.0;


// ---- Water and jump pads
/// Feet this far under the surface = swimming (float with head above water).
pub const SWIM_FLOAT: f32 = 0.9;
/// Speed multiplier wading through shallow water / swimming.
pub const WADE_SPEED: f32 = 0.8;
pub const SWIM_SPEED: f32 = 0.65;
/// Enemies in water (non-flyers) move at this fraction.
pub const ENEMY_WATER_SPEED: f32 = 0.6;
pub const PAD_SPEED: f32 = 19.0;
pub const PAD_PUSH: f32 = 4.0;

// ---- Per-player progression
/// XP to go from `level` to `level + 1` (each player levels on their own).
pub fn xp_needed(level: u32) -> f32 {
    let l = (level.max(1) - 1) as f32;
    5.0 + 6.0 * l + l.powf(1.6)
}
/// (player level, unlocked slots). Slots open as you level.
pub const WEAPON_SLOTS: [(u32, usize); 3] = [(1, 2), (5, 3), (15, 4)];
pub const TOME_SLOTS: [(u32, usize); 3] = [(1, 2), (10, 3), (20, 4)];
pub fn slots(table: &[(u32, usize)], level: u32) -> usize {
    table.iter().filter(|(l, _)| level >= *l).map(|(_, n)| *n).max().unwrap_or(1)
}
/// Highest level a skill may reach at this player level.
pub fn weapon_cap(level: u32) -> u8 {
    (1 + level / 3).min(MAX_WEAPON_LEVEL as u32) as u8
}
pub fn tome_cap(level: u32) -> u8 {
    (1 + level / 2).min(MAX_TOME_LEVEL as u32) as u8
}
pub const CARD_CHOICES: usize = 3;
/// Meteor: seconds from telegraph to impact, fall speed (m/s) of the visible rock.
pub const METEOR_DELAY: f32 = 0.9;
pub const METEOR_FALL: f32 = 22.0;
/// HP healed by a Vampire tome proc on kill.
pub const VAMP_HEAL: f32 = 2.0;
/// Chance that one card of an offer is a blessing instead.
pub const BLESSING_CHANCE: f32 = 0.25;
/// Rerolling a card choice: first one each stage is free, then this much more each time.
pub const REROLL_COST_STEP: u32 = 10;

// ---- Economy
/// Inflation: chest, slot machine and reroll prices rise this much per minute of run time.
pub const INFLATION_PER_MIN: f32 = 0.08;
pub fn chest_cost(opened: u32, stage: u32) -> u32 {
    (15.0 * 1.25f32.powi(opened as i32) * (1.0 + 0.5 * stage as f32)).round() as u32
}
/// Chests on the field at once: base + per extra player. Respawn somewhere else after a delay.
/// 8 on a ~110 m map keeps one within ~30 m of a walking player.
pub const CHESTS_BASE: usize = 14;
pub const CHESTS_PER_PLAYER: usize = 3;
/// Free "relic" chests on high ground far from the plaza (+1 per two players).
pub const RELIC_CACHES: usize = 3;
pub const CHEST_RESPAWN: (f32, f32) = (6.0, 12.0);
/// Chest tiers, visible on the map: Kayu, Perak, Emas, Pelangi.
/// (spawn weight, price multiplier, rarity floor for ONE card, extra luck).
pub const CHEST_TIERS: [(u32, f32, u8, f32); 4] = [(60, 1.0, 0, 0.6), (25, 1.5, 1, 0.8), (12, 2.5, 2, 1.0), (3, 4.0, 3, 1.5)];
/// Cards in a chest offer: weights for 1, 2 and 3 cards. The tier floor applies to the first only.
pub const CHEST_CARDS: [u32; 3] = [35, 45, 20];
pub const INTERACT_RANGE: f32 = 4.0;

// ---- Stages and the boss altar
/// Boss timing is by the stage clock, not by level: levels are per player, and a level gate let one
/// player farm while another dragged the average (and a safe altar zone could be camped).
/// Default seconds into each stage before the boss call starts; the room picks its own (menu
/// "Boss tiap", sent with Start) within BOSS_AFTER_RANGE.
pub const BOSS_AFTER: f32 = 300.0;
pub const BOSS_AFTER_RANGE: (f32, f32) = (60.0, 1800.0);
/// Countdown from the boss call to the teleport, so nobody is yanked mid-fight or mid-chest.
pub const BOSS_TELEPORT_DELAY: f32 = 10.0;
/// After the boss dies: time to grab the loot before the next stage.
pub const STAGE_EXIT_DELAY: f32 = 8.0;
/// After a boss: one free chest per player; the exit countdown waits for them, at most this long.
pub const BOSS_CHEST_WAIT: f32 = 30.0;

/// Difficulty preset (menu "Kesulitan", sent with Start). docs/DESIGN-v4-challenge.md §1.
#[derive(Clone, Copy, Debug)]
pub struct Difficulty {
    pub hp: f32,
    pub dmg: f32,
    pub spawn: f32,
    /// Enemy power gained per minute of *run* time (the clock never resets between stages).
    pub per_min: f32,
    /// Enemies are at least this share of the level/stage cap, so fast levelling is chased.
    pub floor: f32,
    /// Run seconds before spitters (ranged enemies) join the roster.
    pub ranged_at: f32,
    /// Extra elite chance (0.5 = +50%).
    pub elite: f32,
    /// Share of spitter shots that are lobbed mortars with a ground marker.
    pub mortar: f32,
    pub revive: bool,
    pub score: f32,
}
// v5: every preset 25% easier than v4 (hp, dmg, spawn, per_min, floor × 0.75); bosses unchanged (see DIFF_V5).
pub const DIFF_V5: f32 = 0.75;
/// Every boss kind starts from this HP; strength comes from the tier, levels and stage, not which boss rolled.
pub const BOSS_BASE_HP: f32 = 850.0;
/// Spitters (ranged): shot ranges, the aim tell before each shot (marked on the ground and on screen),
/// cooldown, how many may aim at once, the gap between any two shots, and how many may be alive.
pub const SPIT_RANGE: f32 = 13.0;
pub const SPIT_MORTAR_RANGE: f32 = 16.0;
pub const SPIT_TELL: f32 = 0.7;
pub const SPIT_COOLDOWN: f32 = 3.6;
pub const SPIT_MAX_AIMING: usize = 2;
pub const SPIT_STAGGER: f32 = 0.4;
pub const SPITTER_CAP: usize = 3;
pub const SPITTER_CAP_PER_PLAYER: usize = 1;
/// Map events (DESIGN-v7): first one this long into a field, then every EVENT_GAP seconds;
/// a warning of EVENT_WARN, then EVENT_LEN of event.
pub const EVENT_FIRST: f32 = 45.0;
pub const EVENT_GAP: (f32, f32) = (70.0, 100.0);
pub const EVENT_WARN: f32 = 3.0;
pub const EVENT_LEN: f32 = 22.0;
pub const VINE_EVERY: f32 = 2.5;
pub const VINE_TELL: f32 = 1.0;
pub const VINE_BIND: f32 = 1.5;
pub const VINE_RADIUS: f32 = 2.2;
pub const VINE_DMG: f32 = 8.0;
pub const SAND_POOLS: usize = 6;
pub const SAND_POOLS_PER_PLAYER: usize = 2;
pub const SAND_RADIUS: f32 = 3.5;
/// Run speed and jump inside quicksand, and the pull toward its centre (m/s²).
pub const SAND_SPEED: f32 = 0.35;
pub const SAND_JUMP: f32 = 0.5;
pub const SAND_PULL: f32 = 6.0;
pub const TORNADO_RADIUS: f32 = 2.6;
pub const TORNADO_SPEED: f32 = 3.5;
pub const TORNADO_DMG: f32 = 6.0;
/// Damage to enemies caught in a tornado, every half second.
pub const TORNADO_ENEMY_DMG: f32 = 30.0;
/// Upward speed a tornado throws a player with (stays under the server's 25 m height clamp).
pub const TORNADO_LIFT: f32 = 15.0;
/// Sandstorm wind push (m/s²) and spawn boost; coins for each living player when it ends.
pub const WIND_PUSH: f32 = 7.0;
pub const STORM_SPAWN: f32 = 1.25;
pub const STORM_REWARD: u32 = 25;
/// Ground grip during a blizzard (1 = normal friction).
pub const BLIZZARD_GRIP: f32 = 0.25;
pub const GOLD_RAIN_TIME: f32 = 11.0;
pub const GOLD_RAIN_EVERY: f32 = 0.3;
pub const GOLD_RAIN_VALUE: f32 = 2.0;
/// Water never gets deeper than this (wading only: no swimming, no getting stuck on river banks).
pub const MAX_WATER_DEPTH: f32 = 0.55;
pub const DIFFICULTIES: [Difficulty; 4] = [
    // Easy
    Difficulty { hp: 0.75, dmg: 0.75, spawn: 0.75, per_min: 0.045, floor: 0.0, ranged_at: 480.0, elite: 0.0, mortar: 0.0, revive: true, score: 1.0 },
    // Normal
    Difficulty { hp: 1.2, dmg: 1.05, spawn: 0.975, per_min: 0.09, floor: 0.34, ranged_at: 300.0, elite: 0.0, mortar: 0.3, revive: true, score: 1.0 },
    // Hard
    Difficulty { hp: 1.8, dmg: 1.425, spawn: 1.2, per_min: 0.135, floor: 0.45, ranged_at: 180.0, elite: 0.5, mortar: 0.45, revive: true, score: 1.0 },
    // Hardcore: no revive; downed players sit out until the run ends.
    Difficulty { hp: 2.4, dmg: 1.875, spawn: 1.425, per_min: 0.1875, floor: 0.5625, ranged_at: 60.0, elite: 0.5, mortar: 0.6, revive: false, score: 3.0 },
];
pub const DIFF_DEFAULT: u8 = 1;
/// Spitter mortar: seconds from launch to impact, blast radius.
pub const MORTAR_DELAY: f32 = 1.4;
pub const MORTAR_RADIUS: f32 = 2.4;
/// Sentinel mini-boss: appears at this share of the boss clock; laser timings and beam half-width.
pub const SENTINEL_AT: f32 = 0.5;
/// Swarm gacha tiers E, D, C, B, A, S, SS, SSR: roll weights. Size grows 35% per tier, elites 6% per
/// tier, SS brings one mini-boss and SSR two; clearing the wave drops a free chest of tier/2.
pub const SWARM_TIERS: [u32; 8] = [28, 22, 17, 13, 9, 6, 3, 2];
/// Seconds the reel spins on clients before the swarm arrives.
pub const SWARM_REVEAL: f32 = 1.5;
pub const LASER_EVERY: f32 = 5.0;
pub const LASER_WARN: f32 = 1.1;
pub const LASER_FIRE: f32 = 0.25;
pub const LASER_WIDTH: f32 = 0.9;
/// Jumping this high over the beam's base dodges it.
pub const LASER_HEIGHT: f32 = 2.0;

// ---- "one more go" loop (docs/DESIGN-v3-loop.md). Odds are shown to players as-is.
/// The Nth paid chest in a row without an Epic+ card is guaranteed Epic+.
pub const CHEST_PITY: u8 = 10;
/// Paid-chest jackpot: Legendary card plus gold = chest cost × CHEST_JACKPOT_GOLD.
pub const CHEST_JACKPOT: f32 = 0.03;
pub const CHEST_JACKPOT_GOLD: u32 = 3;
/// Slot shrine reel weights: coin, heart, crystal, star, skull, seven.
pub const SLOT_WEIGHTS: [u32; 6] = [30, 22, 22, 14, 9, 3];
/// Spin cost as a fraction of the spinner's chest cost.
pub const SLOT_COST: f32 = 0.5;
pub const SLOT_SPINS: u8 = 8;
pub const SLOT_COOLDOWN: f32 = 3.0;
/// Gold paid, in spin costs: three coins, two coins, three sevens (plus a Legendary card), two sevens.
pub const SLOT_PAY_COIN3: f32 = 6.0;
pub const SLOT_PAY_COIN2: f32 = 2.5;
pub const SLOT_PAY_SEVEN3: f32 = 10.0;
pub const SLOT_PAY_SEVEN2: f32 = 3.0;
/// Three skulls: an elite wave; still standing after CURSE_TIME pays CURSE_PAY spin costs.
pub const CURSE_TIME: f32 = 20.0;
pub const CURSE_PAY: f32 = 3.0;
/// Kills within this many seconds of the last keep the combo going.
pub const COMBO_WINDOW: f32 = 2.5;
/// (combo reached, coin multiplier) for coins the player picks up.
pub const COMBO_TIERS: [(u32, f32); 4] = [(10, 1.25), (25, 1.5), (50, 2.0), (100, 3.0)];
pub const SCORE_PER_STAGE: f64 = 500.0;
/// Boss summons at most this many minions alive.
pub const BOSS_MINION_CAP: usize = 12;
/// From this boss tier on, an elite guard comes with the boss.
pub const BOSS_GUARD_TIER: u32 = 3;

// ---- Difficulty (RoR2-style, sub-linear in players, capped by player power)
/// Enemy toughness per extra player. Small: each player levels alone, and more players already
/// means more enemies (SPAWN_PLAYER_FACTOR, ALIVE_PER_PLAYER).
pub const PLAYER_FACTOR: f32 = 0.05;
/// Spawn rate per extra player.
pub const SPAWN_PLAYER_FACTOR: f32 = 0.45;
pub const TIME_FACTOR: f32 = 0.06;
pub const STAGE_FACTOR: f32 = 1.25;
/// Danger ×(1 + LEVEL_STEP_MULT) for every LEVEL_STEP team levels (average), on top of the cap below.
pub const LEVEL_STEP: f32 = 10.0;
pub const LEVEL_STEP_MULT: f32 = 0.5;
/// Weapon cooldowns vary by ±this so weapons drift apart instead of all firing together.
pub const FIRE_JITTER: f32 = 0.12;
/// Evolved meteor by evo level: (area ×, damage ×). Cooldown ×METEOR_EVO_CD once evolved.
pub const METEOR_EVO: [(f32, f32); 4] = [(1.0, 1.0), (1.8, 3.0), (2.2, 4.0), (2.6, 5.5)];
pub const METEOR_EVO_CD: f32 = 1.5;
pub const CAP_BASE: f32 = 1.6;
pub const CAP_PER_LEVEL: f32 = 0.12;
pub const CAP_PER_STAGE: f32 = 0.6;
pub const ARMOR_PER_STAGE: f32 = 0.03;
pub const ARMOR_MAX: f32 = 0.4;
pub const SPEED_PER_STAGE: f32 = 0.04;
pub const SPEED_MAX: f32 = 1.3;
pub const ELITE_MAX: f32 = 0.35;
pub const ELITE_HP: f32 = 3.0;
pub const ELITE_DMG: f32 = 1.5;
/// Alive enemies: base + per extra player + per stage, hard cap.
pub const ALIVE_BASE: f32 = 70.0;
pub const ALIVE_PER_PLAYER: f32 = 45.0;
pub const ALIVE_PER_STAGE: f32 = 10.0;
pub const ALIVE_MAX: usize = 300;
pub const SPAWN_RATE: f32 = 0.9;
pub const SPAWN_RATE_PER_MIN: f32 = 0.35;
/// Snapshot only carries things within this distance of the receiving player.
pub const INTEREST_RADIUS: f32 = 60.0;

// ---- Health pickups
/// Chance a normal enemy drops a small heal.
pub const HEAL_DROP_CHANCE: f32 = 0.10;
pub const HEAL_DROP_VALUE: f32 = 8.0;
/// Bigger heals lying around the field; one respawns every HEAL_RESPAWN seconds while below the count.
pub const FIELD_HEALS: usize = 8;
pub const FIELD_HEAL_VALUE: f32 = 25.0;
pub const HEAL_RESPAWN: f32 = 15.0;
/// Never more heals than this on the floor (they do not expire).
pub const MAX_HEALS: usize = 40;
/// Boss fight longer than this: the boss enrages (faster, harder hits), fully after another BOSS_ENRAGE_RAMP.
pub const BOSS_ENRAGE_AFTER: f32 = 60.0;
pub const BOSS_ENRAGE_RAMP: f32 = 60.0;
