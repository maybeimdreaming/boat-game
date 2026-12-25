// Location-exclusive easter eggs, regional/boat-aware chatter, and ambient horn call-and-response.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { EGGS, LISTEN_SEC, LocationEggs, hornReply } from '../src/sim/eggs.ts';
import { readLook } from '../src/sim/look.ts';
import { CHAT_BAY, CHAT_CATAMARAN, CHAT_EMPIRE, CHAT_LAUNCH, CHAT_LEAKS, CHAT_RUNABOUT, Rides } from '../src/sim/rides.ts';
import type { Sim } from '../src/sim/sim.ts';
import { stations } from '../src/sim/stations.ts';
import type { Text } from '../src/sim/texts.ts';
import { rng } from '../src/sim/traffic.ts';
import { World } from '../src/sim/world.ts';

const foghorn = loadWorld('foghorn');
const flamingo = loadWorld('flamingo');
const leaks = loadWorld('great-leaks');
const empirePath = new URL('../public/data/empire-harbor.json', import.meta.url);
const empire = fs.existsSync(empirePath)
  ? loadWorld('empire-harbor')
  : new World({ ...foghorn.meta, id: 'empire-harbor', name: 'Empire Harbor' }, foghorn.z, foghorn.cur, { clear: foghorn.clear, reach: foghorn.reach }, foghorn.open);
const empireStart = fs.existsSync(empirePath)
  ? empire.meta.places.find((p) => p.mode === 'dock')!.n
  : 'Argyle Pier';

interface Run { sim: Sim; rides: Rides; eggs: LocationEggs; said: string[]; texts: Text[] }
const setup = (w: World, start: string, drill: string | null, seed = 3): Run => {
  const sim = makeSim(w, { density: 0, seed }, start);
  const rides = new Rides(rng(seed));
  const eggs = new LocationEggs(rng(seed + 1), null, drill);
  rides.on = true;
  rides.eggs = eggs;
  return { sim, rides, eggs, said: [], texts: [] };
};
const play = async (g: Run, sec: number, want: string | (() => boolean)) => {
  for (let i = 0; i < sec * 30; i++) {
    g.sim.step();
    const r = g.rides.step(g.sim, 1 / 30);
    if (r) {
      g.said.push(r);
      g.texts.push(...g.rides.texts.splice(0));
    }
    if (typeof want === 'string' ? r === want : want()) return true;
    if (i % 200 === 0) await null;
  }
  return false;
};

test('each location-exclusive easter egg spawns only in its own place, even in drill mode', () => {
  const worlds = [
    { id: 'foghorn', w: foghorn, start: 'Argyle Pier', want: 'fog-listener' },
    { id: 'great-leaks', w: leaks, start: 'Beacon Quay', want: 'bridge-spotter' },
    { id: 'empire-harbor', w: empire, start: empireStart, want: 'pizza-courier' },
    { id: 'flamingo', w: flamingo, start: 'Flamingo Marina', want: null },
  ] as const;

  for (const { id, w, start, want } of worlds) {
    const sim = makeSim(w, { density: 0, seed: 2 }, start);
    const rides = new Rides(rng(3));
    rides.on = true;
    rides.count = 10;

    for (const drill of ['fog-listener', 'bridge-spotter', 'pizza-courier', '1'] as const) {
      const eggs = new LocationEggs(rng(4), null, drill);
      const offer = eggs.find(sim, rides);
      const shouldSpawn = want !== null && (drill === want || drill === '1');
      if (shouldSpawn) {
        assert.ok(offer?.egg, `${drill} should spawn on ${id}`);
        assert.equal(offer.egg.id, want);
        assert.equal(offer.parties[0].name, EGGS[want].name);
      } else {
        assert.equal(offer, null, `${drill} must not spawn on ${id}`);
      }
    }
  }
});

test('fog-listener on Foghorn Bay: out to listening spot, 18 s idle recording, back to dock, and generous tip', async () => {
  const g = setup(foghorn, 'Argyle Pier', 'fog-listener', 3);
  assert.ok(await play(g, 60, 'offer'));
  const r = g.rides.ride!;
  assert.equal(r.egg?.id, 'fog-listener');
  assert.equal(r.parties[0].name, 'The Fog Listener');
  g.rides.accept(g.sim);
  assert.ok(await play(g, 300, 'aboard'));
  assert.equal(g.sim.ap.goal?.name, EGGS['fog-listener'].spotName);

  assert.ok(await play(g, 2400, () => r.egg?.stage === 'wait'), 'reaches listening spot and begins recording');
  assert.equal(g.rides.astray(g.sim), null, 'not considered astray while holding on station');
  assert.ok(r.say?.includes('recording'));

  // Must stay in wait stage until LISTEN_SEC (~18 s) elapses
  assert.equal(await play(g, LISTEN_SEC - 2, () => r.egg?.stage === 'back'), false, 'still recording before 18 s');
  assert.ok(await play(g, 15, () => r.egg?.stage === 'back'), 'finishes recording and turns for home');
  assert.ok(g.sim.ap.engaged, 'autopilot heads back to home dock');

  assert.ok(await play(g, 2400, 'paid'), 'docks back home and pays');
  const last = g.rides.last!;
  assert.ok(last.tip >= 160 && last.tip <= 240, `tip ${last.tip} in $160-$240`);
  assert.equal(last.stars, 5);
  assert.equal(g.eggs.done['fog-listener'], 1);
  assert.ok(g.texts.length >= 6, `sent deadpan acoustics texts (${g.texts.length})`);
  assert.ok(g.texts.every((t) => t.who === 'The Fog Listener'));
});

test('bridge-spotter on The Great Leaks: crosses to another harbor, sends maritime texts, and tips generously', async () => {
  const g = setup(leaks, 'Beacon Quay', 'bridge-spotter', 4);
  assert.ok(await play(g, 60, 'offer'));
  const r = g.rides.ride!;
  assert.equal(r.egg?.id, 'bridge-spotter');
  assert.equal(r.parties[0].name, 'The Bridge Collector');
  assert.notEqual(r.egg.spot.n, r.egg.home.n);

  g.rides.accept(g.sim);
  assert.ok(await play(g, 300, 'aboard'));
  assert.ok(await play(g, 3600, 'paid'), 'completes straits crossing and pays');

  const last = g.rides.last!;
  assert.ok(last.tip >= 160 && last.tip <= 240, `tip ${last.tip} in $160-$240`);
  assert.equal(last.stars, 5);
  assert.equal(g.eggs.done['bridge-spotter'], 1);
  assert.ok(g.texts.length >= 4, `sent nerdy maritime texts (${g.texts.length})`);
  assert.ok(g.texts.every((t) => t.who === 'The Bridge Collector'));
});

test('pizza-courier on Empire Harbor: brisk delivery tips huge ($180-$280) and steady delivery still tips nicely', async () => {
  // Brisk delivery
  const fast = setup(empire, empireStart, 'pizza-courier', 5);
  assert.ok(await play(fast, 60, 'offer'));
  const r1 = fast.rides.ride!;
  assert.equal(r1.egg?.id, 'pizza-courier');
  assert.equal(r1.parties[0].name, 'Late-Night Pizza Courier');
  fast.sim.ap.profile = 'Hurry';
  fast.rides.accept(fast.sim);
  assert.ok(await play(fast, 300, 'aboard'));
  assert.ok(await play(fast, 2400, 'paid'), 'delivers hot pies across harbor');
  const briskReceipt = fast.rides.last!;
  assert.ok(briskReceipt.tip >= 180 && briskReceipt.tip <= 280, `brisk tip ${briskReceipt.tip} in $180-$280`);
  assert.equal(briskReceipt.why, 'Piping hot delivery');
  assert.equal(fast.eggs.done['pizza-courier'], 1);

  // Steady / slower delivery still tips nicely
  const slow = setup(empire, empireStart, 'pizza-courier', 5);
  assert.ok(await play(slow, 60, 'offer'));
  const r2 = slow.rides.ride!;
  slow.rides.accept(slow.sim);
  assert.ok(await play(slow, 300, 'aboard'));
  slow.sim.setDestination(null);
  r2.clock = Math.max(r2.egg!.par ?? 0, r2.parties[0].due) + 300;
  const destBerth = stations(empire).find((s) => s.name === r2.egg!.spot.n)!.berths[0];
  slow.sim.startAtBerth(destBerth);
  assert.ok(await play(slow, 5, 'paid'));
  const steadyReceipt = slow.rides.last!;
  assert.ok(steadyReceipt.tip >= 100 && steadyReceipt.tip < r2.egg!.tip, `steady tip ${steadyReceipt.tip}`);
  assert.equal(steadyReceipt.why, 'Delivered warm & intact');
});

test('LocationEggs save/load persistence, drill-mode preservation, mid-ride reload, and Look round-trip', async () => {
  const a = new LocationEggs(rng(1));
  a.done['fog-listener'] = 2;
  a.done['bridge-spotter'] = 1;
  const saved = a.save();
  const b = new LocationEggs(rng(2), saved);
  assert.deepEqual(b.done, { 'fog-listener': 2, 'bridge-spotter': 1, 'pizza-courier': 0 });

  // Drill mode must not overwrite saved progress
  const d = new LocationEggs(rng(3), saved, 'fog-listener');
  d.done['fog-listener'] = 9;
  assert.equal(d.save(), saved);

  // Reset clears counts; corrupt strings start cleanly
  b.reset();
  assert.deepEqual(b.done, { 'fog-listener': 0, 'bridge-spotter': 0, 'pizza-courier': 0 });
  for (const bad of [null, '', '{', '[]', '{"d":{"fog-listener":-1},"l":"x"}']) {
    assert.deepEqual(new LocationEggs(rng(1), bad).done, { 'fog-listener': 0, 'bridge-spotter': 0, 'pizza-courier': 0 });
  }

  // All special guest looks survive readLook round-trip
  for (const spec of Object.values(EGGS)) {
    assert.deepEqual(readLook(JSON.stringify(spec.look)), spec.look, spec.id);
  }

  // Mid-ride save/load works with eggs attached, and is ignored without eggs
  const g = setup(foghorn, 'Argyle Pier', 'fog-listener', 7);
  assert.ok(await play(g, 60, 'offer'));
  g.rides.accept(g.sim);
  assert.ok(await play(g, 300, 'aboard'));
  const rideJson = g.rides.save();
  assert.ok(rideJson.includes('fog-listener'));

  const restored = setup(foghorn, 'Argyle Pier', null, 8);
  restored.rides.load(rideJson, restored.sim);
  assert.equal(restored.rides.ride?.egg?.id, 'fog-listener');
  assert.equal(restored.rides.ride?.to.n, EGGS['fog-listener'].spotName);

  const plain = new Rides(rng(9));
  plain.load(rideJson, restored.sim);
  assert.equal(plain.ride, null, 'ignored when eggs controller is absent');
});

test('regional chatter triggers CHAT_BAY on foghorn, CHAT_LEAKS on great-leaks, CHAT_EMPIRE on empire-harbor, and boat-aware lines', () => {
  const sampleChats = (w: World, start: string, boat: 'yacht' | 'runabout' | 'catamaran' | 'launch' = 'yacht') => {
    const sim = makeSim(w, { density: 0, seed: 2, boat }, start);
    const rides = new Rides(rng(11));
    const p0 = w.meta.places.find((p) => p.n === start)!;
    const p1 = w.meta.places.find((p) => p.mode === 'dock' && p.n !== start)!;
    const ride = {
      from: p0, to: p1, way: [p1],
      parties: [{ name: 'Ada', people: [EGGS['fog-listener'].look], from: p0, to: p1, nmi: 2, fare: 30, eta: 60, wait: 0, at: 0, due: 400, held: 0, lost: {}, stars: 5, on: true, out: false }],
      away: 0, busy: 1, leg: 'ride' as const, t: 0, clock: 100, drive: true, void: false, joins: 0,
    };
    const seen: string[] = [];
    const chatFor = (rides as unknown as { chatFor(s: Sim, r: typeof ride): string }).chatFor.bind(rides);
    for (let i = 0; i < 80; i++) seen.push(chatFor(sim, ride));
    return seen;
  };

  const bayChats = sampleChats(foghorn, 'Argyle Pier');
  assert.ok(bayChats.some((s) => CHAT_BAY.includes(s)), 'CHAT_BAY triggers on foghorn');

  const leaksChats = sampleChats(leaks, 'Beacon Quay');
  assert.ok(leaksChats.some((s) => CHAT_LEAKS.includes(s)), 'CHAT_LEAKS triggers on great-leaks');

  const empireChats = sampleChats(empire, empireStart);
  assert.ok(empireChats.some((s) => CHAT_EMPIRE.includes(s)), 'CHAT_EMPIRE triggers on empire-harbor');

  assert.ok(sampleChats(foghorn, 'Argyle Pier', 'runabout').some((s) => CHAT_RUNABOUT.includes(s)), 'CHAT_RUNABOUT triggers on Skipjack 30');
  assert.ok(sampleChats(foghorn, 'Argyle Pier', 'catamaran').some((s) => CHAT_CATAMARAN.includes(s)), 'CHAT_CATAMARAN triggers on Twinfin 44');
  assert.ok(sampleChats(foghorn, 'Argyle Pier', 'launch').some((s) => CHAT_LAUNCH.includes(s)), 'CHAT_LAUNCH triggers on Ironclad 38');
});

test('hornReply answers near ferries, whales, sea lions, and lighthouses, with cooldown and silence in open water', () => {
  const sim = makeSim(foghorn, { density: 0, seed: 3 }, 'Argyle Pier');
  // Move out to empty open water far from all sights and traffic
  sim.castOff();
  sim.boat.x = -13_000;
  sim.boat.y = -11_000;
  assert.equal(hornReply(sim, rng(1)), null, 'silent when nothing is nearby');

  // Near a ferry
  sim.traffic.list.push({
    id: 901, kind: 'ferry', x: sim.boat.x + 220, y: sim.boat.y, h: 0, spd: 8, vx: 0, vy: 8,
    len: 40, beam: 11, name: 'Pepperwood Ferry', seg: 0, dir: 1, wait: 0, cruise: 10, off: 0, seen: false,
  });
  const fReply = hornReply(sim, rng(2));
  assert.ok(fReply && fReply.who === 'Pepperwood Ferry' && fReply.text.length > 10);
  // Cooldown prevents immediate spam
  assert.equal(hornReply(sim, rng(2)), null, 'cooldown suppresses immediate repeat');

  // Advance sim clock past cooldown and place a whale even closer
  sim.t += 20;
  sim.traffic.list.push({
    id: 902, kind: 'whale', x: sim.boat.x + 120, y: sim.boat.y, h: 0, spd: 1, vx: 0, vy: 1,
    len: 13, beam: 3.5, name: '', seg: 0, dir: 1, wait: 0, cruise: 1, off: 0, seen: false,
  });
  const wReply = hornReply(sim, rng(3));
  assert.ok(wReply && wReply.who === 'Harbor Whale' && wReply.text.length > 10);

  // Near sea lions sight on Foghorn Bay
  sim.traffic.list.length = 0;
  sim.t += 20;
  const lions = foghorn.meta.sights!.find((s) => s.k === 'lions')!;
  sim.boat.x = lions.x + 80;
  sim.boat.y = lions.y;
  const lReply = hornReply(sim, rng(4));
  assert.ok(lReply && lReply.who === 'Sea Lions');

  // Near lighthouse sight
  sim.t += 20;
  const light = foghorn.meta.sights!.find((s) => s.k === 'lighthouse')!;
  sim.boat.x = light.x + 150;
  sim.boat.y = light.y;
  const lhReply = hornReply(sim, rng(5));
  assert.ok(lhReply && lhReply.who === 'Lighthouse Keeper');
});
