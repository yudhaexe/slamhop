import { Sphere, Vector3 } from 'three';

// Per-frame upload for an InstancedMesh pool. three.js still issues a draw (and a shadow draw) for an
// instanced mesh with count 0, and needsUpdate alone re-uploads the whole buffer: hide empty pools and
// upload only the n instances in use.
export function flushInstances(mesh, n, ...extra) {
  mesh.count = n;
  mesh.visible = n > 0;
  if (!n) return;
  for (const a of [mesh.instanceMatrix, mesh.instanceColor, ...extra]) {
    if (!a) continue;
    a.clearUpdateRanges();
    a.addUpdateRange(0, n * a.itemSize);
    a.needsUpdate = true;
  }
}

const tmpSphere = new Sphere(new Vector3(), 0);

/**
 * View-based culling for static instanced scenery (trees, rocks). three.js culls an InstancedMesh as one
 * sphere, and a map-wide set is never off screen, so every instance was drawn (and drawn again for
 * shadows) each frame. Each frame this keeps only instances inside the camera frustum, grown by `margin`
 * so off-screen casters still throw shadows into view, and nearer than `far` (fully fogged beyond).
 * All `meshes` share one placement list (the pieces of one model).
 */
export class CulledInstances {
  constructor(meshes, matrices, bounds) {
    this.meshes = meshes;
    this.matrices = matrices; // Float32Array, 16 per instance
    this.bounds = bounds; // Float32Array, [x, y, z, r] per instance
    this.n = bounds.length / 4;
    this.shown = -1;
    for (const m of meshes) m.frustumCulled = false;
  }

  update(frustum, cx, cz, far, margin) {
    const b = this.bounds, src = this.matrices;
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      const x = b[i * 4], z = b[i * 4 + 2], r = b[i * 4 + 3] + margin;
      const dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz > (far + r) * (far + r)) continue;
      tmpSphere.center.set(x, b[i * 4 + 1], z);
      tmpSphere.radius = r;
      if (!frustum.intersectsSphere(tmpSphere)) continue;
      for (const m of this.meshes) m.instanceMatrix.array.set(src.subarray(i * 16, i * 16 + 16), k * 16);
      k++;
    }
    for (const m of this.meshes) flushInstances(m, k);
    this.shown = k;
  }
}
