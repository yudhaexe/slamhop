//! Combat half of `World`: weapons, projectiles, enemy AI, hazards and the spawn director.
use crate::config::*;
use crate::content::*;
use crate::math::{v3, V3};
use crate::world::*;

use std::f32::consts::{PI, TAU};

impl World {
    // ------------------------------------------------------------------ damage

    pub fn hurt_enemy(&mut self, i: usize, base: f32, pid: usize, knock: V3) {
        let st = self.players[pid].stats;
        let crit = self.rng.f() < st.crit;
        let from = self.players[pid].pos;
        let e = &mut self.enemies[i];
        if e.hp <= 0.0 {
            return;
        }
        let mut d = if crit { base * st.crit_dmg } else { base } * (1.0 - e.armor);
        if e.elite || is_boss(e.kind) {
            d *= 1.0 + st.slayer;
        }
        // Shieldbearers block most damage coming from the front.
        if e.kind == SHIELD && (from - e.pos).flat().norm().dot(e.dir) > 0.3 {
            d *= 0.3;
        }
        e.hp -= d;
        if !is_boss(e.kind) {
            e.vel += knock;
        }
        let at = e.pos + v3(0.0, 1.2, 0.0);
        let dead = e.hp <= 0.0;
        // b = knock direction, so the client can throw impact sparks the way the hit travelled.
        self.ev(if crit { ev::CRIT } else { ev::HIT }, at, knock, d.round().min(65535.0) as u16);
        if dead {
            self.on_kill(i, pid);
        }
    }

    fn on_kill(&mut self, i: usize, pid: usize) {
        let (kind, elite, affix, pos, dmg) = {
            let e = &self.enemies[i];
            (e.kind, e.elite, e.affix, e.pos, e.dmg)
        };
        self.kills += 1;
        self.players[pid].kills += 1;
        if self.rng.f() < self.players[pid].stats.vamp {
            let p = &mut self.players[pid];
            p.hp = (p.hp + VAMP_HEAL).min(p.stats.max_hp);
        }
        self.ev(ev::KILL, pos, V3::ZERO, kind as u16 | (elite as u16) << 8);
        if is_boss(kind) {
            self.boss_defeated(pos, kind);
            return;
        }
        if affix & A_VOLATILE != 0 {
            self.explode(pos, dmg, 3.2);
        }
        let def = enemy(kind);
        let m = self.mult();
        let elite_m = if elite { 4.0 } else { 1.0 };
        self.score += def.score * elite_m as f64 * (1.0 + self.stage as f64 * 0.5);
        self.drop_pickup(K_XP, pos, def.xp * elite_m * (1.0 + 0.35 * (m - 1.0)));
        let r = self.rng.f();
        if elite || r < 0.22 {
            self.drop_pickup(K_COIN, pos, elite_m * (1.0 + 0.5 * self.stage as f32));
        }
        if self.rng.f() < HEAL_DROP_CHANCE && self.heal_count() < MAX_HEALS {
            self.drop_pickup(K_HEAL, pos, HEAL_DROP_VALUE);
        }
        if self.rng.f() < 0.004 {
            self.drop_pickup(K_MAGNET, pos, 0.0);
        }
    }

    fn explode(&mut self, at: V3, dmg: f32, r: f32) {
        self.ev(ev::EXPLODE, at, V3::ZERO, (r * 10.0) as u16);
        for pid in 0..self.players.len() {
            if self.players[pid].alive() && self.players[pid].pos.dist_flat(at) < r {
                self.hurt_player(pid, dmg);
            }
        }
    }

    // ------------------------------------------------------------------ weapons

    fn nearest(&mut self, p: V3, range: f32, n: usize, skip: &[u16]) -> Vec<usize> {
        let mut c = std::mem::take(&mut self.scratch);
        self.grid.query(p, range, &mut c);
        let mut found: Vec<(f32, usize)> = c
            .iter()
            .map(|&i| i as usize)
            .filter(|&i| i < self.enemies.len() && self.enemies[i].hp > 0.0 && !skip.contains(&self.enemies[i].id))
            .map(|i| (self.enemies[i].pos.dist2_flat(p), i))
            .filter(|(d, _)| *d <= range * range)
            .collect();
        self.scratch = c;
        found.sort_by(|a, b| a.0.total_cmp(&b.0));
        found.into_iter().take(n).map(|(_, i)| i).collect()
    }

    pub(crate) fn hit_area(&mut self, pid: usize, center: V3, r: f32, dmg: f32, knock: f32) -> usize {
        let mut c = std::mem::take(&mut self.scratch);
        self.grid.query(center, r + 2.5, &mut c);
        let mut n = 0;
        for &i in &c {
            let i = i as usize;
            if i >= self.enemies.len() || self.enemies[i].hp <= 0.0 {
                continue;
            }
            let e = &self.enemies[i];
            let reach = r + enemy(e.kind).radius;
            if e.pos.dist2_flat(center) <= reach * reach && (e.pos.y + e.lift * 0.0 - center.y).abs() < reach + 1.5 + e.lift {
                let k = (e.pos - center).flat().norm() * knock;
                self.hurt_enemy(i, dmg, pid, k);
                n += 1;
            }
        }
        self.scratch = c;
        n
    }

    /// Lightning from the sky on up to `n` enemies near `pos`.
    pub(crate) fn strike(&mut self, pid: usize, pos: V3, n: usize, dmg: f32) -> usize {
        let t = self.nearest(pos, 14.0, n, &[]);
        for &i in &t {
            let at = self.enemies[i].pos;
            self.ev(ev::STRIKE, at + v3(0.0, 14.0, 0.0), at, 0);
            self.hurt_enemy(i, dmg, pid, V3::ZERO);
        }
        t.len()
    }

    fn proj(&mut self, kind: u8, owner: usize, pos: V3, vel: V3, dmg: f32, pierce: i32, life: f32) {
        let id = self.new_id();
        self.projs.push(Proj {
            id,
            kind,
            owner,
            pos,
            vel,
            dmg,
            pierce,
            life,
            hits: Vec::new(),
            returning: false,
        });
    }

    pub(crate) fn update_weapons(&mut self, dt: f32) {
        for pid in 0..self.players.len() {
            if !self.players[pid].alive() {
                continue;
            }
            for wi in 0..self.players[pid].weapons.len() {
                let (w, st, pos, yaw, flags, speed) = {
                    let p = &mut self.players[pid];
                    let w = &mut p.weapons[wi];
                    w.timer -= dt;
                    if w.timer > 0.0 {
                        continue;
                    }
                    let (_, base_cd) = WEAPON_BASE[w.kind as usize];
                    w.timer = base_cd * p.stats.cd / (1.0 + 0.08 * (w.level - 1) as f32);
                    (*w, p.stats, p.pos, p.yaw, p.flags, p.speed)
                };
                let dmg = WEAPON_BASE[w.kind as usize].0 * w.power * st.dmg;
                let origin = pos + v3(0.0, 1.0, 0.0);
                match w.kind {
                    W_BOLT => {
                        let n = 1 + st.proj as usize + (w.level >= 4) as usize + (w.level >= 7) as usize;
                        let t = self.nearest(pos, 25.0, n, &[]);
                        if t.is_empty() {
                            self.players[pid].weapons[wi].timer = 0.1;
                            continue;
                        }
                        for k in 0..n {
                            let e = &self.enemies[t[k % t.len()]];
                            let mut dir = (e.pos + v3(0.0, 0.8 + e.lift, 0.0) - origin).norm();
                            if k >= t.len() {
                                dir = (dir + v3(0.0, 0.0, 0.15 * k as f32)).norm();
                            }
                            self.proj(P_BOLT, pid, origin, dir * 30.0, dmg, (w.level / 3) as i32, 1.2);
                        }
                    }
                    W_ORBIT => {
                        let n = 2 + (w.level / 2) as usize + st.proj as usize;
                        let r = 2.6 * st.area;
                        let br = 0.9 * st.area.sqrt();
                        for k in 0..n {
                            let a = self.time * 3.0 + k as f32 * TAU / n as f32;
                            let c = pos + v3(a.cos() * r, 0.0, a.sin() * r);
                            self.hit_area(pid, c, br, dmg, 3.0);
                        }
                    }
                    W_AURA => {
                        let r = 3.2 * st.area * (1.0 + 0.05 * w.level as f32);
                        self.hit_area(pid, pos, r, dmg, 0.5);
                    }
                    W_AXE => {
                        let n = 1 + st.proj as usize + (w.level >= 5) as usize;
                        let t = self.nearest(pos, 20.0, 1, &[]);
                        let base = match t.first() {
                            Some(&i) => (self.enemies[i].pos - pos).flat().norm(),
                            None => v3(-yaw.sin(), 0.0, -yaw.cos()),
                        };
                        for k in 0..n {
                            let off = (k as f32 - (n - 1) as f32 / 2.0) * 0.35;
                            let (s, c) = off.sin_cos();
                            let dir = v3(base.x * c - base.z * s, 0.0, base.x * s + base.z * c);
                            self.proj(P_AXE, pid, origin, dir * 16.0, dmg, 1000, 1.8);
                        }
                    }
                    W_CHAIN => {
                        let chains = 3 + (w.level / 2) as usize + st.proj as usize;
                        let mut hit: Vec<u16> = Vec::new();
                        let mut from = origin;
                        let mut range = 16.0;
                        for _ in 0..chains {
                            let Some(&i) = self.nearest(from, range, 1, &hit).first() else {
                                break;
                            };
                            let to = self.enemies[i].pos + v3(0.0, 0.9 + self.enemies[i].lift, 0.0);
                            hit.push(self.enemies[i].id);
                            self.ev(ev::CHAIN, from, to, 0);
                            self.hurt_enemy(i, dmg, pid, V3::ZERO);
                            from = to;
                            range = 8.0;
                        }
                        if hit.is_empty() {
                            self.players[pid].weapons[wi].timer = 0.1;
                        }
                    }
                    W_NOVA => {
                        let r = 6.0 * st.area * (1.0 + 0.06 * w.level as f32);
                        let mut c = std::mem::take(&mut self.scratch);
                        self.grid.query(pos, r, &mut c);
                        for &i in &c {
                            if let Some(e) = self.enemies.get_mut(i as usize) {
                                if e.pos.dist_flat(pos) <= r {
                                    e.slow = 2.0;
                                }
                            }
                        }
                        self.scratch = c;
                        self.hit_area(pid, pos, r, dmg, 4.0);
                        self.ev(ev::NOVA, pos, V3::ZERO, (r * 10.0) as u16);
                    }
                    W_SAW => {
                        if flags & F_SLIDING != 0 {
                            let r = 1.9 * st.area * (1.0 + 0.06 * w.level as f32);
                            self.hit_area(pid, pos, r, dmg * (1.0 + speed / 12.0), 5.0);
                        }
                    }
                    W_STOMP => {
                        let n = 2 + (w.level / 2) as usize + st.proj as usize;
                        if self.strike(pid, pos, n, dmg) == 0 {
                            self.players[pid].weapons[wi].timer = 0.3;
                        }
                    }
                    W_EMBER => {
                        if speed > 3.5 && flags & F_SWIM == 0 {
                            self.hazards.push(Hazard {
                                kind: H_FIRE,
                                pos,
                                vel: V3::ZERO,
                                dmg,
                                r: 1.1 * st.area,
                                life: 2.0 + 0.2 * w.level as f32,
                                hit: pid as u8,
                                t: 0.0,
                            });
                        } else {
                            self.players[pid].weapons[wi].timer = 0.1;
                        }
                    }
                    W_SHARDS => {
                        let n = 5 + st.proj as usize * 2 + (w.level / 2) as usize;
                        let base = match self.nearest(pos, 12.0, 1, &[]).first() {
                            Some(&i) => (self.enemies[i].pos - pos).flat().norm(),
                            None => v3(-yaw.sin(), 0.0, -yaw.cos()),
                        };
                        let spread = 0.9 * st.area.sqrt();
                        for k in 0..n {
                            let off = (k as f32 / (n - 1) as f32 - 0.5) * spread + self.rng.range(-0.05, 0.05);
                            let (s, c) = off.sin_cos();
                            let dir = v3(base.x * c - base.z * s, 0.0, base.x * s + base.z * c);
                            self.proj(P_SHARD, pid, origin, dir * 24.0, dmg, (w.level >= 4) as i32, 0.38);
                        }
                    }
                    W_DARTS => {
                        let n = 2 + st.proj as usize + (w.level / 3) as usize;
                        if self.nearest(pos, 22.0, 1, &[]).is_empty() {
                            self.players[pid].weapons[wi].timer = 0.1;
                            continue;
                        }
                        for k in 0..n {
                            let a = yaw + PI + (k as f32 - (n - 1) as f32 / 2.0) * 0.7;
                            let dir = v3(-a.sin(), 0.6, -a.cos()).norm();
                            self.proj(P_DART, pid, origin, dir * 14.0, dmg, 0, 2.5);
                        }
                    }
                    W_METEOR => {
                        let n = 1 + st.proj as usize + (w.level / 3) as usize;
                        let t = self.nearest(pos, 20.0, 12, &[]);
                        if t.is_empty() {
                            self.players[pid].weapons[wi].timer = 0.2;
                            continue;
                        }
                        for _ in 0..n {
                            let e = &self.enemies[t[self.rng.below(t.len())]];
                            let at = self.map.ground(e.pos.x, e.pos.z);
                            self.hazards.push(Hazard {
                                kind: H_METEOR,
                                pos: at + v3(0.0, METEOR_FALL * METEOR_DELAY, 0.0),
                                vel: at,
                                dmg,
                                r: 2.8 * st.area,
                                life: METEOR_DELAY,
                                hit: pid as u8,
                                t: 0.0,
                            });
                        }
                    }
                    W_SPORE => {
                        let n = 1 + (st.proj as usize + w.level as usize) / 3;
                        let t = self.nearest(pos, 14.0, 6, &[]);
                        if t.is_empty() {
                            self.players[pid].weapons[wi].timer = 0.2;
                            continue;
                        }
                        for k in 0..n.min(t.len()) {
                            let at = self.enemies[t[k]].pos;
                            self.hazards.push(Hazard {
                                kind: H_POISON,
                                pos: self.map.ground(at.x, at.z),
                                vel: V3::ZERO,
                                dmg,
                                r: 2.3 * st.area,
                                life: 3.0 + 0.25 * w.level as f32,
                                hit: pid as u8,
                                t: 0.0,
                            });
                        }
                    }
                    _ => {}
                }
            }
        }
    }

    pub(crate) fn update_projs(&mut self, dt: f32) {
        for pi in 0..self.projs.len() {
            let owner = self.projs[pi].owner;
            let owner_pos = self.players[owner].pos + v3(0.0, 1.0, 0.0);
            {
                let p = &mut self.projs[pi];
                p.life -= dt;
                if p.kind == P_AXE {
                    if !p.returning && p.life < 1.0 {
                        p.returning = true;
                        p.hits.clear();
                    }
                    if p.returning {
                        let to = owner_pos - p.pos;
                        if to.len() < 1.2 {
                            p.life = 0.0;
                        }
                        p.vel = to.norm() * 20.0;
                    }
                }
            }
            // Darts arc out first, then home in on the nearest enemy they have not hit.
            if self.projs[pi].kind == P_DART && self.projs[pi].life < 2.3 {
                let (at, hits) = (self.projs[pi].pos, self.projs[pi].hits.clone());
                if let Some(&i) = self.nearest(at, 16.0, 1, &hits).first() {
                    let want = (self.enemies[i].pos + v3(0.0, 0.9 + self.enemies[i].lift, 0.0) - at).norm() * 20.0;
                    let p = &mut self.projs[pi];
                    p.vel = p.vel + (want - p.vel) * (8.0 * dt).min(1.0);
                }
            }
            // Sub-steps so fast bolts cannot tunnel through enemies at 20 Hz.
            let steps = ((self.projs[pi].vel.len() * dt) / 0.5).ceil().max(1.0) as usize;
            let sdt = dt / steps as f32;
            for _ in 0..steps {
                if self.projs[pi].life <= 0.0 {
                    break;
                }
                let pos = {
                    let p = &mut self.projs[pi];
                    p.pos += p.vel * sdt;
                    if p.kind != P_AXE && (p.pos.y < self.map.height(p.pos.x, p.pos.z) || p.pos.len_flat() > self.map.radius) {
                        p.life = 0.0;
                    }
                    p.pos
                };
                let mut c = std::mem::take(&mut self.scratch);
                self.grid.query(pos, 2.5, &mut c);
                for &i in &c {
                    let i = i as usize;
                    let p = &self.projs[pi];
                    if p.life <= 0.0 {
                        break;
                    }
                    let Some(e) = self.enemies.get(i) else {
                        continue;
                    };
                    let r = enemy(e.kind).radius + 0.4;
                    let dy = pos.y - (e.pos.y + 0.8);
                    if e.hp <= 0.0 || p.hits.contains(&e.id) || e.pos.dist2_flat(pos) > r * r || dy.abs() > r + 0.8 {
                        continue;
                    }
                    let id = e.id;
                    let (dmg, knock) = (p.dmg, p.vel.flat().norm() * 2.0);
                    self.hurt_enemy(i, dmg, owner, knock);
                    let p = &mut self.projs[pi];
                    p.hits.push(id);
                    p.pierce -= 1;
                    if p.pierce < 0 {
                        p.life = 0.0;
                    }
                }
                self.scratch = c;
            }
        }
    }

    // ------------------------------------------------------------------ enemies

    /// Spawn one enemy scaled by the current difficulty. Returns its id, or None if the spot is bad.
    pub fn spawn_enemy(&mut self, kind: u8, at: V3, elite: bool) -> Option<u16> {
        let def = enemy(kind);
        let p = self.map.collide(at, def.radius);
        if !self.spawnable(p, kind) {
            return None;
        }
        let n = self.active_count().max(1) as f32;
        let m = self.mult();
        let stage = self.stage as f32;
        let mut affix = 0u8;
        if elite {
            for _ in 0..1 + (self.rng.f() < 0.35) as usize {
                affix |= 1 << self.rng.below(AFFIX_COUNT as usize);
            }
        }
        let (hp, dmg) = if is_boss(kind) {
            let tier = (self.bosses_killed + 1) as f32;
            (
                def.hp * (0.6 + 0.4 * n) * 1.35f32.powf(tier - 1.0) * (1.0 + 0.08 * self.avg_level()) * (1.0 + 0.3 * stage),
                def.dmg * (1.0 + 0.25 * (tier - 1.0)),
            )
        } else {
            let e = if elite { (ELITE_HP, ELITE_DMG) } else { (1.0, 1.0) };
            (def.hp * m.powf(1.15) * e.0, def.dmg * (1.0 + 0.6 * (m - 1.0)) * e.1)
        };
        let armor = ((ARMOR_PER_STAGE * stage).min(ARMOR_MAX) + if affix & A_ARMORED != 0 { 0.3 } else { 0.0 }).min(0.7);
        let speed = (1.0 + SPEED_PER_STAGE * stage).min(SPEED_MAX) * if affix & A_FAST != 0 { 1.35 } else { 1.0 };
        let id = self.new_id();
        let pos = self.map_ground(p.x, p.z);
        let timer = self.rng.range(1.0, 3.0);
        self.enemies.push(Enemy {
            id,
            kind,
            elite,
            affix,
            pos,
            vel: V3::ZERO,
            hp,
            max_hp: hp,
            dmg,
            armor,
            speed,
            slow: 0.0,
            atk: 0.0,
            state: 0,
            timer,
            timer2: 6.0,
            dir: v3(0.0, 0.0, 1.0),
            lift: 0.0,
        });
        Some(id)
    }

    pub(crate) fn update_enemies(&mut self, dt: f32) {
        let targets: Vec<(usize, V3)> = self
            .players
            .iter()
            .enumerate()
            .filter(|(_, p)| p.alive())
            .map(|(i, p)| (i, p.pos))
            .collect();
        let mut spawns: Vec<(u8, V3)> = Vec::new();
        let mut hurts: Vec<(usize, f32, usize)> = Vec::new();
        let mut explosions: Vec<(V3, f32)> = Vec::new();
        let knock_decay = (-8.0 * dt).exp();
        let minions = self.enemies.iter().filter(|e| !is_boss(e.kind)).count();
        let enrage = self.enrage();
        for i in 0..self.enemies.len() {
            let e = &mut self.enemies[i];
            if e.hp <= 0.0 {
                continue;
            }
            let def = enemy(e.kind);
            let Some(&(tid, tp)) = targets
                .iter()
                .min_by(|a, b| a.1.dist2_flat(e.pos).total_cmp(&b.1.dist2_flat(e.pos)))
            else {
                continue;
            };
            let to = (tp - e.pos).flat();
            let dist = to.len_flat();
            let dir = to.norm();
            let slow = if e.slow > 0.0 { 0.45 } else { 1.0 };
            e.slow -= dt;
            e.atk -= dt;
            e.timer -= dt;
            let rage = if is_boss(e.kind) && e.hp < e.max_hp * 0.5 { 0.6 } else { 1.0 };
            let mut speed = def.speed * e.speed * slow;
            let boss_enrage = if is_boss(e.kind) { enrage } else { 0.0 };
            speed *= 1.0 + 1.2 * boss_enrage;
            // Far away: follow the flow field around trees, rocks and cliffs. Close: straight at them.
            let mut mv = if dist > 3.5 && !is_flyer(e.kind) {
                self.nav.dir(tid, e.pos).unwrap_or(dir)
            } else {
                dir
            };
            if e.affix & A_REGEN != 0 {
                e.hp = (e.hp + e.max_hp * 0.03 * dt).min(e.max_hp);
            }
            if e.affix & A_SUMMONER != 0 {
                e.timer2 -= dt;
                if e.timer2 <= 0.0 {
                    e.timer2 = 6.0;
                    spawns.push((RUNNER, e.pos + v3(1.5, 0.0, 0.0)));
                    spawns.push((RUNNER, e.pos + v3(-1.5, 0.0, 0.0)));
                }
            }
            match e.kind {
                SPITTER => {
                    if dist < 7.0 {
                        mv = dir * -1.0;
                    } else if dist < 11.0 {
                        mv = V3::ZERO;
                    }
                    if e.timer <= 0.0 && dist < 18.0 {
                        e.timer = 3.2;
                        let from = e.pos + v3(0.0, 1.0, 0.0);
                        let aim = (tp + v3(0.0, 0.9, 0.0) - from).norm();
                        self.hazards.push(Hazard {
                            kind: H_SPIT,
                            pos: from,
                            vel: aim * 10.0,
                            dmg: e.dmg,
                            r: 0.5,
                            life: 2.5,
                            hit: 0,
                            t: 0.0,
                        });
                    }
                }
                BOMBER => {
                    if dist < 1.8 && (tp.y - e.pos.y).abs() < 2.5 {
                        e.hp = 0.0;
                        explosions.push((e.pos, e.dmg));
                        continue;
                    }
                }
                LEAPER => match e.state {
                    0 if e.timer <= 0.0 && dist < 13.0 && dist > 3.0 => {
                        e.state = 2;
                        e.timer = 0.75;
                        e.dir = dir;
                    }
                    2 => {
                        mv = e.dir;
                        speed = 12.0;
                        e.lift = 3.5 * (PI * (1.0 - e.timer / 0.75)).sin().max(0.0);
                        if e.timer <= 0.0 {
                            e.state = 0;
                            e.timer = 2.5;
                            e.lift = 0.0;
                        }
                    }
                    _ => {}
                },
                SHIELD => e.dir = dir,
                GOLEM => {
                    if e.state == 0 && e.timer <= 0.0 {
                        e.state = 1;
                        e.timer = 0.8 * rage;
                    } else if e.state == 1 {
                        mv = V3::ZERO;
                        if e.timer <= 0.0 {
                            e.state = 0;
                            e.timer = 4.5 * rage;
                            // Enraged: a second ring follows the first.
                            for k in 0..if rage < 1.0 { 2 } else { 1 } {
                                self.hazards.push(Hazard {
                                    kind: H_RING,
                                    pos: e.pos,
                                    vel: V3::ZERO,
                                    dmg: e.dmg,
                                    r: 1.0 - 6.0 * k as f32,
                                    life: 1.4 + 0.5 * k as f32,
                                    hit: 0,
                                    t: 0.0,
                                });
                            }
                        }
                    }
                }
                QUEEN => {
                    if dist < 10.0 {
                        mv = dir * -1.0;
                    } else if dist < 14.0 {
                        mv = v3(-dir.z, 0.0, dir.x);
                    }
                    if e.timer <= 0.0 && dist < 25.0 {
                        e.timer = 3.0 * rage;
                        let from = e.pos + v3(0.0, 2.5, 0.0);
                        let fan = if rage < 1.0 { 3 } else { 2 };
                        for k in -fan..=fan {
                            let a = k as f32 * 0.22;
                            let (s, c) = a.sin_cos();
                            let d = v3(dir.x * c - dir.z * s, -0.05, dir.x * s + dir.z * c);
                            self.hazards.push(Hazard {
                                kind: H_SPIT,
                                pos: from,
                                vel: d * 14.0,
                                dmg: e.dmg * 0.6,
                                r: 0.6,
                                life: 3.0,
                                hit: 0,
                                t: 0.0,
                            });
                        }
                    }
                    e.timer2 -= dt;
                    if e.timer2 <= 0.0 {
                        e.timer2 = 6.0 * rage;
                        for k in 0..5 {
                            let a = k as f32 * 1.256;
                            spawns.push((RUNNER, e.pos + v3(a.cos() * 3.0, 0.0, a.sin() * 3.0)));
                        }
                    }
                }
                WARDEN => match e.state {
                    0 if e.timer <= 0.0 => {
                        e.state = 1;
                        e.timer = 0.9 * rage;
                        e.dir = dir;
                    }
                    1 => {
                        mv = V3::ZERO;
                        e.dir = dir;
                        if e.timer <= 0.0 {
                            e.state = 2;
                            e.timer = 1.1;
                        }
                    }
                    2 => {
                        mv = e.dir;
                        speed = if rage < 1.0 { 24.0 } else { 20.0 };
                        if e.timer <= 0.0 {
                            e.state = 0;
                            e.timer = 3.5 * rage;
                        }
                    }
                    _ => {}
                },
                TREANT => {
                    if e.state == 0 && e.timer <= 0.0 {
                        e.state = 1;
                        e.timer = 0.7;
                    } else if e.state == 1 {
                        mv = V3::ZERO;
                        if e.timer <= 0.0 {
                            e.state = 0;
                            e.timer = 4.0 * rage;
                            // Roots erupt under every player after a telegraph.
                            for &(_, p) in &targets {
                                self.hazards.push(Hazard {
                                    kind: H_ROOT,
                                    pos: p,
                                    vel: V3::ZERO,
                                    dmg: e.dmg,
                                    r: 1.8,
                                    life: 1.6,
                                    hit: 0,
                                    t: 0.0,
                                });
                            }
                        }
                    }
                    e.timer2 -= dt;
                    if e.timer2 <= 0.0 {
                        e.timer2 = 8.0 * rage;
                        for k in 0..4 {
                            let a = k as f32 * 1.571;
                            spawns.push((GRUNT, e.pos + v3(a.cos() * 4.0, 0.0, a.sin() * 4.0)));
                        }
                    }
                }
                _ => {}
            }
            if !is_flyer(e.kind) && self.map.water_depth(e.pos.x, e.pos.z) > 0.3 {
                speed *= ENEMY_WATER_SPEED;
            }
            e.vel = e.vel * knock_decay;
            e.pos += (mv * speed + e.vel) * dt;
            let reach = def.radius + PLAYER_RADIUS + 0.2;
            if e.atk <= 0.0 && dist < reach && (tp.y - e.pos.y - e.lift).abs() < 2.0 + def.radius {
                e.atk = 0.8;
                hurts.push((tid, e.dmg * (1.0 + boss_enrage), i));
            }
        }

        // Separation, then keep inside the map and on the ground (or water / hover height).
        let mut c = std::mem::take(&mut self.scratch);
        for i in 0..self.enemies.len() {
            let (p, r) = (self.enemies[i].pos, enemy(self.enemies[i].kind).radius);
            self.grid.query(p, r * 2.0, &mut c);
            let mut push = V3::ZERO;
            for &j in &c {
                let j = j as usize;
                if j == i || j >= self.enemies.len() {
                    continue;
                }
                let o = &self.enemies[j];
                let min = r + enemy(o.kind).radius;
                let d = p - o.pos;
                let d2 = d.x * d.x + d.z * d.z;
                if d2 < min * min && d2 > 1e-6 {
                    let dl = d2.sqrt();
                    push += v3(d.x / dl, 0.0, d.z / dl) * ((min - dl) * 0.5);
                }
            }
            let e = &self.enemies[i];
            let mut np = e.pos + push;
            np.y = e.pos.y + e.lift;
            let mut np = self.map.collide(np, r);
            let mut ground = self.map.height(np.x, np.z);
            // Walkers cannot step up a cliff: stay put (the flow field routes them via ramps).
            let old_ground = self.map.height(e.pos.x, e.pos.z);
            if !is_flyer(e.kind) && e.lift <= 0.0 && ground - old_ground > 0.6 {
                np = v3(e.pos.x, np.y, e.pos.z);
                ground = old_ground;
            }
            let y = match e.kind {
                QUEEN => ground.max(self.map.water) + 1.5,
                WISP => ground.max(self.map.water) + 2.0,
                _ => ground.max(self.map.water - 0.6) + e.lift,
            };
            self.enemies[i].pos = v3(np.x, y, np.z);
        }
        self.scratch = c;

        for (pid, d, ei) in hurts {
            self.hurt_player(pid, d);
            let thorns = self.players[pid].stats.thorns;
            if thorns > 0.0 && ei < self.enemies.len() {
                let push = (self.enemies[ei].pos - self.players[pid].pos).flat().norm() * 4.0;
                self.hurt_enemy(ei, d * thorns * 3.0, pid, push);
            }
        }
        for (at, dmg) in explosions {
            self.explode(at, dmg, 3.2);
        }
        let in_arena = self.phase == PHASE_ARENA;
        let mut alive_minions = minions;
        for (k, at) in spawns {
            let cap = if in_arena { BOSS_MINION_CAP } else { ALIVE_MAX };
            if alive_minions < cap {
                alive_minions += self.spawn_enemy(k, at, false).is_some() as usize;
            }
        }
    }

    pub(crate) fn update_hazards(&mut self, dt: f32) {
        let mut fires: Vec<(usize, V3, f32, f32)> = Vec::new();
        let mut slows: Vec<(V3, f32)> = Vec::new();
        let mut meteors: Vec<(usize, V3, f32, f32)> = Vec::new();
        for hi in 0..self.hazards.len() {
            let h = &mut self.hazards[hi];
            h.life -= dt;
            let mut hits = Vec::new();
            match h.kind {
                H_SPIT => {
                    h.pos += h.vel * dt;
                    if h.pos.y < self.map.height(h.pos.x, h.pos.z) {
                        h.life = 0.0;
                    }
                    for (pid, p) in self.players.iter().enumerate() {
                        if p.alive() && p.pos.dist_flat(h.pos) < h.r + PLAYER_RADIUS && (h.pos.y - p.pos.y - 0.9).abs() < 1.2 {
                            hits.push(pid);
                            h.life = 0.0;
                            break;
                        }
                    }
                }
                H_RING => {
                    h.r += 12.0 * dt;
                    for (pid, p) in self.players.iter().enumerate() {
                        let grounded = p.pos.y - self.map.height(p.pos.x, p.pos.z) < 0.5;
                        if p.alive() && grounded && h.hit & (1 << pid) == 0 && h.r > 0.0 && (p.pos.dist_flat(h.pos) - h.r).abs() < 0.8 {
                            h.hit |= 1 << pid;
                            hits.push(pid);
                        }
                    }
                }
                H_ROOT => {
                    // Telegraph for the first second, then erupt once.
                    if h.life < 0.6 && h.hit & 0x80 == 0 {
                        h.hit |= 0x80;
                        for (pid, p) in self.players.iter().enumerate() {
                            if p.alive() && p.pos.dist_flat(h.pos) < h.r && p.pos.y - h.pos.y < 2.5 {
                                hits.push(pid);
                            }
                        }
                    }
                }
                H_FIRE => {
                    h.t -= dt;
                    if h.t <= 0.0 {
                        h.t = 0.4;
                        fires.push((h.hit as usize, h.pos, h.r, h.dmg));
                    }
                }
                H_POISON => {
                    h.t -= dt;
                    if h.t <= 0.0 {
                        h.t = 0.5;
                        fires.push((h.hit as usize, h.pos, h.r, h.dmg));
                        slows.push((h.pos, h.r));
                    }
                }
                H_METEOR => {
                    // vel holds the impact point; the rock falls toward it.
                    h.pos.y = h.vel.y + METEOR_FALL * h.life.max(0.0);
                    if h.life <= 0.0 && h.t == 0.0 {
                        h.t = 1.0;
                        meteors.push((h.hit as usize, h.vel, h.r, h.dmg));
                    }
                }
                _ => {}
            }
            let dmg = h.dmg;
            for pid in hits {
                self.hurt_player(pid, dmg);
            }
        }
        for (pid, at, r, dmg) in fires {
            if self.players.get(pid).is_some_and(|p| p.active) {
                self.hit_area(pid, at, r, dmg, 0.0);
            }
        }
        for (at, r) in slows {
            let mut c = std::mem::take(&mut self.scratch);
            self.grid.query(at, r + 1.0, &mut c);
            for &i in &c {
                if let Some(e) = self.enemies.get_mut(i as usize) {
                    if e.pos.dist_flat(at) <= r && !is_boss(e.kind) {
                        e.slow = e.slow.max(0.6);
                    }
                }
            }
            self.scratch = c;
        }
        for (pid, at, r, dmg) in meteors {
            self.ev(ev::METEOR, at, V3::ZERO, (r * 10.0) as u16);
            if self.players.get(pid).is_some_and(|p| p.active) {
                self.hit_area(pid, at, r, dmg, 8.0);
            }
        }
    }

    // ------------------------------------------------------------------ director

    fn pick_kind(&mut self) -> u8 {
        let t = self.stage_time;
        let s = self.stage as f32;
        // Weights grow with stage time and stage; later stages start with the full roster.
        let early = |at: f32| if t + s * 120.0 > at { 1.0 } else { 0.0 };
        let w = [
            1.0,
            0.6 * early(30.0),
            (0.25 + (t + s * 120.0) / 1200.0) * early(120.0),
            0.18 * early(60.0),
            0.35 * early(90.0),
            0.3 * early(75.0),
            0.25 * early(100.0),
            0.2 * early(150.0),
        ];
        let mut r = self.rng.f() * w.iter().sum::<f32>();
        for (k, wk) in w.iter().enumerate() {
            if r < *wk {
                return k as u8;
            }
            r -= wk;
        }
        GRUNT
    }

    pub(crate) fn director(&mut self, dt: f32) {
        let alive: Vec<V3> = self.players.iter().filter(|p| p.alive()).map(|p| p.pos).collect();
        if alive.is_empty() {
            return;
        }
        if self.phase == PHASE_ARENA {
            self.arena_director(dt, &alive);
            return;
        }
        let n = self.active_count() as f32;
        let mins = self.stage_time / 60.0;
        let pf = 1.0 + SPAWN_PLAYER_FACTOR * (n - 1.0);
        let rate = (SPAWN_RATE + SPAWN_RATE_PER_MIN * mins) * pf * (1.0 + self.overtime() * 2.0) * (1.0 + 0.15 * self.stage as f32);
        let cap = ((ALIVE_BASE + ALIVE_PER_PLAYER * (n - 1.0) + ALIVE_PER_STAGE * self.stage as f32 + mins * 8.0) as usize).min(ALIVE_MAX);
        let elite_chance = (0.02 + mins * 0.01 + self.stage as f32 * 0.04 + self.overtime() * 0.2).min(ELITE_MAX);
        self.spawn_acc += rate * dt;
        while self.spawn_acc >= 1.0 {
            self.spawn_acc -= 1.0;
            if self.enemies.len() >= cap {
                continue;
            }
            let kind = self.pick_kind();
            let elite = self.rng.f() < elite_chance;
            for _ in 0..4 {
                let around = alive[self.rng.below(alive.len())];
                let a = self.rng.range(0.0, TAU);
                let d = self.rng.range(22.0, 32.0);
                let at = around + v3(a.cos() * d, 0.0, a.sin() * d);
                if self.spawn_enemy(kind, at, elite).is_some() {
                    break;
                }
            }
        }

        self.swarm_timer += dt;
        if self.swarm_timer >= SWARM_EVERY + 30.0 {
            self.swarm_timer = 0.0;
            let around = alive[self.rng.below(alive.len())];
            let count = 10 + (self.stage_time / 15.0) as usize + 5 * self.stage as usize;
            let mut made = 0;
            for k in 0..count {
                let a = k as f32 / count as f32 * TAU;
                if self.enemies.len() < ALIVE_MAX {
                    made += self.spawn_enemy(RUNNER, around + v3(a.cos() * 18.0, 0.0, a.sin() * 18.0), false).is_some() as u16;
                }
            }
            self.ev(ev::SWARM, around, V3::ZERO, made);
        }
    }

    fn arena_director(&mut self, dt: f32, alive: &[V3]) {
        if self.boss_warn <= 0.0 {
            return;
        }
        self.boss_warn -= dt;
        if self.boss_warn > 0.0 {
            return;
        }
        self.boss_warn = 0.0;
        let tier = self.bosses_killed + 1;
        let kind = BOSSES[self.bosses_killed as usize % BOSSES.len()];
        if self.spawn_enemy(kind, v3(0.0, 0.0, 0.0), false).is_none() {
            // Arena centre is always valid; fall back next to a player.
            self.spawn_enemy(kind, alive[0] + v3(8.0, 0.0, 0.0), false);
        }
        let pos = self.enemies.last().map(|e| e.pos).unwrap_or(V3::ZERO);
        self.ev(ev::BOSS_SPAWN, pos, V3::ZERO, kind as u16);
        if tier >= BOSS_GUARD_TIER {
            self.spawn_enemy(BRUTE, v3(4.0, 0.0, 4.0), true);
        }
    }
}
