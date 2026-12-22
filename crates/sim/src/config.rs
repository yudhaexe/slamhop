//! Every balancing number lives here.

// ---- movement (metres, seconds) ----
pub const GRAVITY: f32 = 24.0;
pub const JUMP_SPEED: f32 = 8.8;
pub const RUN_SPEED: f32 = 7.5;
/// Dodge roll: energy pool (only dodging uses it), cost, regen per second, roll time/speed, server i-frames.
pub const ENERGY_MAX: f32 = 100.0;
pub const DODGE_COST: f32 = 35.0;
pub const ENERGY_REGEN: f32 = 20.0;
pub const DODGE_TIME: f32 = 0.28;
pub const DODGE_SPEED: f32 = 16.0;
pub const DODGE_IFRAMES: f32 = 0.4;
/// A player choosing upgrade cards is protected for up to this long per offer (multiplayer never pauses).
pub const ROLL_PROTECT: f32 = 6.0;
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
pub const MAX_PLAYERS: usize = 4;
pub const SERVER_TICK: f32 = 1.0 / 20.0;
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
pub fn chest_cost(opened: u32, stage: u32) -> u32 {
    (15.0 * 1.25f32.powi(opened as i32) * (1.0 + 0.5 * stage as f32)).round() as u32
}
/// Chests on the field at once: base + per extra player. Respawn somewhere else after a delay.
/// 8 on a ~110 m map keeps one within ~30 m of a walking player.
pub const CHESTS_BASE: usize = 8;
pub const CHESTS_PER_PLAYER: usize = 3;
pub const CHEST_RESPAWN: (f32, f32) = (10.0, 20.0);
pub const INTERACT_RANGE: f32 = 4.0;

// ---- Stages and the boss altar
/// Boss k (1-based) unlocks when the chosen player level reaches BOSS_LEVEL_STEP * k.
pub const BOSS_LEVEL_STEP: u32 = 5;
/// 0 = highest player level, 1 = average, 2 = lowest.
pub const BOSS_LEVEL_RULE: u8 = 1;
/// Everyone alive stands on the altar this long to teleport to the boss arena.
pub const ALTAR_CHARGE: f32 = 3.0;
/// Altar ready but ignored this long: overtime starts (spawns and elites ramp up).
pub const OVERTIME_AFTER: f32 = 60.0;
pub const OVERTIME_PER_MIN: f32 = 0.25;
/// After the boss dies: time to grab the loot before the next stage.
pub const STAGE_EXIT_DELAY: f32 = 8.0;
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
pub const CAP_BASE: f32 = 1.6;
pub const CAP_PER_LEVEL: f32 = 0.12;
pub const CAP_PER_STAGE: f32 = 0.6;
/// Overtime may push past the cap by at most this fraction.
pub const OVERTIME_CAP_BONUS: f32 = 0.5;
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
/// While someone stands on a ready altar it pulses: knocks enemies back and chips them.
pub const ALTAR_PULSE_EVERY: f32 = 0.75;
pub const ALTAR_PULSE_RADIUS: f32 = 10.0;
pub const ALTAR_PULSE_KNOCK: f32 = 16.0;
/// Fraction of max HP per pulse (bosses immune).
pub const ALTAR_PULSE_DMG: f32 = 0.15;
/// Boss fight longer than this: the boss enrages (faster, harder hits), fully after another BOSS_ENRAGE_RAMP.
pub const BOSS_ENRAGE_AFTER: f32 = 60.0;
pub const BOSS_ENRAGE_RAMP: f32 = 60.0;
