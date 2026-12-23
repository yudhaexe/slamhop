//! Random map events (DESIGN-v7): vines, quicksand, tornadoes, sand/snow storms, gold rain.
//! The server owns timing, hazards and everything that hits enemies; player movement effects
//! (bound, bogged down, lifted, pushed, slippery) are applied by the client from the snapshot.
use crate::config::*;
use crate::content::*;
use crate::map::{CANYON, DESERT, FOREST, SWAMP, TUNDRA};
use crate::math::{v3, V3};
use crate::world::{ev, Hazard, World, PHASE_FIELD};

/// Events each field biome can roll.
pub fn biome_events(biome: u8) -> &'static [u8] {
    match biome {
        FOREST => &[EVT_VINES, EVT_VINES, EVT_GOLD],
        CANYON => &[EVT_TORNADO, EVT_SANDSTORM, EVT_GOLD],
        SWAMP => &[EVT_QUICKSAND, EVT_QUICKSAND, EVT_VINES, EVT_GOLD],
        DESERT => &[EVT_SANDSTORM, EVT_QUICKSAND, EVT_TORNADO],
        TUNDRA => &[EVT_BLIZZARD, EVT_BLIZZARD, EVT_VINES, EVT_GOLD],
        _ => &[],
    }
}

impl World {
    /// True while an event is running (after its warning).
    pub fn event_active(&self) -> bool {
        self.event != EVT_NONE && self.event_t <= EVENT_LEN
    }

    /// Fresh field: no event, the first one after EVENT_FIRST seconds.
    pub(crate) fn reset_event(&mut self) {
        self.event = EVT_NONE;
        self.event_t = 0.0;
        self.event_next = EVENT_FIRST;
    }

    pub(crate) fn update_event(&mut self, dt: f32) {
        if self.phase != PHASE_FIELD || self.altar_ready() {
            // Boss call or arena: any event ends now.
            if self.event != EVT_NONE {
                self.event = EVT_NONE;
                self.hazards.retain(|h| !matches!(h.kind, H_VINE | H_SAND | H_TORNADO));
            }
            return;
        }
        let alive: Vec<V3> = self.players.iter().filter(|p| p.alive()).map(|p| p.pos).collect();
        if alive.is_empty() {
            return;
        }
        if self.event == EVT_NONE {
            self.event_next -= dt;
            let pool = biome_events(self.map.biome);
            if self.event_next <= 0.0 && !pool.is_empty() {
                self.event = pool[self.rng.below(pool.len())];
                self.event_t = EVENT_WARN + EVENT_LEN;
                self.event_dir = self.rng.range(0.0, std::f32::consts::TAU);
                self.event_tick = 0.0;
                self.ev(ev::MAP_EVENT, V3::ZERO, V3::ZERO, self.event as u16);
            }
            return;
        }
        let was_active = self.event_active();
        self.event_t -= dt;
        if self.event_t <= 0.0 {
            if self.event == EVT_SANDSTORM {
                // Weathered the storm: a few coins each.
                for p in self.players.iter_mut().filter(|p| p.alive()) {
                    p.gold += STORM_REWARD;
                }
            }
            self.event = EVT_NONE;
            self.event_next = self.rng.range(EVENT_GAP.0, EVENT_GAP.1);
            return;
        }
        if !self.event_active() {
            return;
        }
        let n = alive.len();
        if !was_active {
            self.start_event(&alive);
        }
        self.event_tick -= dt;
        match self.event {
            EVT_VINES if self.event_tick <= 0.0 => {
                self.event_tick = VINE_EVERY;
                let dmg = VINE_DMG * self.difficulty().dmg;
                for &p in &alive {
                    let at = self.map.ground(p.x, p.z);
                    self.hazards.push(Hazard { kind: H_VINE, pos: at, vel: V3::ZERO, dmg, r: VINE_RADIUS, life: VINE_TELL + VINE_BIND, hit: 0, t: 0.0 });
                }
            }
            EVT_BLIZZARD => {
                for e in self.enemies.iter_mut().filter(|e| !is_boss(e.kind)) {
                    e.slow = e.slow.max(0.3);
                }
            }
            EVT_GOLD if self.event_tick <= 0.0 && self.event_t > EVENT_LEN - GOLD_RAIN_TIME => {
                self.event_tick = GOLD_RAIN_EVERY;
                let c = alive[self.rng.below(n)];
                let a = self.rng.range(0.0, std::f32::consts::TAU);
                let d = self.rng.range(4.0, 14.0);
                let at = self.map.ground(c.x + a.cos() * d, c.z + a.sin() * d);
                self.drop_pickup(K_COIN, at + v3(0.0, 0.5, 0.0), GOLD_RAIN_VALUE);
            }
            _ => {}
        }
    }

    /// One-off spawns when the warning ends.
    fn start_event(&mut self, alive: &[V3]) {
        let n = alive.len();
        match self.event {
            EVT_QUICKSAND => {
                for k in 0..SAND_POOLS + SAND_POOLS_PER_PLAYER * n {
                    let c = alive[k % n];
                    let a = self.rng.range(0.0, std::f32::consts::TAU);
                    let d = self.rng.range(6.0, 28.0);
                    let at = self.map.ground(c.x + a.cos() * d, c.z + a.sin() * d);
                    if at.len_flat() < self.map.radius - 6.0 {
                        self.hazards.push(Hazard { kind: H_SAND, pos: at, vel: V3::ZERO, dmg: 0.0, r: SAND_RADIUS, life: EVENT_LEN, hit: 0, t: 0.0 });
                    }
                }
            }
            EVT_TORNADO => {
                for k in 0..1 + n / 3 {
                    let c = alive[(k * 7) % n];
                    let a = self.rng.range(0.0, std::f32::consts::TAU);
                    let at = self.map.ground(c.x + a.cos() * 30.0, c.z + a.sin() * 30.0);
                    let at = if at.len_flat() < self.map.radius - 8.0 { at } else { self.map.ground(c.x * 0.5, c.z * 0.5) };
                    let dmg = TORNADO_DMG * self.difficulty().dmg;
                    self.hazards.push(Hazard { kind: H_TORNADO, pos: at, vel: V3::ZERO, dmg, r: TORNADO_RADIUS, life: EVENT_LEN, hit: 0, t: 0.0 });
                }
            }
            _ => {}
        }
    }
}
