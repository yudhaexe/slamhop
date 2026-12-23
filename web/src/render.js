// three.js scene: map (world3d), blocky animated players and enemies, pickups, projectiles,
// hazards, effects and the third-person camera. Post effects and camera feel live in fx.js.
import * as THREE from 'three';
import { flushInstances } from './instancing.js';
import { bakeParts } from './bake.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ENEMY_MODELS, FLYERS, PLAYER_COLORS, EV, AFFIXES, SHRINES, CHEST_TIERS, GOLEM_TINT, BOSS_FAN_SPREAD, markLines, EVENT_LEN } from './content.js';
import { World3D, BIOMES } from './world3d.js';
import { rig, Animator, applyPose, InstancedRig } from './anim.js';
import { Fx } from './fx.js';
import { Vfx } from './vfx.js';

/** Original voxel crab (boss kind 18): body, eye stalks, two big claws, six legs. Faces +z. */
function makeCrab(scene) {
  const g = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0xe8743b, roughness: 0.55, flatShading: true, emissive: 0x000000 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x9a3f1c, roughness: 0.7, flatShading: true });
  const black = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.3 });
  const box = (parent, w, h, d, m, x, y, z) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z);
    o.castShadow = true;
    parent.add(o);
    return o;
  };
  box(g, 4.4, 1.5, 3.2, shell, 0, 1.7, 0);
  box(g, 3.4, 0.6, 2.4, shell, 0, 2.7, -0.1);
  for (const sx of [-1, 1]) {
    box(g, 0.25, 0.9, 0.25, dark, sx * 0.7, 3.2, 1.2);
    box(g, 0.5, 0.5, 0.5, black, sx * 0.7, 3.75, 1.2);
  }
  const claws = [-1, 1].map((sx) => {
    const arm = new THREE.Group();
    arm.position.set(sx * 2.4, 1.9, 1.3);
    g.add(arm);
    box(arm, 0.6, 0.6, 1.6, dark, 0, 0, 0.6);
    const hand = new THREE.Group();
    hand.position.set(0, 0.1, 1.6);
    arm.add(hand);
    box(hand, 1.4, 0.9, 1.6, shell, 0, 0, 0.6);
    const top = new THREE.Group();
    top.position.set(0, 0.45, 1.3);
    hand.add(top);
    box(top, 1.2, 0.45, 1.5, shell, 0, 0, 0.7);
    box(hand, 1.1, 0.4, 1.3, dark, 0, -0.35, 1.9);
    return { arm, top };
  });
  const legs = [];
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) {
    const leg = new THREE.Group();
    leg.position.set(sx * 2.1, 1.4, 0.9 - k * 0.95);
    g.add(leg);
    box(leg, 1.8, 0.3, 0.3, dark, sx * 0.9, 0, 0);
    box(leg, 0.3, 1.4, 0.3, dark, sx * 1.75, -0.65, 0);
    leg.userData.sx = sx;
    legs.push(leg);
  }
  g.visible = false;
  scene.add(g);
  return { g, shell, claws, legs };
}

const MODELS = ['player', 'grunt', 'runner', 'brute', 'spitter', 'bomber', 'leaper', 'wisp', 'shield', 'golem', 'queen', 'warden', 'treant',
  'chest', 'shrine', 'altar', 'pad', 'tree_pine', 'tree_round', 'tree_swamp', 'rock', 'pillar'];
const STATIC_BAKE = new Set(['chest', 'shrine', 'altar', 'pad', 'tree_pine', 'tree_round', 'tree_swamp', 'rock', 'pillar']);
const TAU = Math.PI * 2;
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpC = new THREE.Color(), tmpC2 = new THREE.Color();
const WHITE = new THREE.Color(1, 1, 1);
const C_SMOKE = new THREE.Color(0x5a524c), C_GAS = new THREE.Color(0x7fd84a), C_SPIT = new THREE.Color(0x9dff3a).multiplyScalar(2.5), C_SPIT_END = new THREE.Color(0x3a8a1a);
const C_MUD = new THREE.Color(0x6a5030), C_DUST = new THREE.Color(0xa89870);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const tmpD = new THREE.Vector3();

/** InstancedMesh pool of one simple geometry (projectiles, pickups, particles). */
class Pool {
  constructor(geo, mat, max, scene, shadow = false) {
    this.m = new THREE.InstancedMesh(geo, mat, max);
    this.m.count = 0;
    this.m.frustumCulled = false;
    this.m.castShadow = shadow;
    this.m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.m.setColorAt(0, WHITE);
    scene.add(this.m);
    this.n = 0;
    this.max = max;
  }
  begin() { this.n = 0; }
  add(x, y, z, yaw, sx, sy = sx, sz = sx, color = WHITE, tilt = 0) {
    if (this.n >= this.max) return;
    const i = this.n++;
    tmpE.set(tilt, yaw, 0, 'YXZ');
    tmpM.compose(tmpP.set(x, y, z), tmpQ.setFromEuler(tmpE), tmpS.set(sx, sy, sz));
    this.m.setMatrixAt(i, tmpM);
    this.m.setColorAt(i, color);
  }
  /** Same as add, but the local +Z axis points along (dx, dy, dz) (projectile bodies). */
  addDir(x, y, z, dx, dy, dz, sx, sy = sx, sz = sx, color = WHITE) {
    if (this.n >= this.max) return;
    const i = this.n++;
    tmpQ.setFromUnitVectors(Z_AXIS, tmpD.set(dx, dy, dz).normalize());
    tmpM.compose(tmpP.set(x, y, z), tmpQ, tmpS.set(sx, sy, sz));
    this.m.setMatrixAt(i, tmpM);
    this.m.setColorAt(i, color);
  }
  end() {
    flushInstances(this.m, this.n);
  }
}

function nameSprite(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 34px system-ui, sans-serif';
  g.textAlign = 'center';
  g.lineWidth = 6;
  g.strokeStyle = 'rgba(0,0,0,0.7)';
  g.strokeText(text, 128, 44);
  g.fillStyle = '#' + color.toString(16).padStart(6, '0');
  g.fillText(text, 128, 44);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  s.scale.set(2.4, 0.6, 1);
  s.renderOrder = 10;
  return s;
}

/** Procedural skybox: gradient, sun disc + glow, drifting blocky clouds, stars for the arena. One draw. */
function skyDome(top, bottom) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(top) }, uBottom: { value: new THREE.Color(bottom) },
      uSunDir: { value: new THREE.Vector3(30, 60, 20).normalize() }, uSunCol: { value: new THREE.Color(0xfff1d6) },
      uTime: { value: 0 }, uCloud: { value: 0.45 }, uStars: { value: 0 },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
uniform vec3 uTop, uBottom, uSunDir, uSunCol; uniform float uTime, uCloud, uStars;
varying vec3 vP;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * vn(p); p *= 2.07; a *= 0.5; } return v; }
void main() {
  vec3 d = normalize(vP);
  vec3 col = mix(uBottom, uTop, smoothstep(-0.1, 0.6, d.y));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunCol * (pow(sd, 6.0) * 0.18 + pow(sd, 48.0) * 0.5);
  col += uSunCol * smoothstep(0.9986, 0.9993, sd) * 2.5;
  if (d.y > 0.0 && uCloud > 0.0) {
    // Clouds on a plane overhead, sampled in blocks to match the voxel world.
    vec2 uv = d.xz / (d.y + 0.12) * 1.6 + vec2(uTime * 0.012, uTime * 0.005);
    vec2 q = floor(uv * 7.0) / 7.0;
    float c = fbm(q);
    float cov = smoothstep(1.0 - uCloud, 1.0 - uCloud + 0.12, c);
    float under = fbm(q + uSunDir.xz * 0.12);
    vec3 cc = mix(vec3(1.0), uBottom, 0.25) * (0.9 + 0.3 * pow(sd, 3.0)) * (1.0 - 0.22 * smoothstep(0.45, 0.8, under));
    col = mix(col, cc, cov * smoothstep(0.0, 0.2, d.y) * 0.92);
  }
  if (uStars > 0.0) {
    vec3 sp = floor(d * 260.0);
    float st = step(0.9965, h21(sp.xy + sp.z * 7.13)) * (0.6 + 0.4 * sin(uTime * 3.0 + sp.x));
    col += st * uStars * smoothstep(0.0, 0.25, d.y);
  }
  gl_FragColor = vec4(col, 1.0);
}`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(380, 24, 12), mat);
  m.renderOrder = -1;
  return m;
}

const viewFrustum = new THREE.Frustum(), viewPV = new THREE.Matrix4(), viewSphere = new THREE.Sphere();
const dbM = new THREE.Matrix4(), dbP = new THREE.Vector3(), dbQ = new THREE.Quaternion(), dbS = new THREE.Vector3(), dbC = new THREE.Color();
const glow = (c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
const additive = (c, opacity = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });

export class Renderer {
  constructor(canvas) {
    // Post-processing does AA (FXAA) and tone mapping, so the renderer itself does neither.
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, depth: true, powerPreference: 'high-performance' });
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    // Shadows re-render at most ~40 Hz (every other frame at 60 fps); map and matrix stay paired, so only
    // moving casters lag by a frame. Also keeps Realism's normal pre-pass from drawing them a second time.
    this.r.shadowMap.autoUpdate = false;
    this.shadowAge = 1;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x9ccfff, 60, 170);
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 800);
    this.fx = new Fx(this.r, this.scene, this.camera);
    this.vfx = new Vfx(this.scene);
    this.models = {};
    this.players = new Map();
    this.enemyAnim = new Map();
    this.flash = new Map();
    this.oneShots = [];
    this.time = 0;
    this.world = null;
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.r.setSize(w, h, false);
    this.fx.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  async load(onProgress) {
    const loader = new GLTFLoader();
    let done = 0;
    await Promise.all(MODELS.map(async (n) => {
      const g = await loader.loadAsync(`models/${n}.glb`);
      g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.models[n] = g.scene;
      // Static props: every part under the root (trees keep trunk and leaves apart for the wind sway).
      if (STATIC_BAKE.has(n)) {
        const owners = new Set([g.scene]);
        g.scene.traverse((o) => { if (/^(trunk|leaves)$/.test(o.name)) owners.add(o); });
        bakeParts(g.scene, owners);
      }
      onProgress?.(++done / MODELS.length);
    }));
    this.build();
  }

  build() {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight(0xd8ecff, 0x5a6b3a, 1.4);
    s.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 200 });
    s.add(sun, sun.target);
    this.sun = sun;
    this.sky = skyDome(0x6fb8ff, 0xcfe8ff);
    // Drawn after every opaque mesh: the depth test then skips the cloud noise wherever terrain covers
    // the sky (drawn first, it shaded the whole screen: ~2.9 ms of GPU time per frame on an Iris Xe).
    this.sky.renderOrder = 1e6;
    s.add(this.sky);
    this.world = new World3D(s, this.models);

    // Animated enemy crowds: one instanced rig per kind.
    this.enemyRigs = {};
    for (const [kind, name] of Object.entries(ENEMY_MODELS)) {
      this.enemyRigs[kind] = new InstancedRig(this.models[name], Number(kind) >= 8 ? 4 : 320, s);
    }
    this.crabs = Array.from({ length: 6 }, () => makeCrab(s));
    // Chests and shrines come and go: small pools of cloned models.
    this.chestPool = Array.from({ length: 32 }, () => this.cloneModel('chest'));
    // Loot beams: Perak / Emas / Pelangi chests show a light pillar in their tier colour.
    this.chestBeam = new Pool(new THREE.CylinderGeometry(0.35, 0.35, 1, 10, 1, true).translate(0, 0.5, 0), additive(0xffffff, 0.45), 32, s);
    this.shrinePool = Array.from({ length: 8 }, (_, i) => {
      const o = this.cloneModel('shrine');
      const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3, 48).rotateX(-Math.PI / 2), additive(0xffffff, 0.5));
      ring.position.y = 0.15;
      o.add(ring);
      const fill = new THREE.Mesh(new THREE.CircleGeometry(3, 48).rotateX(-Math.PI / 2), additive(0xffffff, 0.3));
      fill.position.y = 0.12;
      o.add(fill);
      return { o, ring, fill, kind: -1 };
    });

    this.bolts = new Pool(new THREE.IcosahedronGeometry(0.22, 0), glow(0x7ff6ff), 400, s);
    this.boltHalo = new Pool(new THREE.IcosahedronGeometry(0.5, 1), additive(0x3fc8ff, 0.35), 400, s);
    this.bananas = new Pool(new THREE.TorusGeometry(0.42, 0.11, 6, 12, Math.PI * 0.85), new THREE.MeshStandardMaterial({ color: 0xffd84a, emissive: 0x5a4400, roughness: 0.5 }), 64, s, true);
    this.peels = new Pool(new THREE.TorusGeometry(0.5, 0.13, 4, 10, Math.PI * 1.3).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf2c63a, emissive: 0x3a2a00, roughness: 0.7 }), 96, s);
    this.axes = new Pool(new THREE.BoxGeometry(0.9, 0.12, 0.35), new THREE.MeshStandardMaterial({ color: 0xd0d6e0, metalness: 0.9, roughness: 0.2, emissive: 0x334455 }), 64, s, true);
    this.spits = new Pool(new THREE.IcosahedronGeometry(0.4, 0), glow(0x9dff3a), 200, s);
    // Shockwave rings and root/meteor/poison areas are terrain decals (world3d); these are the 3D parts.
    this.ringSparks = new Pool(new THREE.BoxGeometry(0.35, 0.5, 0.35), additive(0xff9a3a, 0.9), 900, s);
    // Map event props: tornado funnels (two counter-spinning layers) and vine tendrils.
    this.tornados = new Pool(new THREE.CylinderGeometry(3.2, 0.5, 13, 14, 4, true).translate(0, 6.5, 0), new THREE.MeshLambertMaterial({ color: 0xbfae8a, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }), 8, s);
    this.tornadoCore = new Pool(new THREE.CylinderGeometry(2.0, 0.35, 12, 10, 3, true).translate(0, 6, 0), new THREE.MeshLambertMaterial({ color: 0x8a7a60, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }), 8, s);
    this.vines = new Pool(new THREE.ConeGeometry(0.18, 1.9, 5), new THREE.MeshLambertMaterial({ color: 0x3f8a2a, flatShading: true }), 240, s, true);
    this.spikes = new Pool(new THREE.ConeGeometry(0.25, 1.6, 4), new THREE.MeshLambertMaterial({ color: 0x6b4a2a, flatShading: true }), 160, s, true);
    this.flames = new Pool(new THREE.BoxGeometry(0.5, 0.8, 0.5), additive(0xff8a2a, 0.85), 400, s);
    this.shards = new Pool(new THREE.TetrahedronGeometry(0.22), glow(0xa8f4ff), 400, s);
    this.darts = new Pool(new THREE.ConeGeometry(0.09, 0.6, 5).rotateX(Math.PI / 2), glow(0xffd76a), 200, s);
    this.meteors = new Pool(new THREE.IcosahedronGeometry(0.9, 0), new THREE.MeshStandardMaterial({ color: 0x5a2a1a, emissive: 0xff5a1a, emissiveIntensity: 2.2, flatShading: true }), 40, s);
    // Sentinel lasers: unit boxes stretched along the beam.
    this.laserWarn = new Pool(new THREE.BoxGeometry(1, 1, 1), additive(0xff2a3a, 0.8), 8, s);
    this.laserCore = new Pool(new THREE.BoxGeometry(1, 1, 1), additive(0xffffff, 1), 8, s);
    this.laserGlow = new Pool(new THREE.BoxGeometry(1, 1, 1), additive(0xff3a6a, 0.45), 8, s);
    // Boss telegraphs: bright red lanes (unit boxes stretched along the attack) and rings.
    // Normal blending (not additive) so the red stays saturated on sand and snow; tint > 1 feeds bloom.
    const markMat = new THREE.MeshBasicMaterial({ color: 0xff1010, transparent: true, opacity: 0.62, depthWrite: false });
    this.markLane = new Pool(new THREE.BoxGeometry(1, 1, 1), markMat, 160, s);
    this.markRing = new Pool(new THREE.RingGeometry(0.9, 1, 72).rotateX(-Math.PI / 2), markMat, 12, s);
    this.meteorGlow = new Pool(new THREE.IcosahedronGeometry(1, 1), additive(0xff7a2a, 0.3), 40, s);
    // XP orbs: glowing spheres with a soft halo.
    this.gems = new Pool(new THREE.IcosahedronGeometry(0.2, 2), new THREE.MeshStandardMaterial({ color: 0x5ff0ff, emissive: 0x2ad8ff, emissiveIntensity: 2.2, roughness: 0.2 }), 450, s);
    this.gemHalo = new Pool(new THREE.IcosahedronGeometry(0.38, 1), additive(0x3fd8ff, 0.18), 450, s);
    this.coins = new Pool(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 20).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xaa7a00, metalness: 0.8, roughness: 0.3 }), 220, s);
    // Health on the ground: a green plus.
    const plus = mergeGeometries([new THREE.BoxGeometry(0.62, 0.2, 0.2), new THREE.BoxGeometry(0.2, 0.62, 0.2)]);
    this.hearts = new Pool(plus, new THREE.MeshStandardMaterial({ color: 0x4dff6a, emissive: 0x22e04a, emissiveIntensity: 1.6 }), 60, s);
    this.magnets = new Pool(new THREE.TorusGeometry(0.3, 0.1, 6, 12, Math.PI * 1.4), new THREE.MeshStandardMaterial({ color: 0x9a6bff, emissive: 0x6a3bff, emissiveIntensity: 1.4 }), 10, s);
    this.blades = new Pool(new THREE.BoxGeometry(1.1, 0.1, 0.3), new THREE.MeshStandardMaterial({ color: 0xeaf6ff, emissive: 0x4aa8ff, emissiveIntensity: 1.5, metalness: 0.8, roughness: 0.2 }), 160, s);
    this.auras = new Pool(new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2), additive(0xffe14a, 0.45), 8, s);
    this.auraFill = new Pool(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), additive(0xffe14a, 0.08), 8, s);
    this.saws = new Pool(new THREE.TorusGeometry(1, 0.12, 4, 12).rotateX(Math.PI / 2), additive(0xffffff, 0.9), 8, s);
    // Protection bubble while a player is choosing cards.
    this.bubbles = new Pool(new THREE.IcosahedronGeometry(1.3, 2), additive(0x9fe8ff, 0.12), 8, s);
    // Jolt rigid-body chunks from kills.
    this.debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), 160);
    this.debris.castShadow = true;
    this.debris.frustumCulled = false;
    this.debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    s.add(this.debris);
  }

  /** Apply the graphics preset that lives outside the post stack (ground material, env reflections). */
  applyLook() {
    const realism = this.fx.settings.preset === 'realism';
    this.world.setRealism(realism);
    if (realism && !this.envMap) {
      const pm = new THREE.PMREMGenerator(this.r);
      this.envMap = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      pm.dispose();
    }
    this.scene.environment = realism ? this.envMap : null;
    this.scene.environmentIntensity = 0.3;
    this.hemi.intensity = realism ? 0.8 : this.hemiBase ?? 1.4;
    this.sun.shadow.radius = realism ? 3 : 1;
  }

  cloneModel(name) {
    const o = this.models[name].clone(true);
    o.visible = false;
    this.scene.add(o);
    return o;
  }

  /** Rebuild map visuals (call when the simulation's map changes). Returns biome info. */
  setMap(game) {
    const b = this.world.build(game);
    this.biome = b;
    this.scene.fog.color.setHex(b.sky);
    this.scene.fog.near = b.fog[0];
    this.scene.fog.far = b.fog[1];
    this.sky.material.uniforms.uTop.value.setHex(b.sky).multiplyScalar(0.75);
    this.sky.material.uniforms.uBottom.value.setHex(b.sky);
    const arena = game.map_info()[2] === 3;
    this.hemiBase = arena ? 0.9 : 1.4;
    this.hemi.intensity = this.hemiBase;
    this.world.setRealism(this.fx.settings.preset === 'realism');
    if (this.fx.settings.preset === 'realism') this.hemi.intensity = 0.8;
    this.sun.color.setHex(arena ? 0xd6b8ff : 0xfff1d6);
    const su = this.sky.material.uniforms;
    su.uSunCol.value.setHex(arena ? 0xd6b8ff : 0xfff1d6);
    su.uCloud.value = [0.42, 0.28, 0.62, 0][game.map_info()[2] | 0] ?? 0.4;
    su.uStars.value = arena ? 1 : 0;
    this.vfx.setGround(b.sand, b.cliff);
    return b;
  }

  /** Get or create the rigged model for player `id`. */
  player(id, name, local) {
    let p = this.players.get(id);
    if (!p) {
      const model = this.models.player.clone(true);
      const color = PLAYER_COLORS[id % PLAYER_COLORS.length];
      model.traverse((m) => {
        if (m.isMesh && m.material.name === 'suit') {
          m.material = m.material.clone();
          m.material.color.setHex(color);
        }
      });
      const root = new THREE.Group();
      root.add(model);
      // Glider wing over the head, shown while gliding.
      const glider = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 1.0), new THREE.MeshStandardMaterial({ color: color, emissive: color, emissiveIntensity: 0.25, roughness: 0.6 }));
      glider.position.set(0, 2.35, -0.1);
      glider.rotation.x = -0.15;
      glider.visible = false;
      root.add(glider);
      if (!local) {
        const tag = nameSprite(name, color);
        tag.position.y = 2.5;
        root.add(tag);
      }
      this.scene.add(root);
      p = { root, glider, rig: rig(model), anim: new Animator(), air: false, vy: 0, lastY: 0 };
      bakeParts(model, new Set([model, ...Object.values(p.rig.joints)]));
      this.players.set(id, p);
    }
    return p;
  }

  /** state: 'idle' | 'run' | 'slide' | 'jump' | 'fall' | 'swim' | 'downed'. */
  posePlayer(p, x, y, z, yaw, state, speed, impact, dt, glide = false) {
    p.glider.visible = glide;
    p.root.position.set(x, y, z);
    p.root.rotation.y = yaw;
    applyPose(p.rig, p.anim.update(dt, state, speed, impact));
  }

  /** Sandstorm / blizzard: fog closes in and takes the storm's colour, then eases back. */
  weather(hud, dt) {
    const b = this.biome;
    if (!b || !this.scene.fog) return;
    const [ev, left] = hud?.event ?? [0, 0];
    const storm = (ev === 4 || ev === 5) && left <= EVENT_LEN ? 1 : 0;
    this.storm = (this.storm ?? 0) + (storm - (this.storm ?? 0)) * Math.min(1, dt * 1.5);
    const k = this.storm;
    const fog = this.scene.fog;
    fog.near = b.fog[0] + (6 - b.fog[0]) * k;
    fog.far = b.fog[1] + (45 - b.fog[1]) * k;
    tmpC.setHex(b.sky).lerp(tmpC2.setHex(ev === 5 ? 0xeef4ff : 0xd8b878), k);
    fog.color.copy(tmpC);
  }

  /** Short-lived meshes for one-off effects. */
  spawnFx(mesh, life, update) {
    this.scene.add(mesh);
    this.oneShots.push({ mesh, life, t: 0, update });
  }

  /** Legacy helper (main.js): glowy = sparks, otherwise solid chunks. */
  burst(x, y, z, color, n = 8, speed = 5, glowy = false) {
    if (glowy) this.vfx.sparks(x, y, z, n, color, speed, null, 1, 0.45);
    else this.vfx.chunks(x, y, z, n, new THREE.Color(color), speed, 0.18);
  }

  ring(x, y, z, r, color, life = 0.4, opacity = 0.6) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 48).rotateX(-Math.PI / 2), additive(color, opacity));
    m.material.side = THREE.DoubleSide;
    m.position.set(x, y + 0.2, z);
    this.spawnFx(m, life, (k) => { m.scale.setScalar(r * (0.2 + 0.8 * Math.sqrt(k))); m.material.opacity = opacity * (1 - k); });
  }

  pillar(x, y, z, color, life = 0.5, r = 0.6) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 30, 12, 1, true), additive(color, 0.7));
    m.position.set(x, y + 15, z);
    this.spawnFx(m, life, (k) => { m.scale.set(1 - k, 1, 1 - k); m.material.opacity = 0.7 * (1 - k); });
  }

  lightning(ax, ay, az, bx, by, bz, color = 0xbfe9ff, width = 1) {
    const pts = [];
    const n = 8;
    for (let i = 0; i <= n; i++) {
      const k = i / n, j = i === 0 || i === n ? 0 : 0.6 * width;
      pts.push(new THREE.Vector3(ax + (bx - ax) * k + (Math.random() - 0.5) * j, ay + (by - ay) * k + (Math.random() - 0.5) * j, az + (bz - az) * k + (Math.random() - 0.5) * j));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.06 * width, 4), additive(color, 1));
    m.material.color.multiplyScalar(2);
    this.spawnFx(m, 0.2, (k) => { m.material.opacity = 1 - k; });
  }

  /** React to simulation events with visuals and camera feel. */
  events(ev, meId, me) {
    const fx = this.fx, vfx = this.vfx;
    const near = (x, z, r) => me && Math.hypot(x - me.x, z - me.z) < r;
    for (let i = 0; i < ev.length; i += 8) {
      const k = ev[i], ax = ev[i + 1], ay = ev[i + 2], az = ev[i + 3], v = ev[i + 7];
      switch (k) {
        case EV.HIT: vfx.hit(ax, ay, az, ev[i + 4], ev[i + 5], ev[i + 6], false); break;
        case EV.CRIT: vfx.hit(ax, ay, az, ev[i + 4], ev[i + 5], ev[i + 6], true); break;
        case EV.KILL: vfx.kill(ax, ay + 0.8, az, (v & 255) >= 10); break;
        case EV.CHAIN: this.lightning(ax, ay, az, ev[i + 4], ev[i + 5], ev[i + 6]); break;
        case EV.STRIKE:
          this.lightning(ax, ay, az, ev[i + 4], ev[i + 5], ev[i + 6], 0xd8f0ff, 2.2);
          this.ring(ev[i + 4], ev[i + 5], ev[i + 6], 2.2, 0xbfe9ff, 0.3, 0.9);
          vfx.zap(ev[i + 4], ev[i + 5] + 0.2, ev[i + 6], 0xbfe9ff);
          break;
        case EV.NOVA:
          this.ring(ax, ay, az, v / 10, 0x9fe6ff, 0.45, 0.7);
          vfx.flash(ax, ay + 0.8, az, 0x9fe6ff, 1.2, 0.1);
          vfx.sparks(ax, ay + 0.5, az, 12, 0x9fe6ff, 10, null, 1, 0.35);
          vfx.light(ax, ay + 1, az, 0x9fe6ff, 50, 10, 0.3);
          break;
        case EV.SLAM:
          this.ring(ax, ay, az, v / 10, 0xffe1a0, 0.35, 0.9);
          vfx.ground(ax, ay, az, v / 10, 8);
          if (near(ax, az, 3)) { fx.shake(0.35); fx.wave(ax, ay, az); fx.stop(0.04); }
          break;
        case EV.EXPLODE:
          this.ring(ax, ay, az, 3.2, 0xff6a2a, 0.35, 1);
          vfx.explosion(ax, ay + 0.5, az, 3.2, 0xff7a2a);
          if (near(ax, az, 12)) fx.shake(0.3);
          break;
        case EV.PUNISH: fx.shake(1); this.pillar(ax, ay, az, 0xff1a1a, 3, 6); break;
        case EV.BOSS_SPAWN: fx.shake(0.8); fx.wave(ax, ay, az); this.ring(ax, ay, az, 14, 0xff3355, 0.9, 0.9); this.pillar(ax, ay, az, 0xff3355, 1, 3); break;
        case EV.BOSS_DEAD:
          fx.shake(1); fx.stop(0.12); fx.wave(ax, ay, az);
          vfx.explosion(ax, ay + 2, az, 8, 0xffd23f);
          vfx.embers(ax, ay + 1, az, 60, 0xffd23f, 3, 4);
          this.pillar(ax, ay, az, 0xffd23f, 1.5, 3);
          break;
        case EV.CHEST:
          vfx.flash(ax, ay + 1, az, 0xffd23f, 1.2, 0.12);
          vfx.sparks(ax, ay + 1, az, 20, 0xffd23f, 8, [0, 1, 0], 0.8, 0.5);
          vfx.embers(ax, ay + 0.8, az, 18, 0xffd23f, 0.8, 2.5);
          vfx.light(ax, ay + 1.5, az, 0xffd23f, 60, 8, 0.6);
          this.pillar(ax, ay, az, 0xffd23f, 0.6, 0.8);
          break;
        case EV.SHRINE: this.ring(ax, ay, az, 4, 0xc08cff, 0.6, 0.9); this.pillar(ax, ay, az, 0xc08cff, 0.8); break;
        case EV.SLOT:
          vfx.sparks(ax, ay + 1.5, az, 12, 0xff8a3d, 6, [0, 1, 0], 0.6, 0.4);
          if (ev[i + 4] === ev[i + 5] && ev[i + 5] === ev[i + 6] && ev[i + 4] !== 4) { this.pillar(ax, ay, az, 0xffd23f, 1.2, 2); vfx.embers(ax, ay + 1, az, 40, 0xffd23f, 2, 3); }
          break;
        case EV.CURSE: if (ev[i + 4] === 0) this.ring(ax, ay, az, 10, 0x9a5aff, 0.8, 0.9); break;
        case EV.REVIVE: this.ring(ax, ay, az, 2.5, 0x7dff6a, 0.5, 0.9); this.pillar(ax, ay, az, 0x7dff6a, 0.7); break;
        case EV.HURT: if (v === meId) { fx.shake(0.22); fx.hurtFlash(); } break;
        case EV.DOWNED: if (v === meId) fx.shake(0.6); break;
        case EV.LEVEL: this.pillar(ax, ay, az, 0x7dfcff, 0.7, 1); vfx.embers(ax, ay + 0.5, az, 20, 0x7dfcff, 0.8, 3); break;
        case EV.TELEPORT: fx.shake(0.4); fx.kick(25); break;
        case EV.CHALLENGE: this.ring(ax, ay, az, 10, 0xff4a5a, 0.8, 0.9); break;
        case EV.METEOR:
          this.ring(ax, ay, az, v / 10, 0xff6a2a, 0.4, 1);
          vfx.explosion(ax, ay + 0.4, az, v / 10, 0xff6a2a);
          if (near(ax, az, 14)) fx.shake(0.18);
          break;
        case EV.DODGE: vfx.ground(ax, ay, az, 0.7); break;
        case EV.LASER: vfx.flash(ax, ay + 1, az, 0xff3a6a, 2, 0.15); vfx.light(ax, ay + 2, az, 0xff3a6a, 120, 30, 0.3); break;
        case EV.MINIBOSS: this.pillar(ax, ay, az, 0x7fd0ff, 1.2, 2); this.ring(ax, ay, az, 8, 0x7fd0ff, 0.8, 0.9); break;
        case EV.PICKUP: if (v === 2) vfx.embers(ax, ay + 0.2, az, 10, 0x5aff6a, 0.4, 2.5); break;
      }
    }
  }

  /**
   * view: { me:{id,x,y,z,facing,state,speed,impact}, camYaw, camPitch, speed, players, enemies, projs,
   *         hazards, pickups, fx, hud, physics, names }
   */
  render(view, realDt) {
    const dt = this.fx.tick(realDt);
    this.time += dt;
    const t = this.time;
    const hud = view.hud;
    this.world.update(t, hud, this.camera, view.me);
    this.weather(hud, dt);

    // Local + remote players.
    const live = new Set();
    const protect = [];
    const me = view.me;
    if (me && me.id >= 0) {
      const p = this.player(me.id, '', true);
      this.posePlayer(p, me.x, me.y, me.z, me.facing, me.state, me.speed, me.impact, dt, me.glide);
      live.add(me.id);
      if (me.protected) protect.push([me.x, me.y, me.z]);
    }
    const ps = view.players;
    for (let i = 0; i < ps.length; i += 8) {
      const id = ps[i];
      const p = this.player(id, view.names?.[id] ?? `P${id + 1}`, false);
      const x = ps[i + 1], y = ps[i + 2], z = ps[i + 3], flags = ps[i + 5];
      const dx = x - p.root.position.x, dz = z - p.root.position.z;
      const spd = Math.hypot(dx, dz) / Math.max(dt, 1e-3);
      const moving = spd > 0.5;
      p.facing = moving ? Math.atan2(dx, dz) : ps[i + 4] + Math.PI;
      const air = (flags & 2) !== 0, vy = (y - p.lastY) / Math.max(dt, 1e-3);
      const impact = p.air && !air ? Math.max(0, -p.vy) : 0;
      p.air = air; p.vy = vy; p.lastY = y;
      const state = ps[i + 6] ? 'downed' : flags & 8 ? 'roll' : flags & 4 ? 'swim' : flags & 1 ? 'slide' : air ? (vy > 0 ? 'jump' : 'fall') : moving ? (spd > 6 ? 'run' : 'walk') : 'idle';
      this.posePlayer(p, x, y, z, p.facing, state, Math.min(spd, 20), impact, dt, (flags & 16) !== 0);
      if (flags & 64) protect.push([x, y, z]);
      live.add(id);
    }
    for (const [id, p] of this.players) {
      if (!live.has(id)) { this.scene.remove(p.root); this.players.delete(id); }
    }
    this.bubbles.begin();
    for (const [x, y, z] of protect) this.bubbles.add(x, y + 0.9, z, t, 1 + Math.sin(t * 5) * 0.03);
    this.bubbles.end();

    // Enemies: animated instanced rigs. Off-screen ones (last frame's view, with a shadow margin) keep
    // their animation clock but skip the per-joint matrix work and the draw.
    viewFrustum.setFromProjectionMatrix(viewPV.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    for (const k in this.enemyRigs) this.enemyRigs[k].begin();
    for (const c of this.crabs) c.g.visible = false;
    let crabN = 0;
    const es = view.enemies;
    const seen = new Set();
    for (let i = 0; i < es.length; i += 8) {
      const id = es[i], kind = es[i + 1], x = es[i + 2], y = es[i + 3], z = es[i + 4], yaw = es[i + 5], hp = es[i + 6], fl = es[i + 7];
      if (kind === 18) {
        // Crab: boss, mini (elite, half size) or the anti-cheat Guardian (mods bit 64, giant).
        const c = this.crabs[crabN++];
        if (!c) continue;
        seen.add(id);
        const st = (fl >> 2) & 3, mods = fl >> 4;
        const size = mods & 64 ? 3 : fl & 1 ? 0.5 : 1;
        const prev = this.enemyAnim.get(id) ?? { x, z };
        const moving = Math.hypot(x - prev.x, z - prev.z) > 0.01;
        this.enemyAnim.set(id, { ...prev, x, z });
        c.g.visible = true;
        c.g.position.set(x, y, z);
        c.g.rotation.y = yaw;
        c.g.scale.setScalar(size);
        const open = st === 1 ? 0.7 : st === 2 ? 0.2 : 0.1 + 0.1 * Math.sin(t * 3);
        c.claws.forEach((cl, k) => { cl.top.rotation.x = -open; cl.arm.rotation.y = (k ? -1 : 1) * (st === 1 ? 0.5 : 0.15); });
        c.legs.forEach((leg, k) => { leg.rotation.z = leg.userData.sx * (moving || st === 2 ? Math.sin(t * 14 + k * 1.7) * 0.35 : 0); });
        c.shell.emissive.setRGB(st === 1 ? 0.9 + 0.5 * Math.sin(t * 40) : 0, 0, 0);
        continue;
      }
      const r = this.enemyRigs[kind];
      if (!r) continue;
      seen.add(id);
      let a = this.enemyAnim.get(id);
      if (!a) { a = { anim: new Animator(), x, z, hp, flash: 0, spd: 0 }; this.enemyAnim.set(id, a); }
      const spd = Math.hypot(x - a.x, z - a.z) / Math.max(dt, 1e-3);
      a.spd += (spd - a.spd) * Math.min(1, dt * 8);
      a.x = x; a.z = z;
      if (hp < a.hp - 0.001) a.flash = 0.1;
      a.hp = hp;
      a.flash = Math.max(0, a.flash - dt);
      const elite = fl & 1, slowed = fl & 2, state = (fl >> 2) & 3, affix = fl >> 4;
      const boss = kind >= 10;
      const pose = a.anim.update(dt, state === 1 ? 'windup' : state === 2 ? (kind === 5 ? 'jump' : 'lunge') : FLYERS.has(kind) ? 'idle' : a.spd > 0.4 ? 'run' : 'idle', Math.min(a.spd, 14));
      if (a.flash > 0) tmpC.setRGB(5, 5, 5);
      else if (boss && state === 1) tmpC.setRGB(2.4 + Math.sin(t * 40), 0.5, 0.5);
      else if (GOLEM_TINT[kind] && !slowed) tmpC.setRGB(...GOLEM_TINT[kind][0]);
      else if (elite && !boss) {
        const af = AFFIXES.find((x) => affix & x.bit);
        tmpC.setRGB(...(af ? af.color : [1.6, 1.3, 0.55]));
      } else if (kind === 8) tmpC.setRGB(0.7 + (state === 1 ? 2 + Math.sin(t * 40) : 0), 1.2, 2.2); // Sentinel: prism blue, flares while charging
      else if (slowed) tmpC.setRGB(0.6, 0.9, 1.8);
      else tmpC.copy(WHITE);
      const hover = FLYERS.has(kind) ? Math.sin(t * 3 + id) * 0.25 : 0;
      viewSphere.center.set(x, y + 1, z);
      viewSphere.radius = boss ? 10 : 6;
      if (!viewFrustum.intersectsSphere(viewSphere)) continue;
      // Elite boss kind = mini-boss: half size. Golem family has its own scale.
      const scale = kind === 8 ? 0.55 : boss ? (GOLEM_TINT[kind]?.[1] ?? 1) * (elite ? 0.5 : 1) : elite ? 1.3 : 1;
      r.add(x, y + hover, z, yaw, scale, pose, tmpC, boss && state === 2 ? 0.25 : 0);
    }
    for (const k in this.enemyRigs) this.enemyRigs[k].end();
    if (this.enemyAnim.size > seen.size + 64) for (const id of this.enemyAnim.keys()) if (!seen.has(id)) this.enemyAnim.delete(id);

    // Projectiles.
    this.bolts.begin(); this.boltHalo.begin(); this.bananas.begin(); this.axes.begin(); this.shards.begin(); this.darts.begin();
    // Projectile rule (vfx.js): muzzle on spawn, body along velocity, trail, impact by what was hit.
    const pr = view.projs;
    const gh0 = view.height ?? (() => 0);
    this.vfx.projectiles(pr, dt, gh0);
    for (let i = 0; i < pr.length; i += 5) {
      const k = pr[i], x = pr[i + 1], y = pr[i + 2], z = pr[i + 3];
      const s = this.vfx.proj.get(pr[i + 4]);
      const dx = s?.dx ?? 0, dy = s?.dy ?? 0, dz = s?.dz ?? 1;
      if (k === 0) {
        this.bolts.addDir(x, y, z, dx, dy, dz, 0.8, 0.8, 1.9);
        this.boltHalo.addDir(x, y, z, dx, dy, dz, 0.9, 0.9, 1.6 + Math.sin(t * 30 + i) * 0.15);
      } else if (k === 1) this.axes.add(x, y, z, t * 20, 1);
      else if (k === 4) this.bananas.add(x, y, z, t * 16, 1);
      else if (k === 2) this.shards.addDir(x, y, z, dx, dy, dz, 0.8, 0.8, 1.8);
      else this.darts.addDir(x, y, z, dx, dy, dz, 1);
    }
    this.bolts.end(); this.boltHalo.end(); this.bananas.end(); this.axes.end(); this.shards.end(); this.darts.end();

    // Hazards.
    this.spits.begin(); this.ringSparks.begin(); this.spikes.begin(); this.flames.begin();
    this.meteors.begin(); this.meteorGlow.begin(); this.laserWarn.begin(); this.laserCore.begin(); this.laserGlow.begin();
    this.markLane.begin(); this.markRing.begin(); this.peels.begin(); this.tornados.begin(); this.tornadoCore.begin(); this.vines.begin();
    const hz = view.hazards;
    const gh = view.height ?? (() => 0);
    const decals = [];
    for (let i = 0; i < hz.length; i += 5) {
      const kind = hz[i], x = hz[i + 1], y = hz[i + 2], z = hz[i + 3], r = hz[i + 4];
      if (kind === 0) {
        this.spits.add(x, y, z, t * 5, 1);
        if (Math.random() < 20 * dt) this.vfx.particle('ember', x, y, z, 0, 0, 0, 0.3, 1, C_SPIT, C_SPIT_END);
      } else if (kind === 1) {
        // Shockwave: decal band on the terrain + flame sparks riding the ground along the ring.
        if (r <= 0) continue;
        decals.push([x, z, r, 1]);
        const n = Math.min(90, Math.max(16, Math.round(r * 3)));
        for (let s = 0; s < n; s++) {
          const a = (s / n) * TAU + t * 0.5, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
          const f = 0.7 + 0.3 * Math.sin(t * 30 + s);
          this.ringSparks.add(px, gh(px, pz) + 0.3 * f, pz, -a, 1, f * 1.4, 1);
        }
        // Dust thrown up where the wave passes.
        if (Math.random() < r * 1.5 * dt) {
          const a = Math.random() * TAU, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
          this.vfx.dustRing(px, gh(px, pz), pz, 1, 0.6, 0.5);
        }
      } else if (kind === 2) {
        // Root: red telegraph, then spikes burst out.
        decals.push([x, z, r, 2]);
        for (let s = 0; s < 7; s++) {
          const a = s * 0.9 + x, d = (s % 3) * 0.5;
          this.spikes.add(x + Math.cos(a) * d, y - 0.6 + Math.min(1, Math.max(0, Math.sin(t * 3))) * 0.2, z + Math.sin(a) * d, a, 1, 0.4, 1);
        }
      } else if (kind === 3) {
        const f = 0.6 + 0.4 * Math.sin(t * 25 + x * 3);
        tmpC.setRGB(2.2, 0.9 + f * 0.4, 0.2);
        this.flames.add(x, y + 0.3 * f, z, t * 4 + z, r * 0.9, f * 1.3, r * 0.9, tmpC);
        // Fire: dark smoke and embers rising off the flame.
        if (Math.random() < 3 * dt) this.vfx.smoke(x, y + 0.8, z, 1, C_SMOKE, 0.3, { rise: 1.4, life: 1.6, a: 0.45 });
        if (Math.random() < 4 * dt) this.vfx.embers(x, y + 0.5, z, 1, 0xff8a2a, 0.3, 2);
      } else if (kind === 4) {
        // Meteor: y is the rock's height; the decal fills as it comes down (22 m/s over 0.9 s).
        const g = gh(x, z), k = 1 - Math.min(1, Math.max(0, (y - g) / 19.8));
        decals.push([x, z, r, 3 + Math.min(0.99, k)]);
        this.meteors.add(x, y + 0.9, z, t * 3, 1, 1, 1, WHITE, t * 5);
        this.meteorGlow.add(x, y + 0.9, z, 0, 1.4 + Math.sin(t * 40) * 0.1);
        // Smoke and embers stay behind in the air as the rock falls.
        if (Math.random() < 30 * dt) this.vfx.smoke(x, y + 1.6, z, 1, C_SMOKE, 0.45, { rise: 0.3, spread: 0.3, life: 1.2, a: 0.6 });
        if (Math.random() < 25 * dt) this.vfx.embers(x, y + 1.2, z, 1, 0xff7a2a, 0.4, 0.5);
      } else if (kind === 6) {
        // Enemy mortar: red marker that fills as the shell comes down (y = shell height).
        const g = gh(x, z), k = 1 - Math.min(1, Math.max(0, (y - g) / 19.8));
        decals.push([x, z, r, 6 + Math.min(0.99, k)]);
        this.meteors.add(x, y + 0.9, z, t * 3, 0.6, 0.6, 0.6, WHITE, t * 5);
        if (Math.random() < 20 * dt) this.vfx.smoke(x, y + 1.2, z, 1, C_SMOKE, 0.3, { rise: 0.3, spread: 0.2, life: 0.8, a: 0.5 });
      } else if (kind === 7) {
        // Sentinel laser cross: y = angle, r = warning seconds left (0 = firing). Spans the map.
        const g = gh(x, z) + 1, a = y, warn = r > 0, th = 0.06 + 0.04 * Math.sin(t * 30);
        for (const b of [a, a + Math.PI / 2]) {
          if (warn) this.laserWarn.add(x, g, z, -b, 400, th, th);
          else { this.laserCore.add(x, g, z, -b, 400, 0.5, 0.5); this.laserGlow.add(x, g, z, -b, 400, 1.9, 1.9); }
        }
      } else if (kind === 8) {
        // Boss telegraph: where the attack will land, bright red and flickering faster as it nears.
        const lines = markLines(y), g = gh(x, z) + 0.15, f = 0.75 + 0.25 * Math.sin(t * 28);
        tmpC.setRGB(1.6 * f, 0.05, 0.05);
        if (lines === 0) {
          const k = 1 - Math.min(1, -y / 0.9);
          decals.push([x, z, r, 6 + Math.min(0.99, k)]);
          this.markRing.add(x, g, z, 0, r, 1, r, tmpC);
          this.markRing.add(x, g, z, 0, r * (0.15 + 0.85 * k), 1, r * (0.15 + 0.85 * k), tmpC);
        } else {
          const a0 = y - 10 * lines, star = lines >= 8, w = lines === 1 ? 2.6 : 0.7;
          for (let k = 0; k < lines; k++) {
            const a = star ? a0 + (k / lines) * TAU : a0 + (k - (lines - 1) / 2) * BOSS_FAN_SPREAD;
            const cx = x + Math.cos(a) * r / 2, cz = z + Math.sin(a) * r / 2;
            this.markLane.add(cx, gh(cx, cz) + 0.15, cz, -a, r, 0.12, w, tmpC);
          }
        }
      } else if (kind === 10) {
        // Vine: green marker first (r < 0), then tendrils whip up and hold.
        if (r < 0) decals.push([x, z, -r, 7]);
        else for (let s = 0; s < 9; s++) {
          const a = s * 0.7 + x, d = 0.3 + (s % 3) * 0.6;
          this.vines.add(x + Math.cos(a) * d, gh(x, z) + 0.7, z + Math.sin(a) * d, a, 1, 1 + 0.15 * Math.sin(t * 6 + s), 1, WHITE, 0.25 * Math.sin(t * 3 + s));
        }
      } else if (kind === 11) {
        decals.push([x, z, r, 8]);
        if (Math.random() < 2 * dt) this.vfx.smoke(x, gh(x, z) + 0.2, z, 1, C_MUD, 0.3, { spread: r * 0.6, rise: 0.15, life: 1.4, a: 0.3 });
      } else if (kind === 12) {
        const g = gh(x, z);
        this.tornados.add(x, g, z, t * 5, 1, 1 + 0.05 * Math.sin(t * 7), 1);
        this.tornadoCore.add(x, g, z, -t * 8, 1);
        if (Math.random() < 20 * dt) this.vfx.smoke(x, g + 0.5, z, 1, C_DUST, 0.5, { spread: 2.5, rise: 3, life: 1.2, a: 0.5 });
      } else if (kind === 9) {
        // Banana peel: one or two peels on the ground, sized to the slip zone.
        this.peels.add(x, gh(x, z) + 0.08, z, x * 7.1 + z, Math.max(0.8, r * 0.7));
      } else if (kind === 5) {
        // Poison: a low drifting gas, not glowing balls.
        decals.push([x, z, r, 4]);
        if (Math.random() < r * 4 * dt) this.vfx.smoke(x, y + 0.2, z, 1, C_GAS, r * 0.35, { spread: r * 0.7, rise: 0.25, life: 1.8, a: 0.4, grow: 1.8 });
      }
    }
    this.vfx.decals(decals, 24);
    this.world.setDecals(decals, t);
    this.spits.end(); this.ringSparks.end(); this.spikes.end(); this.flames.end();
    this.meteors.end(); this.meteorGlow.end(); this.laserWarn.end(); this.laserCore.end(); this.laserGlow.end();
    this.markLane.end(); this.markRing.end(); this.peels.end(); this.tornados.end(); this.tornadoCore.end(); this.vines.end();

    // Pickups.
    this.gems.begin(); this.gemHalo.begin(); this.coins.begin(); this.hearts.begin(); this.magnets.begin();
    const pk = view.pickups;
    for (let i = 0; i < pk.length; i += 4) {
      const kind = pk[i], x = pk[i + 1], y = pk[i + 2] + Math.sin(t * 3 + x) * 0.12, z = pk[i + 3];
      if (kind === 0) {
        this.gems.add(x, y, z, 0, 1);
        this.gemHalo.add(x, y, z, 0, 1 + Math.sin(t * 4 + x) * 0.12);
      }
      else if (kind === 1) this.coins.add(x, y, z, t * 3 + z, 1);
      else if (kind === 2) this.hearts.add(x, y + 0.25, z, t * 1.5 + x, 1 + Math.sin(t * 5) * 0.08);
      else this.magnets.add(x, y + 0.2, z, t * 2, 1.3);
    }
    this.gems.end(); this.gemHalo.end(); this.coins.end(); this.hearts.end(); this.magnets.end();

    // Orbit blades, auras and slide saws (visual mirror of the server formulas).
    this.blades.begin(); this.auras.begin(); this.auraFill.begin(); this.saws.begin();
    const wf = view.fx;
    const st = hud?.time ?? 0;
    for (let i = 0; i < wf.length; i += 8) {
      const x = wf[i + 1], y = wf[i + 2], z = wf[i + 3], n = wf[i + 4], aura = wf[i + 5], area = wf[i + 6], saw = wf[i + 7];
      for (let k = 0; k < n; k++) {
        const a = st * 3 + (k * TAU) / n;
        this.blades.add(x + Math.cos(a) * 2.6 * area, y + 1, z + Math.sin(a) * 2.6 * area, -a, Math.sqrt(area));
      }
      if (aura > 0) {
        const pulse = aura * (1 + Math.sin(t * 6) * 0.03);
        this.auras.add(x, y + 0.1, z, t, pulse, 1, pulse);
        this.auraFill.add(x, y + 0.08, z, 0, pulse, 1, pulse);
      }
      if (saw > 0) {
        tmpC.setRGB(2.5, 2.2, 1.2);
        this.saws.add(x, y + 0.5, z, t * 30, saw, 1, saw, tmpC);
        if (Math.random() < 30 * dt) this.vfx.sparks(x + (Math.random() - 0.5) * saw * 2, y + 0.2, z + (Math.random() - 0.5) * saw * 2, 1, 0xffe08a, 6, null, 1, 0.3);
      }
    }
    this.blades.end(); this.auras.end(); this.auraFill.end(); this.saws.end();

    // Chests and shrines from the HUD state.
    const h = view.height ?? (() => 0);
    let ci = 0;
    this.chestBeam.begin();
    for (const [x, z, free, tier] of hud?.chests ?? []) {
      const o = this.chestPool[ci++];
      if (!o) break;
      o.visible = true;
      o.position.set(x, h(x, z), z);
      o.rotation.y = Math.atan2(-x, -z);
      o.scale.setScalar(free ? 1.25 : 1 + tier * 0.12);
      if (tier > 0) {
        if (tier === 3) tmpC.setHSL((t * 0.5) % 1, 1, 0.6); else tmpC.setHex(CHEST_TIERS[tier].hex);
        this.chestBeam.add(x, h(x, z), z, 0, 0.6 + tier * 0.25, [0, 3, 6, 11][tier], 0.6 + tier * 0.25, tmpC);
      }
    }
    this.chestBeam.end();
    for (; ci < this.chestPool.length; ci++) this.chestPool[ci].visible = false;
    let si = 0;
    for (const [kind, x, z, used, charge] of hud?.shrines ?? []) {
      const s = this.shrinePool[si++];
      if (!s) break;
      s.o.visible = true;
      s.o.position.set(x, h(x, z), z);
      const c = SHRINES[kind]?.color ?? 0xffffff;
      s.ring.material.color.setHex(c);
      s.fill.material.color.setHex(c);
      s.ring.material.opacity = used ? 0.05 : 0.5 + Math.sin(t * 3) * 0.2;
      s.fill.material.opacity = used ? 0 : kind === 0 ? 0.1 + charge * 0.5 : 0.08;
      s.fill.scale.setScalar(kind === 0 && !used ? 0.15 + charge * 0.85 : 1);
    }
    for (; si < this.shrinePool.length; si++) this.shrinePool[si].o.visible = false;

    // Layered particles (vfx.js).
    this.vfx.setQuality(this.fx.quality);
    this.world.setGrass(this.fx.settings.grass ? [0, 5000, 10000][this.fx.quality] : 0);
    this.sky.material.uniforms.uTime.value = t;
    this.vfx.update(dt, h);

    let nd = 0;
    view.physics?.eachDebris((x, y, z, qx, qy, qz, qw, size, color, life) => {
      const k = size * Math.min(1, life * 2);
      dbM.compose(dbP.set(x, y, z), dbQ.set(qx, qy, qz, qw), dbS.set(k, k, k));
      this.debris.setMatrixAt(nd, dbM);
      this.debris.setColorAt(nd++, dbC.setHex(color));
    });
    flushInstances(this.debris, nd);

    // One-off effects.
    for (let i = this.oneShots.length - 1; i >= 0; i--) {
      const f = this.oneShots[i];
      f.t += dt;
      const k = Math.min(1, f.t / f.life);
      f.update(k);
      if (k >= 1) {
        this.scene.remove(f.mesh);
        f.mesh.geometry.dispose();
        f.mesh.material.dispose();
        this.oneShots.splice(i, 1);
      }
    }

    // Camera: third person behind the hero, FOV widens with speed, kicks on launches, dips on landing.
    if (me) {
      const d = 6.5, cp = Math.cos(view.camPitch), sp = Math.sin(view.camPitch);
      const eye = 1.6 - (me.state === 'slide' ? 0.6 : 0) + this.fx.dip * 0.08;
      let cx = me.x + Math.sin(view.camYaw) * d * cp;
      let cz = me.z + Math.cos(view.camYaw) * d * cp;
      let cy = me.y + eye + d * sp;
      cy = Math.max(cy, h(cx, cz) + 0.5);
      this.camera.position.set(cx, cy, cz);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(me.x, me.y + eye, me.z);
      this.fx.shakeCamera();
      const fov = 75 + Math.min(20, Math.max(0, (view.speed - 7.5) * 1.1)) + this.fx.fovKick;
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, realDt * 8);
      this.camera.updateProjectionMatrix();
      // Shadows follow the hero (snapped to texels to avoid shimmering).
      const sx = Math.round(me.x / 2) * 2, sz = Math.round(me.z / 2) * 2;
      this.sun.position.set(sx + 30, me.y + 60, sz + 20);
      this.sun.target.position.set(sx, me.y, sz);
      this.sky.position.set(me.x, 0, me.z);
    }
    this.shadowAge += realDt;
    if (this.shadowAge >= 1 / 40) {
      this.shadowAge = 0;
      this.r.shadowMap.needsUpdate = true;
    }
    this.fx.render(realDt);
  }

  /** Screen position of a world point, or null when behind the camera. */
  project(x, y, z) {
    tmpP.set(x, y, z).project(this.camera);
    if (tmpP.z > 1) return null;
    return [(tmpP.x * 0.5 + 0.5) * innerWidth, (-tmpP.y * 0.5 + 0.5) * innerHeight];
  }
}

export { BIOMES };
