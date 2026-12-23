//! Authoritative game state: stages, players' progression, interactables, boss arena, score.
//! Player positions come from outside (client prediction); everything else is decided here.
//! Combat (weapons, enemies, spawning) lives in `combat.rs`.
use crate::config::*;
use crate::content::*;
use crate::map::{self, Map};
use crate::math::{v3, Rng, V3};
use crate::nav::Nav;

pub mod ev {
    pub const HIT: u8 = 0;
    pub const CRIT: u8 = 1;
    pub const KILL: u8 = 2;
    pub const CHAIN: u8 = 3;
    pub const NOVA: u8 = 4;
    pub const SLAM: u8 = 5;
    pub const LEVEL: u8 = 6;
    pub const BOSS_WARN: u8 = 7;
    pub const BOSS_SPAWN: u8 = 8;
    pub const BOSS_DEAD: u8 = 9;
    pub const CHEST: u8 = 10;
    pub const SHRINE: u8 = 11;
    pub const HURT: u8 = 12;
    pub const REVIVE: u8 = 13;
    pub const EXPLODE: u8 = 14;
    pub const GAME_OVER: u8 = 15;
    pub const DOWNED: u8 = 16;
    pub const SWARM: u8 = 17;
    pub const PICKUP: u8 = 18;
    pub const RING: u8 = 19;
    /// Everyone moved to a new map (v = map seq).
    pub const TELEPORT: u8 = 20;
    /// Boss altar became ready (v = boss tier).
    pub const ALTAR: u8 = 21;
    /// Lightning from the sky (Thunder Stomp): a = sky, b = ground.
    pub const STRIKE: u8 = 23;
    pub const STAGE_CLEAR: u8 = 24;
    /// Challenge shrine started (v = enemies) / cleared (v = 0).
    pub const CHALLENGE: u8 = 25;
    /// Meteor impact, v = radius × 10.
    pub const METEOR: u8 = 26;
    /// Active dodge started, v = player id.
    pub const DODGE: u8 = 27;
    /// Slot shrine spun: a = shrine, b = the three symbols, v = player id.
    pub const SLOT: u8 = 28;
    /// Combo tier reached: b.x = combo, b.y = coin multiplier, v = player id.
    pub const COMBO: u8 = 29;
    /// Combo ended: b.x = combo, b.y = bonus gold it earned, v = player id.
    pub const COMBO_END: u8 = 30;
    /// Skull curse: b.x = 0 started / 1 survived / 2 failed, b.y = gold won, v = player id.
    pub const CURSE: u8 = 31;
    /// Sentinel lasers fired: a = origin, b.x = angle.
    pub const LASER: u8 = 32;
    /// Mini-boss arrived (v = kind).
    pub const MINIBOSS: u8 = 33;
    /// Anti-cheat Guardian falls from the sky (a = landing spot).
    pub const PUNISH: u8 = 36;
    /// A map event is coming (v = EVT_*); it starts after EVENT_WARN.
    pub const MAP_EVENT: u8 = 37;
    /// Swarm rolled: b.x = tier (0 E .. 7 SSR), b.y = enemy kind; it arrives SWARM_REVEAL later.
    pub const SWARM_ROLL: u8 = 34;
    /// Swarm wave cleared: b.x = tier, v = gold given to each player.
    pub const SWARM_CLEAR: u8 = 35;
}

/// Player flags reported by the client.
pub const F_SLIDING: u8 = 1;
pub const F_AIR: u8 = 2;
pub const F_SWIM: u8 = 4;
/// Client: rolling (dodge). Server checks energy and grants i-frames.
pub const F_DODGE: u8 = 8;
/// Client: glider open (drawn on other players' screens).
pub const F_GLIDE: u8 = 16;
/// Server-set in snapshots: protected while choosing cards.
pub const F_PROTECTED: u8 = 64;

pub const PHASE_FIELD: u8 = 0;
pub const PHASE_ARENA: u8 = 1;

pub const S_CHARGE: u8 = 0;
pub const S_CHALLENGE: u8 = 1;
pub const S_GREED: u8 = 2;
pub const S_FOUNTAIN: u8 = 3;
pub const S_SLOT: u8 = 4;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stats {
    pub dmg: f32,
    pub cd: f32,
    pub area: f32,
    pub proj: u8,
    pub speed: f32,
    pub xp: f32,
    pub max_hp: f32,
    pub regen: f32,
    pub magnet: f32,
    pub crit: f32,
    pub luck: f32,
    pub armor: f32,
    pub jump: f32,
    pub slide: f32,
    pub gold: f32,
    pub thorns: f32,
    pub vamp: f32,
    /// Bonus dodge-energy regen (Reflex tome).
    pub dodge: f32,
    pub slayer: f32,
    pub crit_dmg: f32,
    pub chill: f32,
    pub echo: f32,
    pub execute: f32,
}

impl Default for Stats {
    fn default() -> Self {
        Stats {
            dmg: 1.0,
            cd: 1.0,
            area: 1.0,
            proj: 0,
            speed: 1.0,
            xp: 1.0,
            max_hp: BASE_HP,
            magnet: 1.0,
            crit: 0.05,
            regen: 0.3,
            luck: 0.0,
            armor: 0.0,
            jump: 1.0,
            slide: 1.0,
            gold: 1.0,
            thorns: 0.0,
            vamp: 0.0,
            dodge: 0.0,
            slayer: 0.0,
            crit_dmg: 2.0,
            chill: 0.0,
            echo: 0.0,
            execute: 0.0,
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Weapon {
    pub kind: u8,
    pub level: u8,
    pub power: f32,
    pub timer: f32,
    /// Evolution 0..=MAX_EVO, offered once the weapon is at MAX_WEAPON_LEVEL.
    pub evo: u8,
}

/// kind: 0 weapon, 1 tome, 2 fallback (heal + gold), 3 blessing (one-off, no slot), 4 evolve a maxed weapon, 5 keep it (+power). `q` randomizes the bonus (0..255 → 0.85..1.15).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Card {
    pub kind: u8,
    pub id: u8,
    pub rarity: u8,
    pub q: u8,
}

impl Card {
    pub fn mult(&self) -> f32 {
        RARITY_MULT[self.rarity.min(3) as usize] * (0.85 + 0.3 * self.q as f32 / 255.0)
    }
}

/// A pending card offer: minimum rarity and extra luck (chests roll better).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Offer {
    pub floor: u8,
    pub luck: f32,
    /// From a paid chest: counts toward pity.
    pub chest: bool,
    /// Card count for chest offers (the floor applies to the first card only); 0 = a normal offer.
    pub cards: u8,
}

#[derive(Clone, Debug, Default)]
pub struct Player {
    pub active: bool,
    pub name: String,
    pub start_weapon: u8,
    pub pos: V3,
    pub prev_pos: V3,
    /// Horizontal speed estimated from reported positions.
    pub speed: f32,
    pub yaw: f32,
    pub flags: u8,
    pub hp: f32,
    pub stats: Stats,
    pub weapons: Vec<Weapon>,
    pub tomes: Vec<(u8, u8)>,
    pub downed: bool,
    pub revive: f32,
    pub queue: Vec<Offer>,
    pub cards: Vec<Card>,
    pub kills: u32,
    pub hurt_cd: f32,
    /// Server-side dodge energy (mirrors the client body; decides whether a roll earns i-frames).
    pub energy: f32,
    /// Remaining immunity from the last level-up / chest offer (see ROLL_PROTECT).
    pub protect: f32,
    /// Time until another offer can grant immunity.
    pub protect_cd: f32,
    /// An offer was open last tick (to spot a new one).
    pub had_cards: bool,
    pub level: u32,
    pub xp: f32,
    pub gold: u32,
    pub chests_opened: u32,
    /// Rerolls used this stage.
    pub rerolls: u32,
    /// Bumped whenever the server moves the player (spawn, teleport); the client snaps to it.
    pub spawn_seq: u8,
    /// Paid chests opened since the last Epic+ chest card.
    pub pity: u8,
    pub combo: u32,
    /// Seconds left in the combo window.
    pub combo_left: f32,
    /// Bonus gold the current combo has earned.
    pub combo_gold: u32,
    /// Skull curse: seconds left, and the gold it pays if survived.
    pub curse: f32,
    pub curse_pay: u32,
}

impl Player {
    pub fn alive(&self) -> bool {
        self.active && !self.downed
    }
    /// Choosing upgrade cards: immune for a few seconds (the game never pauses in multiplayer).
    pub fn protected(&self) -> bool {
        self.protect > 0.0
    }
    pub fn weapon_slots(&self) -> usize {
        slots(&WEAPON_SLOTS, self.level)
    }
    pub fn tome_slots(&self) -> usize {
        slots(&TOME_SLOTS, self.level)
    }
    pub fn reroll_cost(&self) -> u32 {
        REROLL_COST_STEP * self.rerolls
    }
    pub fn weapon_level(&self, kind: u8) -> u8 {
        self.weapons.iter().find(|w| w.kind == kind).map_or(0, |w| w.level)
    }
    pub fn combo_mult(&self) -> f32 {
        COMBO_TIERS.iter().rev().find(|t| self.combo >= t.0).map_or(1.0, |t| t.1)
    }
}

#[derive(Clone, Debug)]
pub struct Enemy {
    pub id: u16,
    pub kind: u8,
    pub elite: bool,
    pub affix: u8,
    pub pos: V3,
    pub vel: V3,
    pub hp: f32,
    pub max_hp: f32,
    pub dmg: f32,
    pub armor: f32,
    pub speed: f32,
    pub slow: f32,
    pub atk: f32,
    /// AI state: 0 chase, 1 wind-up, 2 charge/leap.
    pub state: u8,
    pub timer: f32,
    pub timer2: f32,
    pub dir: V3,
    /// Height above ground (leaps, hovering).
    pub lift: f32,
    /// Boss variation bits (MOD_*).
    pub mods: u8,
    /// Berlapis shield HP, absorbed before hp.
    pub shield: f32,
    /// Spare timer for boss variations (storm mortars).
    pub timer3: f32,
}

impl Enemy {
    /// The arena boss itself: a boss kind that is not an elite (elite bosses are mini-bosses).
    pub fn is_arena_boss(&self) -> bool {
        is_boss(self.kind) && !self.elite
    }
}

#[derive(Clone, Debug)]
pub struct Proj {
    pub id: u16,
    pub kind: u8,
    pub owner: usize,
    pub pos: V3,
    pub vel: V3,
    pub dmg: f32,
    pub pierce: i32,
    pub life: f32,
    pub hits: Vec<u16>,
    pub returning: bool,
}

#[derive(Clone, Debug)]
pub struct Hazard {
    pub kind: u8,
    pub pos: V3,
    pub vel: V3,
    pub dmg: f32,
    pub r: f32,
    pub life: f32,
    /// Bitmask of players already hit (enemy hazards) / owner (fire).
    pub hit: u8,
    pub t: f32,
}

#[derive(Clone, Debug)]
pub struct Pickup {
    pub kind: u8,
    pub pos: V3,
    pub value: f32,
    pub target: u8,
}

#[derive(Clone, Debug)]
pub struct Chest {
    pub pos: V3,
    pub free: bool,
    /// Index into CHEST_TIERS.
    pub tier: u8,
}

#[derive(Clone, Debug)]
pub struct Shrine {
    pub kind: u8,
    pub pos: V3,
    pub charge: f32,
    pub used: bool,
    /// Challenge shrine: enemy ids still alive in its wave.
    pub wave: Vec<u16>,
    /// Slot shrine: spins used, and the world time it can spin again.
    pub spins: u8,
    pub ready_at: f32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Event {
    pub kind: u8,
    pub a: V3,
    pub b: V3,
    pub v: u16,
}

pub(crate) const NONE: u8 = 255;
const MAX_EVENTS: usize = 200;

/// Uniform grid over the map, rebuilt every tick (counting sort, no per-cell allocations).
pub(crate) struct Grid {
    start: Vec<u32>,
    items: Vec<u32>,
    fill: Vec<u32>,
}
const CELL: f32 = 3.0;
const GN: i32 = 82; // 82 * 3 m = 246 m > map grid

fn cell_xy(p: V3) -> (i32, i32) {
    (
        ((p.x / CELL).floor() as i32 + GN / 2).clamp(0, GN - 1),
        ((p.z / CELL).floor() as i32 + GN / 2).clamp(0, GN - 1),
    )
}

impl Grid {
    fn new() -> Grid {
        Grid {
            start: vec![0; (GN * GN + 1) as usize],
            items: Vec::new(),
            fill: vec![0; (GN * GN + 1) as usize],
        }
    }
    pub(crate) fn build(&mut self, enemies: &[Enemy]) {
        self.start.iter_mut().for_each(|c| *c = 0);
        for e in enemies {
            let (x, z) = cell_xy(e.pos);
            self.start[(z * GN + x) as usize + 1] += 1;
        }
        for i in 1..self.start.len() {
            self.start[i] += self.start[i - 1];
        }
        self.items.clear();
        self.items.resize(enemies.len(), 0);
        self.fill.copy_from_slice(&self.start);
        for (i, e) in enemies.iter().enumerate() {
            let (x, z) = cell_xy(e.pos);
            let c = (z * GN + x) as usize;
            self.items[self.fill[c] as usize] = i as u32;
            self.fill[c] += 1;
        }
    }
    /// Candidate enemy indices whose cell touches the square around `p` (caller filters by distance).
    pub(crate) fn query(&self, p: V3, r: f32, out: &mut Vec<u32>) {
        out.clear();
        let (x0, z0) = cell_xy(v3(p.x - r, 0.0, p.z - r));
        let (x1, z1) = cell_xy(v3(p.x + r, 0.0, p.z + r));
        for z in z0..=z1 {
            for x in x0..=x1 {
                let c = (z * GN + x) as usize;
                out.extend_from_slice(&self.items[self.start[c] as usize..self.start[c + 1] as usize]);
            }
        }
    }
}

pub struct World {
    pub players: Vec<Player>,
    pub enemies: Vec<Enemy>,
    pub projs: Vec<Proj>,
    pub hazards: Vec<Hazard>,
    pub pickups: Vec<Pickup>,
    pub chests: Vec<Chest>,
    pub shrines: Vec<Shrine>,
    pub map: Map,
    pub(crate) nav: Nav,
    /// Bumped on every map change; clients rebuild their map when it changes.
    pub map_seq: u16,
    /// Stages cleared so far (0 on the first field).
    pub stage: u32,
    pub phase: u8,
    pub time: f32,
    pub stage_time: f32,
    pub started: bool,
    pub over: bool,
    pub score: f64,
    pub kills: u32,
    pub bosses_killed: u32,
    /// Arena boss for the coming fight: rolled at random (never the same twice running), not fixed order.
    pub next_boss: u8,
    /// Shared gap between ranged shots, so spitters never volley together.
    pub ranged_cd: f32,
    /// Map event (EVT_*), seconds left of it (warning included), until the next one, wind angle, and a repeat timer.
    pub event: u8,
    pub event_t: f32,
    pub event_next: f32,
    pub event_dir: f32,
    pub event_tick: f32,
    pub boss_warn: f32,
    /// Seconds into the boss-call countdown (teleport at BOSS_TELEPORT_DELAY).
    pub altar: f32,
    /// Difficulty bonus from greed shrines this stage.
    pub greed: f32,
    /// Counting down to the next stage after the boss died.
    pub exit_timer: f32,
    /// Seconds the exit countdown has waited for unopened boss chests.
    pub exit_hold: f32,
    /// This room's boss interval (stage seconds before the boss call).
    pub boss_after: f32,
    /// Index into DIFFICULTIES.
    pub diff: u8,
    /// Rolled swarm waiting for its reveal: (seconds left, tier, kind, centre).
    pub swarm_pending: Option<(f32, u8, u8, V3)>,
    /// Living members of the current swarm wave, and its tier.
    pub swarm_wave: Vec<u16>,
    pub swarm_tier: u8,
    pub events: Vec<Event>,
    /// Solo/offline: freeze the world while a card choice is open.
    pub pause_on_cards: bool,
    /// Anti-cheat: the Guardian crab is out. Clocks stop, no revive, no spawns.
    pub punished: bool,
    pub(crate) chest_timer: f32,
    pub(crate) heal_timer: f32,
    /// Seconds since the boss appeared.
    pub boss_time: f32,
    pub(crate) spawn_acc: f32,
    pub swarm_timer: f32,
    next_id: u16,
    pub(crate) rng: Rng,
    pub(crate) grid: Grid,
    pub(crate) scratch: Vec<u32>,
}

pub(crate) fn rarity_roll(rng: &mut Rng, luck: f32, floor: u8) -> u8 {
    let r = rng.f() / (1.0 + luck);
    let got = if r < RARITY_CHANCE[0] {
        3
    } else if r < RARITY_CHANCE[1] {
        2
    } else if r < RARITY_CHANCE[2] {
        1
    } else {
        0
    };
    got.max(floor)
}

pub fn apply_tome(s: &mut Stats, id: u8, m: f32, hp: &mut f32) {
    match id {
        T_DAMAGE => s.dmg += 0.12 * m,
        T_COOLDOWN => s.cd = (s.cd * (1.0 - 0.07 * m)).max(0.35),
        T_AREA => s.area += 0.12 * m,
        T_PROJECTILE => s.proj += if m >= RARITY_MULT[3] { 2 } else { 1 },
        T_SPEED => s.speed += 0.06 * m,
        T_XP => s.xp += 0.12 * m,
        T_VITALITY => {
            s.max_hp += 20.0 * m;
            *hp += 20.0 * m;
        }
        T_REGEN => s.regen += 0.6 * m,
        T_MAGNET => s.magnet += 0.3 * m,
        T_CRIT => s.crit = (s.crit + 0.06 * m).min(0.9),
        T_LUCK => s.luck += 0.12 * m,
        T_ARMOR => s.armor = (s.armor + 0.05 * m).min(0.6),
        T_JUMP => s.jump = (s.jump + 0.07 * m).min(1.8),
        T_SLIDE => s.slide = (s.slide + 0.15 * m).min(3.0),
        T_GOLD => s.gold += 0.15 * m,
        T_THORNS => s.thorns += 0.5 * m,
        T_VAMP => s.vamp = (s.vamp + 0.04 * m).min(0.5),
        T_DODGE => s.dodge += 0.2 * m,
        T_SLAYER => s.slayer += 0.15 * m,
        T_CRITDMG => s.crit_dmg = (s.crit_dmg + 0.25 * m).min(5.0),
        T_FROST => s.chill = (s.chill + 0.08 * m).min(0.6),
        T_ECHO => s.echo = (s.echo + 0.06 * m).min(0.5),
        T_EXECUTE => s.execute = (s.execute + 0.04 * m).min(0.25),
        _ => {}
    }
}

impl World {
    pub fn new(seed: u32) -> World {
        let mut rng = Rng(seed | 1);
        let map_seed = rng.next_u32();
        let biome = map::FIELD_BIOMES[rng.below(map::FIELD_BIOMES.len())];
        let map = Map::new(map_seed, biome);
        World {
            nav: Nav::new(&map),
            players: (0..MAX_PLAYERS).map(|_| Player::default()).collect(),
            enemies: Vec::new(),
            projs: Vec::new(),
            hazards: Vec::new(),
            pickups: Vec::new(),
            chests: Vec::new(),
            shrines: Vec::new(),
            map,
            map_seq: 1,
            stage: 0,
            phase: PHASE_FIELD,
            time: 0.0,
            stage_time: 0.0,
            started: false,
            over: false,
            score: 0.0,
            kills: 0,
            bosses_killed: 0,
            next_boss: GOLEM,
            ranged_cd: 0.0,
            event: EVT_NONE,
            event_t: 0.0,
            event_next: EVENT_FIRST,
            event_dir: 0.0,
            event_tick: 0.0,
            boss_warn: 0.0,
            altar: 0.0,
            greed: 0.0,
            exit_timer: 0.0,
            exit_hold: 0.0,
            boss_after: BOSS_AFTER,
            diff: DIFF_DEFAULT,
            swarm_pending: None,
            swarm_wave: Vec::new(),
            swarm_tier: 0,
            events: Vec::new(),
            pause_on_cards: false,
            punished: false,
            chest_timer: 0.0,
            heal_timer: 0.0,
            boss_time: 0.0,
            spawn_acc: 0.0,
            swarm_timer: 0.0,
            next_id: 1,
            rng,
            grid: Grid::new(),
            scratch: Vec::new(),
        }
    }

    // ------------------------------------------------------------------ session API

    pub fn active_count(&self) -> usize {
        self.players.iter().filter(|p| p.active).count()
    }

    pub fn boss(&self) -> Option<&Enemy> {
        self.enemies.iter().find(|e| e.is_arena_boss() && e.hp > 0.0)
    }

    /// What `pid` pays for this chest: base cost × tier price, free for reward chests.
    pub fn chest_price(&self, pid: usize, c: &Chest) -> u32 {
        if c.free {
            0
        } else {
            (self.chest_cost(pid) as f32 * CHEST_TIERS[c.tier.min(3) as usize].1).round() as u32
        }
    }

    pub fn chest_cost(&self, pid: usize) -> u32 {
        (chest_cost(self.players.get(pid).map_or(0, |p| p.chests_opened), self.stage) as f32 * self.inflation()).round() as u32
    }
    /// Price multiplier that grows with run time (INFLATION_PER_MIN).
    pub fn inflation(&self) -> f32 {
        1.0 + INFLATION_PER_MIN * self.time / 60.0
    }
    /// Reroll price for this player now, inflation included (first per stage stays free).
    pub fn reroll_cost(&self, pid: usize) -> u32 {
        self.players.get(pid).map_or(0, |p| (p.reroll_cost() as f32 * self.inflation()).round() as u32)
    }

    pub fn avg_level(&self) -> f32 {
        let (n, sum) = self
            .players
            .iter()
            .filter(|p| p.active)
            .fold((0, 0), |(n, s), p| (n + 1, s + p.level));
        if n == 0 {
            1.0
        } else {
            sum as f32 / n as f32
        }
    }

    /// Seconds until the boss call starts this stage (0 once it has).
    pub fn boss_in(&self) -> f32 {
        (self.boss_after - self.stage_time).max(0.0)
    }

    /// 0..1 boss enrage.
    pub fn enrage(&self) -> f32 {
        ((self.boss_time - BOSS_ENRAGE_AFTER) / BOSS_ENRAGE_RAMP).clamp(0.0, 1.0)
    }

    /// The boss call is on: everyone teleports when the countdown ends.
    pub fn altar_ready(&self) -> bool {
        self.phase == PHASE_FIELD && self.stage_time >= self.boss_after
    }

    /// Unclamped difficulty coefficient (RoR2-style).
    pub fn coeff(&self) -> f32 {
        let n = self.active_count().max(1) as f32;
        let pf = 1.0 + PLAYER_FACTOR * (n - 1.0);
        (pf + self.time / 60.0 * self.difficulty().per_min * n.powf(0.2))
            * STAGE_FACTOR.powi(self.stage as i32)
            * (1.0 + self.greed)
    }

    /// Enemy strength multiplier: coefficient capped by team power and stage.
    pub fn mult(&self) -> f32 {
        let cap = CAP_BASE + CAP_PER_LEVEL * self.avg_level() + CAP_PER_STAGE * self.stage as f32;
        let step = 1.0 + LEVEL_STEP_MULT * (self.avg_level() / LEVEL_STEP).floor();
        self.coeff().max(cap * self.difficulty().floor).min(cap) * step
    }

    /// Returns the player slot, or None when full.
    pub fn add_player(&mut self, name: &str, start_weapon: u8) -> Option<usize> {
        let slot = self.players.iter().position(|p| !p.active)?;
        self.init_player(slot, name, start_weapon);
        Some(slot)
    }

    fn init_player(&mut self, slot: usize, name: &str, start_weapon: u8) {
        let name: String = name.chars().filter(|c| !c.is_control()).take(16).collect();
        let w = start_weapon.min(WEAPON_COUNT - 1);
        let seq = self.players[slot].spawn_seq.wrapping_add(1);
        // Join next to a living teammate when the run is already going.
        let anchor = self.players.iter().find(|p| p.alive()).map(|p| p.pos);
        let a = slot as f32 * 1.57;
        let base = anchor.unwrap_or(V3::ZERO);
        let pos = self.map.ground(base.x + a.cos() * 2.5, base.z + a.sin() * 2.5);
        self.players[slot] = Player {
            active: true,
            name: if name.trim().is_empty() {
                format!("P{}", slot + 1)
            } else {
                name
            },
            start_weapon: w,
            pos,
            prev_pos: pos,
            hp: BASE_HP,
            energy: ENERGY_MAX,
            protect: 0.0,
            level: 1,
            spawn_seq: seq,
            weapons: vec![Weapon {
                kind: w,
                level: 1,
                power: 1.0,
                timer: 0.5,
                evo: 0,
            }],
            ..Player::default()
        };
    }

    pub fn remove_player(&mut self, pid: usize) {
        if let Some(p) = self.players.get_mut(pid) {
            p.active = false;
            p.cards.clear();
            p.queue.clear();
        }
    }

    /// Start a run (or a fresh one after game over) with the room's boss interval in seconds.
    /// Pressing start mid-run changes nothing.
    pub fn start_with(&mut self, boss_after: f32, diff: u8) {
        let fresh = !self.started || self.over;
        self.start();
        if fresh {
            self.boss_after = boss_after.clamp(BOSS_AFTER_RANGE.0, BOSS_AFTER_RANGE.1);
            self.diff = diff.min(DIFFICULTIES.len() as u8 - 1);
        }
    }

    pub fn difficulty(&self) -> Difficulty {
        DIFFICULTIES[self.diff.min(DIFFICULTIES.len() as u8 - 1) as usize]
    }

    pub fn start(&mut self) {
        if self.over {
            // Same slots, fresh run.
            let keep: Vec<(usize, String, u8)> = self
                .players
                .iter()
                .enumerate()
                .filter(|(_, p)| p.active)
                .map(|(i, p)| (i, p.name.clone(), p.start_weapon))
                .collect();
            let seed = self.rng.next_u32();
            let pause = self.pause_on_cards;
            let seq = self.map_seq;
            *self = World::new(seed);
            self.map_seq = seq.wrapping_add(1);
            self.pause_on_cards = pause;
            for (i, n, w) in keep {
                self.init_player(i, &n, w);
            }
        }
        if !self.started {
            self.started = true;
            self.populate_field();
        }
    }

    /// Client-reported movement. Rejects teleports, clamps to the map.
    pub fn set_player_state(&mut self, pid: usize, pos: V3, yaw: f32, flags: u8) {
        let Some(p) = self.players.get_mut(pid) else {
            return;
        };
        if !p.active || p.downed || !(pos.x.is_finite() && pos.y.is_finite() && pos.z.is_finite()) {
            return;
        }
        if self.started && p.pos.dist_flat(pos) > 8.0 {
            return;
        }
        let mut q = self.map.collide(pos, PLAYER_RADIUS);
        let h = self.map.height(q.x, q.z);
        q.y = q.y.clamp(h - 0.5, h + 25.0);
        p.pos = q;
        p.yaw = if yaw.is_finite() { yaw } else { 0.0 };
        let rolled = flags & F_DODGE != 0 && p.flags & F_DODGE == 0;
        p.flags = flags & !F_PROTECTED;
        if rolled && p.energy >= DODGE_COST - 1.0 {
            p.energy -= DODGE_COST;
            p.hurt_cd = p.hurt_cd.max(DODGE_IFRAMES);
            self.ev(ev::DODGE, q, V3::ZERO, pid as u16);
        }
    }

    pub fn pick(&mut self, pid: usize, idx: usize) {
        let Some(p) = self.players.get(pid) else {
            return;
        };
        let Some(&card) = p.cards.get(idx) else {
            return;
        };
        self.apply_card(pid, card);
        let p = &mut self.players[pid];
        p.cards.clear();
        if !p.queue.is_empty() {
            p.queue.remove(0);
        }
        self.roll_pending();
    }

    /// New set of choices for the open offer (first per stage free, then gold).
    pub fn reroll(&mut self, pid: usize) {
        let Some(p) = self.players.get(pid) else {
            return;
        };
        let cost = self.reroll_cost(pid);
        if p.cards.is_empty() || p.gold < cost || p.queue.is_empty() {
            return;
        }
        let offer = p.queue[0];
        let p = &mut self.players[pid];
        p.gold -= cost;
        p.rerolls += 1;
        let cards = self.roll_cards(pid, offer);
        self.players[pid].cards = cards;
    }

    /// E: open the nearest chest, or use the nearest shrine (challenge, greed, fountain).
    pub fn interact(&mut self, pid: usize) {
        let Some(p) = self.players.get(pid) else {
            return;
        };
        if !p.alive() || !self.started || self.over {
            return;
        }
        let pos = p.pos;
        let near = |q: V3| q.dist_flat(pos) < INTERACT_RANGE && (q.y - pos.y).abs() < 3.0;
        if let Some(ci) = self.chests.iter().position(|c| near(c.pos)) {
            let cost = self.chest_price(pid, &self.chests[ci]);
            let p = &mut self.players[pid];
            if p.gold < cost {
                return;
            }
            p.gold -= cost;
            let (free, tier) = (self.chests[ci].free, self.chests[ci].tier);
            let (_, _, tier_floor, tier_luck) = CHEST_TIERS[tier.min(3) as usize];
            // Free reward chests are always Epic+; paid chests count toward pity and can hit the jackpot.
            let mut floor = if free { tier_floor.max(2) } else { tier_floor };
            let jackpot = !free && self.rng.f() < CHEST_JACKPOT;
            let p = &mut self.players[pid];
            if !free {
                p.chests_opened += 1;
                p.pity = p.pity.saturating_add(1);
                if p.pity >= CHEST_PITY {
                    floor = floor.max(2);
                }
            }
            if jackpot {
                floor = 3;
                p.gold += cost * CHEST_JACKPOT_GOLD;
            }
            let mut r = self.rng.below(CHEST_CARDS.iter().sum::<u32>() as usize) as u32;
            let cards = 1 + CHEST_CARDS.iter().position(|&w| r < w || { r -= w; false }).unwrap_or(0) as u8;
            let p = &mut self.players[pid];
            p.queue.push(Offer { floor, luck: tier_luck, chest: !free, cards });
            let c = self.chests.swap_remove(ci);
            self.ev(ev::CHEST, c.pos, v3(jackpot as u8 as f32, floor as f32, tier as f32), pid as u16);
            self.roll_pending();
            return;
        }
        let Some(si) = self
            .shrines
            .iter()
            .position(|s| !s.used && s.kind != S_CHARGE && near(s.pos))
        else {
            return;
        };
        if self.shrines[si].kind == S_SLOT {
            self.spin_slot(pid, si);
            return;
        }
        let at = self.shrines[si].pos;
        self.shrines[si].used = true;
        match self.shrines[si].kind {
            S_CHALLENGE => {
                let n = 5 + 2 * self.active_count();
                let mut ids = Vec::new();
                for k in 0..n {
                    let a = k as f32 / n as f32 * std::f32::consts::TAU;
                    let kind = [GRUNT, BRUTE, LEAPER, SHIELD][k % 4];
                    if let Some(id) = self.spawn_enemy(kind, at + v3(a.cos() * 9.0, 0.0, a.sin() * 9.0), true) {
                        ids.push(id);
                    }
                }
                self.ev(ev::CHALLENGE, at, V3::ZERO, ids.len() as u16);
                self.shrines[si].wave = ids;
            }
            S_GREED => {
                self.greed += 0.15;
                let bonus = (25.0 * (1.0 + self.stage as f32)) as u32;
                for p in self.players.iter_mut().filter(|p| p.active) {
                    p.gold += bonus;
                }
                self.ev(ev::SHRINE, at, v3(255.0, 0.0, 0.0), pid as u16);
            }
            _ => {
                for p in self.players.iter_mut().filter(|p| p.alive() && p.pos.dist_flat(at) < 8.0) {
                    p.hp = p.stats.max_hp;
                }
                self.ev(ev::SHRINE, at, v3(254.0, 0.0, 0.0), pid as u16);
            }
        }
    }

    /// Slot shrine: pay, spin three reels, pay out on two or three of a kind.
    fn spin_slot(&mut self, pid: usize, si: usize) {
        let cost = ((self.chest_cost(pid) as f32 * SLOT_COST).round() as u32).max(1);
        let (at, ready_at) = (self.shrines[si].pos, self.shrines[si].ready_at);
        let p = &self.players[pid];
        if self.time < ready_at || p.gold < cost || p.curse > 0.0 {
            return;
        }
        let total: u32 = SLOT_WEIGHTS.iter().sum();
        let reels = [(); 3].map(|_| {
            let mut r = self.rng.below(total as usize) as u32;
            SLOT_WEIGHTS.iter().position(|&w| r < w || { r -= w; false }).unwrap_or(0) as u8
        });
        let s = &mut self.shrines[si];
        s.spins += 1;
        s.ready_at = self.time + SLOT_COOLDOWN;
        s.used = s.spins >= SLOT_SPINS;
        let [a, b, c] = reels;
        let (sym, n) = if a == b && b == c {
            (a, 3)
        } else if a == b || a == c {
            (a, 2)
        } else if b == c {
            (b, 2)
        } else {
            (0, 0)
        };
        let gold = |k: f32| (cost as f32 * k).round() as u32;
        let p = &mut self.players[pid];
        p.gold -= cost;
        let mut curse = false;
        match (sym, n) {
            (0, 3) => p.gold += gold(SLOT_PAY_COIN3),
            (0, 2) => p.gold += gold(SLOT_PAY_COIN2),
            (1, 3) => p.hp = p.stats.max_hp,
            (1, 2) => p.hp = (p.hp + p.stats.max_hp * 0.3).min(p.stats.max_hp),
            (2, 3) => p.xp += xp_needed(p.level),
            (2, 2) => p.xp += xp_needed(p.level) * 0.25,
            (3, 3) => p.queue.push(Offer { floor: 1, luck: 0.6, chest: false, cards: 0 }),
            (3, 2) => p.queue.push(Offer { floor: 0, luck: 0.0, chest: false, cards: 0 }),
            (4, 3) => {
                p.curse = CURSE_TIME;
                p.curse_pay = gold(CURSE_PAY);
                curse = true;
            }
            (5, 3) => {
                p.gold += gold(SLOT_PAY_SEVEN3);
                p.queue.push(Offer { floor: 3, luck: 0.6, chest: false, cards: 0 });
            }
            (5, 2) => p.gold += gold(SLOT_PAY_SEVEN2),
            _ => {}
        }
        let pos = p.pos;
        self.ev(ev::SLOT, at, v3(a as f32, b as f32, c as f32), pid as u16);
        if curse {
            let n = 4 + self.active_count();
            for k in 0..n {
                let ang = k as f32 / n as f32 * std::f32::consts::TAU;
                let kind = [GRUNT, BRUTE, LEAPER, SHIELD][k % 4];
                self.spawn_enemy(kind, pos + v3(ang.cos() * 10.0, 0.0, ang.sin() * 10.0), true);
            }
            self.ev(ev::CURSE, pos, V3::ZERO, pid as u16);
        }
        self.roll_pending();
    }

    /// Hard landing reported by the client: area damage scaled by impact speed.
    pub fn slam(&mut self, pid: usize, impact: f32) {
        let Some(p) = self.players.get(pid) else {
            return;
        };
        if !p.alive() || !self.started || self.over || !(impact >= SLAM_MIN_IMPACT) {
            return;
        }
        let stomp = p.weapon_level(W_STOMP) as f32;
        let impact = impact.min(30.0);
        let dmg = (impact - 8.0) * 2.5 * p.stats.dmg * (1.0 + 0.25 * stomp);
        let r = 3.0 * p.stats.area * (1.0 + 0.1 * stomp);
        let pos = p.pos;
        self.grid.build(&self.enemies);
        self.hit_area(pid, pos, r, dmg, 6.0);
        self.ev(ev::SLAM, pos, V3::ZERO, (r * 10.0) as u16);
        if stomp > 0.0 {
            self.strike(pid, pos, 2 + stomp as usize / 2, dmg);
        }
        self.cleanup();
    }

    // ------------------------------------------------------------------ tick

    pub fn tick(&mut self, dt: f32) {
        if !self.started || self.over {
            return;
        }
        if self.pause_on_cards && self.players.iter().any(|p| p.active && !p.cards.is_empty()) {
            return;
        }
        if !self.punished {
            self.time += dt;
        }
        if self.phase == PHASE_FIELD && !self.punished {
            self.stage_time += dt;
        }
        self.score += SCORE_PER_SECOND * dt as f64 * self.difficulty().score as f64;
        self.grid.build(&self.enemies);
        let goals: Vec<Option<V3>> = self.players.iter().map(|p| p.alive().then_some(p.pos)).collect();
        self.nav.update(&goals, dt);
        self.update_players(dt);
        self.update_weapons(dt);
        self.update_projs(dt);
        self.update_enemies(dt);
        self.update_hazards(dt);
        self.update_pickups(dt);
        self.update_sites(dt);
        if !self.punished {
            self.director(dt);
            self.update_stage(dt);
            self.update_event(dt);
        }
        self.levels();
        self.cleanup();
        if self.active_count() > 0 && self.players.iter().all(|p| !p.active || p.downed) {
            self.over = true;
            self.ev(ev::GAME_OVER, V3::ZERO, V3::ZERO, 0);
        }
    }

    pub(crate) fn ev(&mut self, kind: u8, a: V3, b: V3, v: u16) {
        if self.events.len() < MAX_EVENTS {
            self.events.push(Event { kind, a, b, v });
        }
    }

    pub(crate) fn cleanup(&mut self) {
        self.enemies.retain(|e| e.hp > 0.0);
        self.projs.retain(|p| p.life > 0.0);
        self.hazards.retain(|h| h.life > 0.0);
    }

    pub(crate) fn new_id(&mut self) -> u16 {
        let id = self.next_id;
        self.next_id = self.next_id.wrapping_add(1).max(1);
        id
    }

    fn update_players(&mut self, dt: f32) {
        let alive: Vec<V3> = self.players.iter().filter(|p| p.alive()).map(|p| p.pos).collect();
        let revive = self.difficulty().revive && !self.punished;
        let mut revived = Vec::new();
        for (i, p) in self.players.iter_mut().enumerate() {
            if !p.active {
                continue;
            }
            p.speed = p.pos.dist_flat(p.prev_pos) / dt.max(1e-3);
            p.prev_pos = p.pos;
            if p.downed {
                let helped = revive && alive.iter().any(|a| a.dist_flat(p.pos) < REVIVE_RANGE);
                p.revive = if helped {
                    p.revive + dt
                } else {
                    (p.revive - dt).max(0.0)
                };
                if p.revive >= REVIVE_TIME {
                    p.downed = false;
                    p.revive = 0.0;
                    p.hp = p.stats.max_hp * 0.5;
                    revived.push((i, p.pos));
                }
            } else {
                p.hurt_cd = (p.hurt_cd - dt).max(0.0);
                p.hp = (p.hp + p.stats.regen * dt).min(p.stats.max_hp);
                p.energy = (p.energy + ENERGY_REGEN * (1.0 + p.stats.dodge) * dt).min(ENERGY_MAX);
                p.protect = (p.protect - dt).max(0.0);
                p.protect_cd = (p.protect_cd - dt).max(0.0);
                let opened = !p.cards.is_empty() && !p.had_cards;
                p.had_cards = !p.cards.is_empty();
                if opened && p.protect_cd <= 0.0 {
                    p.protect = ROLL_PROTECT;
                    p.protect_cd = PROTECT_COOLDOWN;
                }
            }
        }
        for (i, pos) in revived {
            self.ev(ev::REVIVE, pos, V3::ZERO, i as u16);
        }
        for i in 0..self.players.len() {
            let p = &mut self.players[i];
            if p.combo > 0 {
                p.combo_left -= dt;
                if p.combo_left <= 0.0 {
                    let (n, g, pos) = (p.combo, p.combo_gold, p.pos);
                    p.combo = 0;
                    p.combo_gold = 0;
                    self.ev(ev::COMBO_END, pos, v3(n as f32, g as f32, 0.0), i as u16);
                }
            }
            let p = &mut self.players[i];
            if p.curse > 0.0 {
                let pos = p.pos;
                if p.downed || !p.active {
                    p.curse = 0.0;
                    self.ev(ev::CURSE, pos, v3(2.0, 0.0, 0.0), i as u16);
                } else {
                    p.curse -= dt;
                    if p.curse <= 0.0 {
                        p.curse = 0.0;
                        p.gold += p.curse_pay;
                        let pay = p.curse_pay as f32;
                        self.ev(ev::CURSE, pos, v3(1.0, pay, 0.0), i as u16);
                    }
                }
            }
        }
    }

    pub fn hurt_player(&mut self, pid: usize, dmg: f32) {
        let p = &mut self.players[pid];
        if !p.alive() || p.hurt_cd > 0.0 || p.protected() {
            return;
        }
        p.hurt_cd = HURT_IFRAMES;
        let d = dmg * (1.0 - p.stats.armor);
        p.hp -= d;
        let pos = p.pos;
        let downed = p.hp <= 0.0;
        if downed {
            p.hp = 0.0;
            p.downed = true;
            p.revive = 0.0;
            p.cards.clear();
        }
        self.ev(ev::HURT, pos, V3::ZERO, pid as u16);
        if downed {
            self.ev(ev::DOWNED, pos, V3::ZERO, pid as u16);
        }
    }

    pub(crate) fn drop_pickup(&mut self, kind: u8, pos: V3, value: f32) {
        let pos = v3(pos.x + self.rng.range(-0.6, 0.6), 0.0, pos.z + self.rng.range(-0.6, 0.6));
        if self.pickups.len() >= MAX_PICKUPS && kind == K_XP {
            // Too many gems on the floor: fold the value into an existing one.
            let i = self.rng.below(self.pickups.len());
            self.pickups[i].value += value;
            return;
        }
        let pos = self.map.collide(pos, 0.3);
        let g = self.map.ground(pos.x, pos.z);
        self.pickups.push(Pickup {
            kind,
            pos: v3(g.x, g.y.max(self.map.water) + 0.4, g.z),
            value,
            target: NONE,
        });
    }

    // ------------------------------------------------------------------ pickups & sites

    fn update_pickups(&mut self, dt: f32) {
        let mut collected: Vec<(usize, usize)> = Vec::new();
        for (ki, k) in self.pickups.iter_mut().enumerate() {
            if k.target != NONE && !self.players[k.target as usize].alive() {
                k.target = NONE;
            }
            if k.target == NONE {
                // Whoever gets close first owns it.
                for (pid, p) in self.players.iter().enumerate() {
                    if p.alive() && p.pos.dist_flat(k.pos) < MAGNET_RADIUS * p.stats.magnet && (p.pos.y - k.pos.y).abs() < 6.0 {
                        k.target = pid as u8;
                        break;
                    }
                }
            }
            if k.target != NONE {
                let to = self.players[k.target as usize].pos + v3(0.0, 0.6, 0.0) - k.pos;
                let d = to.len();
                if d < PICKUP_RADIUS {
                    collected.push((ki, k.target as usize));
                } else {
                    k.pos += to * ((22.0 * dt) / d).min(1.0);
                }
            }
        }
        for &(ki, pid) in collected.iter().rev() {
            let k = self.pickups.swap_remove(ki);
            let at = k.pos;
            let p = &mut self.players[pid];
            match k.kind {
                K_XP => p.xp += k.value * p.stats.xp,
                K_COIN => {
                    let base = (k.value * p.stats.gold).round().max(1.0);
                    let got = (base * p.combo_mult()).round() as u32;
                    p.combo_gold += got - base as u32;
                    p.gold += got;
                }
                K_HEAL => p.hp = (p.hp + k.value).min(p.stats.max_hp),
                K_MAGNET => {
                    for g in self.pickups.iter_mut().filter(|g| g.kind == K_XP) {
                        g.target = pid as u8;
                    }
                }
                _ => {}
            }
            if k.kind != K_XP {
                self.ev(ev::PICKUP, at, V3::ZERO, k.kind as u16);
            }
        }
    }

    fn update_sites(&mut self, dt: f32) {
        // Charge shrines: stand inside to fill; everyone inside gets a stat.
        let mut done = Vec::new();
        for (si, s) in self.shrines.iter_mut().enumerate() {
            if s.used {
                continue;
            }
            if s.kind == S_CHALLENGE {
                continue;
            }
            if s.kind != S_CHARGE {
                continue;
            }
            let inside: Vec<usize> = self
                .players
                .iter()
                .enumerate()
                .filter(|(_, p)| p.alive() && p.pos.dist_flat(s.pos) < SHRINE_RADIUS)
                .map(|(i, _)| i)
                .collect();
            s.charge = if inside.is_empty() {
                (s.charge - dt).max(0.0)
            } else {
                s.charge + dt
            };
            if s.charge >= SHRINE_CHARGE {
                s.used = true;
                done.push((si, inside));
            }
        }
        for (si, inside) in done {
            let at = self.shrines[si].pos;
            for pid in inside {
                let id = self.rng.below(TOME_COUNT as usize) as u8;
                let r = rarity_roll(&mut self.rng, self.players[pid].stats.luck, 0);
                let p = &mut self.players[pid];
                apply_tome(&mut p.stats, id, RARITY_MULT[r as usize] * 0.5, &mut p.hp);
                self.ev(ev::SHRINE, at, v3(id as f32, r as f32, 0.0), pid as u16);
            }
        }
        // Challenge shrines: wave cleared → free chest.
        let alive: Vec<u16> = self.enemies.iter().filter(|e| e.hp > 0.0).map(|e| e.id).collect();
        let mut cleared = Vec::new();
        for s in self.shrines.iter_mut().filter(|s| s.kind == S_CHALLENGE && !s.wave.is_empty()) {
            s.wave.retain(|id| alive.contains(id));
            if s.wave.is_empty() {
                cleared.push(s.pos);
            }
        }
        for at in cleared {
            self.chests.push(Chest { pos: at + v3(0.0, 0.0, 2.0), free: true, tier: 1 });
            self.ev(ev::CHALLENGE, at, V3::ZERO, 0);
        }
        // Chests respawn somewhere else while below the target count.
        if self.phase == PHASE_FIELD {
            let want = CHESTS_BASE + CHESTS_PER_PLAYER * self.active_count().saturating_sub(1);
            if self.chests.iter().filter(|c| !c.free).count() < want {
                self.chest_timer -= dt;
                if self.chest_timer <= 0.0 {
                    self.chest_timer = self.rng.range(CHEST_RESPAWN.0, CHEST_RESPAWN.1);
                    self.place_chest();
                }
            }
            self.heal_timer -= dt;
            if self.heal_timer <= 0.0 {
                self.heal_timer = HEAL_RESPAWN;
                if self.heal_count() < FIELD_HEALS {
                    self.place_heal();
                }
            }
        }
    }

    pub(crate) fn heal_count(&self) -> usize {
        self.pickups.iter().filter(|k| k.kind == K_HEAL).count()
    }

    fn place_heal(&mut self) {
        let p = self.map.random_spot(&mut self.rng, map::PLAZA_RADIUS, self.map.radius - 6.0);
        self.drop_pickup(K_HEAL, p, FIELD_HEAL_VALUE);
    }

    fn place_chest(&mut self) {
        for _ in 0..10 {
            let p = self.map.random_spot(&mut self.rng, map::PLAZA_RADIUS + 6.0, self.map.radius - 8.0);
            if self.players.iter().filter(|q| q.active).all(|q| q.pos.dist_flat(p) > 15.0)
                && self.chests.iter().all(|c| c.pos.dist_flat(p) > 20.0)
            {
                let total: u32 = CHEST_TIERS.iter().map(|t| t.0).sum();
                let mut r = self.rng.below(total as usize) as u32;
                let tier = CHEST_TIERS.iter().position(|t| r < t.0 || { r -= t.0; false }).unwrap_or(0) as u8;
                self.chests.push(Chest { pos: p, free: false, tier });
                return;
            }
        }
    }

    // ------------------------------------------------------------------ stages & boss arena

    /// Fresh field contents: chests and shrines at random spots.
    fn populate_field(&mut self) {
        self.reset_event();
        self.chests.clear();
        self.shrines.clear();
        let want = CHESTS_BASE + CHESTS_PER_PLAYER * self.active_count().saturating_sub(1);
        for _ in 0..want {
            self.place_chest();
        }
        for _ in 0..FIELD_HEALS {
            self.place_heal();
        }
        // Relic caches: free chests on the highest ground far from the plaza, a reason to roam (pads, glider).
        for _ in 0..RELIC_CACHES + self.active_count() / 2 {
            let mut best: Option<V3> = None;
            for _ in 0..24 {
                let p = self.map.random_spot(&mut self.rng, self.map.radius * 0.55, self.map.radius - 14.0);
                if self.chests.iter().all(|c| c.pos.dist_flat(p) > if c.free { 25.0 } else { 6.0 }) && best.is_none_or(|b| p.y > b.y) {
                    best = Some(p);
                }
            }
            if let Some(p) = best {
                self.chests.push(Chest { pos: p, free: true, tier: 1 + (self.rng.f() < 0.3) as u8 });
            }
        }
        let slots = 1 + (self.rng.f() < 0.5) as usize;
        let kinds = [S_CHARGE, S_CHARGE, S_CHALLENGE, S_GREED, S_FOUNTAIN, S_FOUNTAIN, S_SLOT, S_SLOT];
        for &kind in &kinds[..6 + slots] {
            let pos = self.map.random_spot(&mut self.rng, 25.0, self.map.radius - 10.0);
            self.shrines.push(Shrine {
                kind,
                pos,
                charge: 0.0,
                used: false,
                wave: Vec::new(),
                spins: 0,
                ready_at: 0.0,
            });
        }
        self.chest_timer = self.rng.range(CHEST_RESPAWN.0, CHEST_RESPAWN.1);
    }

    /// A fresh field of `biome` (tests and debug tools).
    pub fn new_field(&mut self, biome: u8) {
        let seed = self.rng.next_u32();
        self.switch_map(Map::new(seed, biome), 3.0);
        self.phase = PHASE_FIELD;
        self.populate_field();
    }

    /// Swap the map and move every player onto it around `center` at `radius`.
    fn switch_map(&mut self, map: Map, radius: f32) {
        self.nav = Nav::new(&map);
        self.map = map;
        self.map_seq = self.map_seq.wrapping_add(1);
        self.enemies.clear();
        // A wave cut short by a map change is not "cleared".
        self.swarm_pending = None;
        self.swarm_wave.clear();
        self.projs.clear();
        self.hazards.clear();
        self.pickups.clear();
        self.chests.clear();
        self.shrines.clear();
        self.altar = 0.0;
        let ids: Vec<usize> = (0..self.players.len()).filter(|&i| self.players[i].active).collect();
        let n = ids.len().max(1) as f32;
        for (k, i) in ids.into_iter().enumerate() {
            let a = k as f32 / n * std::f32::consts::TAU + 0.4;
            let pos = self.map.ground(a.cos() * radius, a.sin() * radius);
            let p = &mut self.players[i];
            p.pos = pos;
            p.prev_pos = pos;
            p.spawn_seq = p.spawn_seq.wrapping_add(1);
        }
        self.ev(ev::TELEPORT, V3::ZERO, V3::ZERO, self.map_seq);
    }

    fn update_stage(&mut self, dt: f32) {
        // Mini-boss halfway through the boss clock, near a random living player.
        let mid = self.boss_after * SENTINEL_AT;
        if self.phase == PHASE_FIELD && self.stage_time >= mid && self.stage_time - dt < mid {
            let alive: Vec<V3> = self.players.iter().filter(|p| p.alive()).map(|p| p.pos).collect();
            if !alive.is_empty() {
                let around = alive[self.rng.below(alive.len())];
                for _ in 0..8 {
                    let a = self.rng.range(0.0, std::f32::consts::TAU);
                    if let Some(id) = self.spawn_enemy(SENTINEL, around + v3(a.cos() * 18.0, 0.0, a.sin() * 18.0), false) {
                        let at = self.enemies.iter().find(|e| e.id == id).map_or(around, |e| e.pos);
                        self.ev(ev::MINIBOSS, at, V3::ZERO, SENTINEL as u16);
                        break;
                    }
                }
            }
        }
        if self.phase == PHASE_FIELD {
            if !self.altar_ready() {
                self.altar = 0.0;
                return;
            }
            if self.altar == 0.0 {
                self.ev(ev::ALTAR, V3::ZERO, V3::ZERO, (self.bosses_killed + 1) as u16);
            }
            self.altar += dt;
            if self.altar >= BOSS_TELEPORT_DELAY {
                let seed = self.rng.next_u32();
                self.switch_map(Map::new(seed, map::ARENA), 30.0);
                self.phase = PHASE_ARENA;
                self.boss_time = 0.0;
                let prev = self.next_boss;
                while self.next_boss == prev {
                    self.next_boss = BOSSES[self.rng.below(BOSSES.len())];
                }
                let kind = self.next_boss;
                self.boss_warn = BOSS_WARN_TIME;
                self.ev(ev::BOSS_WARN, V3::ZERO, V3::ZERO, kind as u16);
            }
        } else if self.exit_timer <= 0.0 && self.boss().is_some() {
            self.boss_time += dt;
        } else if self.exit_timer > 0.0 {
            // Boss chests still closed: hold the countdown (capped) so nobody loses their reward.
            if self.chests.iter().any(|c| c.free) && self.exit_hold < BOSS_CHEST_WAIT {
                self.exit_hold += dt;
                return;
            }
            self.exit_timer -= dt;
            if self.exit_timer <= 0.0 {
                self.next_stage();
            }
        }
    }

    fn next_stage(&mut self) {
        self.stage += 1;
        let seed = self.rng.next_u32();
        let biome = map::FIELD_BIOMES[self.rng.below(map::FIELD_BIOMES.len())];
        self.switch_map(Map::new(seed, biome), 3.0);
        self.phase = PHASE_FIELD;
        self.stage_time = 0.0;
        self.greed = 0.0;
        self.swarm_timer = 0.0;
        self.score += SCORE_PER_STAGE * self.stage as f64 * self.difficulty().score as f64;
        let revive = self.difficulty().revive;
        for p in self.players.iter_mut().filter(|p| p.active) {
            p.rerolls = 0;
            if p.downed && revive {
                p.downed = false;
                p.revive = 0.0;
                p.hp = p.stats.max_hp * 0.5;
            }
        }
        self.populate_field();
        self.ev(ev::STAGE_CLEAR, V3::ZERO, V3::ZERO, self.stage as u16);
    }

    /// Called by combat when the arena boss dies.
    pub(crate) fn boss_defeated(&mut self, pos: V3, kind: u8) {
        let tier = self.bosses_killed + 1;
        self.bosses_killed += 1;
        self.score += SCORE_PER_BOSS_TIER * tier as f64 * self.difficulty().score as f64;
        let n = self.active_count().max(1);
        for k in 0..20 * n {
            let a = k as f32 * 0.7;
            let r = 1.0 + k as f32 * 0.12;
            self.drop_pickup(K_XP, pos + v3(a.cos() * r, 0.0, a.sin() * r), 3.0 + 2.0 * tier as f32);
        }
        for _ in 0..3 * n {
            self.drop_pickup(K_COIN, pos, 8.0 * tier as f32);
        }
        for p in self.players.iter_mut().filter(|p| p.active) {
            p.queue.push(Offer { floor: 2, luck: 0.5, chest: false, cards: 0 });
        }
        // Minions die with their master.
        for e in self.enemies.iter_mut() {
            e.hp = 0.0;
        }
        // One free reward chest per player, in a ring where the boss fell.
        for k in 0..n {
            let a = k as f32 / n as f32 * std::f32::consts::TAU;
            let at = self.map.ground(pos.x + a.cos() * 3.0, pos.z + a.sin() * 3.0);
            self.chests.push(Chest { pos: at, free: true, tier: 2 });
        }
        self.exit_timer = STAGE_EXIT_DELAY;
        self.exit_hold = 0.0;
        self.ev(ev::BOSS_DEAD, pos, V3::ZERO, kind as u16);
    }

    // ------------------------------------------------------------------ levels & cards

    pub fn xp_needed(&self, pid: usize) -> f32 {
        xp_needed(self.players.get(pid).map_or(1, |p| p.level))
    }

    fn levels(&mut self) {
        for pid in 0..self.players.len() {
            loop {
                let p = &mut self.players[pid];
                if !p.active {
                    break;
                }
                let need = xp_needed(p.level);
                if p.xp < need {
                    break;
                }
                p.xp -= need;
                p.level += 1;
                p.queue.push(Offer { floor: 0, luck: 0.0, chest: false, cards: 0 });
                let (lv, pos) = (p.level, p.pos);
                self.ev(ev::LEVEL, pos, V3::ZERO, (pid as u16) << 12 | lv.min(4095) as u16);
            }
        }
        self.roll_pending();
    }

    fn roll_pending(&mut self) {
        for pid in 0..self.players.len() {
            let p = &self.players[pid];
            if !p.alive() || !p.cards.is_empty() || p.queue.is_empty() {
                continue;
            }
            let offer = p.queue[0];
            let cards = self.roll_cards(pid, offer);
            self.players[pid].cards = cards;
        }
    }

    /// Random choices that respect unlocked slots and per-level skill caps.
    pub fn roll_cards(&mut self, pid: usize, offer: Offer) -> Vec<Card> {
        let p = &self.players[pid];
        let (wcap, tcap) = (weapon_cap(p.level), tome_cap(p.level));
        let mut pool: Vec<(u8, u8)> = Vec::new();
        for k in 0..WEAPON_COUNT {
            match p.weapons.iter().find(|w| w.kind == k) {
                Some(w) if w.level < wcap => pool.push((0, k)),
                Some(w) if w.level >= MAX_WEAPON_LEVEL && w.evo < MAX_EVO => pool.push((4, k)),
                None if p.weapons.len() < p.weapon_slots() => pool.push((0, k)),
                _ => {}
            }
        }
        for t in 0..TOME_COUNT {
            match p.tomes.iter().find(|x| x.0 == t) {
                Some(x) if x.1 < tcap => pool.push((1, t)),
                None if p.tomes.len() < p.tome_slots() => pool.push((1, t)),
                _ => {}
            }
        }
        let luck = p.stats.luck + offer.luck;
        let choices = if offer.cards > 0 { offer.cards as usize } else { CARD_CHOICES + (luck >= 1.0) as usize };
        for i in (1..pool.len()).rev() {
            let j = self.rng.below(i + 1);
            pool.swap(i, j);
        }
        let mut cards: Vec<Card> = pool
            .into_iter()
            .take(choices)
            .enumerate()
            .map(|(i, (kind, id))| Card {
                kind,
                id,
                // Chest offers: the tier/pity/jackpot floor is for one card; the rest roll as usual.
                rarity: rarity_roll(&mut self.rng, luck, if offer.cards > 0 && i > 0 { 0 } else { offer.floor }),
                q: self.rng.below(256) as u8,
            })
            .collect();
        // Sometimes one choice is a blessing (one-off bonus, uses no slot) for variety; never the floored card.
        if cards.len() > (offer.cards > 0) as usize && self.rng.f() < BLESSING_CHANCE {
            let last = cards.len() - 1;
            cards[last].kind = 3;
            cards[last].id = self.rng.below(BLESSING_COUNT as usize) as u8;
        }
        // An evolution always comes with its "keep" twin, so the player picks the path.
        if let Some(e) = cards.iter().find(|c| c.kind == 4).copied() {
            cards.push(Card { kind: 5, ..e });
        }
        if cards.is_empty() {
            cards.push(Card {
                kind: 2,
                id: 0,
                rarity: offer.floor,
                q: 128,
            });
        }
        if offer.chest && cards.iter().any(|c| c.rarity >= 2) {
            self.players[pid].pity = 0;
        }
        cards
    }

    fn apply_card(&mut self, pid: usize, c: Card) {
        let m = c.mult();
        let p = &mut self.players[pid];
        match c.kind {
            0 => {
                let room = p.weapons.len() < p.weapon_slots();
                let cap = weapon_cap(p.level);
                match p.weapons.iter_mut().find(|w| w.kind == c.id) {
                    Some(w) => {
                        w.level = (w.level + 1).min(cap.max(w.level));
                        w.power += 0.35 * m;
                    }
                    None if room => p.weapons.push(Weapon {
                        kind: c.id,
                        level: 1,
                        power: 1.0 + 0.15 * c.rarity as f32,
                        timer: 0.3,
                        evo: 0,
                    }),
                    None => {}
                }
            }
            4 => {
                if let Some(w) = p.weapons.iter_mut().find(|w| w.kind == c.id) {
                    w.evo = (w.evo + 1).min(MAX_EVO);
                }
            }
            5 => {
                if let Some(w) = p.weapons.iter_mut().find(|w| w.kind == c.id) {
                    w.power *= 1.0 + 0.1 * m;
                }
            }
            1 => {
                let room = p.tomes.len() < p.tome_slots();
                match p.tomes.iter_mut().find(|x| x.0 == c.id) {
                    Some(x) => x.1 = (x.1 + 1).min(MAX_TOME_LEVEL),
                    None if room => p.tomes.push((c.id, 1)),
                    None => return,
                }
                apply_tome(&mut p.stats, c.id, m, &mut p.hp);
            }
            3 => match c.id {
                B_GOLD => p.gold += ((20 + 10 * self.stage) as f32 * m) as u32,
                B_MAXHP => {
                    p.stats.max_hp += 10.0 * m;
                    p.hp += 10.0 * m;
                }
                B_MAGNET => {
                    for g in self.pickups.iter_mut().filter(|g| g.kind == K_XP || g.kind == K_COIN) {
                        g.target = pid as u8;
                    }
                }
                _ => p.hp = p.stats.max_hp,
            },
            _ => {
                p.hp = p.stats.max_hp;
                p.gold += 10 + 5 * self.stage;
            }
        }
    }

    /// Spawn point check used by combat: inside, and dry unless the kind flies.
    pub(crate) fn spawnable(&self, p: V3, kind: u8) -> bool {
        p.len_flat() < self.map.radius - 3.0 && (is_flyer(kind) || self.map.dry(p.x, p.z, 0.0))
    }

    pub(crate) fn map_ground(&self, x: f32, z: f32) -> V3 {
        self.map.ground(x, z)
    }
}
