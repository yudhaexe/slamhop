// Blocky procedural animation. Models are rigid box parts with joint nodes (body, head, arm_l, arm_r,
// leg_l, leg_r, tail, wing_l, wing_r, jaw); parts named `<joint>__x` ride along with their joint.
// A small state machine blends between poses so slide/jump/land transitions are smooth.
import * as THREE from 'three';
import { flushInstances } from './instancing.js';
import { bakeParts, isBakedAway } from './bake.js';

export const JOINTS = ['body', 'head', 'arm_l', 'arm_r', 'leg_l', 'leg_r', 'tail', 'wing_l', 'wing_r', 'jaw'];
// Joints that hang off the torso (they follow its lean); the rest hang off the root.
const ON_BODY = new Set(['head', 'arm_l', 'arm_r', 'tail', 'wing_l', 'wing_r']);
const BLEND = 0.12; // seconds to cross-fade between states

/**
 * Re-parent a loaded model so joints form a hierarchy: root > body > head/arms/..., root > legs.
 * Returns { root, joints: {name: Object3D}, rest: {name: Quaternion}, restY }.
 */
export function rig(model) {
  model.updateMatrixWorld(true);
  const named = {};
  model.traverse((o) => { if (o.name && !(o.name in named)) named[o.name] = o; });
  const joints = {};
  for (const j of JOINTS) if (named[j]) joints[j] = named[j];
  const deco = [];
  model.traverse((o) => {
    const m = /^([a-z_]+?)__/.exec(o.name);
    if (m && joints[m[1]] && !JOINTS.includes(o.name)) deco.push([joints[m[1]], o]);
  });
  for (const [j, o] of deco) j.attach(o);
  if (joints.body) for (const j of ON_BODY) if (joints[j]) joints.body.attach(joints[j]);
  if (joints.jaw && joints.head) joints.head.attach(joints.jaw);
  const rest = {};
  for (const j in joints) rest[j] = { q: joints[j].quaternion.clone(), p: joints[j].position.clone() };
  return { root: model, joints, rest };
}

// ------------------------------------------------------------------ poses
// Each pose returns {joint: [rx, ry, rz, dy]} (radians, metres). `c` = context: t, speed, phase.
const S = Math.sin;
const POSES = {
  idle: (c) => {
    const b = S(c.t * 2.2) * 0.03;
    return { body: [b * 0.5, 0, 0, b * 0.3], head: [-b, 0, 0, 0], arm_l: [b, 0, 0.08, 0], arm_r: [b, 0, -0.08, 0], wing_l: [0, 0, 0.3 + S(c.t * 14) * 0.5, 0], wing_r: [0, 0, -0.3 - S(c.t * 14) * 0.5, 0], tail: [0, S(c.t * 2) * 0.2, 0, 0] };
  },
  run: (c) => {
    const p = c.phase, a = Math.min(1.1, 0.45 + c.speed * 0.07);
    const s = S(p), bob = Math.abs(S(p)) * 0.08;
    return {
      body: [0.12 + c.speed * 0.012, S(p) * 0.08, 0, bob],
      head: [-0.1, -S(p) * 0.06, 0, 0],
      arm_l: [-s * a, 0, 0.1, 0], arm_r: [s * a, 0, -0.1, 0],
      leg_l: [s * a, 0, 0, 0], leg_r: [-s * a, 0, 0, 0],
      tail: [0.2, S(p * 2) * 0.3, 0, 0], jaw: [0.15 + S(p) * 0.1, 0, 0, 0],
      wing_l: [0, 0, 0.4 + S(c.t * 16) * 0.6, 0], wing_r: [0, 0, -0.4 - S(c.t * 16) * 0.6, 0],
    };
  },
  // Relaxed walk: upright, short arm swing, small bob (sprint uses `run`).
  walk: (c) => {
    const p = c.phase, s = S(p), a = 0.42;
    return {
      body: [0.03, S(p) * 0.04, 0, Math.abs(s) * 0.035],
      head: [0, -S(p) * 0.03, 0, 0],
      arm_l: [-s * a, 0, 0.06, 0], arm_r: [s * a, 0, -0.06, 0],
      leg_l: [s * 0.55, 0, 0, 0], leg_r: [-s * 0.55, 0, 0, 0],
      tail: [0.1, S(p) * 0.2, 0, 0],
    };
  },
  // Dodge roll: tucked forward somersault over the roll time (c.roll 0..1).
  roll: (c) => ({
    body: [c.roll * Math.PI * 2, 0, 0, -0.45 * S(c.roll * Math.PI)],
    head: [0.5, 0, 0, 0], arm_l: [-1.2, 0, 0.5, 0], arm_r: [-1.2, 0, -0.5, 0],
    leg_l: [-1.6, 0, 0, 0.35 * S(c.roll * Math.PI)], leg_r: [-1.6, 0, 0, 0.35 * S(c.roll * Math.PI)],
  }),
  // Low surfer stance, leaning back, one leg forward.
  slide: () => ({ body: [-0.35, 0.5, 0, -0.55], head: [0.25, -0.45, 0, 0], arm_l: [-0.6, 0, 1.1, 0], arm_r: [0.4, 0, -1.2, 0], leg_l: [-1.1, 0, 0.1, 0], leg_r: [0.6, 0, -0.1, 0] }),
  jump: () => ({ body: [-0.1, 0, 0, 0.05], head: [-0.15, 0, 0, 0], arm_l: [-2.4, 0, 0.3, 0], arm_r: [-2.4, 0, -0.3, 0], leg_l: [-0.9, 0, 0, 0], leg_r: [0.3, 0, 0, 0], tail: [-0.5, 0, 0, 0] }),
  fall: (c) => ({ body: [0.15, 0, 0, 0], head: [0.2, 0, 0, 0], arm_l: [-1.2 + S(c.t * 18) * 0.25, 0, 1.0, 0], arm_r: [-1.2 - S(c.t * 18) * 0.25, 0, -1.0, 0], leg_l: [-0.4, 0, 0.1, 0], leg_r: [0.2, 0, -0.1, 0] }),
  swim: (c) => {
    const s = S(c.t * 6);
    return { body: [1.0, 0, 0, -0.6], head: [-0.9, 0, 0, 0], arm_l: [-2.6 + s * 0.9, 0, 0.3, 0], arm_r: [-2.6 - s * 0.9, 0, -0.3, 0], leg_l: [s * 0.5, 0, 0, 0], leg_r: [-s * 0.5, 0, 0, 0] };
  },
  downed: () => ({ body: [-1.45, 0, 0.2, -0.55], head: [0.5, 0.4, 0, 0], arm_l: [-0.4, 0, 1.3, 0], arm_r: [0.3, 0, -1.0, 0], leg_l: [0.2, 0, 0.2, 0], leg_r: [-0.1, 0, -0.15, 0] }),
  // Enemy wind-up (telegraph): rear back, arms up, jaw open.
  windup: (c) => ({ body: [-0.35 + S(c.t * 30) * 0.03, 0, 0, 0.1], head: [-0.3, 0, 0, 0], arm_l: [-2.6, 0, 0.4, 0], arm_r: [-2.6, 0, -0.4, 0], leg_l: [-0.3, 0, 0, 0], leg_r: [0.3, 0, 0, 0], jaw: [0.7, 0, 0, 0], wing_l: [0, 0, 1.1, 0], wing_r: [0, 0, -1.1, 0] }),
  // Charging / leaping: lunge forward.
  lunge: (c) => ({ body: [0.7, 0, 0, -0.1], head: [-0.5, 0, 0, 0], arm_l: [-1.6, 0, 0.2, 0], arm_r: [-1.6, 0, -0.2, 0], leg_l: [S(c.t * 26) * 0.9, 0, 0, 0], leg_r: [-S(c.t * 26) * 0.9, 0, 0, 0], jaw: [0.5, 0, 0, 0] }),
};
const STATES = Object.keys(POSES);

/** Per-character animation state: blended pose weights + a landing squash. */
export class Animator {
  constructor() {
    this.w = Object.fromEntries(STATES.map((s) => [s, s === 'idle' ? 1 : 0]));
    this.state = 'idle';
    this.t = Math.random() * 10;
    this.phase = 0;
    this.land = 0;
    this.roll = 1;
    this.out = {};
  }

  /** state: one of STATES; speed m/s; impact (landing speed) triggers a squash. Returns pose map. */
  update(dt, state, speed, impact = 0) {
    this.t += dt;
    this.phase += dt * (4 + speed * 1.25);
    if (impact > 0) this.land = Math.min(1, impact / 18);
    this.land = Math.max(0, this.land - dt * 4);
    if (state === 'roll' && this.state !== 'roll') this.roll = 0;
    this.roll = Math.min(1, this.roll + dt / 0.3);
    this.state = state;
    // The roll snaps in (a blend would hide the somersault); everything else cross-fades.
    const k = state === 'roll' ? 1 : Math.min(1, dt / BLEND);
    let sum = 0;
    for (const s of STATES) {
      this.w[s] += ((s === state ? 1 : 0) - this.w[s]) * k;
      sum += this.w[s];
    }
    const c = { t: this.t, speed, phase: this.phase, roll: this.roll };
    const out = this.out;
    for (const j of JOINTS) {
      const o = (out[j] ??= [0, 0, 0, 0]);
      o[0] = o[1] = o[2] = o[3] = 0;
    }
    for (const s of STATES) {
      const w = this.w[s] / sum;
      if (w < 0.002) continue;
      const p = POSES[s](c);
      for (const j in p) {
        const o = out[j], v = p[j];
        o[0] += v[0] * w; o[1] += v[1] * w; o[2] += v[2] * w; o[3] += v[3] * w;
      }
    }
    // Landing: knees bend, body dips, arms flare.
    if (this.land > 0) {
      const l = Math.sin(this.land * Math.PI) * this.land;
      out.body[3] -= 0.3 * l; out.body[0] += 0.25 * l;
      out.leg_l[0] -= 0.6 * l; out.leg_r[0] -= 0.6 * l;
      out.arm_l[2] += 0.6 * l; out.arm_r[2] -= 0.6 * l;
    }
    return out;
  }
}

const tmpE = new THREE.Euler();
const tmpQ = new THREE.Quaternion();

/** Apply a pose to a rig made by `rig()` (scene-graph characters such as players). */
export function applyPose(r, pose) {
  for (const j in r.joints) {
    const o = r.joints[j], v = pose[j], rest = r.rest[j];
    if (!v) { o.quaternion.copy(rest.q); o.position.copy(rest.p); continue; }
    tmpE.set(v[0], v[1], v[2], 'YXZ');
    o.quaternion.copy(rest.q).multiply(tmpQ.setFromEuler(tmpE));
    o.position.set(rest.p.x, rest.p.y + v[3], rest.p.z);
  }
}

// ------------------------------------------------------------------ instanced rigs (enemies)

const mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), mRoot = new THREE.Matrix4();
const vP = new THREE.Vector3(), vS = new THREE.Vector3();

/**
 * Hundreds of animated copies of one rigged model in a handful of draw calls: one InstancedMesh per
 * mesh piece; each instance matrix = root × joint chain (rest × pose) × piece offset.
 */
export class InstancedRig {
  constructor(model, max, scene) {
    const r = rig(model.clone(true));
    const root = r.root;
    // One instanced draw per joint and material class instead of one per modelled part.
    bakeParts(root, new Set([root, ...Object.values(r.joints)]));
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4();
    // Joint table in parent-before-child order.
    this.joints = [];
    const index = new Map();
    const order = ['body', ...JOINTS.filter((j) => j !== 'body')];
    for (const name of order) {
      const o = r.joints[name];
      if (!o) continue;
      let p = o.parent, parent = -1;
      while (p && p !== root) { if (index.has(p)) { parent = index.get(p); break; } p = p.parent; }
      const parentWorld = parent >= 0 ? this.joints[parent].world0 : new THREE.Matrix4();
      const local = inv.copy(parentWorld).invert().multiply(o.matrixWorld).clone();
      index.set(o, this.joints.length);
      this.joints.push({ name, parent, local, world0: o.matrixWorld.clone(), world: new THREE.Matrix4() });
    }
    // Pieces: geometry in its owning joint's space.
    this.pieces = [];
    root.traverse((o) => {
      if (!o.isMesh || isBakedAway(o)) return;
      let p = o, owner = -1;
      while (p && p !== root) { if (index.has(p)) { owner = index.get(p); break; } p = p.parent; }
      const ownerWorld = owner >= 0 ? this.joints[owner].world0 : new THREE.Matrix4();
      const rel = new THREE.Matrix4().copy(ownerWorld).invert().multiply(o.matrixWorld);
      const mesh = new THREE.InstancedMesh(o.geometry, o.material, max);
      mesh.count = 0;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      scene.add(mesh);
      this.pieces.push({ owner, rel, mesh });
    });
    this.max = max;
    this.n = 0;
  }

  begin() { this.n = 0; }

  /** Add one instance at (x,y,z) facing yaw with uniform scale, posed by `pose`, tinted `color`. */
  add(x, y, z, yaw, scale, pose, color, tilt = 0) {
    if (this.n >= this.max) return;
    const i = this.n++;
    tmpE.set(tilt, yaw, 0, 'YXZ');
    mRoot.compose(vP.set(x, y, z), tmpQ.setFromEuler(tmpE), vS.set(scale, scale, scale));
    for (const j of this.joints) {
      const v = pose[j.name];
      mA.copy(j.local);
      if (v) {
        tmpE.set(v[0], v[1], v[2], 'YXZ');
        // Rotate about the joint pivot, then offset in parent space by dy.
        mB.makeRotationFromEuler(tmpE);
        mA.multiply(mB);
        mA.elements[13] += v[3];
      }
      j.world.multiplyMatrices(j.parent >= 0 ? this.joints[j.parent].world : mRoot, mA);
    }
    for (const p of this.pieces) {
      mA.multiplyMatrices(p.owner >= 0 ? this.joints[p.owner].world : mRoot, p.rel);
      p.mesh.setMatrixAt(i, mA);
      p.mesh.setColorAt(i, color);
    }
  }

  end() {
    for (const p of this.pieces) flushInstances(p.mesh, this.n);
  }
}
