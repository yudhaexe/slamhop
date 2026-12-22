// Tiny WebAudio synth: no audio files to ship.
let ctx = null;
const lastAt = {};
const SOUNDS = {
  hit: { f: 220, to: 120, t: 0.05, type: 'square', v: 0.04, gap: 60 },
  kill: { f: 520, to: 260, t: 0.08, type: 'triangle', v: 0.06, gap: 40 },
  boss: { f: 90, to: 40, t: 0.9, type: 'sawtooth', v: 0.2 },
  level: { f: 440, to: 990, t: 0.35, type: 'triangle', v: 0.15 },
  warn: { f: 160, to: 140, t: 1.2, type: 'sawtooth', v: 0.15 },
  hurt: { f: 180, to: 70, t: 0.15, type: 'sawtooth', v: 0.12, gap: 120 },
  boom: { f: 120, to: 30, t: 0.3, type: 'square', v: 0.14, gap: 80 },
  zap: { f: 1400, to: 300, t: 0.08, type: 'sawtooth', v: 0.04, gap: 70 },
  chest: { f: 660, to: 1320, t: 0.3, type: 'triangle', v: 0.14 },
  coin: { f: 1200, to: 1600, t: 0.07, type: 'square', v: 0.04, gap: 50 },
  pick: { f: 500, to: 800, t: 0.12, type: 'triangle', v: 0.1 },
  slide: { f: 300, to: 120, t: 0.25, type: 'sawtooth', v: 0.035 },
  pad: { f: 200, to: 1200, t: 0.35, type: 'triangle', v: 0.12, gap: 200 },
  jump: { f: 330, to: 520, t: 0.07, type: 'triangle', v: 0.03, gap: 90 },
  land: { f: 140, to: 60, t: 0.1, type: 'square', v: 0.05, gap: 120 },
  splash: { f: 900, to: 200, t: 0.25, type: 'sawtooth', v: 0.04, gap: 300 },
  altar: { f: 220, to: 660, t: 0.8, type: 'triangle', v: 0.14 },
  teleport: { f: 1600, to: 80, t: 0.7, type: 'sawtooth', v: 0.12 },
  heal: { f: 700, to: 1100, t: 0.15, type: 'triangle', v: 0.08, gap: 80 },
  dodge: { f: 500, to: 180, t: 0.16, type: 'sawtooth', v: 0.05, gap: 120 },
  tick: { f: 1800, to: 1500, t: 0.025, type: 'square', v: 0.035 },
  reveal0: { f: 520, to: 700, t: 0.12, type: 'triangle', v: 0.08 },
  reveal1: { f: 520, to: 1040, t: 0.2, type: 'triangle', v: 0.1 },
  reveal2: { f: 440, to: 1320, t: 0.35, type: 'triangle', v: 0.12 },
  reveal3: { f: 330, to: 1760, t: 0.6, type: 'triangle', v: 0.15 },
  choose: { f: 880, to: 1320, t: 0.09, type: 'square', v: 0.05 },
};

export function sfx(name) {
  const s = SOUNDS[name];
  const now = performance.now();
  if (!s || now - (lastAt[name] ?? 0) < (s.gap ?? 0)) return;
  lastAt[name] = now;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = s.type;
    o.frequency.setValueAtTime(s.f, t);
    o.frequency.exponentialRampToValueAtTime(s.to, t + s.t);
    g.gain.setValueAtTime(s.v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + s.t);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + s.t + 0.02);
  } catch {
    // Audio is optional.
  }
}
