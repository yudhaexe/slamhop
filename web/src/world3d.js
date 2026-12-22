// Map visuals, rebuilt whenever the simulation switches maps: terrain, toon water, swaying trees,
// rocks, jump pads, the boss altar and arena pillars. Geometry comes from the Rust map (same seed),
// so what you see is exactly what you collide with.
import * as THREE from 'three';

export const BIOMES = [
  { name: 'Hutan Rimba', sky: 0x9fd4ff, fog: [60, 170], grass: [0x6cc04a, 0x5cae3d], top: 0x9bd65a, cliff: 0x8b7a62, sand: 0xe6d49a, water: [0x1f8fd0, 0x6fe0ff], trees: ['tree_pine', 'tree_round'] },
  { name: 'Ngarai Merah', sky: 0xf4c992, fog: [70, 190], grass: [0xd98a4a, 0xc97a3c], top: 0xeab06e, cliff: 0xa4532e, sand: 0xf0d49a, water: [0x1e7fb8, 0x7fe3e8], trees: ['tree_round'] },
  { name: 'Rawa Kabut', sky: 0x9fb59a, fog: [30, 120], grass: [0x5f7d3b, 0x4f6c31], top: 0x7c9446, cliff: 0x5d5546, sand: 0x7a6a45, water: [0x2f5d4a, 0x7fb59a], trees: ['tree_swamp'] },
  { name: 'Arena Boss', sky: 0x2b2140, fog: [40, 110], grass: [0x8b8f9c, 0x7b7f8c], top: 0x9aa0ad, cliff: 0x5a5d68, sand: 0x6c6f7a, water: [0x3a2a6a, 0x9a7aff], trees: [] },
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
    if (!o.isMesh) return;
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
uniform vec4 uDecal[${MAX_DECALS}];
uniform int uDecalN;
uniform float uDecalT;
varying vec3 vDecalW;
vec3 decalLight(vec3 col) {
  for (int i = 0; i < ${MAX_DECALS}; i++) {
    if (i >= uDecalN) break;
    vec4 d = uDecal[i];
    float dist = length(vDecalW.xz - d.xy);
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
function swayMaterial(mat, owned) {
  const m = mat.clone();
  owned.push(m);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = wind;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz;
        float k = max(0.0, position.y - 1.5) * 0.06;
        transformed.x += sin(uWind * 1.6 + ip.x * 0.31 + ip.z * 0.17) * k;
        transformed.z += cos(uWind * 1.3 + ip.z * 0.27) * k * 0.7;
      #endif`,
    );
  };
  m.customProgramCacheKey = () => 'sway';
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
      }, (p) => (p.part === 'leaves' ? swayMaterial(p.material, this.owned) : p.material)));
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

  /** One InstancedMesh per piece of `model`, `n` instances placed by `matrixAt(i)`. */
  instanced(group, model, n, matrixAt, materialFor = (p) => p.material) {
    if (!n || !this.models[model]) return;
    for (const p of pieces(this.models[model])) {
      const m = new THREE.InstancedMesh(p.geometry, materialFor(p), n);
      for (let i = 0; i < n; i++) m.setMatrixAt(i, matrixAt(i));
      m.castShadow = true;
      m.receiveShadow = true;
      m.computeBoundingSphere();
      group.add(m);
    }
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

  update(t, hud, cam) {
    wind.value = t;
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
