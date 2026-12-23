//! Seeded maps. A stage field (terraced hills, river and lakes, trees, rocks, jump pads, altar plaza)
//! or the round boss arena. Server and client build the same map from (seed, biome),
//! so maps never cross the network.
use crate::math::{v3, Rng, V3};

/// Heightfield samples per side, metres per sample, and half extent of the grid.
pub const GRID: usize = 200;
pub const CELL: f32 = 1.2;
pub const HALF: f32 = 119.4; // (GRID - 1) * CELL / 2

pub const FOREST: u8 = 0;
pub const CANYON: u8 = 1;
pub const SWAMP: u8 = 2;
pub const ARENA: u8 = 3;
pub const DESERT: u8 = 4;
pub const TUNDRA: u8 = 5;
/// Stage fields (the arena is not one of them).
pub const FIELD_BIOMES: [u8; 5] = [FOREST, CANYON, SWAMP, DESERT, TUNDRA];

pub const FIELD_RADIUS: f32 = 110.0;
pub const ARENA_RADIUS: f32 = 40.0;
/// Altar plaza at the map centre (boss teleporter).
pub const ALTAR_RADIUS: f32 = 5.0;
pub const PLAZA_RADIUS: f32 = 13.0;
pub const PAD_RADIUS: f32 = 1.3;
/// Deeper than this counts as swimming.
pub const SWIM_DEPTH: f32 = 0.35;

#[derive(Clone, Copy, Debug)]
pub struct Tree {
    pub x: f32,
    pub z: f32,
    pub s: f32,
}

#[derive(Clone, Copy, Debug)]
pub struct Rock {
    pub x: f32,
    pub z: f32,
    pub r: f32,
    pub h: f32,
}

/// Static round obstacle used for collision: trunk or rock.
#[derive(Clone, Copy, Debug)]
struct Obst {
    x: f32,
    z: f32,
    r: f32,
    top: f32,
}

const OB_CELL: f32 = 8.0;
const OB_N: usize = 30; // 30 * 8 m = 240 m

struct Biome {
    amp: f32,
    step: f32,
    terrace: f32,
    water_q: f32,
    trees: usize,
    rocks: usize,
    river: f32,
}

const BIOMES: [Biome; 5] = [
    // Forest: rolling hills, river, dense trees.
    Biome { amp: 15.0, step: 3.5, terrace: 0.55, water_q: 0.16, trees: 320, rocks: 35, river: 3.0 },
    // Canyon: tall plateaus with ramps, dry ravine, few trees.
    Biome { amp: 24.0, step: 5.0, terrace: 0.85, water_q: 0.06, trees: 90, rocks: 60, river: 5.0 },
    // Swamp: low and wet, many shallow pools.
    Biome { amp: 8.0, step: 2.0, terrace: 0.3, water_q: 0.34, trees: 240, rocks: 20, river: 1.5 },
    // Desert: long low dunes, nearly dry, a few dead trees.
    Biome { amp: 11.0, step: 2.5, terrace: 0.15, water_q: 0.02, trees: 35, rocks: 45, river: 0.6 },
    // Tundra: snowy hills, frozen lakes, pines.
    Biome { amp: 14.0, step: 3.0, terrace: 0.45, water_q: 0.12, trees: 220, rocks: 40, river: 2.0 },
];

pub struct Map {
    pub seed: u32,
    pub biome: u8,
    pub radius: f32,
    /// Water surface height (very low = no water).
    pub water: f32,
    /// GRID × GRID heights, row-major by z then x, starting at (-HALF, -HALF).
    pub h: Vec<f32>,
    pub trees: Vec<Tree>,
    pub rocks: Vec<Rock>,
    pub pads: Vec<V3>,
    obst: Vec<Obst>,
    ob_grid: Vec<Vec<u16>>,
}

fn hash(x: i32, z: i32, seed: u32) -> f32 {
    let mut h = (x as u32).wrapping_mul(0x8da6_b343) ^ (z as u32).wrapping_mul(0xd816_3841) ^ seed.wrapping_mul(0xcb1a_b31f);
    h ^= h >> 13;
    h = h.wrapping_mul(0x5bd1_e995);
    h ^= h >> 15;
    (h & 0xff_ffff) as f32 / 16_777_215.0
}

fn vnoise(x: f32, z: f32, seed: u32) -> f32 {
    let (xi, zi) = (x.floor(), z.floor());
    let (fx, fz) = (x - xi, z - zi);
    let (sx, sz) = (fx * fx * (3.0 - 2.0 * fx), fz * fz * (3.0 - 2.0 * fz));
    let (i, j) = (xi as i32, zi as i32);
    let a = hash(i, j, seed) + (hash(i + 1, j, seed) - hash(i, j, seed)) * sx;
    let b = hash(i, j + 1, seed) + (hash(i + 1, j + 1, seed) - hash(i, j + 1, seed)) * sx;
    a + (b - a) * sz
}

fn fbm(x: f32, z: f32, seed: u32, oct: u32) -> f32 {
    let (mut sum, mut amp, mut f, mut norm) = (0.0, 0.5, 1.0, 0.0);
    for o in 0..oct {
        sum += vnoise(x * f, z * f, seed.wrapping_add(o * 7919)) * amp;
        norm += amp;
        amp *= 0.5;
        f *= 2.03;
    }
    sum / norm
}

fn smooth(a: f32, b: f32, x: f32) -> f32 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

impl Map {
    /// Stage field for `biome` (FOREST/CANYON/SWAMP) or the boss arena (ARENA).
    pub fn new(seed: u32, biome: u8) -> Map {
        let mut m = Map {
            seed,
            biome,
            radius: if biome == ARENA { ARENA_RADIUS } else { FIELD_RADIUS },
            water: -1000.0,
            h: vec![0.0; GRID * GRID],
            trees: Vec::new(),
            rocks: Vec::new(),
            pads: Vec::new(),
            obst: Vec::new(),
            ob_grid: vec![Vec::new(); OB_N * OB_N],
        };
        if biome == ARENA {
            m.build_arena();
        } else {
            m.build_field();
        }
        m.index_obstacles();
        m
    }

    fn sample_xz(i: usize) -> (f32, f32) {
        ((i % GRID) as f32 * CELL - HALF, (i / GRID) as f32 * CELL - HALF)
    }

    fn build_field(&mut self) {
        let b = &BIOMES[match self.biome {
            DESERT => 3,
            TUNDRA => 4,
            k => (k % 3) as usize,
        }];
        let seed = self.seed;
        let mut rng = Rng(seed | 1);
        let (ra, rf, rp, ro) = (rng.range(15.0, 35.0), rng.range(22.0, 40.0), rng.range(0.0, std::f32::consts::TAU), rng.range(-40.0, 40.0));
        let swap = rng.f() < 0.5;
        for i in 0..GRID * GRID {
            let (x, z) = Self::sample_xz(i);
            let n = fbm(x / 55.0, z / 55.0, seed, 4);
            let ridge = 1.0 - (fbm(x / 20.0 + 31.0, z / 20.0 - 7.0, seed ^ 0x9e37, 3) * 2.0 - 1.0).abs();
            let mut h = (n * 0.8 + ridge * 0.25) * b.amp;
            let q = h / b.step;
            let terr = (q.floor() + smooth(0.55, 0.95, q.fract())) * b.step;
            h += (terr - h) * b.terrace;
            // River along a sine curve.
            let (u, v) = if swap { (z, x) } else { (x, z) };
            let d = (u - (ra * (v / rf + rp).sin() + ro)).abs();
            h -= b.river * (1.0 - smooth(2.5, 7.0, d));
            self.h[i] = h;
        }
        // Water level = height quantile, so every map has some water.
        let mut sorted = self.h.clone();
        sorted.sort_by(|a, b| a.total_cmp(b));
        self.water = sorted[(sorted.len() as f32 * b.water_q) as usize];
        for h in self.h.iter_mut() {
            *h = h.max(self.water - crate::config::MAX_WATER_DEPTH);
        }
        let plaza = self.height(0.0, 0.0).max(self.water + 1.2);
        for i in 0..GRID * GRID {
            let (x, z) = Self::sample_xz(i);
            let r = (x * x + z * z).sqrt();
            let k = smooth(PLAZA_RADIUS - 3.0, PLAZA_RADIUS + 9.0, r);
            let mut h = plaza + (self.h[i] - plaza) * k;
            // Mountain rim that hides the edge.
            let over = (r - (self.radius - 8.0)).max(0.0);
            h += over * over * 0.12;
            self.h[i] = h;
        }

        // Jump pads where something higher is close by.
        let mut tries = 0;
        while self.pads.len() < 6 && tries < 400 {
            tries += 1;
            let p = self.disc_point(&mut rng, 22.0, self.radius - 16.0);
            if !self.dry(p.x, p.z, 0.3) || self.slope(p.x, p.z) > 0.35 {
                continue;
            }
            let base = self.height(p.x, p.z);
            let high = (0..8).any(|k| {
                let a = k as f32 * 0.785;
                self.height(p.x + a.cos() * 7.0, p.z + a.sin() * 7.0) > base + 2.5
            });
            if (high || tries > 300) && self.pads.iter().all(|q| q.dist_flat(p) > 25.0) {
                self.pads.push(v3(p.x, base, p.z));
            }
        }
        for _ in 0..b.rocks * 6 {
            if self.rocks.len() >= b.rocks {
                break;
            }
            let p = self.disc_point(&mut rng, PLAZA_RADIUS + 4.0, self.radius - 7.0);
            let r = rng.range(1.0, 2.6);
            if self.dry(p.x, p.z, 0.2) && self.clear(p, r + 3.0) {
                let h = r * rng.range(0.9, 1.6);
                self.rocks.push(Rock { x: p.x, z: p.z, r, h });
                self.obst.push(Obst { x: p.x, z: p.z, r, top: self.height(p.x, p.z) + h });
            }
        }
        for _ in 0..b.trees * 6 {
            if self.trees.len() >= b.trees {
                break;
            }
            let p = self.disc_point(&mut rng, PLAZA_RADIUS + 3.0, self.radius - 6.0);
            let s = rng.range(0.8, 1.5);
            if self.dry(p.x, p.z, 0.4) && self.slope(p.x, p.z) < 0.7 && self.clear(p, 2.2) {
                self.trees.push(Tree { x: p.x, z: p.z, s });
                self.obst.push(Obst { x: p.x, z: p.z, r: 0.35 * s, top: self.height(p.x, p.z) + 5.0 * s });
            }
        }
    }

    fn build_arena(&mut self) {
        for i in 0..GRID * GRID {
            let (x, z) = Self::sample_xz(i);
            let r = (x * x + z * z).sqrt();
            let over = (r - (self.radius - 4.0)).max(0.0);
            // Bowl: slide into the middle, high ground on the rim.
            self.h[i] = (r / self.radius).powi(2) * 7.0 + over * over * 0.4;
        }
        for k in 0..8 {
            let a = k as f32 * 0.785 + 0.39;
            let (x, z) = (a.cos() * 25.0, a.sin() * 25.0);
            self.rocks.push(Rock { x, z, r: 1.6, h: 7.0 });
            self.obst.push(Obst { x, z, r: 1.6, top: self.height(x, z) + 7.0 });
        }
        for k in 0..4 {
            let a = k as f32 * 1.571;
            let p = v3(a.cos() * 14.0, 0.0, a.sin() * 14.0);
            self.pads.push(v3(p.x, self.height(p.x, p.z), p.z));
        }
    }

    fn index_obstacles(&mut self) {
        for (i, o) in self.obst.iter().enumerate() {
            let (x0, z0) = ob_cell(o.x - o.r - 1.0, o.z - o.r - 1.0);
            let (x1, z1) = ob_cell(o.x + o.r + 1.0, o.z + o.r + 1.0);
            for z in z0..=z1 {
                for x in x0..=x1 {
                    self.ob_grid[z * OB_N + x].push(i as u16);
                }
            }
        }
    }

    fn disc_point(&self, rng: &mut Rng, min_r: f32, max_r: f32) -> V3 {
        let a = rng.range(0.0, std::f32::consts::TAU);
        let r = (rng.range((min_r / max_r).powi(2), 1.0)).sqrt() * max_r;
        v3(a.cos() * r, 0.0, a.sin() * r)
    }

    fn clear(&self, p: V3, gap: f32) -> bool {
        self.obst.iter().all(|o| (o.x - p.x).powi(2) + (o.z - p.z).powi(2) > (o.r + gap).powi(2))
            && self.pads.iter().all(|q| q.dist_flat(p) > gap + PAD_RADIUS + 2.0)
    }

    /// Static obstacles as (x, z, radius, top height).
    pub fn obstacles(&self) -> impl Iterator<Item = (f32, f32, f32, f32)> + '_ {
        self.obst.iter().map(|o| (o.x, o.z, o.r, o.top))
    }

    /// Dry ground with `margin` metres above the water line.
    pub fn dry(&self, x: f32, z: f32, margin: f32) -> bool {
        self.height(x, z) > self.water + margin
    }

    pub fn slope(&self, x: f32, z: f32) -> f32 {
        let (gx, gz) = self.gradient(x, z);
        (gx * gx + gz * gz).sqrt()
    }

    /// Bilinear height of the terrain (no obstacles).
    pub fn height(&self, x: f32, z: f32) -> f32 {
        let fx = ((x + HALF) / CELL).clamp(0.0, (GRID - 1) as f32 - 0.001);
        let fz = ((z + HALF) / CELL).clamp(0.0, (GRID - 1) as f32 - 0.001);
        let (i, j) = (fx as usize, fz as usize);
        let (tx, tz) = (fx - i as f32, fz - j as f32);
        let k = j * GRID + i;
        let a = self.h[k] + (self.h[k + 1] - self.h[k]) * tx;
        let b = self.h[k + GRID] + (self.h[k + GRID + 1] - self.h[k + GRID]) * tx;
        a + (b - a) * tz
    }

    /// Slope (dh/dx, dh/dz).
    pub fn gradient(&self, x: f32, z: f32) -> (f32, f32) {
        const E: f32 = 0.3;
        (
            (self.height(x + E, z) - self.height(x - E, z)) / (2.0 * E),
            (self.height(x, z + E) - self.height(x, z - E)) / (2.0 * E),
        )
    }

    pub fn ground(&self, x: f32, z: f32) -> V3 {
        v3(x, self.height(x, z), z)
    }

    /// Water depth at (x, z); ≤ 0 on dry land.
    pub fn water_depth(&self, x: f32, z: f32) -> f32 {
        self.water - self.height(x, z)
    }

    /// Jump pad under `p` (standing on it), if any.
    pub fn pad_at(&self, p: V3) -> bool {
        self.pads.iter().any(|q| q.dist_flat(p) < PAD_RADIUS && (p.y - q.y).abs() < 0.8)
    }

    /// Push a circle of radius `r` out of trunks and rocks (unless above them) and keep it inside the map.
    pub fn collide(&self, mut p: V3, r: f32) -> V3 {
        let (cx, cz) = ob_cell(p.x, p.z);
        for &i in &self.ob_grid[cz * OB_N + cx] {
            let o = self.obst[i as usize];
            if p.y >= o.top - 0.3 {
                continue;
            }
            let (dx, dz) = (p.x - o.x, p.z - o.z);
            let d2 = dx * dx + dz * dz;
            let min = o.r + r;
            if d2 < min * min {
                let d = d2.sqrt().max(1e-4);
                p.x = o.x + dx / d * min;
                p.z = o.z + dz / d * min;
            }
        }
        let d = p.len_flat();
        let max = self.radius - r;
        if d > max {
            p.x *= max / d;
            p.z *= max / d;
        }
        p
    }

    /// Random dry, open spot between `min_r` and `max_r` from the centre.
    pub fn random_spot(&self, rng: &mut Rng, min_r: f32, max_r: f32) -> V3 {
        let max_r = max_r.min(self.radius - 4.0);
        for _ in 0..60 {
            let p = self.disc_point(rng, min_r.min(max_r - 1.0), max_r);
            if self.dry(p.x, p.z, 0.3) && self.slope(p.x, p.z) < 0.5 && self.clear(p, 1.5) {
                return self.ground(p.x, p.z);
            }
        }
        self.ground(0.0, 0.0)
    }
}

fn ob_cell(x: f32, z: f32) -> (usize, usize) {
    let f = |v: f32| (((v + OB_N as f32 * OB_CELL / 2.0) / OB_CELL).floor() as i32).clamp(0, OB_N as i32 - 1) as usize;
    (f(x), f(z))
}
