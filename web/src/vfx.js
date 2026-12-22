// Layered VFX. Every effect is built from a few physical layers, each with its own behaviour:
//   flash  additive core, 40–120 ms: the instant of impact
//   spark  additive, stretched along its velocity, cools white → hue → dark, drag + gravity, skids on the ground
//   ember  additive, slow and buoyant, flickers; what is left after fire
//   smoke  alpha-blended and lit (not additive), grows and rises, fades; dark for fire, ground-tinted for dust
//   chunk  solid debris, full gravity, bounces on the terrain and settles
//   light  pooled point light that flares and decays (off on Low quality)
//   scorch terrain decal that cools from glowing to a dark mark
// Projectile rule (same for every weapon, one hue per weapon across all layers):
//   muzzle flash on spawn → body faces its velocity → world-space trail → impact by what it hit
//   (enemy: HIT event with direction · ground: dust + chunks + sparks · expired in the air: small fizzle).
import * as THREE from 'three';

const Z = new THREE.Vector3(0, 0, 1);
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), d3 = new THREE.Vector3();
const eul = new THREE.Euler(), col = new THREE.Color();
const TAU = Math.PI * 2;
const MAX_PARTICLES = 2600;

const palette = new Map();
/** Shared colour (hex × gain), never mutated. */
const C = (hex, k = 1) => {
  const key = hex * 10 + k;
  let c = palette.get(key);
  if (!c) palette.set(key, (c = new THREE.Color(hex).multiplyScalar(k)));
  return c;
};
const hot = (hex) => {
  const key = -hex - 1;
  let c = palette.get(key);
  if (!c) palette.set(key, (c = new THREE.Color(hex).lerp(new THREE.Color(1, 1, 1), 0.6).multiplyScalar(3.2)));
  return c;
};

/** Instanced layer with free orientation and a per-instance alpha (aAlpha). */
class Layer {
  constructor(scene, geo, mat, max, shadow = false) {
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(max).fill(1), 1);
    this.alpha.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAlpha', this.alpha);
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute float aAlpha;\nvarying float vAlpha;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;');
      sh.fragmentShader = 'varying float vAlpha;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vAlpha;');
    };
    mat.customProgramCacheKey = () => 'vfx-fade';
    this.m = new THREE.InstancedMesh(geo, mat, max);
    this.m.count = 0;
    this.m.frustumCulled = false;
    this.m.castShadow = shadow;
    this.m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.m.setColorAt(0, col.set(1, 1, 1));
    scene.add(this.m);
    this.max = max;
    this.n = 0;
  }
  begin() { this.n = 0; }
  put(x, y, z, q, sx, sy, sz, c, a) {
    if (this.n >= this.max) return;
    const i = this.n++;
    m4.compose(p3.set(x, y, z), q, s3.set(sx, sy, sz));
    this.m.setMatrixAt(i, m4);
    this.m.setColorAt(i, c);
    this.alpha.array[i] = a;
  }
  end() {
    this.m.count = this.n;
    this.m.instanceMatrix.needsUpdate = true;
    if (this.m.instanceColor) this.m.instanceColor.needsUpdate = true;
    this.alpha.needsUpdate = true;
  }
}

export class Vfx {
  constructor(scene) {
    const add = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.L = {
      flash: new Layer(scene, new THREE.IcosahedronGeometry(1, 1), add(), 96),
      spark: new Layer(scene, new THREE.BoxGeometry(0.08, 0.08, 1), add(), 1100),
      ember: new Layer(scene, new THREE.BoxGeometry(0.09, 0.09, 0.09), add(), 500),
      smoke: new Layer(scene, new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false }), 420),
      chunk: new Layer(scene, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), 360, true),
    };
    this.ps = [];
    // A fixed set of lights: adding/removing lights would recompile every lit material.
    this.lights = Array.from({ length: 3 }, () => {
      const l = new THREE.PointLight(0xffffff, 0, 10, 2);
      scene.add(l);
      return { l, t: 1, life: 1, i: 0 };
    });
    this.scorches = [];
    this.proj = new Map();
    this.frame = 0;
    this.dust = new THREE.Color(0x9a8a68);
    this.dustDark = new THREE.Color(0x6a5a44);
    this.scale = 1;
    this.lightsOn = true;
    this.hitBudget = 0;
  }

  /** Dust and debris take the colour of the ground they come from. */
  setGround(sand, cliff) {
    this.dust.setHex(sand).lerp(new THREE.Color(cliff), 0.35);
    this.dustDark.copy(this.dust).multiplyScalar(0.7);
    this.proj.clear();
    this.scorches.length = 0;
  }

  /** Quality 0 halves emission and turns the flash lights off. */
  setQuality(q) {
    this.scale = q === 0 ? 0.5 : 1;
    this.lightsOn = q > 0;
  }

  n(count) {
    const v = count * this.scale;
    return Math.floor(v) + (Math.random() < v % 1 ? 1 : 0);
  }

  // ------------------------------------------------------------------ primitives

  particle(L, x, y, z, vx, vy, vz, life, size, c0, c1, o) {
    if (this.ps.length >= MAX_PARTICLES) return;
    this.ps.push({
      L, x, y, z, vx, vy, vz, age: 0, life, size, c0, c1,
      grow: o?.grow ?? 1, drag: o?.drag ?? 0, g: o?.g ?? 0, a: o?.a ?? 1, bounce: o?.bounce ?? 0.3, delay: o?.delay ?? 0,
      spin: Math.random() * TAU, rot: (Math.random() - 0.5) * (o?.rot ?? 10),
    });
  }

  flash(x, y, z, hex, size, life = 0.08) {
    this.particle('flash', x, y, z, 0, 0, 0, life, size, hot(hex), C(hex, 1.2));
  }

  /** dir: optional unit vector; spread 0 = laser straight, 1 = hemisphere-ish. */
  sparks(x, y, z, count, hex, speed, dir = null, spread = 1, life = 0.3, g = 14) {
    for (let i = this.n(count); i > 0; i--) {
      let dx, dy, dz;
      const a = Math.random() * TAU, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u);
      if (dir) {
        dx = dir[0] + Math.cos(a) * r * spread; dy = dir[1] + u * spread; dz = dir[2] + Math.sin(a) * r * spread;
      } else {
        dx = Math.cos(a) * r; dy = Math.abs(u) * 0.8 + 0.2; dz = Math.sin(a) * r;
      }
      const l = Math.hypot(dx, dy, dz) || 1, v = speed * (0.45 + 0.55 * Math.random()) / l;
      this.particle('spark', x, y, z, dx * v, dy * v, dz * v, life * (0.6 + 0.8 * Math.random()), 1, hot(hex), C(hex, 0.5), { g, drag: 2.2 });
    }
  }

  embers(x, y, z, count, hex, r = 0.5, up = 1.5) {
    for (let i = this.n(count); i > 0; i--) {
      this.particle('ember', x + (Math.random() - 0.5) * r * 2, y + Math.random() * r, z + (Math.random() - 0.5) * r * 2,
        (Math.random() - 0.5) * 1.6, up * (0.5 + Math.random()), (Math.random() - 0.5) * 1.6,
        0.8 + Math.random() * 0.9, 0.6 + Math.random() * 0.8, C(hex, 2.6), C(hex, 0.8), { g: -0.6, drag: 1.4 });
    }
  }

  /** c: THREE.Color (smoke is lit, so keep it near albedo). */
  smoke(x, y, z, count, c, size, o = {}) {
    const spread = o.spread ?? 0.4, rise = o.rise ?? 1, out = o.out ?? 0;
    for (let i = this.n(count); i > 0; i--) {
      const a = Math.random() * TAU, d = Math.random() * spread;
      const cx = Math.cos(a), cz = Math.sin(a);
      this.particle('smoke', x + cx * d, y + Math.random() * spread * 0.5, z + cz * d,
        cx * out * (0.5 + Math.random()) + (Math.random() - 0.5) * 0.4, rise * (0.5 + Math.random() * 0.8), cz * out * (0.5 + Math.random()) + (Math.random() - 0.5) * 0.4,
        (o.life ?? 1.4) * (0.7 + Math.random() * 0.6), size * (0.7 + Math.random() * 0.6), c, c,
        { grow: o.grow ?? 2.4, drag: o.drag ?? 1.8, a: o.a ?? 0.55, g: -0.2, rot: 1.5, delay: o.delay ?? 0 });
    }
  }

  /** Ground-tinted dust kicked outward along the ground. */
  dustRing(x, y, z, count, r, size = 0.5) {
    for (let i = this.n(count); i > 0; i--) {
      const a = Math.random() * TAU, d = r * (0.3 + 0.7 * Math.random());
      const cx = Math.cos(a), cz = Math.sin(a);
      this.particle('smoke', x + cx * d * 0.4, y + 0.15, z + cz * d * 0.4, cx * d * 2.2, 0.5 + Math.random() * 0.8, cz * d * 2.2,
        0.9 + Math.random() * 0.7, size * (0.7 + Math.random() * 0.6), Math.random() < 0.5 ? this.dust : this.dustDark, null,
        { grow: 2.6, drag: 3.2, a: 0.6, g: -0.15, rot: 1.5 });
    }
  }

  chunks(x, y, z, count, c, speed, size = 0.2) {
    for (let i = this.n(count); i > 0; i--) {
      const a = Math.random() * TAU, u = Math.random();
      this.particle('chunk', x, y, z, Math.cos(a) * speed * u, 2 + Math.random() * speed, Math.sin(a) * speed * u,
        1.2 + Math.random() * 0.8, size * (0.5 + Math.random()), c, c, { g: 22, drag: 0.3, bounce: 0.35, rot: 14 });
    }
  }

  light(x, y, z, hex, intensity, range, life) {
    if (!this.lightsOn) return;
    // Reuse whichever light currently gives the least.
    let best = this.lights[0], low = Infinity;
    for (const L of this.lights) {
      const now = L.i * Math.max(0, 1 - L.t / L.life);
      if (now < low) { low = now; best = L; }
    }
    best.l.position.set(x, y, z);
    best.l.color.setHex(hex);
    best.l.distance = range;
    Object.assign(best, { i: intensity, t: 0, life });
  }

  scorch(x, z, r, life = 6) {
    this.scorches.push({ x, z, r, t: 0, life });
    if (this.scorches.length > 8) this.scorches.shift();
  }

  // ------------------------------------------------------------------ recipes

  /** Enemy hit: bright pin-point flash, sparks thrown the way the hit travelled, a drop of green. */
  hit(x, y, z, dx, dy, dz, crit) {
    if (this.hitBudget-- <= 0) return;
    const l = Math.hypot(dx, dy, dz);
    const dir = l > 1e-3 ? [dx / l, dy / l + 0.25, dz / l] : null;
    this.flash(x, y, z, crit ? 0xffd23f : 0xffffff, crit ? 0.6 : 0.3, crit ? 0.09 : 0.05);
    this.sparks(x, y, z, crit ? 9 : 3, crit ? 0xffb02e : 0xffe9b0, crit ? 11 : 7, dir, 0.7, 0.22);
    if (Math.random() < (crit ? 1 : 0.35)) this.chunks(x, y, z, crit ? 3 : 1, C(0x3fbf3a), 3, 0.1);
  }

  /** Enemy death: green splatter, a puff, and (for bosses) a full explosion. */
  kill(x, y, z, boss) {
    if (boss) { this.explosion(x, y + 1, z, 6, 0xffb02e); return; }
    this.chunks(x, y, z, 7, C(0x3fbf3a), 4.5, 0.14);
    this.smoke(x, y - 0.4, z, 2, this.dust, 0.45, { rise: 0.6, life: 0.9, a: 0.45 });
    this.flash(x, y, z, 0xb6ff7a, 0.5, 0.06);
  }

  /** Fireball: a few hot blobs that swell, rise a little and cool to deep red. */
  fireball(x, y, z, r, hex) {
    for (let i = this.n(4 + r); i > 0; i--) {
      const a = Math.random() * TAU, d = Math.random() * r * 0.3;
      this.particle('flash', x + Math.cos(a) * d, y + Math.random() * r * 0.2, z + Math.sin(a) * d,
        Math.cos(a) * r * 0.6, 1.5 + Math.random() * r * 0.4, Math.sin(a) * r * 0.6,
        0.22 + Math.random() * 0.14, r * (0.25 + Math.random() * 0.2), hot(hex), C(0x8a2a0a, 1.4), { drag: 5 });
    }
  }

  explosion(x, y, z, r, hex) {
    this.flash(x, y, z, 0xffffff, r * 0.35, 0.05);
    this.fireball(x, y, z, r, hex);
    this.light(x, y + 1, z, hex, 60 * r, r * 5, 0.45);
    this.sparks(x, y, z, 10 + r * 6, hex, 7 + r * 2.5, null, 1, 0.5, 16);
    this.embers(x, y, z, 4 + r * 2, hex, r * 0.4, 2.5);
    // Smoke rises out of the fireball after it: starts small, swells 4x.
    this.smoke(x, y + r * 0.2, z, 6 + r * 2, C(0x6e6660), r * 0.16, { rise: 2.2, spread: r * 0.55, life: 2.2, grow: 3.2, a: 0.42, delay: 0.12, out: r * 0.25 });
    this.dustRing(x, y - 0.3, z, 5 + r * 2, r, 0.5 + r * 0.08);
    this.chunks(x, y, z, 4 + r * 2, this.dustDark, 5 + r, 0.22);
    this.scorch(x, z, r * 0.9);
  }

  zap(x, y, z, hex) {
    this.flash(x, y, z, hex, 0.9, 0.08);
    this.light(x, y + 1, z, hex, 80, 9, 0.25);
    this.sparks(x, y, z, 8, hex, 9, null, 1, 0.3);
    this.dustRing(x, y, z, 3, 1.2, 0.35);
    this.scorch(x, z, 1.1, 3);
  }

  /** Landing / slam / dodge: dust and a few stones, no glow. */
  ground(x, y, z, r, stones = 0) {
    this.dustRing(x, y, z, 3 + r * 3, r, 0.4 + r * 0.05);
    if (stones) this.chunks(x, y + 0.2, z, stones, this.dustDark, 3 + r, 0.16);
  }

  muzzle(x, y, z, dir, hex) {
    this.flash(x, y, z, hex, 0.28, 0.05);
    this.sparks(x, y, z, 2, hex, 8, dir, 0.35, 0.12, 4);
  }

  // ------------------------------------------------------------------ projectile rule

  /** pr stride 5: [kind, x, y, z, id]. Tracks every projectile for direction, trail, spawn and impact. */
  projectiles(pr, dt, gh) {
    const f = ++this.frame;
    for (let i = 0; i < pr.length; i += 5) {
      const k = pr[i], x = pr[i + 1], y = pr[i + 2], z = pr[i + 3], id = pr[i + 4];
      let s = this.proj.get(id);
      if (!s) {
        s = { k, x, y, z, dx: 0, dy: 0, dz: 1, moved: false, muzzle: k !== 1, f };
        this.proj.set(id, s);
      } else {
        const mx = x - s.x, my = y - s.y, mz = z - s.z, l = Math.hypot(mx, my, mz);
        if (l > 1e-4) {
          // Smooth a little: interpolated positions can step unevenly between snapshots.
          s.dx += (mx / l - s.dx) * 0.6; s.dy += (my / l - s.dy) * 0.6; s.dz += (mz / l - s.dz) * 0.6;
          const n = Math.hypot(s.dx, s.dy, s.dz) || 1;
          s.dx /= n; s.dy /= n; s.dz /= n;
          s.speed = l / Math.max(dt, 1e-3);
          if (s.muzzle) { this.muzzle(s.x, s.y, s.z, [s.dx, s.dy, s.dz], PROJ_HUE[k]); s.muzzle = false; }
        }
        s.x = x; s.y = y; s.z = z;
      }
      s.f = f;
      this.trail(s, dt);
    }
    for (const [id, s] of this.proj) {
      if (s.f === f) continue;
      this.proj.delete(id);
      this.impact(s, gh);
    }
  }

  trail(s, dt) {
    const back = [-s.dx, -s.dy, -s.dz];
    switch (s.k) {
      case 0: // bolt: a short hot streak
        if (Math.random() < 50 * dt * this.scale) this.particle('spark', s.x, s.y, s.z, back[0] * 3, back[1] * 3, back[2] * 3, 0.12, 2.2, hot(0x7ff6ff), C(0x3fa8ff, 0.6), { drag: 4 });
        break;
      case 2: // shard: glints
        if (Math.random() < 18 * dt * this.scale) this.particle('ember', s.x, s.y, s.z, 0, 0, 0, 0.25, 0.7, C(0xa8f4ff, 3), C(0xa8f4ff, 0.5), {});
        break;
      case 3: // dart: thin smoke behind a glowing tail
        if (Math.random() < 40 * dt * this.scale) this.particle('smoke', s.x, s.y, s.z, back[0] * 0.5, 0.2, back[2] * 0.5, 0.5, 0.07, C(0xd8d2c8), null, { grow: 4, drag: 2, a: 0.35, rot: 1 });
        if (Math.random() < 25 * dt * this.scale) this.particle('ember', s.x, s.y, s.z, 0, 0, 0, 0.15, 0.8, C(0xffd76a, 3), C(0xff7a2a, 1), {});
        break;
    }
  }

  impact(s, gh) {
    if (s.k === 1) return; // axes fly back into the hand
    const hue = PROJ_HUE[s.k];
    const onGround = s.y - gh(s.x, s.z) < 0.8;
    if (onGround) {
      this.flash(s.x, s.y, s.z, hue, 0.4, 0.06);
      this.sparks(s.x, s.y + 0.1, s.z, 4, hue, 6, [-s.dx * 0.3, 0.8, -s.dz * 0.3], 0.8, 0.3);
      this.dustRing(s.x, s.y, s.z, 2, 0.6, 0.3);
      if (s.k === 2) this.chunks(s.x, s.y + 0.1, s.z, 3, C(0xc8f8ff, 1.4), 3, 0.08);
      else this.chunks(s.x, s.y + 0.1, s.z, 1, this.dustDark, 3, 0.1);
    } else {
      this.flash(s.x, s.y, s.z, hue, 0.25, 0.05);
      if (s.k === 2) this.sparks(s.x, s.y, s.z, 3, hue, 4, null, 1, 0.2, 18);
      if (s.k === 3) this.smoke(s.x, s.y, s.z, 1, C(0xd8d2c8), 0.18, { life: 0.6, a: 0.4 });
    }
  }

  /** Terrain decals from scorches, appended after the gameplay telegraphs (they matter more). */
  decals(out, max) {
    for (let i = this.scorches.length - 1; i >= 0 && out.length < max; i--) {
      const s = this.scorches[i];
      out.push([s.x, s.z, s.r, 5 + Math.min(0.99, s.t / s.life)]);
    }
  }

  // ------------------------------------------------------------------ simulate + draw

  update(dt, gh) {
    this.hitBudget = 40;
    for (const k in this.L) this.L[k].begin();
    const ps = this.ps;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) { ps[i] = ps[ps.length - 1]; ps.pop(); continue; }
      const dr = Math.max(0, 1 - p.drag * dt);
      p.vx *= dr; p.vy = p.vy * dr - p.g * dt; p.vz *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.L === 'chunk' || p.L === 'spark') {
        const g = gh(p.x, p.z) + (p.L === 'chunk' ? p.size * 0.5 : 0.03);
        if (p.y < g) {
          // Sparks skid along the ground; chunks bounce and settle.
          p.y = g;
          p.vy = Math.abs(p.vy) * (p.L === 'spark' ? 0.25 : p.bounce);
          p.vx *= 0.55; p.vz *= 0.55; p.rot *= 0.5;
        }
      }
      const L = this.L[p.L];
      if (p.L === 'spark') {
        const sp = Math.hypot(p.vx, p.vy, p.vz);
        if (sp > 1e-3) q4.setFromUnitVectors(Z, d3.set(p.vx / sp, p.vy / sp, p.vz / sp));
        col.copy(p.c0).lerp(p.c1, Math.min(1, k * 1.4));
        const w = p.size * (1 - k * 0.5);
        L.put(p.x, p.y, p.z, q4, w, w, Math.min(1.3, 0.1 + sp * 0.04) * p.size, col, 1 - k * k);
        continue;
      }
      eul.set(p.spin + p.age * p.rot, p.spin * 1.7 + p.age * p.rot * 0.6, 0);
      q4.setFromEuler(eul);
      if (p.L === 'flash') {
        const s = p.size * (0.55 + 0.7 * Math.sqrt(k));
        L.put(p.x, p.y, p.z, q4, s, s, s, col.copy(p.c0).lerp(p.c1, k), (1 - k) * (1 - k));
      } else if (p.L === 'ember') {
        const s = p.size;
        L.put(p.x, p.y, p.z, q4, s, s, s, col.copy(p.c0).lerp(p.c1, k), (1 - k) * (0.55 + 0.45 * Math.sin(p.age * 34 + p.spin * 9)));
      } else if (p.L === 'smoke') {
        const s = p.size * (1 + (p.grow - 1) * Math.sqrt(k));
        const fadeIn = Math.min(1, Math.max(0, (p.age - p.delay) * 8));
        L.put(p.x, p.y, p.z, q4, s, s * 0.85, s, p.c0, p.a * fadeIn * (1 - k * k));
      } else {
        const s = p.size * Math.min(1, (1 - k) * 5);
        L.put(p.x, p.y, p.z, q4, s, s, s, p.c0, 1);
      }
    }
    for (const k in this.L) this.L[k].end();
    for (const L of this.lights) {
      L.t += dt;
      const k = Math.min(1, L.t / L.life);
      L.l.intensity = this.lightsOn ? L.i * (1 - k) * (1 - k) : 0;
    }
    for (let i = this.scorches.length - 1; i >= 0; i--) {
      const s = this.scorches[i];
      s.t += dt;
      if (s.t >= s.life) this.scorches.splice(i, 1);
    }
  }
}

/** One hue per projectile kind: bolt, axe, shard, dart. */
const PROJ_HUE = [0x7ff6ff, 0xd0d6e0, 0xa8f4ff, 0xffd76a];
