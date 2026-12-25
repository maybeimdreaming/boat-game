// Unit tests for GAMEOVER-01 (cinematic Game Over dossiers, career-scaled stakes, backup boats, rare funny quirks)
// and PATROL-01 (Patrol Radar & Stealth Suite Mk I / Mk II: sight reduction, FSD auto-duck, patrol-avoiding routing).
import assert from 'node:assert/strict';
import test from 'node:test';
import { boatById } from '../src/sim/boats.ts';
import { buildIncidentDossier, computeClaimFee, emptyIncidents, pickBackupBoat, RARE_INCIDENTS } from '../src/sim/incidents.ts';
import { Police } from '../src/sim/police.ts';
import { Garage } from '../src/sim/upgrades.ts';
import { fsdSlowReason } from '../src/ui/hud.ts';
import { loadWorld, makeSim } from './load.ts';

test('insurance claims and bail scale with vessel tier and repeat-offender history', () => {
  const rec0 = emptyIncidents();
  const rec3 = { claims: 3, tows: 1, impounds: 2, sinks: 1 };

  const skipjackClaim = computeClaimFee('sunk', boatById('runabout'), 50, 40, rec0, 1);
  const twinfinClaim = computeClaimFee('sunk', boatById('catamaran'), 50, 40, rec0, 1);
  assert.ok(twinfinClaim.fee > skipjackClaim.fee * 2.5, `Twinfin claim (${twinfinClaim.fee}) should be much higher than Skipjack (${skipjackClaim.fee})`);

  const repeatClaim = computeClaimFee('sunk', boatById('yacht'), 60, 40, rec3, 1);
  const firstClaim = computeClaimFee('sunk', boatById('yacht'), 60, 40, rec0, 1);
  assert.ok(repeatClaim.surchargeMult > 1.5, '3 prior claims should add a +60% surcharge');
  assert.ok(repeatClaim.fee > firstClaim.fee * 1.5);
  assert.match(repeatClaim.feeNote, /surcharge/i);

  const bailFirst = computeClaimFee('police', boatById('yacht'), 50, 45, rec0, 1);
  const bailRepeat = computeClaimFee('police', boatById('yacht'), 50, 45, rec3, 1);
  assert.ok(bailRepeat.fee > bailFirst.fee, 'repeat impounds should increase bail');

  const broke = computeClaimFee('broke', boatById('runabout'), 50, 40, rec3, 1);
  assert.equal(broke.fee, 0);
});

test('buildIncidentDossier fires distress flares when stranded, offers backup boats, and triggers rare funny quirks', () => {
  assert.ok(RARE_INCIDENTS.length >= 8);
  assert.equal(pickBackupBoat('runabout', ['runabout']), null);
  assert.equal(pickBackupBoat('catamaran', ['runabout', 'yacht', 'catamaran'])?.id, 'runabout');

  // Running out of charge right beside a dock triggers a flare + rare funny quirk
  const stranded = buildIncidentDossier({
    failure: { kind: 'charge', title: 'Out of charge', detail: 'Battery flat', t: 120 },
    spec: boatById('catamaran'),
    nearestDockDist: 110,
    nearestDockName: 'Pepperwood',
    nearestIsMarina: true,
    hadPassenger: false,
    daylight: 0.9,
    placeId: 'foghorn',
    record: emptyIncidents(),
    ownedBoats: ['runabout', 'catamaran'],
    baseExcess: 50,
    policeFine: 0,
    hard: 1,
    rollSeed: 42.3,
  });
  assert.equal(stranded.fireFlare, true);
  assert.equal(stranded.tone, 'amber');
  assert.equal(stranded.backupBoat?.id, 'runabout');
  assert.ok(stranded.quirk !== null, 'hyper-specific charge failure beside a dock should surface a funny quirk');

  // Police impound does NOT fire a distress flare and suppresses backup boat on broke
  const broke = buildIncidentDossier({
    failure: { kind: 'broke', title: 'Broke', detail: 'Repo', t: 300 },
    spec: boatById('yacht'),
    nearestDockDist: 500,
    nearestDockName: 'Quill Marina',
    nearestIsMarina: true,
    hadPassenger: false,
    daylight: 0.5,
    placeId: 'foghorn',
    record: { claims: 2, tows: 2, impounds: 1, sinks: 1 },
    ownedBoats: ['runabout', 'yacht'],
    baseExcess: 50,
    policeFine: 0,
    hard: 1.2,
    rollSeed: 7,
  });
  assert.equal(broke.fireFlare, false);
  assert.equal(broke.backupBoat, null);
  assert.equal(broke.stamp, 'REPOSSESSION NOTICE');
});

test('Patrol Radar & Stealth Suite Mk I/II shrink detection, persist incident ledger, and auto-duck FSD speed past patrols', () => {
  const g = new Garage();
  assert.equal(g.stealthLevel(), 0);
  assert.equal(g.hasPatrolRadar(), false);
  assert.equal(g.patrolRouteAvoid(), false);
  assert.equal(g.patrolSightScale(), 1.0);
  assert.equal(g.escapeSpeedMult(), 1.0);

  assert.equal(g.install('stealth'), true);
  assert.equal(g.hasPatrolRadar(), true);
  assert.equal(g.patrolRouteAvoid(), false);
  assert.equal(g.patrolSightScale(), 0.65);

  assert.equal(g.install('stealth'), true);
  assert.equal(g.patrolRouteAvoid(), true);
  assert.equal(g.patrolSightScale(), 0.40);
  assert.equal(g.escapeSpeedMult(), 1.7);

  g.incidents.claims = 2;
  g.incidents.tows = 3;
  g.incidents.impounds = 1;
  g.incidents.sinks = 1;
  const g2 = new Garage(g.save());
  assert.equal(g2.stealthLevel(), 2);
  assert.deepEqual(g2.incidents, { claims: 2, tows: 3, impounds: 1, sinks: 1 });

  // FSD auto-duck when Patrol Radar detects a patrol boat nearby in Hurry profile inside a harbor speed zone
  const world = loadWorld('foghorn');
  const sim = makeSim(world, { seed: 3, density: 0, boat: 'yacht' });
  const law = new Police();
  sim.police = law;
  sim.setGarage(g);
  sim.moored = null;
  sim.ap.profile = 'Hurry';
  sim.ap.engaged = true;
  // Step once so Police.post() initializes patrol units, then place boat in a harbor speed zone and a patrol 300 m away
  sim.step();
  const dock = world.meta.places.find((p) => p.mode === 'dock')!;
  sim.boat.x = dock.x;
  sim.boat.y = dock.y;
  law.units[0].x = sim.boat.x + 300;
  law.units[0].y = sim.boat.y;
  // Step enough for mindTheBoat (1 s watch cadence) to trigger patrolDuck
  for (let i = 0; i < 35; i++) sim.step();
  assert.equal(sim.patrolDuck, true, 'Patrol Radar should engage patrolDuck when a patrol boat is nearby in Hurry mode');
  assert.ok(sim.ap.limpKn <= 14, `expected patrolDuck to cap limpKn to local zone limit (<=14 kn), got ${sim.ap.limpKn}`);

  const reason = fsdSlowReason({
    engaged: true,
    normalCapKn: 27,
    limpKn: sim.ap.limpKn,
    skyLimitKn: 99,
    damageLimitKn: 99,
    harm: 1,
    moored: false,
    charge: 0.9,
    fouled: 0,
    patrolDuck: sim.patrolDuck,
    sight: 2000,
    weather: null,
    body: sim.body,
  });
  assert.equal(reason?.title, 'Patrol Radar Active');
  assert.equal(reason?.tone, 'blue');
});
