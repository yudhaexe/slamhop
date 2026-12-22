//! Enemy navigation: one flow field per player over a coarse grid (Dijkstra from the player outward).
//! Every enemy reads its next step in O(1), so 300 enemies cost the same as 3. Cliffs higher than
//! `CLIMB` cannot be walked up (only down), trees/rocks block cells, water costs extra.
//! Local avoidance between enemies is the separation pass in `combat.rs`.
use crate::config::MAX_PLAYERS;
use crate::map::Map;
use crate::math::{v3, V3};
use std::cmp::Reverse;
use std::collections::BinaryHeap;

pub const NAV_CELL: f32 = 2.4;
pub const NAV_N: usize = 100;
const HALF: f32 = NAV_N as f32 * NAV_CELL / 2.0;
/// Highest step up a walker can take between neighbouring cells.
pub const CLIMB: f32 = 1.4;
const UNREACHED: u16 = u16::MAX;
const BLOCKED: u8 = 255;
/// Rebuild a field at most this often, and at most this many fields per tick.
const REFRESH: f32 = 0.4;
const BUDGET: usize = 2;

const DIRS: [(i32, i32, u16); 8] = [
    (1, 0, 10),
    (-1, 0, 10),
    (0, 1, 10),
    (0, -1, 10),
    (1, 1, 14),
    (1, -1, 14),
    (-1, 1, 14),
    (-1, -1, 14),
];

struct Field {
    goal: usize,
    age: f32,
    dist: Vec<u16>,
}

pub struct Nav {
    /// Per-cell extra cost; BLOCKED = not walkable.
    cost: Vec<u8>,
    h: Vec<f32>,
    fields: Vec<Option<Field>>,
    heap: BinaryHeap<Reverse<(u16, u32)>>,
}

pub fn cell(p: V3) -> Option<usize> {
    let x = ((p.x + HALF) / NAV_CELL).floor();
    let z = ((p.z + HALF) / NAV_CELL).floor();
    if x < 0.0 || z < 0.0 || x >= NAV_N as f32 || z >= NAV_N as f32 {
        return None;
    }
    Some(z as usize * NAV_N + x as usize)
}

fn center(c: usize) -> (f32, f32) {
    (
        (c % NAV_N) as f32 * NAV_CELL - HALF + NAV_CELL / 2.0,
        (c / NAV_N) as f32 * NAV_CELL - HALF + NAV_CELL / 2.0,
    )
}

impl Nav {
    pub fn new(map: &Map) -> Nav {
        let mut cost = vec![0u8; NAV_N * NAV_N];
        let mut h = vec![0f32; NAV_N * NAV_N];
        for c in 0..NAV_N * NAV_N {
            let (x, z) = center(c);
            h[c] = map.height(x, z);
            if (x * x + z * z).sqrt() > map.radius - 2.0 {
                cost[c] = BLOCKED;
            } else if map.water_depth(x, z) > 0.3 {
                cost[c] = 12;
            }
        }
        for (x, z, r, _) in map.obstacles() {
            // Block cells whose centre lies inside the obstacle (plus a little body room).
            let rr = r + 0.4;
            let mut zz = z - rr;
            while zz <= z + rr {
                let mut xx = x - rr;
                while xx <= x + rr {
                    if let Some(c) = cell(v3(xx, 0.0, zz)) {
                        let (cx, cz) = center(c);
                        if (cx - x).powi(2) + (cz - z).powi(2) <= rr * rr {
                            cost[c] = BLOCKED;
                        }
                    }
                    xx += NAV_CELL * 0.5;
                }
                zz += NAV_CELL * 0.5;
            }
        }
        Nav {
            cost,
            h,
            fields: (0..MAX_PLAYERS).map(|_| None).collect(),
            heap: BinaryHeap::new(),
        }
    }

    pub fn walkable(&self, p: V3) -> bool {
        cell(p).is_some_and(|c| self.cost[c] != BLOCKED)
    }

    /// Keep each living player's field fresh. `goals[i]` = position of player i, None if not a target.
    pub fn update(&mut self, goals: &[Option<V3>], dt: f32) {
        let mut built = 0;
        for (i, g) in goals.iter().enumerate().take(MAX_PLAYERS) {
            let Some(goal) = g.and_then(cell) else {
                self.fields[i] = None;
                continue;
            };
            if let Some(f) = self.fields[i].as_mut() {
                f.age += dt;
                if f.goal == goal || f.age < REFRESH {
                    continue;
                }
            }
            if built >= BUDGET {
                continue;
            }
            built += 1;
            let mut dist = self.fields[i].take().map(|f| f.dist).unwrap_or_default();
            self.flood(goal, &mut dist);
            self.fields[i] = Some(Field { goal, age: 0.0, dist });
        }
    }

    fn flood(&mut self, goal: usize, dist: &mut Vec<u16>) {
        dist.clear();
        dist.resize(NAV_N * NAV_N, UNREACHED);
        dist[goal] = 0;
        self.heap.clear();
        self.heap.push(Reverse((0, goal as u32)));
        while let Some(Reverse((d, u))) = self.heap.pop() {
            let u = u as usize;
            if d > dist[u] {
                continue;
            }
            let (ux, uz) = ((u % NAV_N) as i32, (u / NAV_N) as i32);
            for &(dx, dz, step) in &DIRS {
                let (vx, vz) = (ux + dx, uz + dz);
                if vx < 0 || vz < 0 || vx >= NAV_N as i32 || vz >= NAV_N as i32 {
                    continue;
                }
                let v = vz as usize * NAV_N + vx as usize;
                // The enemy walks v -> u: it cannot climb a cliff.
                if self.cost[v] == BLOCKED || self.h[u] - self.h[v] > CLIMB * (step as f32 / 10.0) {
                    continue;
                }
                // No corner cutting past blocked cells.
                if dx != 0 && dz != 0 {
                    let a = uz as usize * NAV_N + vx as usize;
                    let b = vz as usize * NAV_N + ux as usize;
                    if self.cost[a] == BLOCKED || self.cost[b] == BLOCKED {
                        continue;
                    }
                }
                let nd = d.saturating_add(step + self.cost[v] as u16);
                if nd < dist[v] {
                    dist[v] = nd;
                    self.heap.push(Reverse((nd, v as u32)));
                }
            }
        }
    }

    /// Direction an enemy at `p` should walk to reach player `target`.
    /// None when there is no field or no walkable route (caller walks straight at the player).
    pub fn dir(&self, target: usize, p: V3) -> Option<V3> {
        let f = self.fields.get(target)?.as_ref()?;
        let c = cell(p)?;
        let here = f.dist[c];
        if here == UNREACHED {
            return None;
        }
        if here == 0 {
            return None;
        }
        let (cx, cz) = ((c % NAV_N) as i32, (c / NAV_N) as i32);
        let mut best = (here, c);
        for &(dx, dz, _) in &DIRS {
            let (x, z) = (cx + dx, cz + dz);
            if x < 0 || z < 0 || x >= NAV_N as i32 || z >= NAV_N as i32 {
                continue;
            }
            let n = z as usize * NAV_N + x as usize;
            if f.dist[n] < best.0 {
                best = (f.dist[n], n);
            }
        }
        if best.1 == c {
            return None;
        }
        let (tx, tz) = center(best.1);
        Some(v3(tx - p.x, 0.0, tz - p.z).norm())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::map::{Map, FOREST};

    #[test]
    fn field_leads_to_the_goal() {
        let map = Map::new(7, FOREST);
        let mut nav = Nav::new(&map);
        let goal = map.ground(0.0, 0.0);
        let mut goals = vec![None; MAX_PLAYERS];
        goals[0] = Some(goal);
        nav.update(&goals, 0.0);
        // Walk from a few reachable starts by following the field; must arrive.
        let mut arrived = 0;
        for k in 0..8 {
            let a = k as f32 * 0.785;
            let mut p = map.ground(a.cos() * 60.0, a.sin() * 60.0);
            if !nav.walkable(p) || nav.dir(0, p).is_none() {
                continue;
            }
            for _ in 0..2000 {
                match nav.dir(0, p) {
                    Some(d) => p = p + d * 0.5,
                    None => break,
                }
            }
            if p.dist_flat(goal) < NAV_CELL * 2.0 {
                arrived += 1;
            }
        }
        assert!(arrived >= 4, "only {arrived} of the reachable starts arrived");
    }
}
