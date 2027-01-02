// PROG-01: Captain's Log, Harbor Discovery Passport, Captain License Ranks,
// Clean Manual Docking Bonus, and Cross-Device Save Export/Import tests.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CLEAN_DOCK_BONUS,
  DISCOVERY_BONUS,
  Logbook,
  RANKS,
  TRANSFER_KEYS,
  TRANSFER_PREFIX,
  decodeTransfer,
  encodeTransfer,
  rankFor,
  rankScore,
} from '../src/sim/progress.ts';

test('Harbor Discovery Passport awards +$25 once per harbor per map and stays idempotent', () => {
  assert.equal(DISCOVERY_BONUS, 25);
  const log = new Logbook();
  assert.equal(log.totalFound(), 0);
  assert.deepEqual(log.progressFor('foghorn', 10), { found: 0, total: 10, pct: 0 });

  // First visit pays discovery bonus
  const first = log.visit('foghorn', 'Pier 39');
  assert.deepEqual(first, { fresh: true, count: 1, bonus: 25 });
  assert.equal(log.hasVisited('foghorn', 'Pier 39'), true);
  assert.equal(log.hasVisited('foghorn', 'Sausalito'), false);

  // Repeat visit is idempotent and awards $0
  const repeat = log.visit('foghorn', 'Pier 39');
  assert.deepEqual(repeat, { fresh: false, count: 1, bonus: 0 });

  // Second harbor on the same map
  const second = log.visit('foghorn', 'Sausalito');
  assert.deepEqual(second, { fresh: true, count: 2, bonus: 25 });
  assert.deepEqual(log.progressFor('foghorn', 4), { found: 2, total: 4, pct: 0.5 });

  // Same harbor name on a different map is tracked independently
  const otherMap = log.visit('flamingo', 'Pier 39');
  assert.deepEqual(otherMap, { fresh: true, count: 1, bonus: 25 });
  assert.equal(log.totalFound(), 3);
  assert.deepEqual(log.progressFor('flamingo', 1), { found: 1, total: 1, pct: 1 });

  // Blank or invalid inputs do not pollute the passport
  assert.deepEqual(log.visit('', 'Nowhere'), { fresh: false, count: 0, bonus: 0 });
  assert.deepEqual(log.visit('foghorn', '   '), { fresh: false, count: 2, bonus: 0 });
  assert.deepEqual(log.visit('__proto__', 'Pier'), { fresh: false, count: 0, bonus: 0 });
  assert.equal(log.totalFound(), 3);
});

test('Clean manual docking bonus constant and counter', () => {
  assert.equal(CLEAN_DOCK_BONUS, 15);
  const log = new Logbook();
  assert.equal(log.cleanDocks, 0);
  assert.equal(log.recordCleanDock(), 1);
  assert.equal(log.recordCleanDock(), 2);
  assert.equal(log.cleanDocks, 2);
});

test('Logbook save/load persistence round-trips cleanly and resists corrupt input', () => {
  const log = new Logbook();
  log.visit('foghorn', 'Aquatic Park');
  log.visit('foghorn', 'Tiburon');
  log.visit('great-leaks', 'Navy Pier');
  log.recordCleanDock();
  log.recordCleanDock();
  log.recordCleanDock();

  const restored = new Logbook(log.save());
  assert.equal(restored.totalFound(), 3);
  assert.equal(restored.hasVisited('foghorn', 'Aquatic Park'), true);
  assert.equal(restored.hasVisited('foghorn', 'Tiburon'), true);
  assert.equal(restored.hasVisited('great-leaks', 'Navy Pier'), true);
  assert.equal(restored.cleanDocks, 3);

  // Corrupt inputs leave existing state intact and never throw
  for (const bad of [null, '', '{not json', '[]', '{"v":2,"visited":{}}', '{"v":1,"visited":"bad","cleanDocks":-5}']) {
    const fresh = new Logbook();
    fresh.visit('foghorn', 'Marina');
    fresh.load(bad);
    if (bad === '{"v":1,"visited":"bad","cleanDocks":-5}') {
      // Valid v:1 envelope with sanitized empty fields
      assert.equal(fresh.totalFound(), 0);
      assert.equal(fresh.cleanDocks, 0);
    } else {
      assert.equal(fresh.totalFound(), 1);
    }
  }

  // Deduplicates names and ignores non-strings / forbidden keys on load
  const dirty = new Logbook(
    JSON.stringify({
      v: 1,
      visited: {
        foghorn: ['Pier 1', 'Pier 1', 42, '', '  Pier 2  '],
        __proto__: ['Evil'],
        constructor: ['Bad'],
      },
      cleanDocks: 4.9,
    }),
  );
  assert.deepEqual(dirty.visitedIn('foghorn'), ['Pier 1', 'Pier 2']);
  assert.equal(dirty.totalFound(), 2);
  assert.equal(dirty.cleanDocks, 4);

  dirty.reset();
  assert.equal(dirty.totalFound(), 0);
  assert.equal(dirty.cleanDocks, 0);
});

test('Captain License Ranks progress cleanly across all 6 tiers', () => {
  assert.equal(RANKS.length, 6);
  assert.deepEqual(
    RANKS.map((r) => [r.title, r.minScore]),
    [
      ['Deckhand', 0],
      ['Harbor Pilot', 15],
      ['Coastal Skipper', 45],
      ['Master Mariner', 100],
      ['Fleet Commodore', 200],
      ['Legend of the Bay', 360],
    ],
  );

  // Brand-new skipper starts at Deckhand with 0 points
  const start = rankFor({ odo: 0, rides: 0, harbors: 0, ownedBoats: 1 });
  assert.equal(start.rank.title, 'Deckhand');
  assert.equal(start.next?.title, 'Harbor Pilot');
  assert.equal(start.score, 0);
  assert.equal(start.progress, 0);

  // Harbor Pilot (15..44)
  const pilot = rankFor({ odo: 5 * 1852, rides: 1, harbors: 0, ownedBoats: 1 }); // 10 + 6 = 16
  assert.equal(pilot.rank.title, 'Harbor Pilot');
  assert.equal(pilot.next?.title, 'Coastal Skipper');
  assert.equal(pilot.score, 16);
  assert.ok(pilot.progress > 0 && pilot.progress < 1);

  // Coastal Skipper (45..99)
  const skipper = rankFor({ odo: 10 * 1852, rides: 3, harbors: 3, ownedBoats: 1 }); // 20 + 18 + 12 = 50
  assert.equal(skipper.rank.title, 'Coastal Skipper');
  assert.equal(skipper.next?.title, 'Master Mariner');
  assert.equal(skipper.score, 50);

  // Master Mariner (100..199)
  const master = rankFor({ odo: 20 * 1852, rides: 6, harbors: 6, ownedBoats: 2 }); // 40 + 36 + 24 + 25 = 125
  assert.equal(master.rank.title, 'Master Mariner');
  assert.equal(master.next?.title, 'Fleet Commodore');
  assert.equal(master.score, 125);

  // Fleet Commodore (200..359)
  const commodore = rankFor({ odo: 40 * 1852, rides: 10, harbors: 10, ownedBoats: 3 }); // 80 + 60 + 40 + 50 = 230
  assert.equal(commodore.rank.title, 'Fleet Commodore');
  assert.equal(commodore.next?.title, 'Legend of the Bay');
  assert.equal(commodore.score, 230);

  // Legend of the Bay (360+)
  const legend = rankFor({ odo: 80 * 1852, rides: 20, harbors: 15, ownedBoats: 4, cleanDocks: 5 });
  assert.equal(legend.rank.title, 'Legend of the Bay');
  assert.equal(legend.next, null);
  assert.ok(legend.score >= 360);
  assert.equal(legend.progress, 1);

  // Handles NaN / negative inputs safely
  assert.equal(rankScore({ odo: -500, rides: Number.NaN, harbors: -3, ownedBoats: 0 }), 0);
});

test('encodeTransfer and decodeTransfer round-trip all portable keys including Unicode', () => {
  const garageJson = JSON.stringify({
    v: 1,
    cosmetics: { name: '⛵ Café 東京湾号 — Sock’s Pride', port: 'ZÜRICH', hullColor: 0x1b3d6b, accentColor: null, ensign: 'sock' },
  });
  const log = new Logbook();
  log.visit('foghorn', 'Sausalito');
  log.recordCleanDock();

  const source: Record<string, string | null> = {
    'slot.active': '3',
    cash: '1842.50',
    debts: '0',
    garage: garageJson,
    hunt: '{"found":true}',
    logbook: log.save(),
    me: '{"head":"sock"}',
    ridden: '12|420|4.950',
    reviews: '[{"text":"Great ride! 🌊"}]',
    plan: '1440',
    boat: 'catamaran',
    profile: 'Standard',
    deckster: '{"seen":1}',
    eggs: '3',
    gigs: '{"vip":0,"parcel":2,"cruise":1,"salvage":0}',
    finds: '["empire-harbor:sock"]',
    story: '1',
    odo: '48211',
    best: '9120',
    place: 'flamingo',
    hour: '7.25',
    // Non-whitelisted keys must NOT be packed by encodeTransfer
    trip: '{"map":"should-not-export"}',
    cheats: '{"unlocked":true}',
  };

  const code = encodeTransfer(source);
  assert.ok(code.startsWith(TRANSFER_PREFIX));
  assert.match(code.slice(TRANSFER_PREFIX.length), /^[A-Za-z0-9+/]+={0,2}$/);

  // Works with surrounding whitespace (e.g. copy/paste from SMS/chat)
  const decoded = decodeTransfer(`  ${code}\n`);
  assert.ok(decoded !== null);
  assert.equal(Object.keys(decoded).length, TRANSFER_KEYS.length);
  assert.equal(decoded.cash, '1842.50');
  assert.equal(decoded.boat, 'catamaran');
  assert.equal(decoded.garage, garageJson);
  assert.equal(decoded['slot.active'], '3');
  assert.equal(decoded.gigs, source.gigs);
  assert.equal(decoded.reviews, '[{"text":"Great ride! 🌊"}]');
  assert.equal('trip' in decoded, false);
  assert.equal('cheats' in decoded, false);

  // Also works with getter function source (like store.get)
  const fromGetter = encodeTransfer((k) => source[k] ?? null);
  assert.equal(fromGetter, code);
});

test('decodeTransfer rejects malformed, tampered, unknown-key, and oversized codes', () => {
  const packRaw = (obj: unknown) =>
    TRANSFER_PREFIX + Buffer.from(JSON.stringify(obj), 'utf8').toString('base64');

  // Garbage & wrong prefix
  assert.equal(decodeTransfer(''), null);
  assert.equal(decodeTransfer('not a save code'), null);
  assert.equal(decodeTransfer('SOCK2:eyJ2IjoxLCJkYXRhIjp7fX0='), null);
  assert.equal(decodeTransfer('SOCK1:'), null);
  assert.equal(decodeTransfer(packRaw({ v: 1, data: { 'slot.active': '4' } })), null);
  assert.equal(decodeTransfer('SOCK1:!!!not-base64!!!'), null);
  assert.equal(decodeTransfer('SOCK1:abc'), null); // invalid base64 length

  // Invalid UTF-8 bytes in valid Base64 (0xff, 0xfe, 0xfd)
  assert.equal(decodeTransfer(TRANSFER_PREFIX + Buffer.from([0xff, 0xfe, 0xfd]).toString('base64')), null);

  // Invalid JSON / wrong schema / wrong version
  assert.equal(decodeTransfer(TRANSFER_PREFIX + Buffer.from('{bad json', 'utf8').toString('base64')), null);
  assert.equal(decodeTransfer(packRaw([1, 2, 3])), null);
  assert.equal(decodeTransfer(packRaw({ v: 2, data: { cash: '100' } })), null);
  assert.equal(decodeTransfer(packRaw({ v: 1, data: null })), null);
  assert.equal(decodeTransfer(packRaw({ v: 1, data: [] })), null);
  assert.equal(decodeTransfer(packRaw({ v: 1, data: { cash: '100' }, extra: true })), null);

  // Unknown / non-whitelisted keys rejected
  assert.equal(decodeTransfer(packRaw({ v: 1, data: { cash: '100', cheats: '1' } })), null);
  assert.equal(decodeTransfer(packRaw({ v: 1, data: { trip: 'secret' } })), null);

  // Prototype pollution key in raw JSON rejected
  assert.equal(
    decodeTransfer(TRANSFER_PREFIX + Buffer.from('{"v":1,"data":{"__proto__":"polluted"}}', 'utf8').toString('base64')),
    null,
  );

  // Non-string values rejected
  assert.equal(decodeTransfer(packRaw({ v: 1, data: { cash: 100 } })), null);
  assert.equal(decodeTransfer(packRaw({ v: 1, data: { boat: null } })), null);
  assert.equal(decodeTransfer(packRaw({ v: 1, data: { garage: {} } })), null);

  // Oversized code rejected (> 64 KB)
  const huge = TRANSFER_PREFIX + 'A'.repeat(70_000);
  assert.equal(decodeTransfer(huge), null);
});
