// Jolt Physics (WASM): character collision for the local player + rigid-body debris.
// Gameplay rules stay in Rust; Jolt only moves things through the world.
import initJolt from 'jolt-physics/wasm';
import joltWasm from 'jolt-physics/jolt-physics.wasm.wasm?url';

const L_STATIC = 0, L_MOVING = 1, L_DEBRIS = 2;
const MAX_DEBRIS = 160;

export async function createPhysics() {
  const J = await initJolt({ locateFile: () => joltWasm });

  const pairs = new J.ObjectLayerPairFilterTable(3);
  pairs.EnableCollision(L_MOVING, L_STATIC);
  pairs.EnableCollision(L_DEBRIS, L_STATIC);
  pairs.EnableCollision(L_DEBRIS, L_DEBRIS);
  const bp = new J.BroadPhaseLayerInterfaceTable(3, 2);
  bp.MapObjectToBroadPhaseLayer(L_STATIC, new J.BroadPhaseLayer(0));
  bp.MapObjectToBroadPhaseLayer(L_MOVING, new J.BroadPhaseLayer(1));
  bp.MapObjectToBroadPhaseLayer(L_DEBRIS, new J.BroadPhaseLayer(1));
  const settings = new J.JoltSettings();
  settings.mObjectLayerPairFilter = pairs;
  settings.mBroadPhaseLayerInterface = bp;
  settings.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 2, pairs, 3);
  const jolt = new J.JoltInterface(settings);
  J.destroy(settings);
  const system = jolt.GetPhysicsSystem();
  system.SetGravity(new J.Vec3(0, -24, 0));
  const bodies = system.GetBodyInterface();

  const statics = [];
  const addStatic = (shape, x, y, z, rot = J.Quat.prototype.sIdentity()) => {
    const cs = new J.BodyCreationSettings(shape, new J.RVec3(x, y, z), rot, J.EMotionType_Static, L_STATIC);
    cs.mFriction = 0.6;
    // Returned BodyIDs are temporaries in Jolt.js: keep our own copy.
    statics.push(new J.BodyID(bodies.CreateAndAddBody(cs, J.EActivation_DontActivate).GetIndexAndSequenceNumber()));
    J.destroy(cs);
  };

  /** Rebuild all static colliders from the wasm Game's current map. */
  function buildMap(game) {
    for (const id of statics) {
      bodies.RemoveBody(id);
      bodies.DestroyBody(id);
      J.destroy(id);
    }
    statics.length = 0;
    const [radius, water, , gridF, cell, half] = game.map_info();
    const grid = gridF | 0;
    // Terrain: the exact height samples the Rust simulation uses.
    const hs = new J.HeightFieldShapeSettings();
    hs.mOffset = new J.Vec3(-half, 0, -half);
    hs.mScale = new J.Vec3(cell, 1, cell);
    hs.mSampleCount = grid;
    hs.mBlockSize = 4;
    hs.mHeightSamples.resize(grid * grid);
    new Float32Array(J.HEAPF32.buffer, J.getPointer(hs.mHeightSamples.data()), grid * grid).set(game.map_heights());
    addStatic(hs.Create().Get(), 0, 0, 0);
    J.destroy(hs);
    // Tree trunks and rocks (arena pillars are rocks too).
    const trees = game.map_trees();
    for (let i = 0; i < trees.length; i += 4) {
      const s = trees[i + 3];
      addStatic(new J.CylinderShape(2.5 * s, 0.35 * s, 0.05), trees[i], trees[i + 1] + 2.5 * s, trees[i + 2]);
    }
    const rocks = game.map_rocks();
    for (let i = 0; i < rocks.length; i += 5) {
      const r = rocks[i + 3], h = rocks[i + 4];
      addStatic(new J.CylinderShape(h / 2, r, 0.05), rocks[i], rocks[i + 1] + h / 2, rocks[i + 2]);
    }
    // Ring wall of boxes at the map edge so the player and debris stay inside.
    const SEG = 96;
    for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const halfW = Math.PI * (radius + 1) / SEG + 0.3;
      addStatic(new J.BoxShape(new J.Vec3(halfW, 80, 0.5)), Math.cos(a) * (radius + 1), water + 30, Math.sin(a) * (radius + 1),
        J.Quat.prototype.sRotation(new J.Vec3(0, 1, 0), -a + Math.PI / 2));
    }
    system.OptimizeBroadPhase();
    while (debris.length) removeDebris(0);
  }

  // Local player: capsule 1.8 m with feet at the body origin.
  const radius = 0.45, halfH = 0.45;
  const cs = new J.CharacterVirtualSettings();
  cs.mMass = 80;
  cs.mMaxSlopeAngle = (55 * Math.PI) / 180;
  cs.mShape = new J.RotatedTranslatedShapeSettings(new J.Vec3(0, halfH + radius, 0), J.Quat.prototype.sIdentity(), new J.CapsuleShapeSettings(halfH, radius)).Create().Get();
  cs.mSupportingVolume = new J.Plane(new J.Vec3(0, 1, 0), -radius);
  const character = new J.CharacterVirtual(cs, new J.RVec3(0, 2, 0), J.Quat.prototype.sIdentity(), system);
  J.destroy(cs);

  const upd = new J.ExtendedUpdateSettings();
  const stickDown = new J.Vec3(0, -0.6, 0), noStick = new J.Vec3(0, 0, 0);
  upd.mWalkStairsStepUp = new J.Vec3(0, 0.3, 0);
  const bpFilter = new J.DefaultBroadPhaseLayerFilter(jolt.GetObjectVsBroadPhaseLayerFilter(), L_MOVING);
  const objFilter = new J.DefaultObjectLayerFilter(jolt.GetObjectLayerPairFilter(), L_MOVING);
  const bodyFilter = new J.BodyFilter();
  const shapeFilter = new J.ShapeFilter();
  const gravity = new J.Vec3(0, -24, 0);
  const tmpV = new J.Vec3(0, 0, 0);
  const tmpR = new J.RVec3(0, 0, 0);

  const debris = [];
  const removeDebris = (i) => {
    const d = debris[i];
    bodies.RemoveBody(d.body.GetID());
    bodies.DestroyBody(d.body.GetID());
    debris.splice(i, 1);
  };
  // Shared by many bodies: hold a reference so Jolt doesn't free them when the first chunk is destroyed.
  const debrisShapes = [0.12, 0.18, 0.25].map((s) => { const sh = new J.BoxShape(new J.Vec3(s, s, s), 0.02); sh.AddRef(); return sh; });
  const tmpQ = new J.Quat(0, 0, 0, 1);

  return {
    /** Put the player capsule at a spot (spawn, revive, server correction). */
    teleport(x, y, z) {
      tmpR.Set(x, y, z);
      character.SetPosition(tmpR);
      tmpV.Set(0, 0, 0);
      character.SetLinearVelocity(tmpV);
    },

    /** Move the player with velocity [vx, vy, vz, stick]. Returns [x, y, z, vx, vy, vz, grounded, nx, ny, nz]. */
    moveCharacter(v, dt) {
      tmpV.Set(v[0], v[1], v[2]);
      character.SetLinearVelocity(tmpV);
      upd.mStickToFloorStepDown = v[3] ? stickDown : noStick;
      character.ExtendedUpdate(dt, gravity, upd, bpFilter, objFilter, bodyFilter, shapeFilter, jolt.GetTempAllocator());
      const p = character.GetPosition(), lv = character.GetLinearVelocity(), n = character.GetGroundNormal();
      const grounded = character.GetGroundState() === J.EGroundState_OnGround;
      return [p.GetX(), p.GetY(), p.GetZ(), lv.GetX(), lv.GetY(), lv.GetZ(), grounded, n.GetX(), n.GetY(), n.GetZ()];
    },

    /** Physical chunks that bounce off terrain, pillars and each other. */
    spawnDebris(x, y, z, color, n, power = 6) {
      for (let i = 0; i < n; i++) {
        if (debris.length >= MAX_DEBRIS) removeDebris(0);
        const size = Math.floor(Math.random() * 3);
        tmpR.Set(x + (Math.random() - 0.5) * 0.6, y + 0.5 + Math.random() * 0.6, z + (Math.random() - 0.5) * 0.6);
        const h = Math.random() * 3;
        tmpQ.Set(Math.sin(h) * 0.6, Math.cos(h) * 0.6, 0.3, 0.5);
        const bcs = new J.BodyCreationSettings(debrisShapes[size], tmpR, tmpQ.Normalized(), J.EMotionType_Dynamic, L_DEBRIS);
        bcs.mRestitution = 0.35;
        bcs.mFriction = 0.7;
        const body = bodies.CreateBody(bcs);
        J.destroy(bcs);
        bodies.AddBody(body.GetID(), J.EActivation_Activate);
        const a = Math.random() * Math.PI * 2;
        tmpV.Set(Math.cos(a) * power * Math.random(), power * (0.6 + Math.random()), Math.sin(a) * power * Math.random());
        body.SetLinearVelocity(tmpV);
        tmpV.Set((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20);
        body.SetAngularVelocity(tmpV);
        debris.push({ body, life: 2.2 + Math.random(), color, size: [0.24, 0.36, 0.5][size] });
      }
    },

    buildMap,
    removeDebris,

    step(dt) {
      for (let i = debris.length - 1; i >= 0; i--) {
        debris[i].life -= dt;
        if (debris[i].life <= 0) removeDebris(i);
      }
      if (debris.length) jolt.Step(Math.min(dt, 1 / 30), 1);
    },

    /** Calls fn(x, y, z, qx, qy, qz, qw, size, color, life) for every chunk. */
    eachDebris(fn) {
      for (const d of debris) {
        const p = d.body.GetPosition(), q = d.body.GetRotation();
        fn(p.GetX(), p.GetY(), p.GetZ(), q.GetX(), q.GetY(), q.GetZ(), q.GetW(), d.size, d.color, d.life);
      }
    },
  };
}
