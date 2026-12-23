//! Compact little-endian binary protocol shared by client and server.
use crate::math::{v3, V3};
use crate::config::*;
use crate::content::{H_LASER, H_MARK};
use crate::world::{Card, Event, Stats, World, S_SLOT};

const Q: f32 = 50.0; // position quantum: 2 cm

pub struct W(pub Vec<u8>);
impl W {
    fn u8(&mut self, v: u8) {
        self.0.push(v);
    }
    fn u16(&mut self, v: u16) {
        self.0.extend_from_slice(&v.to_le_bytes());
    }
    fn u32(&mut self, v: u32) {
        self.0.extend_from_slice(&v.to_le_bytes());
    }
    fn f32(&mut self, v: f32) {
        self.0.extend_from_slice(&v.to_le_bytes());
    }
    fn q(&mut self, v: f32) {
        self.0
            .extend_from_slice(&((v * Q).round().clamp(-32768.0, 32767.0) as i16).to_le_bytes());
    }
    fn qv(&mut self, p: V3) {
        self.q(p.x);
        self.q(p.y);
        self.q(p.z);
    }
    fn fv(&mut self, p: V3) {
        self.f32(p.x);
        self.f32(p.y);
        self.f32(p.z);
    }
    fn str(&mut self, s: &str) {
        let b = &s.as_bytes()[..s.len().min(64)];
        self.u8(b.len() as u8);
        self.0.extend_from_slice(b);
    }
}

pub struct R<'a> {
    b: &'a [u8],
    i: usize,
}
impl<'a> R<'a> {
    pub fn new(b: &'a [u8]) -> Self {
        R { b, i: 0 }
    }
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        let s = self.b.get(self.i..self.i + n)?;
        self.i += n;
        Some(s)
    }
    fn u8(&mut self) -> Option<u8> {
        Some(self.take(1)?[0])
    }
    fn u16(&mut self) -> Option<u16> {
        Some(u16::from_le_bytes(self.take(2)?.try_into().ok()?))
    }
    fn u32(&mut self) -> Option<u32> {
        Some(u32::from_le_bytes(self.take(4)?.try_into().ok()?))
    }
    fn f32(&mut self) -> Option<f32> {
        Some(f32::from_le_bytes(self.take(4)?.try_into().ok()?))
    }
    fn q(&mut self) -> Option<f32> {
        Some(i16::from_le_bytes(self.take(2)?.try_into().ok()?) as f32 / Q)
    }
    fn qv(&mut self) -> Option<V3> {
        Some(v3(self.q()?, self.q()?, self.q()?))
    }
    fn fv(&mut self) -> Option<V3> {
        Some(v3(self.f32()?, self.f32()?, self.f32()?))
    }
    fn str(&mut self) -> Option<String> {
        let n = self.u8()? as usize;
        Some(String::from_utf8_lossy(self.take(n)?).into_owned())
    }
}

// ---------------------------------------------------------------- client -> server

#[derive(Clone, Debug, PartialEq)]
pub enum C2S {
    Hello { name: String, weapon: u8 },
    State { pos: V3, yaw: f32, flags: u8 },
    Pick(u8),
    Interact,
    /// boss_after: the room's boss interval in seconds.
    Start { boss_after: u16, diff: u8 },
    /// Round-trip probe: the server echoes `t` back as S2C::Pong.
    Ping(f32),
    Slam(f32),
    Reroll,
}

pub fn encode_c2s(m: &C2S) -> Vec<u8> {
    let mut w = W(Vec::with_capacity(32));
    match m {
        C2S::Hello { name, weapon } => {
            w.u8(1);
            w.str(name);
            w.u8(*weapon);
        }
        C2S::State { pos, yaw, flags } => {
            w.u8(2);
            w.fv(*pos);
            w.f32(*yaw);
            w.u8(*flags);
        }
        C2S::Pick(i) => {
            w.u8(3);
            w.u8(*i);
        }
        C2S::Interact => w.u8(4),
        C2S::Start { boss_after, diff } => {
            w.u8(5);
            w.u16(*boss_after);
            w.u8(*diff);
        }
        C2S::Ping(t) => {
            w.u8(8);
            w.f32(*t);
        }
        C2S::Slam(p) => {
            w.u8(6);
            w.f32(*p);
        }
        C2S::Reroll => w.u8(7),
    }
    w.0
}

pub fn decode_c2s(b: &[u8]) -> Option<C2S> {
    let mut r = R::new(b);
    Some(match r.u8()? {
        1 => C2S::Hello {
            name: r.str()?,
            weapon: r.u8()?,
        },
        2 => C2S::State {
            pos: r.fv()?,
            yaw: r.f32()?,
            flags: r.u8()?,
        },
        3 => C2S::Pick(r.u8()?),
        4 => C2S::Interact,
        5 => C2S::Start { boss_after: r.u16()?, diff: r.u8()? },
        8 => C2S::Ping(r.f32()?),
        6 => C2S::Slam(r.f32()?),
        7 => C2S::Reroll,
        _ => return None,
    })
}

// ---------------------------------------------------------------- server -> client

#[derive(Clone, Debug, Default, PartialEq)]
pub struct SnapPlayer {
    pub id: u8,
    pub name: String,
    pub pos: V3,
    pub yaw: f32,
    pub flags: u8,
    pub downed: bool,
    pub hp: f32,
    pub max_hp: f32,
    pub revive: f32,
    pub area: f32,
    pub proj: u8,
    pub kills: u32,
    pub level: u32,
    /// Bumped when the server moved this player (spawn / teleport).
    pub spawn_seq: u8,
    pub weapons: Vec<(u8, u8)>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct SnapEnemy {
    pub id: u16,
    pub kind: u8,
    pub elite: bool,
    pub slowed: bool,
    pub state: u8,
    pub affix: u8,
    pub pos: V3,
    pub hp: f32,
}

/// Projectile, hazard or pickup.
#[derive(Clone, Debug, PartialEq)]
pub struct SnapThing {
    /// Only projectiles carry an id (for interpolation); 0 otherwise.
    pub id: u16,
    pub kind: u8,
    pub pos: V3,
    pub r: f32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct SnapChest {
    pub pos: V3,
    pub free: bool,
    pub tier: u8,
}

#[derive(Clone, Debug, PartialEq)]
pub struct SnapShrine {
    pub kind: u8,
    pub pos: V3,
    pub used: bool,
    pub charge: f32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Me {
    pub id: u8,
    pub level: u32,
    pub xp: f32,
    pub xp_need: f32,
    pub gold: u32,
    pub chest_cost: u32,
    pub reroll_cost: u32,
    pub weapon_slots: u8,
    pub tome_slots: u8,
    pub weapon_cap: u8,
    pub tome_cap: u8,
    pub stats: Stats,
    pub weapons: Vec<(u8, u8)>,
    pub tomes: Vec<(u8, u8)>,
    pub cards: Vec<Card>,
    pub queued: u8,
    pub combo: u16,
    /// Share of the combo window left, 0..1.
    pub combo_left: f32,
    pub pity: u8,
    /// Seconds left on a skull curse.
    pub curse: u8,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Snapshot {
    pub time: f32,
    pub stage_time: f32,
    pub started: bool,
    pub over: bool,
    pub phase: u8,
    pub map_seed: u32,
    pub biome: u8,
    pub map_seq: u16,
    pub stage: u32,
    pub score: u32,
    pub kills: u32,
    pub bosses: u32,
    pub boss_warn: f32,
    /// Level the team needs for the next boss.
    /// Seconds until the boss call.
    pub boss_in: u32,
    pub diff: u8,
    pub altar_ready: bool,
    /// 0..1
    pub altar: f32,
    pub exit_timer: f32,
    /// Current enemy strength multiplier (HUD "danger").
    pub mult: f32,
    /// Map event (EVT_*), seconds left (warning included), wind angle.
    pub event: u8,
    pub event_t: f32,
    pub event_dir: f32,
    /// (kind, hp, max hp)
    pub boss: Option<(u8, f32, f32)>,
    pub players: Vec<SnapPlayer>,
    pub enemies: Vec<SnapEnemy>,
    pub projs: Vec<SnapThing>,
    pub hazards: Vec<SnapThing>,
    pub pickups: Vec<SnapThing>,
    pub chests: Vec<SnapChest>,
    pub shrines: Vec<SnapShrine>,
    pub events: Vec<Event>,
    pub me: Option<Me>,
}

pub const S_WELCOME: u8 = 1;
pub const S_SNAP: u8 = 2;
pub const S_FULL: u8 = 3;
pub const S_PONG: u8 = 4;

#[derive(Clone, Debug, PartialEq)]
pub enum S2C {
    Welcome(u8),
    Full,
    Snap(Box<Snapshot>),
    Pong(f32),
}

pub fn encode_welcome(pid: u8) -> Vec<u8> {
    vec![S_WELCOME, pid]
}
pub fn encode_full() -> Vec<u8> {
    vec![S_FULL]
}
pub fn encode_pong(t: f32) -> Vec<u8> {
    let mut v = vec![S_PONG];
    v.extend_from_slice(&t.to_le_bytes());
    v
}

fn u8f(v: f32) -> u8 {
    (v * 255.0).clamp(0.0, 255.0) as u8
}

/// Snapshot of `world` as seen by player `me` (None = spectator: everything).
/// Enemies, projectiles, hazards and pickups are limited to INTEREST_RADIUS around `me`.
pub fn encode_snapshot(world: &World, me: Option<usize>) -> Vec<u8> {
    let mut w = W(Vec::with_capacity(4096));
    let eye = me.and_then(|i| world.players.get(i)).filter(|p| p.active).map(|p| p.pos);
    let seen = |p: V3| eye.is_none_or(|e| e.dist2_flat(p) < INTEREST_RADIUS * INTEREST_RADIUS);
    w.u8(S_SNAP);
    w.f32(world.time);
    w.f32(world.stage_time);
    w.u8(world.started as u8 | (world.over as u8) << 1 | (world.altar_ready() as u8) << 2 | world.phase << 4);
    w.u32(world.map.seed);
    w.u8(world.map.biome);
    w.u16(world.map_seq);
    w.u16(world.stage.min(65535) as u16);
    w.u32(world.score.min(u32::MAX as f64) as u32);
    w.u32(world.kills);
    w.u16(world.bosses_killed.min(65535) as u16);
    w.f32(world.boss_warn);
    w.u16(world.boss_in().ceil().min(65535.0) as u16);
    w.u8(world.diff);
    w.u8(u8f(world.altar / BOSS_TELEPORT_DELAY));
    w.f32(world.exit_timer.max(0.0));
    w.f32(world.mult());
    w.u8(world.event);
    w.f32(world.event_t);
    w.f32(world.event_dir);
    match world.boss() {
        Some(b) => {
            w.u8(1);
            w.u8(b.kind);
            w.f32(b.hp.max(0.0));
            w.f32(b.max_hp);
        }
        None => w.u8(0),
    }

    let ps: Vec<_> = world.players.iter().enumerate().filter(|(_, p)| p.active).collect();
    w.u8(ps.len() as u8);
    for (i, p) in ps {
        w.u8(i as u8);
        w.str(&p.name);
        w.fv(p.pos);
        w.f32(p.yaw);
        w.u8(p.flags & 0x3f | (p.protected() as u8) << 6 | (p.downed as u8) << 7);
        w.f32(p.hp);
        w.f32(p.stats.max_hp);
        w.u8(u8f(p.revive / REVIVE_TIME));
        w.f32(p.stats.area);
        w.u8(p.stats.proj);
        w.u32(p.kills);
        w.u16(p.level.min(65535) as u16);
        w.u8(p.spawn_seq);
        w.u8(p.weapons.len() as u8);
        for x in &p.weapons {
            w.u8(x.kind);
            w.u8(x.level | (x.evo << 4));
        }
    }

    // Bosses are always sent (HUD arrow, big silhouette).
    let es: Vec<_> = world
        .enemies
        .iter()
        .filter(|e| e.hp > 0.0 && (crate::content::is_boss(e.kind) || seen(e.pos)))
        .collect();
    w.u16(es.len() as u16);
    for e in es {
        w.u16(e.id);
        w.u8(e.kind);
        // "slowed" also marks a shielded boss (Berlapis): both tint blue on clients.
        w.u8(e.elite as u8 | ((e.slow > 0.0 || e.shield > 0.0) as u8) << 1 | e.state.min(3) << 2);
        // Bosses carry no affix: the byte holds their variation bits (MOD_*) instead.
        w.u8(if crate::content::is_boss(e.kind) { e.mods } else { e.affix });
        w.qv(e.pos);
        w.u8(u8f(e.hp / e.max_hp).max(1));
    }
    let pr: Vec<_> = world.projs.iter().filter(|p| seen(p.pos)).collect();
    w.u16(pr.len() as u16);
    for p in pr {
        w.u16(p.id);
        w.u8(p.kind);
        w.qv(p.pos);
    }
    // Lasers cross the whole map, so everyone gets them.
    let hz: Vec<_> = world.hazards.iter().filter(|h| h.kind == H_LASER || h.kind == H_MARK || seen(h.pos)).collect();
    w.u16(hz.len() as u16);
    for h in hz {
        w.u8(h.kind);
        if h.kind == H_LASER {
            w.qv(v3(h.pos.x, h.vel.x, h.pos.z));
            w.q((h.life - LASER_FIRE).max(0.0));
        } else if h.kind == H_MARK {
            let y = if h.vel.y > 0.0 { h.vel.x + 10.0 * h.vel.y } else { -h.life.max(0.0) };
            w.qv(v3(h.pos.x, y, h.pos.z));
            w.q(h.r);
        } else {
            w.qv(h.pos);
            // A vine that is only marked so far travels with a negative radius.
            w.q(if h.kind == crate::content::H_VINE && h.life > crate::config::VINE_BIND { -h.r } else { h.r });
        }
    }
    let pk: Vec<_> = world.pickups.iter().filter(|k| seen(k.pos)).collect();
    w.u16(pk.len() as u16);
    for k in pk {
        w.u8(k.kind);
        w.qv(k.pos);
    }
    w.u8(world.chests.len().min(255) as u8);
    for c in world.chests.iter().take(255) {
        w.qv(c.pos);
        w.u8(c.free as u8 | c.tier << 1);
    }
    w.u8(world.shrines.len().min(255) as u8);
    for s in world.shrines.iter().take(255) {
        w.u8(s.kind);
        w.qv(s.pos);
        w.u8(s.used as u8);
        // Slot shrines send the share of spins used instead of a charge.
        w.u8(u8f(if s.kind == S_SLOT { s.spins as f32 / SLOT_SPINS as f32 } else { s.charge / SHRINE_CHARGE }));
    }
    w.u16(world.events.len() as u16);
    for e in &world.events {
        w.u8(e.kind);
        w.qv(e.a);
        w.qv(e.b);
        w.u16(e.v);
    }

    match me
        .and_then(|i| world.players.get(i).map(|p| (i, p)))
        .filter(|(_, p)| p.active)
    {
        Some((i, p)) => {
            w.u8(1);
            w.u8(i as u8);
            w.u16(p.level.min(65535) as u16);
            w.f32(p.xp);
            w.f32(xp_needed(p.level));
            w.u32(p.gold);
            w.u32(world.chest_cost(i));
            w.u32(world.reroll_cost(i));
            w.u8(p.weapon_slots() as u8);
            w.u8(p.tome_slots() as u8);
            w.u8(weapon_cap(p.level));
            w.u8(tome_cap(p.level));
            let s = &p.stats;
            for v in [
                s.dmg, s.cd, s.area, s.speed, s.xp, s.max_hp, s.regen, s.magnet, s.crit, s.luck, s.armor, s.jump,
                s.slide, s.gold, s.thorns, s.vamp, s.dodge, s.slayer, s.crit_dmg,
            ] {
                w.f32(v);
            }
            w.u8(s.proj);
            w.u8(p.weapons.len() as u8);
            for x in &p.weapons {
                w.u8(x.kind);
                // Low nibble level, high nibble evolution.
                w.u8(x.level | (x.evo << 4));
            }
            w.u8(p.tomes.len() as u8);
            for &(t, l) in &p.tomes {
                w.u8(t);
                w.u8(l);
            }
            w.u8(p.cards.len() as u8);
            for c in &p.cards {
                w.u8(c.kind);
                w.u8(c.id);
                w.u8(c.rarity);
                w.u8(c.q);
            }
            w.u8(p.queue.len().min(255) as u8);
            w.u16(p.combo.min(65535) as u16);
            w.u8(u8f(p.combo_left / COMBO_WINDOW));
            w.u8(p.pity);
            w.u8(p.curse.ceil() as u8);
        }
        None => w.u8(0),
    }
    w.0
}

fn pairs(r: &mut R) -> Option<Vec<(u8, u8)>> {
    let n = r.u8()?;
    (0..n).map(|_| Some((r.u8()?, r.u8()?))).collect()
}

pub fn decode_s2c(b: &[u8]) -> Option<S2C> {
    let mut r = R::new(b);
    match r.u8()? {
        S_WELCOME => return Some(S2C::Welcome(r.u8()?)),
        S_FULL => return Some(S2C::Full),
        S_PONG => return Some(S2C::Pong(r.f32()?)),
        S_SNAP => {}
        _ => return None,
    }
    let time = r.f32()?;
    let stage_time = r.f32()?;
    let fl = r.u8()?;
    let map_seed = r.u32()?;
    let biome = r.u8()?;
    let map_seq = r.u16()?;
    let stage = r.u16()? as u32;
    let score = r.u32()?;
    let kills = r.u32()?;
    let bosses = r.u16()? as u32;
    let boss_warn = r.f32()?;
    let boss_in = r.u16()? as u32;
    let diff = r.u8()?;
    let altar = r.u8()? as f32 / 255.0;
    let exit_timer = r.f32()?;
    let mult = r.f32()?;
    let (event, event_t, event_dir) = (r.u8()?, r.f32()?, r.f32()?);
    let boss = if r.u8()? == 1 {
        Some((r.u8()?, r.f32()?, r.f32()?))
    } else {
        None
    };

    let n = r.u8()?;
    let mut players = Vec::with_capacity(n as usize);
    for _ in 0..n {
        let id = r.u8()?;
        let name = r.str()?;
        let pos = r.fv()?;
        let yaw = r.f32()?;
        let f = r.u8()?;
        players.push(SnapPlayer {
            id,
            name,
            pos,
            yaw,
            flags: f & 0x7f,
            downed: f & 0x80 != 0,
            hp: r.f32()?,
            max_hp: r.f32()?,
            revive: r.u8()? as f32 / 255.0,
            area: r.f32()?,
            proj: r.u8()?,
            kills: r.u32()?,
            level: r.u16()? as u32,
            spawn_seq: r.u8()?,
            weapons: pairs(&mut r)?,
        });
    }

    let n = r.u16()?;
    let mut enemies = Vec::with_capacity(n as usize);
    for _ in 0..n {
        let id = r.u16()?;
        let kind = r.u8()?;
        let f = r.u8()?;
        enemies.push(SnapEnemy {
            id,
            kind,
            elite: f & 1 != 0,
            slowed: f & 2 != 0,
            state: f >> 2,
            affix: r.u8()?,
            pos: r.qv()?,
            hp: r.u8()? as f32 / 255.0,
        });
    }
    let n = r.u16()?;
    let projs = (0..n)
        .map(|_| {
            Some(SnapThing {
                id: r.u16()?,
                kind: r.u8()?,
                pos: r.qv()?,
                r: 0.0,
            })
        })
        .collect::<Option<Vec<_>>>()?;
    let n = r.u16()?;
    let hazards = (0..n)
        .map(|_| {
            Some(SnapThing {
                id: 0,
                kind: r.u8()?,
                pos: r.qv()?,
                r: r.q()?,
            })
        })
        .collect::<Option<Vec<_>>>()?;
    let n = r.u16()?;
    let pickups = (0..n)
        .map(|_| {
            Some(SnapThing {
                id: 0,
                kind: r.u8()?,
                pos: r.qv()?,
                r: 0.0,
            })
        })
        .collect::<Option<Vec<_>>>()?;
    let n = r.u8()?;
    let chests = (0..n)
        .map(|_| {
            let pos = r.qv()?;
            let b = r.u8()?;
            Some(SnapChest { pos, free: b & 1 != 0, tier: b >> 1 })
        })
        .collect::<Option<Vec<_>>>()?;
    let n = r.u8()?;
    let shrines = (0..n)
        .map(|_| {
            Some(SnapShrine {
                kind: r.u8()?,
                pos: r.qv()?,
                used: r.u8()? != 0,
                charge: r.u8()? as f32 / 255.0,
            })
        })
        .collect::<Option<Vec<_>>>()?;
    let n = r.u16()?;
    let events = (0..n)
        .map(|_| {
            Some(Event {
                kind: r.u8()?,
                a: r.qv()?,
                b: r.qv()?,
                v: r.u16()?,
            })
        })
        .collect::<Option<Vec<_>>>()?;

    let me = if r.u8()? == 1 {
        let id = r.u8()?;
        let level = r.u16()? as u32;
        let xp = r.f32()?;
        let xp_need = r.f32()?;
        let gold = r.u32()?;
        let chest_cost = r.u32()?;
        let reroll_cost = r.u32()?;
        let (weapon_slots, tome_slots, weapon_cap, tome_cap) = (r.u8()?, r.u8()?, r.u8()?, r.u8()?);
        let mut f = [0f32; 19];
        for x in f.iter_mut() {
            *x = r.f32()?;
        }
        let stats = Stats {
            dmg: f[0],
            cd: f[1],
            area: f[2],
            speed: f[3],
            xp: f[4],
            max_hp: f[5],
            regen: f[6],
            magnet: f[7],
            crit: f[8],
            luck: f[9],
            armor: f[10],
            jump: f[11],
            slide: f[12],
            gold: f[13],
            thorns: f[14],
            vamp: f[15],
            dodge: f[16],
            slayer: f[17],
            crit_dmg: f[18],
            // Server-only effects; the HUD stat list does not show them.
            chill: 0.0,
            echo: 0.0,
            execute: 0.0,
            proj: r.u8()?,
        };
        let weapons = pairs(&mut r)?;
        let tomes = pairs(&mut r)?;
        let n = r.u8()?;
        let cards = (0..n)
            .map(|_| {
                Some(Card {
                    kind: r.u8()?,
                    id: r.u8()?,
                    rarity: r.u8()?,
                    q: r.u8()?,
                })
            })
            .collect::<Option<Vec<_>>>()?;
        Some(Me {
            id,
            level,
            xp,
            xp_need,
            gold,
            chest_cost,
            reroll_cost,
            weapon_slots,
            tome_slots,
            weapon_cap,
            tome_cap,
            stats,
            weapons,
            tomes,
            cards,
            queued: r.u8()?,
            combo: r.u16()?,
            combo_left: r.u8()? as f32 / 255.0,
            pity: r.u8()?,
            curse: r.u8()?,
        })
    } else {
        None
    };

    Some(S2C::Snap(Box::new(Snapshot {
        time,
        stage_time,
        started: fl & 1 != 0,
        over: fl & 2 != 0,
        altar_ready: fl & 4 != 0,
        phase: fl >> 4,
        map_seed,
        biome,
        map_seq,
        stage,
        score,
        kills,
        bosses,
        boss_warn,
        boss_in,
        diff,
        altar,
        exit_timer,
        mult,
        event,
        event_t,
        event_dir,
        boss,
        players,
        enemies,
        projs,
        hazards,
        pickups,
        chests,
        shrines,
        events,
        me,
    })))
}
