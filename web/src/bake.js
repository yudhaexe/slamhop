// Draw-call baking. Models are built from many single-colour parts (a chest is 5 meshes, the hero 20),
// and each part costs one draw in the main pass and one in the shadow pass. This merges the parts under
// each owner node (the model root, or each animated joint) into one mesh per material class, moving the
// colour into vertex colours: same look, a fraction of the draws.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const inv = new THREE.Matrix4(), rel = new THREE.Matrix4();

/** Parts that bakeParts replaced but had to keep as transform nodes; skip them when collecting meshes. */
export const isBakedAway = (o) => o.layers.mask === 0;

export function bakeParts(root, owners = new Set([root])) {
  root.updateMatrixWorld(true);
  const buckets = new Map(); // owner -> Map(materialClass -> { mat, geos, from })
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || isBakedAway(o)) return;
    const m = o.material;
    if (!m.color || m.map || m.transparent || m.vertexColors) return;
    let owner = o;
    while (owner && !owners.has(owner)) owner = owner.parent;
    if (!owner) return;
    // Roughness differences between parts are too small to see on flat-shaded blocks; metal and glow are not.
    const key = [m.type, m.metalness > 0.3, m.emissive?.getHex() ?? 0, m.side, m.flatShading].join('|');
    let byKey = buckets.get(owner);
    if (!byKey) buckets.set(owner, (byKey = new Map()));
    let b = byKey.get(key);
    if (!b) byKey.set(key, (b = { mat: m, geos: [], from: [] }));
    rel.copy(inv.copy(owner.matrixWorld).invert()).multiply(o.matrixWorld);
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    g.morphAttributes = {};
    g.applyMatrix4(rel);
    const c = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < c.length; i += 3) c.set([m.color.r, m.color.g, m.color.b], i);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    b.geos.push(g);
    b.from.push(o);
  });
  for (const [owner, byKey] of buckets) {
    for (const b of byKey.values()) {
      if (b.from.length < 2) { for (const g of b.geos) g.dispose(); continue; }
      const mat = b.mat.clone();
      mat.vertexColors = true;
      mat.color.set(0xffffff);
      const mesh = new THREE.Mesh(mergeGeometries(b.geos), mat);
      for (const g of b.geos) g.dispose();
      mesh.name = 'baked';
      mesh.castShadow = b.from.some((o) => o.castShadow);
      mesh.receiveShadow = b.from.some((o) => o.receiveShadow);
      owner.add(mesh);
      // Nodes that still carry a transform for others (joints, parents) stay but stop drawing.
      for (const o of b.from) {
        if (o === owner || o.children.length) o.layers.disableAll();
        else o.removeFromParent();
      }
    }
  }
  return root;
}
