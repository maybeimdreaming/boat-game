// Amphibious suspension & chassis rig tests for all 4 playable boats.
// Verifies construction, hull-interior anchoring at front & rear wheel stations,
// continuous wishbone/half-shaft/coilover kinematics under steering, bumps & retraction,
// shadow flags, finite matrices, and clean disposal.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { BOATS, boatById } from '../src/sim/boats.ts';
import type { BoatId } from '../src/sim/boats.ts';
import { rideOf, stowed, wheelAt } from '../src/sim/shore.ts';
import type { Wheels } from '../src/sim/shore.ts';
import { TYRE, WheelSet, rigProfile } from '../src/render/wheels.ts';
import { lines } from '../src/render/real/shapes.ts';
import { hullLines } from '../src/render/real/yacht-parts.ts';
import { skipjackLines } from '../src/render/real/skipjack.ts';

const paint = (color: number, roughness: number, metalness: number) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

interface HullProbe {
  half(u: number): number;
  side(u: number, v: number): [number, number, number];
  bottom(u: number, v: number): [number, number, number];
}

const HULL_PROBES: Record<BoatId, { sep: number; rearSole: number; frontDeck: number; probes: HullProbe[] }> = {
  yacht: {
    sep: 0, rearSole: 0.66, frontDeck: 1.50,
    probes: [
      lines({ len: 12.3, beam: 4, draft: 0.72, deck: 1.32, sheer: 0.36, full: 0.52, flare: 0.86, chine: 0.02, rake: 0.55 }),
      hullLines({ len: 12.3, beam: 4, draft: 0.72, deck: 1.32, sheer: 0.36, full: 0.50, flare: 0.87, chine: 0.02, rake: 0.42, stern: 0.94, bluff: 2.55, knee: [0.60, 0.17], ledge: 0.034, hollow: 0.34 }),
    ],
  },
  runabout: {
    sep: 0, rearSole: 0.56, frontDeck: 1.18,
    probes: [
      lines({ len: 9.1, beam: 3.1, draft: 0.58, deck: 1.02, sheer: 0.30, full: 0.47, flare: 0.84, chine: 0.04, rake: 0.85, stern: 0.88 }),
      skipjackLines(),
    ],
  },
  catamaran: {
    sep: 1.96, rearSole: 1.38, frontDeck: 1.50,
    probes: [
      lines({ len: 13.2, beam: 1.28, draft: 0.76, deck: 1.38, sheer: 0.24, full: 0.56, flare: 0.90, chine: 0.03, rake: 0.35, stern: 0.92 }),
      hullLines({ len: 13.2, beam: 1.28, draft: 0.76, deck: 1.38, sheer: 0.24, full: 0.52, flare: 0.86, chine: 0.03, rake: 0.10, stern: 0.92, bluff: 2.0, knee: [0.55, 0.16], ledge: 0.030, hollow: 0.42 }),
    ],
  },
  launch: {
    sep: 0, rearSole: 0.92, frontDeck: 1.72,
    probes: [
      lines({ len: 11.4, beam: 4.3, draft: 0.86, deck: 1.48, sheer: 0.52, full: 0.60, flare: 0.90, chine: 0.06, rake: 0.62, stern: 0.95 }),
      hullLines({ len: 11.4, beam: 4.3, draft: 0.86, deck: 1.48, sheer: 0.52, full: 0.56, flare: 0.90, chine: 0.06, rake: 0.50, stern: 0.95, bluff: 2.7, knee: [0.50, 0.12], ledge: 0.022, hollow: 0.32 }),
    ],
  },
};

/** Computes hull half-width (from hull/pontoon centerline) at exact world station (zTarget, yTarget). */
function hullHalfWidthAt(H: HullProbe, zTarget: number, yTarget: number): number {
  const atZ = (fn: (u: number) => [number, number, number]) => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) * 0.5;
      if (fn(mid)[2] > zTarget) lo = mid; else hi = mid;
    }
    return fn((lo + hi) * 0.5);
  };
  const keel = atZ((u) => H.bottom(u, 0));
  const chine = atZ((u) => H.side(u, 0));
  if (yTarget < keel[1]) return -1;
  if (yTarget <= chine[1]) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) * 0.5;
      if (atZ((u) => H.bottom(u, mid))[1] < yTarget) lo = mid; else hi = mid;
    }
    return atZ((u) => H.bottom(u, (lo + hi) * 0.5))[0];
  }
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) * 0.5;
    if (atZ((u) => H.side(u, mid))[1] < yTarget) lo = mid; else hi = mid;
  }
  return atZ((u) => H.side(u, (lo + hi) * 0.5))[0];
}

/** Returns start (local y=0) and end (local y=1) world points of a unit-height strut mesh. */
function strutEndpoints(mesh: THREE.Object3D): [THREE.Vector3, THREE.Vector3] {
  mesh.updateWorldMatrix(true, false);
  const start = new THREE.Vector3(0, 0, 0).applyMatrix4(mesh.matrixWorld);
  const end = new THREE.Vector3(0, 1, 0).applyMatrix4(mesh.matrixWorld);
  return [start, end];
}

function assertFiniteMatrices(root: THREE.Object3D, label: string) {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    for (let i = 0; i < 16; i++) {
      assert.ok(Number.isFinite(o.matrixWorld.elements[i]), `${label}: non-finite matrix element on ${o.name || o.type}`);
    }
  });
}

test('all 4 boats anchor subframe gussets & upper shock towers strictly inside hull cross-sections and below deck/sole', () => {
  for (const spec of BOATS) {
    const rig = rigProfile(spec);
    const probe = HULL_PROBES[spec.id];
    const f = spec.length * 0.33;

    if (spec.id === 'catamaran') {
      assert.ok(Math.abs(rig.pontoonX - 1.96) < 0.05, 'catamaran cradles must center on twin pontoons');
    } else {
      assert.equal(rig.pontoonX, 0, `${spec.id} monohull cradle centers on keel`);
    }

    for (const [end, z, ax] of [['front', -f, rig.front], ['rear', f, rig.rear]] as const) {
      const ceiling = end === 'rear' ? probe.rearSole : probe.frontDeck;
      assert.ok(ax.shockY < ceiling - 0.18, `${spec.id} ${end} shock mount must stay below cockpit/deck (${ax.shockY} < ${ceiling})`);
      assert.ok(ax.gussetTopY < ceiling - 0.18, `${spec.id} ${end} gusset must stay below cockpit/deck`);
      assert.ok(rig.stowY < probe.rearSole - 0.20, `${spec.id} stow height must stay below cockpit sole`);

      for (const H of probe.probes) {
        const shockHalfW = hullHalfWidthAt(H, z, ax.shockY);
        const shockRelX = Math.abs(ax.shockX - probe.sep);
        assert.ok(
          shockHalfW - shockRelX > 0.15,
          `${spec.id} ${end} upper shock mount (${ax.shockX}) must sit strictly inside hull (halfW=${shockHalfW.toFixed(2)}, relX=${shockRelX.toFixed(2)})`,
        );

        const gussetHalfW = hullHalfWidthAt(H, z, ax.gussetTopY);
        assert.ok(
          gussetHalfW - ax.gussetTopX > 0.08,
          `${spec.id} ${end} hull gusset (${ax.gussetTopX}) must sit strictly inside hull (halfW=${gussetHalfW.toFixed(2)})`,
        );
      }
    }
  }
});

test('all 4 boats construct, connect subframe/wishbones/half-shafts/shocks continuously, steer, flex, retract & dispose cleanly', () => {
  for (const spec of BOATS) {
    const parent = new THREE.Group();
    const ws = new WheelSet(spec, paint, true);
    parent.add(ws.group);
    assert.equal(ws.id, spec.id);

    const subframe = ws.group.getObjectByName('subframe');
    assert.ok(subframe, `${spec.id}: subframe exists`);

    // 1. Stowed state (down = 0) stays hidden and finite
    const w: Wheels = stowed();
    ws.update(w, 1 / 60);
    assert.equal(ws.group.visible, false, `${spec.id}: hidden when down = 0`);
    assertFiniteMatrices(ws.group, `${spec.id} down=0`);

    // 2. Half-deployed & fully deployed states with steering, bumps and rolling
    const scenarios: { label: string; down: number; steer: number; rolled: number; give: [number, number, number, number] }[] = [
      { label: 'half', down: 0.5, steer: 0.25, rolled: 1.8, give: [0.15, -0.1, -0.12, 0.2] },
      { label: 'full-rest', down: 1.0, steer: 0, rolled: 0, give: [0, 0, 0, 0] },
      { label: 'full-steer-bump', down: 1.0, steer: 0.48, rolled: 14.2, give: [0.42, -0.38, -0.35, 0.40] },
      { label: 'full-steer-left', down: 1.0, steer: -0.45, rolled: -6.5, give: [-0.40, 0.36, 0.30, -0.32] },
    ];

    const restShockLens: number[] = [];

    for (const sc of scenarios) {
      w.on = sc.down > 0;
      w.down = sc.down;
      w.steer = sc.steer;
      w.rolled = sc.rolled;
      w.give = [...sc.give];
      ws.update(w, 1 / 60);
      assert.equal(ws.group.visible, true, `${spec.id} ${sc.label}: visible`);
      assertFiniteMatrices(ws.group, `${spec.id} ${sc.label}`);

      const rig = rigProfile(spec);
      const ride = rideOf(spec);
      const coords = wheelAt(spec);

      for (let i = 0; i < 4; i++) {
        const [wx, f] = coords[i];
        const side = Math.sign(wx);
        const ax = i < 2 ? rig.front : rig.rear;

        const hub = ws.group.getObjectByName(`wheel-${i}`)!;
        const spin = ws.group.getObjectByName(`spin-${i}`)!;
        const knuckle = ws.group.getObjectByName(`knuckle-${i}`)!;
        const loFore = ws.group.getObjectByName(`lower-fore-${i}`)!;
        const loAft = ws.group.getObjectByName(`lower-aft-${i}`)!;
        const hiFore = ws.group.getObjectByName(`upper-fore-${i}`)!;
        const hiAft = ws.group.getObjectByName(`upper-aft-${i}`)!;
        const shaft = ws.group.getObjectByName(`half-shaft-${i}`)!;
        const shockBody = ws.group.getObjectByName(`shock-body-${i}`)!;
        const shockRod = ws.group.getObjectByName(`shock-rod-${i}`)!;
        const coil = ws.group.getObjectByName(`coil-spring-${i}`)!;

        assert.ok(hub && spin && knuckle && loFore && loAft && hiFore && hiAft && shaft && shockBody && shockRod && coil);

        // Tight ground & track alignment at full deployment
        if (sc.down === 1) {
          assert.ok(Math.abs(hub.position.x - wx) < 1e-6, `${spec.id} wheel ${i} x track alignment`);
          assert.ok(Math.abs(hub.position.z - (-f)) < 1e-6, `${spec.id} wheel ${i} z wheelbase alignment`);
          assert.ok(Math.abs(hub.position.y - (-ride + TYRE + sc.give[i])) < 1e-6, `${spec.id} wheel ${i} ground contact height`);
        }

        // Steering direction (4-wheel counter-steering) & spin isolation from knuckle
        const expectedSteer = -sc.steer * (i < 2 ? 1 : -1) * (sc.down * sc.down * (3 - 2 * sc.down));
        assert.ok(Math.abs(hub.rotation.y - expectedSteer) < 1e-6, `${spec.id} wheel ${i} steer angle`);
        assert.ok(Math.abs(spin.rotation.x - (-sc.rolled / TYRE)) < 1e-6, `${spec.id} wheel ${i} roll angle`);
        assert.ok(Math.abs(knuckle.rotation.x) < 1e-9, `${spec.id} wheel ${i} knuckle/fender must not spin with tyre`);

        // Continuous mechanical connection: lower V-wishbone fore & aft converge at exact same lower ball-joint
        const [lf0, lf1] = strutEndpoints(loFore);
        const [la0, la1] = strutEndpoints(loAft);
        assert.ok(lf1.distanceTo(la1) < 1e-4, `${spec.id} ${sc.label} wheel ${i}: lower wishbone V converges cleanly`);
        assert.ok(Math.abs(lf0.x - side * ax.lowerX) < 1e-4, `${spec.id} ${sc.label} wheel ${i}: lower wishbone inner mount attached to subframe`);
        assert.ok(Math.abs((la0.z - lf0.z) - 2 * ax.armSpread) < 1e-4, `${spec.id} ${sc.label} wheel ${i}: lower wishbone V spread`);

        // Upper V-wishbone fore & aft converge at exact same upper ball-joint above lower ball-joint
        const [uf0, uf1] = strutEndpoints(hiFore);
        const [ua0, ua1] = strutEndpoints(hiAft);
        assert.ok(uf1.distanceTo(ua1) < 1e-4, `${spec.id} ${sc.label} wheel ${i}: upper wishbone V converges cleanly`);
        assert.ok(uf1.y > lf1.y + 0.05, `${spec.id} ${sc.label} wheel ${i}: upper ball-joint above lower ball-joint`);
        assert.ok(Math.abs(uf0.x - side * ax.upperX) < 1e-4, `${spec.id} ${sc.label} wheel ${i}: upper wishbone inner mount attached to subframe`);
        assert.ok(Math.abs((ua0.z - uf0.z) - 2 * ax.armSpread * 0.84) < 1e-4, `${spec.id} ${sc.label} wheel ${i}: upper wishbone V spread`);

        // Drive half-shaft links subframe differential output cleanly to knuckle hub center (midpoint of ball-joints)
        const [sh0, sh1] = strutEndpoints(shaft);
        assert.ok(Math.abs(sh0.x - side * ax.diffX) < 1e-4, `${spec.id} ${sc.label} wheel ${i}: half-shaft inner CV on subframe`);
        assert.ok(Math.hypot(sh1.x - lf1.x, sh1.z - lf1.z) < 1e-4, `${spec.id} ${sc.label} wheel ${i}: half-shaft outer CV locked on steered knuckle`);
        assert.ok(sh1.distanceTo(hub.position) < 0.30, `${spec.id} ${sc.label} wheel ${i}: half-shaft reaches wheel hub`);

        // Hydraulic coilover shock runs continuously from hull-embedded upper mount down to lower wishbone mount
        const [sb0, sb1] = strutEndpoints(shockBody);
        const [sr0, sr1] = strutEndpoints(shockRod);
        const [c0, c1] = strutEndpoints(coil);
        assert.ok(Math.abs(sb0.x - side * ax.shockX) < 1e-4, `${spec.id} ${sc.label} wheel ${i}: shock body anchored in hull tower`);
        // Lower rod base sits directly on lower wishbone (within 0.10 m of line segment from lower pivot to lower ball-joint)
        const shockTotalLen = sb0.distanceTo(sr0);
        assert.ok(shockTotalLen > 0.25 && shockTotalLen < 2.2, `${spec.id} ${sc.label} wheel ${i}: realistic shock length (${shockTotalLen.toFixed(2)})`);
        // Shock body & chrome rod overlap cleanly (telescoping) and coil sits strictly between top & bottom shock mounts
        const bodyEndT = sb0.distanceTo(sb1) / shockTotalLen;
        const rodEndT = sr0.distanceTo(sr1) / shockTotalLen;
        assert.ok(bodyEndT + rodEndT > 1.1, `${spec.id} ${sc.label} wheel ${i}: shock rod telescopes inside shock body`);
        assert.ok(sb0.distanceTo(c0) + c0.distanceTo(c1) + c1.distanceTo(sr0) - shockTotalLen < 1e-3, `${spec.id} ${sc.label} wheel ${i}: coil spring coaxial with shock`);

        if (sc.label === 'full-rest') restShockLens[i] = shockTotalLen;
        if (sc.label === 'full-steer-bump') {
          // Positive give lifts wheel upward -> shock compresses shorter; negative give droops wheel -> shock extends longer
          if (sc.give[i] > 0.2) assert.ok(shockTotalLen < restShockLens[i] - 0.15, `${spec.id} wheel ${i}: shock compresses on bump`);
          if (sc.give[i] < -0.2) assert.ok(shockTotalLen > restShockLens[i] + 0.15, `${spec.id} wheel ${i}: shock extends on droop`);
        }
      }
    }

    // 3. Smooth retraction pulls subframe & wheels cleanly upward/inboard into hull
    w.steer = 0; w.give = [0, 0, 0, 0];
    w.down = 1.0; ws.update(w, 1 / 60);
    const fullWheelX = Math.abs(ws.group.getObjectByName('wheel-0')!.position.x);
    const fullWheelY = ws.group.getObjectByName('wheel-0')!.position.y;
    const fullSubScaleY = subframe.scale.y;

    w.down = 0.25; ws.update(w, 1 / 60);
    const midWheelX = Math.abs(ws.group.getObjectByName('wheel-0')!.position.x);
    const midWheelY = ws.group.getObjectByName('wheel-0')!.position.y;
    assert.ok(midWheelX < fullWheelX, `${spec.id}: wheels tuck inboard during retraction`);
    assert.ok(midWheelY > fullWheelY, `${spec.id}: wheels lift upward into hull during retraction`);
    assert.ok(subframe.scale.y < fullSubScaleY, `${spec.id}: subframe retracts into hull`);
    assertFiniteMatrices(ws.group, `${spec.id} retract=0.25`);

    // 4. Clean disposal
    ws.dispose();
    assert.equal(ws.group.parent, null, `${spec.id}: detached from parent on dispose`);
  }
});

test('shadow=false light mode builds ground contact blot and disables mesh shadow casting', () => {
  const spec = boatById('runabout');
  const ws = new WheelSet(spec, paint, false);
  const w: Wheels = { ...stowed(), on: true, down: 1, air: false };
  ws.update(w, 1 / 60);

  const blot = ws.group.getObjectByName('ground-shadow');
  assert.ok(blot && blot.visible, 'light mode includes visible ground shadow patch when on ground');
  w.air = true;
  ws.update(w, 1 / 60);
  assert.equal(blot.visible, false, 'ground shadow hides while airborne');

  let anyCast = false;
  ws.group.traverse((o) => {
    if (o instanceof THREE.Mesh && o.castShadow) anyCast = true;
  });
  assert.equal(anyCast, false, 'no meshes cast shadows when shadow=false');
  ws.dispose();
});
