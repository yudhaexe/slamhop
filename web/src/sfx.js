// WebAudio synth, no audio files. Each sound is a few layers:
//   tone  oscillator with a pitch sweep (the "what")
//   noise filtered white noise (the texture: impacts, whooshes, splashes)
//   sub   low sine thump under impacts (felt more than heard)
// Master chain: per-sound gain → compressor (keeps stacks of hits from clipping) → out, with a small
// generated-room reverb send for depth. Frequent sounds get ±pitch jitter so repeats don't sound robotic.
let ctx = null, master = null, verb = null, noiseBuf = null;
let volume = 0.8;
const lastAt = {};

// t = seconds, v = peak gain, at = start offset, gap = min ms between plays, jit = pitch jitter, wet = reverb send.
const SOUNDS = {
  hit: { gap: 45, jit: 0.12, layers: [{ noise: 3200, q: 1.2, t: 0.04, v: 0.09 }, { type: 'square', f: 240, to: 130, t: 0.04, v: 0.025 }] },
  kill: { gap: 35, jit: 0.1, wet: 0.15, layers: [{ noise: 1400, q: 0.8, t: 0.09, v: 0.12 }, { type: 'triangle', f: 520, to: 220, t: 0.09, v: 0.05 }, { sub: 90, t: 0.08, v: 0.12 }] },
  boss: { wet: 0.5, layers: [{ type: 'sawtooth', f: 90, to: 40, t: 1.1, v: 0.14 }, { sub: 55, t: 1.1, v: 0.3 }, { noise: 400, q: 0.7, t: 1.0, v: 0.12 }] },
  level: { wet: 0.45, layers: [{ type: 'triangle', f: 440, to: 880, t: 0.3, v: 0.1 }, { type: 'triangle', f: 660, to: 1320, t: 0.35, v: 0.07, at: 0.06 }, { type: 'sine', f: 880, to: 1760, t: 0.4, v: 0.05, at: 0.12 }] },
  warn: { wet: 0.4, layers: [{ type: 'sawtooth', f: 160, to: 140, t: 1.2, v: 0.1 }, { type: 'sawtooth', f: 163, to: 143, t: 1.2, v: 0.08 }, { sub: 60, t: 1.2, v: 0.2 }] },
  hurt: { gap: 120, layers: [{ type: 'sawtooth', f: 180, to: 70, t: 0.15, v: 0.09 }, { noise: 900, q: 1, t: 0.12, v: 0.12 }] },
  boom: { gap: 70, jit: 0.08, wet: 0.35, layers: [{ sub: 70, t: 0.45, v: 0.4 }, { noise: 700, q: 0.6, t: 0.55, v: 0.28 }, { noise: 3000, q: 0.8, t: 0.12, v: 0.12 }] },
  meteor: { gap: 90, jit: 0.06, wet: 0.45, layers: [{ sub: 50, t: 0.7, v: 0.5 }, { noise: 500, q: 0.6, t: 0.9, v: 0.32 }, { noise: 2600, q: 0.7, t: 0.18, v: 0.14 }] },
  zap: { gap: 60, jit: 0.1, wet: 0.2, layers: [{ type: 'sawtooth', f: 1400, to: 300, t: 0.08, v: 0.035 }, { noise: 5000, q: 2, t: 0.07, v: 0.08 }] },
  chest: { wet: 0.4, layers: [{ noise: 1800, q: 0.9, t: 0.12, v: 0.1 }, { type: 'triangle', f: 660, to: 1320, t: 0.3, v: 0.1, at: 0.05 }, { type: 'sine', f: 990, to: 1980, t: 0.35, v: 0.05, at: 0.1 }] },
  coin: { gap: 40, jit: 0.06, layers: [{ type: 'square', f: 1250, to: 1250, t: 0.05, v: 0.03 }, { type: 'square', f: 1660, to: 1660, t: 0.09, v: 0.03, at: 0.045 }] },
  pick: { layers: [{ type: 'triangle', f: 500, to: 800, t: 0.12, v: 0.09 }] },
  slide: { layers: [{ noise: 1200, q: 0.7, t: 0.3, v: 0.07, sweep: 500 }] },
  pad: { gap: 200, wet: 0.3, layers: [{ type: 'triangle', f: 200, to: 1200, t: 0.35, v: 0.1 }, { noise: 2500, q: 0.8, t: 0.3, v: 0.06, sweep: 5000 }] },
  jump: { gap: 90, jit: 0.05, layers: [{ type: 'triangle', f: 330, to: 520, t: 0.07, v: 0.025 }, { noise: 2000, q: 0.7, t: 0.06, v: 0.03 }] },
  land: { gap: 120, layers: [{ sub: 110, t: 0.12, v: 0.2 }, { noise: 900, q: 0.7, t: 0.12, v: 0.08 }] },
  splash: { gap: 300, wet: 0.3, layers: [{ noise: 1800, q: 0.5, t: 0.35, v: 0.14, sweep: 600 }, { noise: 4500, q: 1, t: 0.2, v: 0.06 }] },
  altar: { wet: 0.6, layers: [{ type: 'triangle', f: 220, to: 660, t: 0.8, v: 0.1 }, { type: 'sine', f: 330, to: 990, t: 0.8, v: 0.06 }] },
  teleport: { wet: 0.6, layers: [{ type: 'sawtooth', f: 1600, to: 80, t: 0.7, v: 0.08 }, { noise: 3000, q: 0.8, t: 0.7, v: 0.1, sweep: 300 }] },
  heal: { gap: 80, wet: 0.3, layers: [{ type: 'triangle', f: 700, to: 1100, t: 0.15, v: 0.07 }, { type: 'sine', f: 1050, to: 1650, t: 0.18, v: 0.04, at: 0.05 }] },
  dodge: { gap: 120, layers: [{ noise: 900, q: 0.8, t: 0.2, v: 0.12, sweep: 2600 }] },
  tick: { layers: [{ type: 'square', f: 1800, to: 1500, t: 0.025, v: 0.03 }] },
  reveal0: { wet: 0.2, layers: [{ type: 'triangle', f: 520, to: 700, t: 0.12, v: 0.07 }] },
  reveal1: { wet: 0.3, layers: [{ type: 'triangle', f: 520, to: 1040, t: 0.2, v: 0.08 }, { type: 'sine', f: 780, to: 1560, t: 0.25, v: 0.04, at: 0.06 }] },
  reveal2: { wet: 0.4, layers: [{ type: 'triangle', f: 440, to: 1320, t: 0.35, v: 0.1 }, { type: 'sine', f: 660, to: 1980, t: 0.4, v: 0.05, at: 0.08 }, { noise: 4000, q: 1, t: 0.3, v: 0.04, at: 0.1 }] },
  reveal3: { wet: 0.55, layers: [{ sub: 80, t: 0.5, v: 0.25 }, { type: 'triangle', f: 330, to: 1760, t: 0.6, v: 0.12 }, { type: 'sine', f: 495, to: 2640, t: 0.7, v: 0.06, at: 0.1 }, { noise: 5000, q: 1, t: 0.6, v: 0.05, at: 0.12 }] },
  reel: { layers: [{ type: 'square', f: 300, to: 220, t: 0.06, v: 0.05 }, { noise: 2500, q: 1, t: 0.05, v: 0.05 }] },
  spin: { layers: [{ type: 'square', f: 600, to: 1200, t: 0.5, v: 0.025 }, { noise: 3500, q: 1.5, t: 0.5, v: 0.03, sweep: 7000 }] },
  jackpot: { wet: 0.6, layers: [{ sub: 70, t: 0.8, v: 0.3 }, { type: 'square', f: 523, to: 1046, t: 0.9, v: 0.06 }, { type: 'square', f: 659, to: 1318, t: 0.9, v: 0.05, at: 0.12 }, { type: 'square', f: 784, to: 1568, t: 1.0, v: 0.05, at: 0.24 }, { noise: 6000, q: 1, t: 1.0, v: 0.05, at: 0.2 }] },
  combo: { gap: 30, layers: [{ type: 'triangle', f: 660, to: 700, t: 0.05, v: 0.04 }] },
  curse: { wet: 0.5, layers: [{ type: 'sawtooth', f: 220, to: 55, t: 0.9, v: 0.1 }, { sub: 50, t: 0.9, v: 0.25 }] },
  laser: { wet: 0.5, layers: [{ type: 'sawtooth', f: 2400, to: 300, t: 0.35, v: 0.07 }, { noise: 6000, q: 0.8, t: 0.3, v: 0.12 }, { sub: 60, t: 0.4, v: 0.25 }] },
  choose: { layers: [{ type: 'square', f: 880, to: 1320, t: 0.09, v: 0.04 }, { noise: 3000, q: 1, t: 0.05, v: 0.04 }] },
};

function init() {
  ctx = new AudioContext();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.15;
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(comp).connect(ctx.destination);
  // 1 s of white noise, reused by every noise layer.
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // Small room: 1.2 s of decaying stereo noise as the impulse response.
  const len = Math.floor(ctx.sampleRate * 1.2);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const ch = ir.getChannelData(c);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  verb = ctx.createConvolver();
  verb.buffer = ir;
  verb.connect(master);
}

export function setVolume(v) {
  volume = v;
  if (master) master.gain.value = v;
}

/** gain: 0..1 extra attenuation (distance). */
/** rate scales every frequency (combo ticks climb in pitch). */
export function sfx(name, gain = 1, rate = 1) {
  const s = SOUNDS[name];
  const now = performance.now();
  if (!s || gain <= 0.02 || volume <= 0 || now - (lastAt[name] ?? 0) < (s.gap ?? 0)) return;
  lastAt[name] = now;
  try {
    if (!ctx) init();
    if (ctx.state === 'suspended') ctx.resume();
    const t0 = ctx.currentTime;
    const pitch = rate * (1 + (Math.random() * 2 - 1) * (s.jit ?? 0));
    const out = ctx.createGain();
    out.gain.value = gain;
    out.connect(master);
    if (s.wet) {
      const send = ctx.createGain();
      send.gain.value = s.wet;
      out.connect(send).connect(verb);
    }
    for (const L of s.layers) {
      const t = t0 + (L.at ?? 0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(L.v, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + L.t);
      g.connect(out);
      let src;
      if (L.noise) {
        src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.Q.value = L.q ?? 1;
        f.frequency.setValueAtTime(L.noise * pitch, t);
        if (L.sweep) f.frequency.exponentialRampToValueAtTime(L.sweep * pitch, t + L.t);
        src.connect(f).connect(g);
        src.start(t, Math.random() * 0.5);
      } else {
        src = ctx.createOscillator();
        src.type = L.sub ? 'sine' : L.type;
        const f0 = (L.sub ?? L.f) * pitch;
        src.frequency.setValueAtTime(f0, t);
        src.frequency.exponentialRampToValueAtTime(L.sub ? f0 * 0.5 : L.to * pitch, t + L.t);
        src.connect(g);
        src.start(t);
      }
      src.stop(t + L.t + 0.03);
    }
  } catch {
    // Audio is optional.
  }
}
