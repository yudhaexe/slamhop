// Map visuals, rebuilt whenever the simulation switches maps: terrain, toon water, swaying trees,
// rocks, jump pads, the boss altar and arena pillars. Geometry comes from the Rust map (same seed),
// so what you see is exactly what you collide with.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CulledInstances } from './instancing.js';
import { isBakedAway } from './bake.js';
import { t } from './i18n.js';

export const BIOMES = [
  { name: t('Hutan Rimba', 'Wild Forest'), sky: 0x9fd4ff, fog: [60, 170], grass: [0x6cc04a, 0x5cae3d], top: 0x9bd65a, cliff: 0x8b7a62, sand: 0xe6d49a, water: [0x1f8fd0, 0x6fe0ff], trees: ['tree_pine', 'tree_round'] },
  { name: t('Ngarai Merah', 'Red Canyon'), sky: 0xf4c992, fog: [70, 190], grass: [0xd98a4a, 0xc97a3c], top: 0xeab06e, cliff: 0xa4532e, sand: 0xf0d49a, water: [0x1e7fb8, 0x7fe3e8], trees: ['tree_round'] },
  { name: t('Rawa Kabut', 'Misty Swamp'), sky: 0x9fb59a, fog: [30, 120], grass: [0x5f7d3b, 0x4f6c31], top: 0x7c9446, cliff: 0x5d5546, sand: 0x7a6a45, water: [0x2f5d4a, 0x7fb59a], trees: ['tree_swamp'] },
  { name: t('Arena Boss', 'Boss Arena'), sky: 0x2b2140, fog: [40, 110], grass: [0x8b8f9c, 0x7b7f8c], top: 0x9aa0ad, cliff: 0x5a5d68, sand: 0x6c6f7a, water: [0x3a2a6a, 0x9a7aff], trees: [] },
  { name: t('Gurun Pasir', 'Sand Desert'), sky: 0xf6dca0, fog: [70, 200], grass: [0xe8c77a, 0xdcb868], top: 0xf2d48c, cliff: 0xc08a4a, sand: 0xf4e2b0, water: [0x1f9fb8, 0x8fe8e0], trees: ['tree_swamp'] },
  { name: t('Tundra Salju', 'Snow Tundra'), sky: 0xcfe2f2, fog: [50, 160], grass: [0xeef4fa, 0xdde8f2], top: 0xffffff, cliff: 0x8a96a6, sand: 0xc8d8e6, water: [0x6fa8d0, 0xcff0ff], trees: ['tree_pine'] },
];
export const ARENA = 3;

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpC = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Flatten a template into [{geometry, material, name}] baked to template space. */
function pieces(template) {
  const out = [];
  template.updateMatrixWorld(true);
  template.traverse((o) => {
    if (!o.isMesh || isBakedAway(o)) return;
    let owner = o;
    while (owner.parent && owner.parent !== template && !/^(trunk|leaves|base|lid)$/.test(owner.name)) owner = owner.parent;
    out.push({ geometry: o.geometry.clone().applyMatrix4(o.matrixWorld), material: o.material, part: owner.name });
  });
  return out;
}

// Ground decals: danger telegraphs drawn in the terrain shader so they hug hills and slopes.
// Each entry: (x, z, radius, type + param) with type 1 shockwave ring, 2 root, 3 meteor (param =
// progress), 4 poison.
export const MAX_DECALS = 24;
const decals = { value: Array.from({ length: MAX_DECALS }, () => new THREE.Vector4()) };
const decalCount = { value: 0 };
const decalTime = { value: 0 };
const DECAL_GLSL = `
float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Ground detail on top of the vertex colours: 25 cm blocky grain, soft patches, rock bands on slopes.
vec3 groundDetail(vec3 c, vec3 w) {
  vec3 n = normalize(cross(dFdx(w), dFdy(w)));
  float slope = 1.0 - abs(n.y);
  float grain = gHash(floor(w.xz * 4.0) + floor(w.y * 4.0) * 3.1);
  float patches = gNoise(w.xz * 0.16) * 0.6 + gNoise(w.xz * 0.55) * 0.4;
  float f = 0.84 + grain * 0.12 + patches * 0.18;
  float bands = 0.82 + 0.18 * step(0.5, fract(w.y * 1.7 + gNoise(w.xz * 0.25) * 0.7));
  return c * f * mix(1.0, bands, smoothstep(0.3, 0.65, slope));
}
uniform vec4 uDecal[${MAX_DECALS}];
uniform int uDecalN;
uniform float uDecalT;
varying vec3 vDecalW;
vec3 decalLight(vec3 col) {
  for (int i = 0; i < ${MAX_DECALS}; i++) {
    if (i >= uDecalN) break;
    vec4 d = uDecal[i];
    float dist = length(vDecalW.xz - d.xy);
    if (dist > d.z + 0.8) continue; // every decal type is confined to its radius
    float type = floor(d.w), p = fract(d.w);
    if (type == 1.0) {
      float band = 1.0 - smoothstep(0.25, 0.75, abs(dist - d.z));
      float inner = step(dist, d.z) * 0.12;
      col = mix(col, vec3(4.0, 1.5, 0.35), clamp(band + inner, 0.0, 1.0));
    } else if (type == 2.0) {
      float in_ = 1.0 - smoothstep(d.z - 0.15, d.z, dist);
      float edge = 1.0 - smoothstep(0.0, 0.18, abs(dist - d.z + 0.1));
      float pulse = 0.35 + 0.25 * sin(uDecalT * 18.0);
      col = mix(col, vec3(3.0, 0.25, 0.2), clamp(in_ * pulse + edge, 0.0, 1.0));
    } else if (type == 3.0) {
      float edge = 1.0 - smoothstep(0.0, 0.22, abs(dist - d.z + 0.1));
      float fill = step(dist, d.z * p) * 0.55;
      col = mix(col, vec3(4.0, 0.9, 0.2), clamp(edge + fill, 0.0, 1.0));
    } else if (type == 6.0) {
      // Enemy mortar: red ring + red fill growing toward impact.
      float edge = 1.0 - smoothstep(0.0, 0.22, abs(dist - d.z + 0.1));
      float fill = step(dist, d.z * p) * 0.6;
      col = mix(col, vec3(4.0, 0.15, 0.2), clamp(edge + fill, 0.0, 1.0));
    } else if (type == 7.0) {
      // Vine about to erupt: green ring + pulsing fill.
      float edge = 1.0 - smoothstep(0.0, 0.2, abs(dist - d.z + 0.1));
      float in_ = (1.0 - smoothstep(d.z - 0.2, d.z, dist)) * (0.3 + 0.25 * sin(uDecalT * 14.0));
      col = mix(col, vec3(0.5, 2.6, 0.3), clamp(edge + in_, 0.0, 1.0));
    } else if (type == 8.0) {
      // Quicksand: dark wet sand with a slow swirl.
      float in_ = 1.0 - smoothstep(d.z * 0.8, d.z, dist);
      vec2 o = vDecalW.xz - d.xy;
      float sw = 0.5 + 0.5 * sin(atan(o.y, o.x) * 3.0 + dist * 2.2 - uDecalT * 1.6);
      col = mix(col, vec3(0.32, 0.22, 0.1) * (0.7 + 0.4 * sw), in_ * 0.85);
    } else if (type == 4.0) {
      float in_ = 1.0 - smoothstep(d.z * 0.7, d.z, dist);
      col = mix(col, vec3(0.45, 1.6, 0.35), in_ * 0.35);
    } else if (type == 5.0) {
      // Scorch: darkens the ground, the centre glows and cools as p goes 0 -> 1.
      float in_ = 1.0 - smoothstep(d.z * 0.3, d.z, dist);
      float heat = (1.0 - p) * (1.0 - p) * (1.0 - smoothstep(0.0, d.z * 0.55, dist));
      col = mix(col, col * 0.25, in_ * (1.0 - p * p) * 0.85) + vec3(2.6, 0.7, 0.12) * heat;
    }
  }
  return col;
}
`;
function withDecals(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDecal = decals;
    sh.uniforms.uDecalN = decalCount;
    sh.uniforms.uDecalT = decalTime;
    sh.vertexShader = 'varying vec3 vDecalW;\n' + sh.vertexShader.replace(
      '#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nvDecalW = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    );
    sh.fragmentShader = DECAL_GLSL + sh.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\ndiffuseColor.rgb = groundDetail(diffuseColor.rgb, vDecalW);',
    ).replace(
      '#include <opaque_fragment>',
      'outgoingLight = decalLight(outgoingLight);\n#include <opaque_fragment>',
    );
  };
  mat.customProgramCacheKey = () => 'decals';
  return mat;
}
/** Ground material for the current look: matte Lambert (stylized/retro) or PBR (realism). */
function groundMaterial(realism) {
  return withDecals(realism
    ? new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 })
    : new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
}

/** Shared time uniform for wind sway on every leaves material. */
const wind = { value: 0 };
/** Camera and hero position: trees between them (or hugging the camera) are cut away. */
const seeEye = { value: new THREE.Vector3(0, -1e4, 0) }, seeFocus = { value: new THREE.Vector3(0, -1e4, 0) };
const tmpDir = new THREE.Vector3();
const frustum = new THREE.Frustum(), projView = new THREE.Matrix4();

// ---- grass: one instanced draw. Instances live in a GRASS_TILE square that wraps around the camera
// in the vertex shader (no per-frame CPU work); height and density come from a texture of the map.
const GRASS_MAX = 14000, GRASS_TILE = 48;
function grassField(h, info, b, owned) {
  const { grid, cell, half, water, radius, plazaR, biome } = info;
  const dens = biome === 2 ? 1 : biome === 1 ? 0.45 : 0.9;
  const data = new Float32Array(grid * grid * 2);
  for (let zi = 0; zi < grid; zi++) {
    for (let xi = 0; xi < grid; xi++) {
      const i = zi * grid + xi, y = h[i];
      const hx = h[zi * grid + Math.min(grid - 1, xi + 1)] - h[zi * grid + Math.max(0, xi - 1)];
      const hz = h[Math.min(grid - 1, zi + 1) * grid + xi] - h[Math.max(0, zi - 1) * grid + xi];
      const slope = Math.hypot(hx, hz) / (2 * cell);
      const x = xi * cell - half, z = zi * cell - half, r = Math.hypot(x, z);
      const ok = slope < 0.35 && y > water + 0.8 && r > plazaR + 2 && r < radius - 2;
      data[i * 2] = y;
      data[i * 2 + 1] = ok ? dens : 0;
    }
  }
  const tex = new THREE.DataTexture(data, grid, grid, THREE.RGFormat, THREE.FloatType);
  tex.needsUpdate = true;
  owned.push(tex);

  // A tuft: three thin tapered blades at 60° steps. position.y is 0..1 (sway weight and colour ramp).
  const blade = (rot) => {
    const g = new THREE.BufferGeometry();
    const w = 0.09, hgt = 1;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, w * 0.3, hgt, 0, -w, 0, 0, w * 0.3, hgt, 0, -w * 0.3, hgt, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(18).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    g.rotateY(rot);
    g.translate(Math.cos(rot) * 0.06, 0, Math.sin(rot) * 0.06);
    return g;
  };
  const tuft = mergeGeometries([blade(0), blade(Math.PI / 3), blade((2 * Math.PI) / 3)]);
  const geo = new THREE.InstancedBufferGeometry().copy(tuft);
  tuft.dispose();
  const off = new Float32Array(GRASS_MAX * 2), rnd = new Float32Array(GRASS_MAX);
  for (let i = 0; i < GRASS_MAX; i++) {
    off[i * 2] = Math.random() * GRASS_TILE;
    off[i * 2 + 1] = Math.random() * GRASS_TILE;
    rnd[i] = Math.random();
  }
  geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 2));
  geo.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rnd, 1));
  geo.instanceCount = GRASS_MAX;

  const base = new THREE.Color(b.grass[1]).multiplyScalar(0.72), tip = new THREE.Color(b.top).lerp(new THREE.Color(b.grass[0]), 0.4).multiplyScalar(1.12);
  // Unlit: thin blades are fill-rate bound on integrated GPUs (per-pixel lighting halved the frame rate
  // on a forest map); the base→tip ramp stands in for light, and fog still applies.
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  mat.userData.colA = base;
  mat.userData.colB = tip;
  const camU = { value: new THREE.Vector2() }, eyeU = { value: new THREE.Vector3() };
  mat.userData.cam = camU;
  mat.userData.eye = eyeU;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      uCam: camU, uEye: eyeU, uHM: { value: tex }, uTime: wind, uColA: { value: base }, uColB: { value: tip },
      uGrid: { value: grid }, uCell: { value: cell }, uHalf: { value: half }, uTile: { value: GRASS_TILE },
    });
    sh.vertexShader = `attribute vec2 aOff; attribute float aRnd;
uniform vec2 uCam; uniform vec3 uEye; uniform sampler2D uHM; uniform float uGrid, uCell, uHalf, uTile, uTime;
varying float vTip;
vec2 hm(vec2 xz) {
  vec2 g = (xz + uHalf) / uCell, i = floor(g), f = g - i;
  ivec2 c = ivec2(clamp(i, vec2(0.0), vec2(uGrid - 2.0)));
  vec2 a = texelFetch(uHM, c, 0).rg, b = texelFetch(uHM, c + ivec2(1, 0), 0).rg;
  vec2 d = texelFetch(uHM, c + ivec2(0, 1), 0).rg, e = texelFetch(uHM, c + ivec2(1, 1), 0).rg;
  return mix(mix(a, b, f.x), mix(d, e, f.x), f.y);
}
` + sh.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `
vec2 wxz = uCam + mod(aOff - uCam, uTile) - uTile * 0.5;
vec2 s = hm(wxz);
float edge = 1.0 - smoothstep(0.65, 1.0, length(wxz - uCam) / (uTile * 0.5));
// Fade out right at the lens, so blades never fill the screen when the camera hugs the ground.
float nearFade = smoothstep(1.5, 3.0, distance(vec3(wxz.x, s.r, wxz.y), uEye));
float keep = step(aRnd, s.g) * edge * nearFade;
float ang = aRnd * 81.7;
vec3 p = position;
p.xz = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p.xz;
p *= keep * (0.32 + 0.3 * fract(aRnd * 7.31));
float sway = sin(uTime * 2.2 + wxz.x * 0.35 + wxz.y * 0.27) * 0.09 * position.y;
vec3 transformed = vec3(p.x + sway + wxz.x, p.y + s.r - 0.04, p.z + sway * 0.6 + wxz.y);
vTip = position.y;`);
    // Both blade faces keep the up normal (DoubleSide would flip it and light the back faces black).
    sh.fragmentShader = 'varying float vTip;\nuniform vec3 uColA, uColB;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(uColA, uColB, vTip);')
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  mat.customProgramCacheKey = () => 'grass';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  // No shadow receiving: shadow lookups per blade fragment were the main cost.
  return mesh;
}
function swayMaterial(mat, owned, sway = true) {
  const m = mat.clone();
  owned.push(m);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = wind;
    sh.uniforms.uSeeEye = seeEye;
    sh.uniforms.uSeeFocus = seeFocus;
    sh.vertexShader = 'uniform float uWind;\nvarying vec3 vSeeW;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz;
        float k = ${sway ? 'max(0.0, position.y - 1.5) * 0.06' : '0.0'};
        transformed.x += sin(uWind * 1.6 + ip.x * 0.31 + ip.z * 0.17) * k;
        transformed.z += cos(uWind * 1.3 + ip.z * 0.27) * k * 0.7;
        vSeeW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #else
        vSeeW = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #endif`,
    );
    // Screen-door cut: a 2.6 m tube from the camera to the hero, plus anything within 3 m of the lens.
    sh.fragmentShader = 'uniform vec3 uSeeEye;\nuniform vec3 uSeeFocus;\nvarying vec3 vSeeW;\n' + sh.fragmentShader.replace(
      'void main() {',
      `void main() {
        vec3 seg = uSeeFocus - uSeeEye;
        float st = clamp(dot(vSeeW - uSeeEye, seg) / max(dot(seg, seg), 1e-4), 0.0, 1.0);
        float sd = length(uSeeEye + seg * st - vSeeW);
        float cut = max(st < 0.96 ? 1.0 - smoothstep(1.6, 2.6, sd) : 0.0, 1.0 - smoothstep(2.0, 3.0, length(vSeeW - uSeeEye)));
        vec2 cell = floor(gl_FragCoord.xy * 0.5);
        if (cut > 0.0 && fract((cell.x + cell.y) * 0.5) * 2.0 + 0.25 < cut * 1.3) discard;`,
    );
  };
  m.customProgramCacheKey = () => (sway ? 'sway' : 'see');
  return m;
}

function waterMaterial(b, depthTex, info) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    // merge() clones textures, so the depth map is added after it (else the clone leaks).
    uniforms: {
      ...THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color(b.water[0]) },
        uShallow: { value: new THREE.Color(b.water[1]) },
        uHalf: { value: info.half },
      }]),
      uDepth: { value: depthTex },
    },
    vertexShader: `
      varying vec3 vW;
      #include <fog_pars_vertex>
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform sampler2D uDepth; uniform float uHalf;
      varying vec3 vW;
      #include <fog_pars_fragment>
      void main() {
        vec2 uv = (vW.xz + uHalf) / (2.0 * uHalf);
        float d = texture2D(uDepth, uv).r;           // water depth in metres (<= 0 on land)
        if (d <= 0.0) discard;
        float shallow = 1.0 - smoothstep(0.0, 2.5, d);
        vec3 col = mix(uDeep, uShallow, shallow);
        // Toon ripples: two scrolling sine fields thresholded into bands.
        float r = sin(vW.x * 0.9 + uTime * 1.3) * sin(vW.z * 0.8 - uTime * 1.1) + sin((vW.x + vW.z) * 0.35 + uTime * 0.7) * 0.6;
        col += step(0.95, r) * 0.18;
        // Foam line along the shore, wobbling.
        float foam = 1.0 - smoothstep(0.0, 0.28 + 0.08 * sin(uTime * 2.0 + vW.x * 1.7 + vW.z), d);
        col = mix(col, vec3(1.0), foam * 0.85);
        gl_FragColor = vec4(col, mix(0.72, 0.92, 1.0 - shallow) + foam * 0.2);
        #include <fog_fragment>
      }`,
  });
}

export class World3D {
  constructor(scene, models) {
    this.scene = scene;
    this.models = models;
    this.group = null;
    this.water = null;
    this.altar = null;
    this.info = null;
  }

  /** game: wasm Game (map_info, map_heights, map_trees, map_rocks, map_pads, height). */
  build(game) {
    this.dispose();
    this.owned = [];
    this.culled = [];
    const g = new THREE.Group();
    this.group = g;
    const info = game.map_info();
    const [radius, water, biomeF, gridF, cell, half] = info;
    const biome = biomeF | 0, grid = gridF | 0;
    const b = BIOMES[biome] ?? BIOMES[0];
    this.info = { radius, water, biome, grid, cell, half, altarR: info[6], plazaR: info[7], padR: info[8] };
    this.height = (x, z) => game.height(x, z);
    const h = game.map_heights();

    // ---- terrain: one vertex per height sample, flat-shaded facets for the blocky look.
    const geo = new THREE.PlaneGeometry(cell * (grid - 1), cell * (grid - 1), grid - 1, grid - 1).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cGrass = [new THREE.Color(b.grass[0]), new THREE.Color(b.grass[1])];
    const cTop = new THREE.Color(b.top), cCliff = new THREE.Color(b.cliff), cSand = new THREE.Color(b.sand);
    const cDark = new THREE.Color(b.cliff).multiplyScalar(0.7);
    for (let i = 0; i < pos.count; i++) {
      // PlaneGeometry rotated: vertex i at column i % grid, row floor(i / grid), x and z from -half..half.
      const xi = i % grid, zi = Math.floor(i / grid);
      const y = h[zi * grid + xi];
      pos.setY(i, y);
      const x = pos.getX(i), z = pos.getZ(i);
      const hx = h[zi * grid + Math.min(grid - 1, xi + 1)] - h[zi * grid + Math.max(0, xi - 1)];
      const hz = h[Math.min(grid - 1, zi + 1) * grid + xi] - h[Math.max(0, zi - 1) * grid + xi];
      const slope = Math.hypot(hx, hz) / (2 * cell);
      tmpC.copy(cGrass[(Math.floor(x / 3) + Math.floor(z / 3)) & 1]).lerp(cTop, Math.min(1, Math.max(0, (y - water - 4) / 14)));
      if (slope > 0.55) {
        // Cliff faces: strata bands by height.
        tmpC.copy(Math.floor(y / 1.3) & 1 ? cCliff : cDark);
      }
      if (y < water + 0.6) tmpC.copy(cSand);
      if (Math.hypot(x, z) > radius) tmpC.lerp(cDark, 0.6);
      const n = (hash(x, z) - 0.5) * 0.06;
      colors.set([tmpC.r + n, tmpC.g + n, tmpC.b + n], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const flat = geo.toNonIndexed();
    flat.computeVertexNormals();
    geo.dispose();
    const ground = new THREE.Mesh(flat, groundMaterial(this.realism));
    this.ground = ground;
    ground.receiveShadow = true;
    g.add(ground);
    this.grass = biome === 3 ? null : grassField(h, this.info, b, this.owned);
    if (this.grass) g.add(this.grass);

    // ---- water: depth texture from the same heights; toon shader.
    const depth = new Uint16Array(grid * grid);
    let wet = false;
    for (let i = 0; i < depth.length; i++) {
      const d = water - h[i];
      depth[i] = THREE.DataUtils.toHalfFloat(Math.max(-4, Math.min(30, d)));
      wet ||= d > 0;
    }
    if (wet) {
      // Half floats are linearly filterable in WebGL2 (full floats are not everywhere).
      const tex = new THREE.DataTexture(depth, grid, grid, THREE.RedFormat, THREE.HalfFloatType);
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      this.water = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2).rotateX(-Math.PI / 2), waterMaterial(b, tex, this.info));
      this.water.position.y = water;
      this.water.renderOrder = 2;
      this.waterTex = tex;
      g.add(this.water);
    }

    // ---- trees (instanced per model piece), sway in the vertex shader.
    const trees = game.map_trees();
    const kinds = b.trees;
    if (kinds.length && trees.length) {
      const per = kinds.map(() => []);
      for (let i = 0; i < trees.length; i += 4) per[Math.floor(hash(trees[i], trees[i + 2]) * kinds.length)].push(i);
      kinds.forEach((k, ki) => this.instanced(g, k, per[ki].length, (n) => {
        const i = per[ki][n];
        const s = trees[i + 3];
        tmpQ.setFromAxisAngle(UP, hash(trees[i + 2], trees[i]) * Math.PI * 2);
        return tmpM.compose(tmpP.set(trees[i], trees[i + 1] - 0.1, trees[i + 2]), tmpQ, tmpS.set(s, s, s));
      }, (p) => swayMaterial(p.material, this.owned, p.part === 'leaves')));
    }

    // ---- rocks (arena: tall pillars).
    const rocks = game.map_rocks();
    const rockModel = biome === ARENA ? 'pillar' : 'rock';
    this.instanced(g, rockModel, rocks.length / 5, (n) => {
      const i = n * 5, r = rocks[i + 3], hh = rocks[i + 4];
      tmpQ.setFromAxisAngle(UP, hash(rocks[i], rocks[i + 2]) * Math.PI * 2);
      const sxz = biome === ARENA ? r / 1.6 : r;
      const sy = biome === ARENA ? hh / 7 : hh / 1.2;
      return tmpM.compose(tmpP.set(rocks[i], rocks[i + 1] - 0.2, rocks[i + 2]), tmpQ, tmpS.set(sxz, sy, sxz));
    });

    // ---- jump pads with a pulsing ring.
    const pads = game.map_pads();
    this.pads = [];
    for (let i = 0; i < pads.length; i += 3) {
      const o = this.models.pad.clone();
      o.userData.model = true;
      o.position.set(pads[i], pads[i + 1] - 0.2, pads[i + 2]);
      g.add(o);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.05, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x7dfcff, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
      ring.position.set(pads[i], pads[i + 1] + 0.3, pads[i + 2]);
      g.add(ring);
      this.pads.push(ring);
    }

    // ---- boss altar in the plaza (fields only).
    this.altar = null;
    if (biome !== ARENA) {
      const o = this.models.altar.clone();
      o.userData.model = true;
      // Top surface flush with the terrain the simulation walks on.
      o.position.set(0, game.height(0, 0) - 0.58, 0);
      g.add(o);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(this.info.altarR, this.info.altarR, 60, 40, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xff4a7a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      beam.position.set(0, o.position.y + 30, 0);
      g.add(beam);
      const fill = new THREE.Mesh(new THREE.CircleGeometry(this.info.altarR, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      fill.position.set(0, o.position.y + 0.7, 0);
      g.add(fill);
      this.altar = { o, beam, fill };
    }

    // ---- soft force-field at the map edge.
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 80, 128, 1, true),
      new THREE.MeshBasicMaterial({ color: biome === ARENA ? 0xb07aff : 0x7fe6ff, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }));
    edge.position.y = water + 20;
    g.add(edge);

    this.scene.add(g);
    return b;
  }

  /** One InstancedMesh per piece of `model`, `n` instances placed by `matrixAt(i)`, culled per view. */
  instanced(group, model, n, matrixAt, materialFor = (p) => p.material) {
    if (!n || !this.models[model]) return;
    const parts = pieces(this.models[model]);
    const box = new THREE.Box3();
    for (const p of parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); }
    const local = box.getBoundingSphere(new THREE.Sphere());
    const matrices = new Float32Array(n * 16), bounds = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const m = matrixAt(i);
      m.toArray(matrices, i * 16);
      tmpP.copy(local.center).applyMatrix4(m);
      bounds.set([tmpP.x, tmpP.y, tmpP.z, local.radius * m.getMaxScaleOnAxis()], i * 4);
    }
    const meshes = parts.map((p) => {
      const m = new THREE.InstancedMesh(p.geometry, materialFor(p), n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      return m;
    });
    this.culled.push(new CulledInstances(meshes, matrices, bounds));
  }

  /** Swap the ground shading model (settings → shader preset). */
  setRealism(on) {
    this.realism = on;
    if (!this.ground) return;
    this.ground.material.dispose();
    this.ground.material = groundMaterial(on);
  }

  /** list: [[x, z, r, typeAndParam], ...] — see MAX_DECALS. */
  setDecals(list, t) {
    const n = Math.min(MAX_DECALS, list.length);
    for (let i = 0; i < n; i++) decals.value[i].set(...list[i]);
    decalCount.value = n;
    decalTime.value = t;
  }

  /** Grass blades drawn (0 hides it). Instances stay allocated; only the draw count changes. */
  setGrass(n) {
    if (!this.grass) return;
    this.grass.geometry.instanceCount = Math.min(n, GRASS_MAX);
    this.grass.visible = n > 0;
  }

  update(t, hud, cam, me) {
    wind.value = t;
    if (cam && me) {
      seeEye.value.copy(cam.position);
      seeFocus.value.set(me.x, me.y + 1.2, me.z);
    }
    if (cam) {
      // Last frame's camera; the 8 m margin keeps off-screen trees casting shadows into view.
      frustum.setFromProjectionMatrix(projView.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      const far = this.scene.fog?.far ?? 400;
      for (const c of this.culled) c.update(frustum, cam.position.x, cam.position.z, far, 8);
    }
    if (this.grass && cam) {
      // The grass tile sits a little ahead of the camera, where the player looks.
      cam.getWorldDirection(tmpDir);
      const u = this.grass.material.userData.cam;
      u.value.set(cam.position.x + tmpDir.x * 14, cam.position.z + tmpDir.z * 14);
      this.grass.material.userData.eye.value.copy(cam.position);
    }
    if (this.water) this.water.material.uniforms.uTime.value = t;
    for (const r of this.pads ?? []) {
      const k = (t * 1.2) % 1;
      r.scale.setScalar(1 + k * 0.8);
      r.material.opacity = 0.8 * (1 - k);
    }
    if (this.altar && hud) {
      const ready = hud.altarReady;
      // Fade the beam out as the camera nears its wall: seen from inside it was a pink veil with a hard edge.
      const d = cam ? Math.hypot(cam.position.x, cam.position.z) - this.info.altarR : 99;
      const fade = Math.min(1, Math.max(0, (d - 1) / 6));
      this.altar.beam.material.opacity = ready ? (0.12 + Math.sin(t * 4) * 0.04 + hud.altar * 0.25) * fade : 0;
      this.altar.fill.material.opacity = ready ? 0.15 + hud.altar * 0.6 : 0;
      this.altar.fill.scale.setScalar(ready ? 0.15 + hud.altar * 0.85 : 1);
    }
  }

  dispose() {
    if (!this.group) return;
    this.scene.remove(this.group);
    // Geometry is always ours (pieces are cloned); model materials are shared and stay.
    const shared = new Set();
    for (const k in this.models) this.models[k].traverse((o) => o.material && shared.add(o.material));
    const free = (o) => {
      if (o.userData.model) return; // a clone of a loaded model: geometry is shared with the template
      if (o.isInstancedMesh) o.dispose();
      o.geometry?.dispose();
      if (o.material && !shared.has(o.material)) o.material.dispose();
      o.children.forEach(free);
    };
    free(this.group);
    for (const m of this.owned ?? []) m.dispose();
    this.waterTex?.dispose();
    this.waterTex = null;
    this.group = null;
    this.water = null;
  }
}
