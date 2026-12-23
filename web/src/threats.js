// Incoming-attack markers around the screen centre (God of War style): one arrow per threat,
// pointing where it comes from relative to the camera. Red = heavy (mortar, laser), yellow = light (spit).
import * as THREE from 'three';
import { LASER_WIDTH, markLines } from './content.js';

const MAX = 8;
const fwd = new THREE.Vector3();

export class Threats {
  constructor(root) {
    this.els = Array.from({ length: MAX }, () => {
      const el = document.createElement('i');
      el.className = 'threat';
      root.appendChild(el);
      return el;
    });
  }

  /** hz: stride-5 hazards [kind, x, y, z, r]; me: [x, y, z]. */
  update(hz, me, camera, on) {
    let n = 0;
    if (on) {
      camera.getWorldDirection(fwd);
      const fl = Math.hypot(fwd.x, fwd.z) || 1;
      const fx = fwd.x / fl, fz = fwd.z / fl;
      for (let i = 0; i < hz.length && n < MAX; i += 5) {
        const kind = hz[i], x = hz[i + 1], z = hz[i + 3], r = hz[i + 4];
        let dx = x - me[0], dz = z - me[2], heavy = true;
        if (kind === 0) {
          if (Math.hypot(dx, dz) > 20) continue;
          heavy = false;
        } else if (kind === 6) {
          if (Math.hypot(dx, dz) > r + 4) continue;
        } else if (kind === 7) {
          // Laser cross: warn only when standing near one of its two lines; point at the origin.
          const a = hz[i + 2], s = Math.sin(a), c = Math.cos(a);
          const off = Math.min(Math.abs(-dx * s + dz * c), Math.abs(-dx * c - dz * s));
          if (off > LASER_WIDTH + 3) continue;
        } else if (kind === 10) {
          // Vine about to erupt under you (r < 0 while marked).
          if (r >= 0 || Math.hypot(dx, dz) > -r + 1.5) continue;
        } else if (kind === 12) {
          if (Math.hypot(dx, dz) > 14) continue;
        } else if (kind === 8) {
          // Boss telegraph: warn when inside its reach (ring or lanes), point at the boss.
          if (Math.hypot(dx, dz) > r + 2) continue;
          if (markLines(hz[i + 2]) === 0 && Math.hypot(dx, dz) < 1) continue;
        } else continue;
        const side = dx * -fz + dz * fx, ahead = dx * fx + dz * fz;
        const ang = Math.atan2(side, ahead);
        const el = this.els[n++];
        el.style.transform = `translate(-50%, -50%) rotate(${ang}rad) translateY(-150px)`;
        el.classList.toggle('heavy', heavy);
        el.style.display = 'block';
      }
    }
    for (let k = n; k < MAX; k++) this.els[k].style.display = 'none';
  }
}
