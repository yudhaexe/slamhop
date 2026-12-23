//! Player movement: ground run, slide (boost + downhill gain), slide-jump, bunny hop, air steering.
//! Runs on the client (zero-latency); the server only sanity-checks the result.
//! `steer` decides velocity. Moving the body is done either by Jolt Physics in the browser
//! (`after_physics`) or by the analytic arena (`step`, used by tests and headless bots).
use crate::map::{Map, SWIM_DEPTH};
use crate::config::*;
use crate::math::{v3, V3};

const UP: V3 = v3(0.0, 1.0, 0.0);

#[derive(Clone, Copy, Debug, Default)]
pub struct Input {
    /// -1..1 forward/back and right/left, relative to `yaw`.
    pub fwd: f32,
    pub right: f32,
    /// Camera yaw in radians (three.js convention: yaw 0 looks toward -Z).
    pub yaw: f32,
    pub jump: bool,
    pub slide: bool,
    /// Walk instead of sprint (players walk by default and toggle sprint; bots and tests sprint).
    pub walk: bool,
    /// Dodge roll (fresh press; costs energy).
    pub dodge: bool,
}

#[derive(Clone, Debug)]
pub struct Body {
    pub pos: V3,
    pub vel: V3,
    pub on_ground: bool,
    pub sliding: bool,
    /// Floating in deep water.
    pub swimming: bool,
    /// Counts jump-pad launches (client plays an effect when it changes).
    pub launches: u32,
    /// Jump and slide-boost multipliers from tomes (set by the owner each frame).
    pub jump_mult: f32,
    pub slide_mult: f32,
    /// Ground normal from the last physics step (up when airborne).
    pub normal: V3,
    /// Dodge energy (0..ENERGY_MAX); only dodging spends it.
    pub energy: f32,
    /// Energy regen multiplier from tomes (set by the owner each frame).
    pub energy_mult: f32,
    /// Seconds left of the current dodge roll (> 0 while rolling).
    pub dodge_t: f32,
    /// Counts dodges (the owner reports them; the client plays an effect when it changes).
    pub dodges: u32,
    /// Glider open (jump held while falling from height).
    pub gliding: bool,
    /// Ground grip (1 normal; a blizzard makes it slippery). Set by the owner each frame.
    pub grip: f32,
    dodge_dir: V3,
    prev_dodge: bool,
    ground_time: f32,
    jump_lock: f32,
    slide_cd: f32,
    jump_buffer: f32,
    prev_jump: bool,
}

impl Body {
    pub fn new(pos: V3) -> Body {
        Body {
            pos,
            vel: V3::ZERO,
            on_ground: true,
            sliding: false,
            swimming: false,
            launches: 0,
            jump_mult: 1.0,
            slide_mult: 1.0,
            normal: UP,
            energy: ENERGY_MAX,
            energy_mult: 1.0,
            dodge_t: 0.0,
            dodges: 0,
            gliding: false,
            grip: 1.0,
            dodge_dir: V3::ZERO,
            prev_dodge: false,
            ground_time: 1.0,
            jump_lock: 0.0,
            slide_cd: 0.0,
            jump_buffer: 0.0,
            prev_jump: false,
        }
    }
}

fn accelerate(vel: &mut V3, wish: V3, wish_speed: f32, accel: f32, dt: f32) {
    let add = wish_speed - vel.flat().dot(wish);
    if add <= 0.0 {
        return;
    }
    let a = (accel * dt).min(add);
    let before = vel.len_flat().max(wish_speed);
    vel.x += wish.x * a;
    vel.z += wish.z * a;
    // Steering redirects momentum but never adds speed above the cap (no endless strafe gain).
    let after = vel.len_flat();
    if after > before {
        vel.x *= before / after;
        vel.z *= before / after;
    }
}

fn friction(vel: &mut V3, f: f32, dt: f32) {
    let s = vel.len_flat();
    if s < 1e-3 {
        vel.x = 0.0;
        vel.z = 0.0;
        return;
    }
    let ns = (s - s.max(STOP_SPEED) * f * dt).max(0.0);
    vel.x *= ns / s;
    vel.z *= ns / s;
}

/// Advance one step on the analytic arena. Returns slam power (> 0) when landing hard.
pub fn step(b: &mut Body, inp: &Input, dt: f32, speed_mult: f32, map: &Map) -> f32 {
    steer(b, inp, dt, speed_mult, map);
    integrate_map(b, dt, map)
}

/// Velocity rules for one step: run, slide, jump, gravity. Does not move the body.
pub fn steer(b: &mut Body, inp: &Input, dt: f32, speed_mult: f32, map: &Map) {
    let (s, c) = inp.yaw.sin_cos();
    let fwd = v3(-s, 0.0, -c);
    let right = v3(c, 0.0, -s);
    let wish = (fwd * inp.fwd + right * inp.right).norm();
    let mut run = RUN_SPEED * speed_mult;
    if b.on_ground || b.swimming || b.dodge_t > 0.0 {
        b.gliding = false;
    }
    // Feet more than SWIM_FLOAT under the surface: swim. Shallower water only slows you down.
    let under = map.water - b.pos.y;
    b.swimming = under > SWIM_FLOAT && map.water_depth(b.pos.x, b.pos.z) > SWIM_DEPTH;
    if under > 0.05 && !b.swimming {
        run *= WADE_SPEED;
    }
    if inp.walk {
        run *= WALK_SPEED;
    }

    // Holding jump auto-hops; a fresh press is buffered briefly.
    if inp.jump && !b.prev_jump {
        b.jump_buffer = JUMP_BUFFER;
    } else {
        b.jump_buffer = (b.jump_buffer - dt).max(0.0);
    }
    b.prev_jump = inp.jump;
    b.slide_cd = (b.slide_cd - dt).max(0.0);
    b.jump_lock = (b.jump_lock - dt).max(0.0);

    // Dodge roll: a short burst in the move direction (or straight ahead), paid with energy.
    let fresh = inp.dodge && !b.prev_dodge;
    b.prev_dodge = inp.dodge;
    if fresh && b.dodge_t <= 0.0 && b.energy >= DODGE_COST && !b.swimming {
        b.energy -= DODGE_COST;
        b.dodge_t = DODGE_TIME;
        b.dodges += 1;
        b.sliding = false;
        b.dodge_dir = if wish.len_flat() > 0.1 { wish } else { fwd };
    }
    if b.dodge_t > 0.0 {
        b.dodge_t -= dt;
        let v = b.dodge_dir * DODGE_SPEED;
        b.vel = v3(v.x, if b.on_ground { b.vel.y.max(0.0) } else { b.vel.y - GRAVITY * dt }, v.z);
        if b.dodge_t <= 0.0 {
            // Come out of the roll at run pace.
            let out = b.dodge_dir * run;
            b.vel = v3(out.x, b.vel.y, out.z);
        }
        return;
    }
    b.energy = (b.energy + ENERGY_REGEN * b.energy_mult * dt).min(ENERGY_MAX);

    if b.swimming {
        b.sliding = false;
        friction(&mut b.vel, FRICTION * 0.6, dt);
        accelerate(&mut b.vel, wish, run * SWIM_SPEED, GROUND_ACCEL * 0.5, dt);
        // Float with the head above water; jump out when near the surface.
        b.vel.y = ((map.water - SWIM_FLOAT - b.pos.y) * 5.0).clamp(-4.0, 4.0);
        if (b.jump_buffer > 0.0 || inp.jump) && under < SWIM_FLOAT + 0.4 {
            b.vel.y = JUMP_SPEED * 0.85 * b.jump_mult;
            b.jump_buffer = 0.0;
            b.jump_lock = 0.1;
            b.swimming = false;
        }
        b.on_ground = false;
        return;
    }
    if b.on_ground && b.jump_lock <= 0.0 && map.pad_at(b.pos) {
        let dir = if wish.len_flat() > 0.1 { wish } else { b.vel.flat().norm() };
        b.vel += dir * PAD_PUSH;
        b.vel.y = PAD_SPEED;
        b.on_ground = false;
        b.sliding = false;
        b.jump_lock = 0.2;
        b.launches += 1;
        return;
    }

    if b.on_ground {
        b.ground_time += dt;
        let hs = b.vel.len_flat();
        if inp.slide && !b.sliding && hs > SLIDE_MIN_SPEED {
            b.sliding = true;
            if b.slide_cd <= 0.0 {
                let dir = b.vel.flat().norm();
                b.vel += dir * (SLIDE_BOOST * b.slide_mult);
                b.slide_cd = SLIDE_COOLDOWN;
            }
        }
        if b.sliding && (!inp.slide || hs < SLIDE_END_SPEED) {
            b.sliding = false;
        }
        if b.sliding {
            friction(&mut b.vel, SLIDE_FRICTION, dt);
            let n = b.normal;
            let (gx, gz) = (-n.x / n.y.max(0.2), -n.z / n.y.max(0.2));
            b.vel.x -= gx * GRAVITY * SLIDE_GRAVITY * dt;
            b.vel.z -= gz * GRAVITY * SLIDE_GRAVITY * dt;
            accelerate(&mut b.vel, wish, run * 0.4, SLIDE_STEER, dt);
        } else {
            // Bunny hop: no friction during the first moments after landing.
            if b.ground_time > BHOP_WINDOW {
                friction(&mut b.vel, FRICTION * b.grip, dt);
            }
            accelerate(&mut b.vel, wish, run, GROUND_ACCEL * (0.5 + 0.5 * b.grip), dt);
        }
        if b.jump_buffer > 0.0 || inp.jump {
            b.vel.y = b.vel.y.max(0.0) + JUMP_SPEED * b.jump_mult;
            b.on_ground = false;
            b.sliding = false;
            b.jump_buffer = 0.0;
            b.jump_lock = 0.1;
        }
    } else {
        // A normal hop never lands faster than its take-off speed, so holding jump to bunny hop never opens it.
        b.gliding = inp.jump && (b.gliding || b.vel.y < -(JUMP_SPEED * b.jump_mult + 1.0));
        if b.gliding {
            accelerate(&mut b.vel, wish, run * GLIDE_CONTROL, AIR_ACCEL, dt);
            b.vel.y = (b.vel.y - GRAVITY * dt).max(-GLIDE_FALL);
        } else {
            accelerate(&mut b.vel, wish, run * AIR_CONTROL, AIR_ACCEL, dt);
            b.vel.y -= GRAVITY * dt;
        }
    }

    let hs = b.vel.len_flat();
    if hs > MAX_SPEED {
        b.vel.x *= MAX_SPEED / hs;
        b.vel.z *= MAX_SPEED / hs;
    }
}

/// Take the result of an external physics step (Jolt). Returns slam power (> 0) when landing hard.
pub fn after_physics(b: &mut Body, pos: V3, vel: V3, grounded: bool, normal: V3) -> f32 {
    // Right after a jump the capsule still touches the floor for a frame; ignore that contact.
    let grounded = grounded && b.jump_lock <= 0.0;
    let impact = -b.vel.y;
    let landed = grounded && !b.on_ground;
    b.pos = pos;
    b.vel = vel;
    b.normal = if grounded { normal } else { UP };
    b.on_ground = grounded;
    if landed {
        b.ground_time = 0.0;
        if impact > SLAM_MIN_IMPACT {
            return impact;
        }
    }
    0.0
}

fn integrate_map(b: &mut Body, dt: f32, map: &Map) -> f32 {
    let old = b.pos;
    let mut p = map.collide(v3(old.x + b.vel.x * dt, old.y, old.z + b.vel.z * dt), PLAYER_RADIUS);
    // Wall/pillar hits eat the velocity into them.
    let moved = (p - old) * (1.0 / dt);
    b.vel.x = moved.x;
    b.vel.z = moved.z;
    let h = map.height(p.x, p.z);

    let mut slam = 0.0;
    if b.on_ground {
        let ballistic = old.y + b.vel.y * dt - 0.5 * GRAVITY * dt * dt;
        if h < ballistic - 0.002 && b.vel.y > 0.3 {
            // Terrain curves away faster than gravity: launch off the crest.
            b.on_ground = false;
            p.y = ballistic;
            b.vel.y -= GRAVITY * dt;
        } else {
            b.vel.y = (h - old.y) / dt;
            p.y = h;
        }
    } else {
        p.y = old.y + b.vel.y * dt;
        if p.y <= h {
            let impact = -b.vel.y;
            if impact > SLAM_MIN_IMPACT {
                slam = impact;
            }
            p.y = h;
            b.vel.y = 0.0;
            b.on_ground = true;
            b.ground_time = 0.0;
        }
    }
    b.pos = p;
    let (gx, gz) = map.gradient(p.x, p.z);
    b.normal = if b.on_ground { v3(-gx, 1.0, -gz).norm() } else { UP };
    slam
}
