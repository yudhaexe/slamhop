// Touch controls for phones/tablets: floating joystick (left half), drag to turn the camera (right half),
// and action buttons. Shown once the device reports a coarse pointer or the first touch arrives.
const $ = (id) => document.getElementById(id);
const STICK_R = 56; // px a thumb travels for full deflection
const DEAD = 0.15;

export function createTouch({ onSprint, onUse, onMap }) {
  const t = { fwd: 0, right: 0, jump: false, slide: false, dodge: false, yaw: 0, pitch: 0 };
  let stickId = null, camId = null, ox = 0, oy = 0, cx = 0, cy = 0;
  const pad = $('touchpad'), base = $('stick'), knob = $('knob');

  const enable = () => document.body.classList.add('touch');
  if (matchMedia('(pointer: coarse)').matches) enable();
  addEventListener('touchstart', enable, { once: true, passive: true });

  pad.addEventListener('touchstart', (e) => {
    e.preventDefault();
    for (const p of e.changedTouches) {
      if (p.clientX < innerWidth / 2 && stickId === null) {
        stickId = p.identifier;
        ox = p.clientX; oy = p.clientY;
        base.style.transform = `translate(${ox}px, ${oy}px)`;
        knob.style.transform = 'translate(0px, 0px)';
        base.classList.add('on');
      } else if (camId === null) {
        camId = p.identifier;
        cx = p.clientX; cy = p.clientY;
      }
    }
  }, { passive: false });

  pad.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const p of e.changedTouches) {
      if (p.identifier === stickId) {
        let dx = (p.clientX - ox) / STICK_R, dy = (p.clientY - oy) / STICK_R;
        const l = Math.hypot(dx, dy);
        if (l > 1) { dx /= l; dy /= l; }
        knob.style.transform = `translate(${dx * STICK_R}px, ${dy * STICK_R}px)`;
        const on = l > DEAD;
        t.right = on ? dx : 0;
        t.fwd = on ? -dy : 0;
      } else if (p.identifier === camId) {
        t.yaw -= (p.clientX - cx) * 0.008;
        t.pitch += (p.clientY - cy) * 0.005;
        cx = p.clientX; cy = p.clientY;
      }
    }
  }, { passive: false });

  const end = (e) => {
    for (const p of e.changedTouches) {
      if (p.identifier === stickId) {
        stickId = null;
        t.fwd = t.right = 0;
        base.classList.remove('on');
      } else if (p.identifier === camId) camId = null;
    }
  };
  pad.addEventListener('touchend', end);
  pad.addEventListener('touchcancel', end);

  // Hold buttons set a flag while pressed; tap buttons fire once.
  const hold = (id, key) => {
    const b = $(id);
    b.addEventListener('touchstart', (e) => { e.preventDefault(); t[key] = true; b.classList.add('down'); }, { passive: false });
    const up = (e) => { e.preventDefault(); t[key] = false; b.classList.remove('down'); };
    b.addEventListener('touchend', up);
    b.addEventListener('touchcancel', up);
  };
  const tap = (id, fn) => $(id).addEventListener('touchstart', (e) => { e.preventDefault(); fn(); }, { passive: false });
  hold('t-jump', 'jump');
  hold('t-slide', 'slide');
  hold('t-dodge', 'dodge');
  tap('t-map', onMap);
  tap('t-sprint', onSprint);
  tap('t-use', onUse);

  /** Camera turn accumulated since the last call. */
  t.takeLook = () => {
    const r = [t.yaw, t.pitch];
    t.yaw = t.pitch = 0;
    return r;
  };
  t.reset = () => { stickId = camId = null; t.fwd = t.right = 0; t.jump = t.slide = t.dodge = false; base.classList.remove('on'); };
  return t;
}

/** Phones: go fullscreen + landscape when a run starts (needs the tap that started it). */
export function goFullscreen() {
  if (!document.body.classList.contains('touch') || document.fullscreenElement) return;
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
    .then(() => screen.orientation?.lock?.('landscape'))
    .catch(() => {});
}
