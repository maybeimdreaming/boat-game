// Unit tests for the 3-slot career save / load / delete system.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLACES, keyFor } from '../src/places.ts';
import {
  ACTIVE_SLOT_KEY,
  activeSlot,
  clearCareerLive,
  deleteFromTitle,
  deleteSlot,
  firstEmptySlot,
  formatSlotTime,
  hasLegacyCareer,
  listSlots,
  loadSlotToLive,
  mostRecentSlot,
  readSlot,
  writeSlot,
} from '../src/sim/slots.ts';
import type { SlotStorage } from '../src/sim/slots.ts';

function memStorage(initial: Record<string, string> = {}): SlotStorage & { map: Map<string, string> } {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

test('writeSlot, listSlots, loadSlotToLive, and deleteSlot round-trip 3 independent slots', () => {
  const st = memStorage({
    // Global user preferences (must survive New Game & Load Game!)
    sound: 'on',
    mix: '{"water":0.3}',
    volume: '0.8',
    view: 'real',
    // Career 1 keys
    cash: '420.50',
    boat: 'runabout',
    place: 'foghorn',
    trip: '{"v":1,"map":"Foghorn Bay"}',
    [keyFor(PLACES[1], 'last')]: 'Pelican Cove',
  });

  assert.equal(firstEmptySlot(st), 1);
  assert.equal(mostRecentSlot(st), null);

  const s1 = writeSlot(st, 1, {
    savedAt: 1_000,
    placeId: 'foghorn',
    placeName: 'Foghorn Bay',
    boatId: 'runabout',
    boatName: 'Skipjack 30',
    cash: 420.5,
    moneyOn: true,
    rank: 'Harbor Pilot',
    odoNm: 12.4,
    ownedBoats: 1,
    harbors: 4,
    dockName: 'Quill Marina',
  });
  assert.equal(s1?.meta.slot, 1);
  assert.equal(activeSlot(st), 1);
  assert.equal(firstEmptySlot(st), 2);

  // Start a fresh New Game in slot 2: career keys wipe, user options stay!
  clearCareerLive(st, PLACES, 2, 'empire-harbor');
  assert.equal(st.getItem('cash'), null);
  assert.equal(st.getItem('trip'), null);
  assert.equal(st.getItem(keyFor(PLACES[1], 'last')), null);
  assert.equal(st.getItem('place'), 'empire-harbor');
  assert.equal(st.getItem('sound'), 'on');
  assert.equal(st.getItem('mix'), '{"water":0.3}');
  assert.equal(st.getItem('volume'), '0.8');
  assert.equal(st.getItem('view'), 'real');

  // Play and save slot 2
  st.setItem('cash', '3200');
  st.setItem('boat', 'catamaran');
  writeSlot(st, 2, {
    savedAt: 2_000,
    placeId: 'empire-harbor',
    placeName: 'Empire Harbor',
    boatId: 'catamaran',
    boatName: 'S.S. Midtown',
    cash: 3200,
    moneyOn: true,
    rank: 'Fleet Commodore',
    odoNm: 84.2,
    ownedBoats: 4,
    harbors: 19,
    dockName: 'Battery Slip',
  });

  assert.equal(activeSlot(st), 2);
  assert.equal(firstEmptySlot(st), 3);
  assert.equal(mostRecentSlot(st)?.meta.slot, 2);

  // Load slot 1 back: live storage switches cleanly to slot 1
  const loaded = loadSlotToLive(st, 1);
  assert.ok(loaded);
  assert.equal(activeSlot(st), 1);
  assert.equal(st.getItem('cash'), '420.50');
  assert.equal(st.getItem('boat'), 'runabout');
  assert.equal(st.getItem('place'), 'foghorn');
  assert.equal(st.getItem(keyFor(PLACES[1], 'last')), 'Pelican Cove');
  assert.equal(st.getItem('sound'), 'on');
  assert.equal(st.getItem('mix'), '{"water":0.3}');

  // Delete active slot 1 -> the game being played is in no slot any more. It must not be saved over slot 2.
  assert.equal(deleteSlot(st, 1), true);
  assert.equal(readSlot(st, 1), null);
  assert.equal(activeSlot(st), null);
  assert.equal(mostRecentSlot(st)?.meta.slot, 2);

  // Delete slot 2 -> all slots empty, active cleared
  assert.equal(deleteSlot(st, 2), true);
  assert.deepEqual(listSlots(st), [null, null, null]);
  assert.equal(activeSlot(st), null);
  assert.equal(st.getItem(ACTIVE_SLOT_KEY), null);
});

test('hasLegacyCareer detects pre-slot saves and readSlot rejects corrupt payloads', () => {
  const empty = memStorage({ sound: 'off', view: 'simple' });
  assert.equal(hasLegacyCareer(empty), false);

  const legacy = memStorage({ cash: '190', story: '1' });
  assert.equal(hasLegacyCareer(legacy), true);

  // What the game writes by itself on a first visit is not a career, so nobody starts out with a save.
  const untouched = memStorage({ trip: '{"v":1}', garage: '{"v":1}', ride: '', plan: '4320', reviews: '{"people":0}', eggs: '{}', gigs: '{}', deckster: '0|3|0|-2', credit: '', ridden: '', odo: '0' });
  assert.equal(hasLegacyCareer(untouched), false);
  for (const [k, v] of [['story', '1'], ['ridden', '3|41|4.9'], ['odo', '2.1'], ['last', 'Argyle Pier'], ['recent', 'Argyle Pier']]) assert.equal(hasLegacyCareer(memStorage({ trip: '{"v":1}', [k]: v })), true, k);

  // Once a slot exists, legacy migration does not re-trigger.
  writeSlot(legacy, 1, {
    placeId: 'foghorn',
    placeName: 'Foghorn Bay',
    boatId: 'runabout',
    boatName: 'Skipjack 30',
    cash: 190,
    moneyOn: true,
    rank: 'Deckhand',
    odoNm: 1.5,
    ownedBoats: 1,
    harbors: 1,
    dockName: 'Quill Marina',
  });
  assert.equal(hasLegacyCareer(legacy), false);

  // Corrupt JSON or wrong version safely yields null.
  legacy.setItem('slot.2', '{broken json');
  legacy.setItem('slot.3', JSON.stringify({ v: 99, meta: {}, keys: {} }));
  assert.equal(readSlot(legacy, 2), null);
  assert.equal(readSlot(legacy, 3), null);
});

test('formatSlotTime formats recent and older timestamps cleanly', () => {
  const now = 1_700_000_000_000;
  assert.equal(formatSlotTime(now - 10_000, now), 'Just now');
  assert.equal(formatSlotTime(now - 15 * 60_000, now), '15m ago');
  assert.equal(formatSlotTime(now - 3 * 3600_000, now), '3h ago');
  assert.ok(formatSlotTime(now - 5 * 86_400_000, now).length > 3);
});

import { Garage } from '../src/sim/upgrades.ts';
import { decodeTransfer, encodeTransfer } from '../src/sim/progress.ts';

test('three independent garages survive slot load and portable transfer', () => {
  const st = memStorage();
  for (const slot of [1, 2, 3] as const) {
    const g = new Garage();
    g.homePort = 'Dock ' + slot;
    g.boatPorts = { yacht: g.homePort, launch: 'Bay ' + slot };
    g.incidents = { claims: slot, tows: slot + 1, impounds: slot + 2, sinks: slot + 3 };
    g.levels.stealth = slot - 1;
    st.setItem('garage', g.save());
    st.setItem('gigs', JSON.stringify({ parcel: slot }));
    writeSlot(st, slot, { placeId: 'foghorn', placeName: 'Foghorn Bay', boatId: 'yacht', boatName: 'Yacht',
      cash: 0, moneyOn: true, rank: '', odoNm: 0, ownedBoats: 2, harbors: 0, dockName: g.homePort });
  }
  for (const slot of [2, 1, 3] as const) {
    assert.ok(loadSlotToLive(st, slot));
    const target = memStorage(decodeTransfer(encodeTransfer(k => st.getItem(k)))!);
    assert.equal(activeSlot(target), slot);
    const g = new Garage(target.getItem('garage')!);
    assert.equal(g.homePort, 'Dock ' + slot);
    assert.deepEqual(g.boatPorts, { yacht: g.homePort, launch: 'Bay ' + slot });
    assert.deepEqual(g.incidents, { claims: slot, tows: slot + 1, impounds: slot + 2, sinks: slot + 3 });
    assert.equal(g.stealthLevel(), slot - 1);
    assert.equal(target.getItem('gigs'), JSON.stringify({ parcel: slot }));
  }
});

const about = (placeId = 'foghorn') => ({ savedAt: 5, placeId, placeName: 'Foghorn Bay', boatId: 'runabout' as const, boatName: 'Skipjack 30', cash: 0, moneyOn: true, rank: 'Deckhand', odoNm: 0, ownedBoats: 1, harbors: 0, dockName: '' });
test('a save nobody has played is no save, so there is nothing to continue', () => {
  const st = memStorage({ garage: '{"v":1}', trip: '{"v":1}', plan: '4320', eggs: '{}', gigs: '{}', reviews: '{}' }); writeSlot(st, 1, about()); assert.equal(readSlot(st, 1), null); assert.equal(mostRecentSlot(st), null); assert.equal(firstEmptySlot(st), 1); assert.equal(hasLegacyCareer(st), false);
  for (const [k, v] of [['story', '1'], ['cash', '12.50'], ['last', 'Argyle Pier'], [keyFor(PLACES[1], 'recent'), '["x"]']]) { const p = memStorage({ [k]: v }); writeSlot(p, 1, about()); assert.ok(mostRecentSlot(p), k); }
  const far = memStorage(); writeSlot(far, 2, { ...about(), odoNm: 3 }); assert.ok(readSlot(far, 2));
});
test('deleting the only save leaves nothing to come back', () => {
  const st = memStorage({ sound: 'on', story: '1', cash: '80', garage: '{"v":1}' }); writeSlot(st, 1, about()); assert.equal(deleteFromTitle(st, 1), true); assert.equal(mostRecentSlot(st), null); assert.equal(hasLegacyCareer(st), false); assert.equal(st.getItem('cash'), null); assert.equal(st.getItem('sound'), 'on'); assert.equal(activeSlot(st), null);
});
test('deleting the save in use puts the next one in its place, and deleting another changes nothing else', () => {
  const two = () => { const st = memStorage({ story: '1', cash: '80' }); writeSlot(st, 2, about()); st.setItem('cash', '500'); writeSlot(st, 1, { ...about(), savedAt: 9 }); return st; };
  const a = two(); assert.equal(deleteFromTitle(a, 1), true); assert.equal(activeSlot(a), 2); assert.equal(a.getItem('cash'), '80', 'not the deleted career\'s money'); const b = two(); assert.equal(deleteFromTitle(b, 2), false); assert.equal(activeSlot(b), 1); assert.equal(b.getItem('cash'), '500');
});
