// Screen effects and camera feel: pmndrs/postprocessing (bloom, shockwave, chromatic aberration,
// FXAA, vignette, tone mapping, colour grading, SSAO for Realism, pixelation for Retro), trauma-based camera shake (Eiserloh, GDC 2016: shake = trauma², smooth
// noise, includes roll), FOV kick, landing dip, hit-stop and automatic quality scaling.
import * as THREE from 'three';
import {
  EffectComposer, RenderPass, EffectPass, BloomEffect, FXAAEffect, VignetteEffect, ChromaticAberrationEffect,
  ShockWaveEffect, ToneMappingEffect, ToneMappingMode, BrightnessContrastEffect, HueSaturationEffect,
  PixelationEffect, SSAOEffect, NormalPass,
} from 'postprocessing';
import { loadSettings, saveSettings } from './settings.js';

const MAX_YAW = 0.05, MAX_PITCH = 0.05, MAX_ROLL = 0.07, MAX_OFFSET = 0.35;

/** Smooth 1D noise in [-1, 1] from a few incommensurate sines (cheap stand-in for Perlin). */
function noise(t, seed) {
  return (Math.sin(t * 1.0 + seed) * 0.5 + Math.sin(t * 2.31 + seed * 1.7) * 0.3 + Math.sin(t * 4.17 + seed * 2.9) * 0.2);
}

export class Fx {
  constructor(renderer, scene, camera) {
    this.r = renderer;
    this.scene = scene;
    this.camera = camera;
    this.trauma = 0;
    this.t = 0;
    this.fovKick = 0;
    this.dip = 0;
    this.dipV = 0;
    this.hurt = 0;
    this.hitstop = 0;
    this.settings = loadSettings();
    this.slow = 0;
    this.fpsAvg = 60;
    this.scene = scene;

    const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType });
    composer.addPass(new RenderPass(scene, camera));
    // Realism: screen-space ambient occlusion (needs a normal pre-pass).
    this.normalPass = new NormalPass(scene, camera);
    this.ssao = new SSAOEffect(camera, this.normalPass.texture, {
      worldDistanceThreshold: 30, worldDistanceFalloff: 8, worldProximityThreshold: 0.6, worldProximityFalloff: 0.2,
      luminanceInfluence: 0.6, samples: 12, rings: 5, radius: 0.12, intensity: 2.2, resolutionScale: 0.5,
    });
    this.aoPass = new EffectPass(camera, this.ssao);
    composer.addPass(this.normalPass);
    composer.addPass(this.aoPass);
    this.bloom = new BloomEffect({ intensity: 1.15, luminanceThreshold: 0.72, luminanceSmoothing: 0.25, mipmapBlur: true, radius: 0.7 });
    this.shock = new ShockWaveEffect(camera, new THREE.Vector3(), { speed: 1.6, maxRadius: 0.9, waveSize: 0.22, amplitude: 0.06 });
    this.vignette = new VignetteEffect({ offset: 0.32, darkness: 0.55 });
    this.tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    this.grade = new BrightnessContrastEffect();
    this.hue = new HueSaturationEffect();
    this.pixel = new PixelationEffect(5);
    this.chroma = new ChromaticAberrationEffect({ offset: new THREE.Vector2(0, 0), radialModulation: true, modulationOffset: 0.25 });
    // Every full-screen pass costs a read + write of the whole frame, so the grade and AA share one pass
    // (two variants, one enabled), and the UV-warping shock wave runs only while a wave is out.
    const grade = [this.bloom, this.tone, this.grade, this.hue, this.vignette];
    this.mainAA = new EffectPass(camera, ...grade, new FXAAEffect());
    this.main = new EffectPass(camera, ...grade);
    this.shockPass = new EffectPass(camera, this.shock);
    this.chromaPass = new EffectPass(camera, this.chroma);
    this.pixelPass = new EffectPass(camera, this.pixel);
    for (const p of [this.mainAA, this.main, this.shockPass, this.chromaPass, this.pixelPass]) composer.addPass(p);
    this.composer = composer;
    this.applySettings();
  }

  get quality() { return this.settings.quality; }
  set quality(q) { this.settings.quality = q; }
  get shakeScale() { return this.settings.shake; }

  /** Push every setting into the effect stack (call after editing `this.settings`). */
  applySettings() {
    const s = this.settings;
    const realism = s.preset === 'realism', retro = s.preset === 'retro';
    this.tone.mode = realism ? ToneMappingMode.AGX : ToneMappingMode.ACES_FILMIC;
    this.bloom.intensity = (realism ? 0.55 : retro ? 0.8 : 1.15) * s.bloom;
    this.bloom.luminanceMaterial.threshold = realism ? 0.85 : 0.72;
    this.grade.brightness = s.brightness * 0.25;
    this.grade.contrast = s.contrast * 0.35 + (retro ? 0.12 : realism ? 0.1 : 0);
    this.hue.saturation = s.saturation * 0.6 + (retro ? 0.2 : realism ? 0.12 : 0);
    this.vignette.darkness = s.vignette ? 0.55 : 0;
    this.applyQuality();
    saveSettings(s);
  }

  setSize(w, h) { this.composer.setSize(w, h, false); }

  /** 0 = low, 1 = medium, 2 = high. */
  applyQuality() {
    const q = this.quality;
    // Full resolution at every level (never below the screen's CSS pixels); quality only changes effects.
    this.r.setPixelRatio(Math.min(devicePixelRatio, [1, 1, 1.5][q]));
    const s = this.settings;
    this.r.shadowMap.enabled = q > 0;
    const size = q > 1 ? 2048 : 1024;
    this.scene.traverse((o) => {
      if (!o.isDirectionalLight || !o.castShadow || o.shadow.mapSize.x === size) return;
      o.shadow.mapSize.set(size, size);
      o.shadow.map?.dispose();
      o.shadow.map = null;
    });
    // Retro keeps hard pixel edges, so no AA; AO only where the GPU can afford it.
    this.mainAA.enabled = q > 1 && s.preset !== 'retro';
    this.main.enabled = !this.mainAA.enabled;
    this.normalPass.enabled = this.aoPass.enabled = s.preset === 'realism' && q > 0;
    this.pixelPass.enabled = s.preset === 'retro';
    this.pixel.granularity = q > 1 ? 6 : 4;
    this.bloom.resolution.preferredHeight = [240, 360, 480][q];
    this.setSize(innerWidth, innerHeight);
  }

  /** Add trauma 0..1 (stacks, clamped). */
  shake(amount) { this.trauma = Math.min(1, this.trauma + amount * this.shakeScale); }
  kick(deg) { this.fovKick = Math.max(this.fovKick, this.settings.reduceMotion ? deg * 0.3 : deg); }
  land(impact) { this.dipV -= Math.min(6, impact * 0.25); }
  stop(secs) { this.hitstop = Math.max(this.hitstop, secs); }
  hurtFlash() { this.hurt = 1; }
  wave(x, y, z) {
    this.shock.position.set(x, y, z);
    this.shock.explode();
  }

  /**
   * Advance effect timers. Returns the dt to use for visual animation (0 during hit-stop).
   */
  tick(dt) {
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.3);
    this.fovKick = Math.max(0, this.fovKick - dt * 18);
    this.hurt = Math.max(0, this.hurt - dt * 3);
    // Landing dip: critically-damped spring back to 0.
    this.dipV += (-this.dip * 120 - this.dipV * 18) * dt;
    this.dip += this.dipV * dt;
    this.adapt(dt);
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      return 0;
    }
    return dt;
  }

  /** Adaptive quality: drop one level (effects, never resolution) after 3 s under 45 fps; never raises. */
  adapt(dt) {
    this.fpsAvg += (1 / Math.max(dt, 1e-3) - this.fpsAvg) * 0.05;
    this.slow = this.fpsAvg < 45 ? this.slow + dt : 0;
    if (this.slow > 3 && this.quality > 0) {
      this.quality--;
      this.slow = 0;
      this.applySettings();
    }
  }

  /** After the camera is placed and aimed: add shake rotation/offset. */
  shakeCamera() {
    const s = this.trauma * this.trauma;
    if (s <= 0) return;
    const t = this.t * 22;
    const c = this.camera;
    c.rotateY(MAX_YAW * s * noise(t, 1.3));
    c.rotateX(MAX_PITCH * s * noise(t, 4.1));
    c.rotateZ(MAX_ROLL * s * noise(t, 7.7));
    c.position.x += MAX_OFFSET * s * noise(t, 2.2);
    c.position.y += MAX_OFFSET * s * noise(t, 5.5);
  }

  render(dt) {
    const k = this.hurt;
    this.chromaPass.enabled = k > 0.01 && this.quality > 0 && this.settings.chroma;
    this.shockPass.enabled = this.shock.active;
    // The composer only presents from the last pass: route output to the last enabled one.
    const passes = [this.mainAA, this.main, this.shockPass, this.chromaPass, this.pixelPass];
    const on = passes.filter((p) => p.enabled);
    for (const p of passes) p.renderToScreen = p === on[on.length - 1];
    this.chroma.offset.set(0.006 * k, 0.004 * k);
    this.vignette.darkness = (this.settings.vignette ? 0.55 : 0.2) + k * 0.3;
    this.composer.render(dt);
  }
}
