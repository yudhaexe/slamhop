//! Browser side of SLAMHOP: local movement prediction, offline world, snapshot interpolation.
//! JS only renders what this hands back as flat Float32Arrays.
use std::collections::HashMap;
use std::fmt::Write;

use sim::config::*;
use sim::map::{self, Map};
use sim::math::{v3, V3};
use sim::movement::{self, Body, Input};
use sim::net::{decode_s2c, encode_c2s, encode_snapshot, Snapshot, C2S, S2C};
use sim::world::{Event, World, F_AIR, F_DODGE, F_PROTECTED, F_SLIDING, F_SWIM};
use wasm_bindgen::prelude::*;

const LOCAL_TICK: f32 = 1.0 / 60.0;
const SEND_EVERY: f32 = 1.0 / 30.0;

#[wasm_bindgen]
pub struct Game {
    body: Body,
    /// Current map, regenerated from the snapshot's seed (maps are never sent over the network).
    map: Map,
    map_seq: u16,
    map_changed: bool,
    spawn_seq: Option<u8>,
    input: Input,
    local: Option<World>,
    me: Option<u8>,
    full: bool,
    prev: Option<Snapshot>,
    cur: Option<Snapshot>,
    cur_at: f64,
    interval: f64,
    teleported: bool,
    tick_acc: f32,
    send_acc: f32,
    outbox: Vec<Vec<u8>>,
    events: Vec<Event>,
    yaws: HashMap<u16, f32>,
    prev_enemy: HashMap<u16, V3>,
    prev_proj: HashMap<u16, V3>,
}

fn lerp(a: V3, b: V3, t: f32) -> V3 {
    a + (b - a) * t
}

fn esc(s: &str) -> String {
    s.chars()
        .filter(|c| !c.is_control())
        .flat_map(|c| match c {
            '"' | '\\' => vec!['\\', c],
            _ => vec![c],
        })
        .collect()
}

#[wasm_bindgen]
impl Game {
    /// `offline`: run the whole world in this tab (no server, no leaderboard).
    #[wasm_bindgen(constructor)]
    pub fn new(offline: bool, name: String, weapon: u8, seed: u32) -> Game {
        let mut g = Game {
            body: Body::new(V3::ZERO),
            map: Map::new(seed, map::FOREST),
            map_seq: 0,
            map_changed: false,
            spawn_seq: None,
            input: Input::default(),
            local: None,
            me: None,
            full: false,
            prev: None,
            cur: None,
            cur_at: 0.0,
            interval: 50.0,
            teleported: true,
            tick_acc: 0.0,
            send_acc: 0.0,
            outbox: Vec::new(),
            events: Vec::new(),
            yaws: HashMap::new(),
            prev_enemy: HashMap::new(),
            prev_proj: HashMap::new(),
        };
        if offline {
            let mut w = World::new(seed);
            w.pause_on_cards = true;
            let id = w.add_player(&name, weapon).unwrap_or(0);
            g.body = Body::new(w.players[id].pos);
            g.me = Some(id as u8);
            g.interval = (LOCAL_TICK * 1000.0) as f64;
            g.local = Some(w);
        } else {
            g.outbox.push(encode_c2s(&C2S::Hello { name, weapon }));
        }
        g
    }

    pub fn set_input(&mut self, fwd: f32, right: f32, yaw: f32, jump: bool, slide: bool, sprint: bool, dodge: bool) {
        self.input = Input { fwd, right, yaw, jump, slide, walk: !sprint, dodge };
    }

    fn send(&mut self, m: C2S) {
        match (&mut self.local, self.me) {
            (Some(w), Some(me)) => {
                let me = me as usize;
                match m {
                    C2S::State { pos, yaw, flags } => w.set_player_state(me, pos, yaw, flags),
                    C2S::Pick(i) => w.pick(me, i as usize),
                    C2S::Interact => w.interact(me),
                    C2S::Start => w.start(),
                    C2S::Slam(p) => w.slam(me, p),
                    C2S::Reroll => w.reroll(me),
                    C2S::Hello { .. } => {}
                }
            }
            _ => self.outbox.push(encode_c2s(&m)),
        }
    }

    fn my_snap(&self) -> Option<&sim::net::SnapPlayer> {
        let me = self.me?;
        self.cur.as_ref()?.players.iter().find(|p| p.id == me)
    }

    fn frozen(&self) -> bool {
        let Some(s) = &self.cur else { return true };
        let cards_pause = self.local.is_some() && s.me.as_ref().is_some_and(|m| !m.cards.is_empty());
        s.over || cards_pause || self.my_snap().is_none_or(|p| p.downed)
    }

    /// Physics sub-step, part 1: velocity the character wants. Returns [vx, vy, vz, stickToFloor].
    /// JS moves the Jolt character with it, then calls `after_physics`.
    pub fn steer(&mut self, dt: f32) -> Vec<f32> {
        let stats = self.cur.as_ref().and_then(|s| s.me.as_ref()).map(|m| m.stats);
        let speed = stats.map_or(1.0, |s| s.speed);
        self.body.jump_mult = stats.map_or(1.0, |s| s.jump);
        self.body.slide_mult = stats.map_or(1.0, |s| s.slide);
        self.body.energy_mult = stats.map_or(1.0, |s| 1.0 + s.dodge);
        if self.frozen() {
            self.body.vel = v3(0.0, self.body.vel.y.min(0.0), 0.0);
            if self.body.on_ground {
                self.body.vel.y = 0.0;
            }
        } else {
            movement::steer(&mut self.body, &self.input, dt, speed, &self.map);
        }
        let b = &self.body;
        let stick = b.on_ground && b.vel.y < 0.5;
        vec![b.vel.x, b.vel.y, b.vel.z, stick as u8 as f32]
    }

    /// Physics sub-step, part 2: result of the Jolt character update.
    #[allow(clippy::too_many_arguments)]
    pub fn after_physics(&mut self, x: f32, y: f32, z: f32, vx: f32, vy: f32, vz: f32, grounded: bool, nx: f32, ny: f32, nz: f32) {
        // Map edge is a hard wall regardless of what physics did.
        let mut p = self.map.collide(v3(x, y, z), PLAYER_RADIUS);
        // Safety net: never end up inside the terrain (physics tunnelling, map swap).
        let ground = self.map.height(p.x, p.z);
        if p.y < ground - 1.0 {
            p.y = ground + 0.05;
            self.teleported = true;
        }
        let slam = movement::after_physics(&mut self.body, p, v3(vx, vy, vz), grounded, v3(nx, ny, nz));
        if slam > 0.0 && !self.frozen() {
            self.send(C2S::Slam(slam));
        }
    }

    /// True once after the server placed us somewhere new; JS must move its physics body to `local_player()`.
    pub fn take_teleport(&mut self) -> bool {
        std::mem::replace(&mut self.teleported, false)
    }

    pub fn frame(&mut self, dt: f32, now: f64) {
        let dt = dt.clamp(0.0, 0.1);
        self.send_acc += dt;
        // Nothing to report until the server has placed us (otherwise we'd send the origin).
        if (self.send_acc >= SEND_EVERY || self.local.is_some()) && self.spawn_seq.is_some() {
            self.send_acc = 0.0;
            let b = &self.body;
            let flags = (b.sliding as u8) * F_SLIDING | (!b.on_ground as u8) * F_AIR | (b.swimming as u8) * F_SWIM | ((b.dodge_t > 0.0) as u8) * F_DODGE;
            self.send(C2S::State { pos: self.body.pos, yaw: self.input.yaw, flags });
        }
        if self.local.is_some() {
            self.tick_acc += dt;
            while self.tick_acc >= LOCAL_TICK {
                self.tick_acc -= LOCAL_TICK;
                let w = self.local.as_mut().unwrap();
                w.tick(LOCAL_TICK);
                let bytes = encode_snapshot(w, self.me.map(|m| m as usize));
                w.events.clear();
                self.on_message(&bytes, now);
            }
        }
    }

    pub fn on_message(&mut self, data: &[u8], now: f64) {
        match decode_s2c(data) {
            Some(S2C::Welcome(id)) => self.me = Some(id),
            Some(S2C::Full) => self.full = true,
            Some(S2C::Snap(s)) => {
                let s = *s;
                if s.map_seq != self.map_seq || self.map.seed != s.map_seed {
                    self.map = Map::new(s.map_seed, s.biome);
                    self.map_seq = s.map_seq;
                    self.map_changed = true;
                    // Old positions belong to the old map: no interpolation across it.
                    self.prev = None;
                    self.prev_enemy.clear();
                    self.prev_proj.clear();
                }
                if let Some(me) = self.me {
                    if let Some(p) = s.players.iter().find(|p| p.id == me) {
                        // Server moved us (spawn, teleport, restart): snap the prediction to it.
                        let far = p.pos.dist_flat(self.body.pos) > 10.0;
                        if self.spawn_seq != Some(p.spawn_seq) || far {
                            self.spawn_seq = Some(p.spawn_seq);
                            self.body = Body::new(p.pos);
                            self.teleported = true;
                        }
                    }
                }
                self.events.extend(s.events.iter().copied());
                if self.local.is_none() && self.cur.is_some() {
                    let gap = (now - self.cur_at).clamp(10.0, 200.0);
                    self.interval = self.interval * 0.9 + gap * 0.1;
                }
                if let Some(c) = self.cur.take() {
                    self.prev_enemy = c.enemies.iter().map(|e| (e.id, e.pos)).collect();
                    self.prev_proj = c.projs.iter().map(|p| (p.id, p.pos)).collect();
                    self.prev = Some(c);
                }
                self.cur = Some(s);
                self.cur_at = now;
            }
            None => {}
        }
    }

    pub fn take_outgoing(&mut self) -> Option<Vec<u8>> {
        if self.outbox.is_empty() {
            None
        } else {
            Some(self.outbox.remove(0))
        }
    }

    pub fn pick(&mut self, i: u8) {
        self.send(C2S::Pick(i));
    }
    pub fn interact(&mut self) {
        self.send(C2S::Interact);
    }
    pub fn start(&mut self) {
        self.send(C2S::Start);
    }
    /// New card choices (first per stage free, then gold).
    pub fn reroll(&mut self) {
        self.send(C2S::Reroll);
    }
    /// True once after the map changed: JS rebuilds terrain, trees, water and physics.
    pub fn take_map_change(&mut self) -> bool {
        std::mem::replace(&mut self.map_changed, false)
    }
    /// [radius, water, biome, grid, cell, half, altarRadius, plazaRadius, padRadius, seed]
    pub fn map_info(&self) -> Vec<f32> {
        let m = &self.map;
        vec![
            m.radius,
            m.water,
            m.biome as f32,
            map::GRID as f32,
            map::CELL,
            map::HALF,
            map::ALTAR_RADIUS,
            map::PLAZA_RADIUS,
            map::PAD_RADIUS,
            m.seed as f32,
        ]
    }
    /// GRID x GRID heights, row-major (z rows, x columns), sample (i, j) at (-HALF + i*CELL, -HALF + j*CELL).
    pub fn map_heights(&self) -> Vec<f32> {
        self.map.h.clone()
    }
    /// stride 4: [x, y, z, scale]
    pub fn map_trees(&self) -> Vec<f32> {
        self.map.trees.iter().flat_map(|t| [t.x, self.map.height(t.x, t.z), t.z, t.s]).collect()
    }
    /// stride 5: [x, y, z, radius, height]
    pub fn map_rocks(&self) -> Vec<f32> {
        self.map.rocks.iter().flat_map(|r| [r.x, self.map.height(r.x, r.z), r.z, r.r, r.h]).collect()
    }
    /// stride 3: [x, y, z]
    pub fn map_pads(&self) -> Vec<f32> {
        self.map.pads.iter().flat_map(|p| [p.x, p.y, p.z]).collect()
    }
    pub fn height(&self, x: f32, z: f32) -> f32 {
        self.map.height(x, z)
    }
    /// Offline-only test helper: grant one level of XP. No effect online.
    pub fn cheat_level(&mut self) {
        if let (Some(w), Some(me)) = (&mut self.local, self.me) {
            let me = me as usize;
            w.players[me].xp += w.xp_needed(me);
            w.players[me].hp = w.players[me].stats.max_hp;
        }
    }
    pub fn is_full(&self) -> bool {
        self.full
    }
    pub fn has_snapshot(&self) -> bool {
        self.cur.is_some()
    }

    fn alpha(&self, now: f64) -> f32 {
        ((now - self.cur_at) / self.interval).clamp(0.0, 1.0) as f32
    }

    /// [x, y, z, vx, vy, vz, sliding, onGround, downed, swimming, padLaunches]
    pub fn local_player(&self) -> Vec<f32> {
        let b = &self.body;
        let downed = self.my_snap().is_some_and(|p| p.downed);
        let protected = self.my_snap().is_some_and(|p| p.flags & F_PROTECTED != 0);
        // [x,y,z, vx,vy,vz, sliding, onGround, downed, swimming, launches, dodging, energy, dodges, protected]
        vec![
            b.pos.x,
            b.pos.y,
            b.pos.z,
            b.vel.x,
            b.vel.y,
            b.vel.z,
            b.sliding as u8 as f32,
            b.on_ground as u8 as f32,
            downed as u8 as f32,
            b.swimming as u8 as f32,
            b.launches as f32,
            (b.dodge_t > 0.0) as u8 as f32,
            b.energy,
            b.dodges as f32,
            protected as u8 as f32,
        ]
    }

    /// Other players, stride 8: [id, x, y, z, yaw, flags, downed, area]
    pub fn players(&self, now: f64) -> Vec<f32> {
        let mut out = Vec::new();
        let Some(cur) = &self.cur else { return out };
        let t = self.alpha(now);
        for p in &cur.players {
            if Some(p.id) == self.me {
                continue;
            }
            let from = self.prev.as_ref().and_then(|s| s.players.iter().find(|q| q.id == p.id)).map_or(p.pos, |q| q.pos);
            let pos = lerp(from, p.pos, t);
            out.extend_from_slice(&[p.id as f32, pos.x, pos.y, pos.z, p.yaw, p.flags as f32, p.downed as u8 as f32, p.area]);
        }
        out
    }

    /// Weapon visuals for every player incl. me, stride 8: [id, x, y, z, orbitCount(0 = none), auraRadius(0 = none), area, sawRadius(0 = not sliding)]
    pub fn weapon_fx(&self, now: f64) -> Vec<f32> {
        let mut out = Vec::new();
        let Some(cur) = &self.cur else { return out };
        let others = self.players(now);
        for p in &cur.players {
            if p.downed {
                continue;
            }
            let (pos, sliding) = if Some(p.id) == self.me {
                (self.body.pos, self.body.sliding)
            } else {
                let pos = others.chunks(8).find(|c| c[0] as u8 == p.id).map_or(p.pos, |c| v3(c[1], c[2], c[3]));
                (pos, p.flags & F_SLIDING != 0)
            };
            let lvl = |k: u8| p.weapons.iter().find(|w| w.0 == k).map(|w| w.1);
            let orbit = lvl(sim::content::W_ORBIT).map_or(0.0, |l| (2 + l / 2 + p.proj) as f32);
            let aura = lvl(sim::content::W_AURA).map_or(0.0, |l| 3.2 * p.area * (1.0 + 0.05 * l as f32));
            let saw = match lvl(sim::content::W_SAW) {
                Some(l) if sliding => 1.9 * p.area * (1.0 + 0.06 * l as f32),
                _ => 0.0,
            };
            out.extend_from_slice(&[p.id as f32, pos.x, pos.y, pos.z, orbit, aura, p.area, saw]);
        }
        out
    }

    /// stride 8: [id, kind, x, y, z, yaw, hpFrac, flags(1 elite, 2 slowed, state << 2, affix << 4)]
    pub fn enemies(&mut self, now: f64) -> Vec<f32> {
        let t = self.alpha(now);
        let Some(cur) = &self.cur else { return Vec::new() };
        let mut out = Vec::with_capacity(cur.enemies.len() * 8);
        for e in &cur.enemies {
            let from = self.prev_enemy.get(&e.id).copied().unwrap_or(e.pos);
            let pos = lerp(from, e.pos, t);
            let d = e.pos - from;
            let yaw = self.yaws.entry(e.id).or_insert(0.0);
            if d.len_flat() > 0.01 {
                *yaw = d.x.atan2(d.z);
            }
            let flags = e.elite as u32 | (e.slowed as u32) << 1 | (e.state as u32 & 3) << 2 | (e.affix as u32) << 4;
            out.extend_from_slice(&[e.id as f32, e.kind as f32, pos.x, pos.y, pos.z, *yaw, e.hp, flags as f32]);
        }
        if self.yaws.len() > cur.enemies.len() * 2 + 64 {
            let live: std::collections::HashSet<u16> = cur.enemies.iter().map(|e| e.id).collect();
            self.yaws.retain(|id, _| live.contains(id));
        }
        out
    }

    /// stride 5: [kind, x, y, z, id]
    pub fn projectiles(&self, now: f64) -> Vec<f32> {
        let t = self.alpha(now);
        let Some(cur) = &self.cur else { return Vec::new() };
        cur.projs
            .iter()
            .flat_map(|p| {
                let pos = lerp(self.prev_proj.get(&p.id).copied().unwrap_or(p.pos), p.pos, t);
                [p.kind as f32, pos.x, pos.y, pos.z, p.id as f32]
            })
            .collect()
    }

    /// stride 5: [kind, x, y, z, radius]
    pub fn hazards(&self) -> Vec<f32> {
        let Some(cur) = &self.cur else { return Vec::new() };
        cur.hazards.iter().flat_map(|h| [h.kind as f32, h.pos.x, h.pos.y, h.pos.z, h.r]).collect()
    }

    /// stride 4: [kind, x, y, z]
    pub fn pickups(&self) -> Vec<f32> {
        let Some(cur) = &self.cur else { return Vec::new() };
        cur.pickups.iter().flat_map(|k| [k.kind as f32, k.pos.x, k.pos.y, k.pos.z]).collect()
    }

    /// stride 8: [kind, ax, ay, az, bx, by, bz, v]; each event is returned once.
    pub fn take_events(&mut self) -> Vec<f32> {
        self.events.drain(..).flat_map(|e| [e.kind as f32, e.a.x, e.a.y, e.a.z, e.b.x, e.b.y, e.b.z, e.v as f32]).collect()
    }

    /// Everything the HUD needs, as JSON.
    pub fn hud(&self) -> String {
        let Some(s) = &self.cur else { return "null".into() };
        let mut j = String::with_capacity(2048);
        let here = self.body.pos;
        let near_chest = s.chests.iter().any(|c| c.pos.dist_flat(here) < INTERACT_RANGE);
        let near_shrine = s
            .shrines
            .iter()
            .find(|x| !x.used && x.kind != 0 && x.pos.dist_flat(here) < INTERACT_RANGE)
            .map_or(-1, |x| x.kind as i32);
        let _ = write!(
            j,
            r#"{{"me":{},"time":{:.2},"stageTime":{:.2},"started":{},"over":{},"phase":{},"stage":{},"biome":{},"score":{},"kills":{},"bosses":{},"bossWarn":{:.2},"bossLevel":{},"altarReady":{},"altar":{:.2},"overtime":{:.2},"exit":{:.2},"mult":{:.2},"speed":{:.2},"swimming":{},"nearChest":{},"nearShrine":{},"#,
            self.me.map_or(-1, |m| m as i32),
            s.time,
            s.stage_time,
            s.started,
            s.over,
            s.phase,
            s.stage,
            s.biome,
            s.score,
            s.kills,
            s.bosses,
            s.boss_warn,
            s.boss_level,
            s.altar_ready,
            s.altar,
            s.overtime,
            s.exit_timer,
            s.mult,
            self.body.vel.len_flat(),
            self.body.swimming,
            near_chest,
            near_shrine
        );
        match s.boss {
            Some((k, hp, max)) => {
                let pos = s.enemies.iter().find(|e| e.kind == k).map_or(V3::ZERO, |e| e.pos);
                let _ = write!(j, r#""boss":[{k},{hp:.1},{max:.1},{:.1},{:.1}],"#, pos.x, pos.z);
            }
            None => j.push_str(r#""boss":null,"#),
        }
        j.push_str(r#""players":["#);
        for (i, p) in s.players.iter().enumerate() {
            let _ = write!(
                j,
                r#"{}{{"id":{},"name":"{}","hp":{:.1},"maxHp":{:.1},"downed":{},"revive":{:.2},"kills":{},"level":{},"x":{:.1},"z":{:.1}}}"#,
                if i > 0 { "," } else { "" },
                p.id,
                esc(&p.name),
                p.hp,
                p.max_hp,
                p.downed,
                p.revive,
                p.kills,
                p.level,
                p.pos.x,
                p.pos.z
            );
        }
        j.push_str(r#"],"shrines":["#);
        for (i, x) in s.shrines.iter().enumerate() {
            let _ = write!(
                j,
                r#"{}[{},{:.1},{:.1},{},{:.2}]"#,
                if i > 0 { "," } else { "" },
                x.kind,
                x.pos.x,
                x.pos.z,
                x.used,
                x.charge
            );
        }
        j.push_str(r#"],"chests":["#);
        for (i, c) in s.chests.iter().enumerate() {
            let _ = write!(j, r#"{}[{:.1},{:.1},{}]"#, if i > 0 { "," } else { "" }, c.pos.x, c.pos.z, c.free);
        }
        j.push(']');
        if let Some(m) = &s.me {
            let st = &m.stats;
            let pairs = |v: &[(u8, u8)]| v.iter().map(|(a, b)| format!("[{a},{b}]")).collect::<Vec<_>>().join(",");
            let _ = write!(
                j,
                r#","level":{},"xp":{:.2},"xpNeed":{:.2},"gold":{},"chestCost":{},"rerollCost":{},"slots":[{},{}],"caps":[{},{}],"stats":{{"dmg":{:.2},"cd":{:.2},"area":{:.2},"proj":{},"speed":{:.2},"xp":{:.2},"maxHp":{:.0},"regen":{:.2},"magnet":{:.2},"crit":{:.2},"luck":{:.2},"armor":{:.2},"jump":{:.2},"slide":{:.2},"gold":{:.2}}},"weapons":[{}],"tomes":[{}],"cards":[{}],"queued":{}"#,
                m.level,
                m.xp,
                m.xp_need,
                m.gold,
                m.chest_cost,
                m.reroll_cost,
                m.weapon_slots,
                m.tome_slots,
                m.weapon_cap,
                m.tome_cap,
                st.dmg,
                st.cd,
                st.area,
                st.proj,
                st.speed,
                st.xp,
                st.max_hp,
                st.regen,
                st.magnet,
                st.crit,
                st.luck,
                st.armor,
                st.jump,
                st.slide,
                st.gold,
                pairs(&m.weapons),
                pairs(&m.tomes),
                m.cards.iter().map(|c| format!("[{},{},{},{:.2}]", c.kind, c.id, c.rarity, c.mult())).collect::<Vec<_>>().join(","),
                m.queued
            );
        }
        j.push('}');
        j
    }
}
