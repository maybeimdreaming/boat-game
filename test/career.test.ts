// The game being played and the slots beside it: every way from one game to another, played page after page as a browser does it,
// with the page that is being left going on for a moment and writing its game down as it closes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { Career, PAGE_KEY, RoomGame, excuse } from '../src/career.ts';
import { Fleet } from '../src/fleet.ts';
import { PLACES, keyFor, placeInfo } from '../src/places.ts';
import { decodeTransfer, encodeTransfer } from '../src/sim/progress.ts';
import { CAREER_GLOBAL_KEYS, CAREER_PLACE_KEYS, SETTING_KEYS, SWITCH_KEY, allCareerKeys, collectCareerKeys, deleteFromTitle, finishSwitch, isPerPlace, listSlots, livePlayed, mostRecentSlot, readSlot, slotKey, unreadable } from '../src/sim/slots.ts';
import type { SlotId, SlotStorage } from '../src/sim/slots.ts';
import { Police } from '../src/sim/police.ts';
import { read, restore, save } from '../src/sim/save.ts';
import { loadWorld, makeSim } from './load.ts';

/** A browser's storage, which can be full or refuse one key. */
class Disk implements SlotStorage {
  map = new Map<string, string>(); room = Infinity; refuse: RegExp | null = null; /** Dies after this many more writes. */ dies = Infinity;
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { this.live(); let n = k.length + v.length; for (const [a, b] of this.map) if (a !== k) n += a.length + b.length; if (n > this.room || this.refuse?.test(k)) throw new Error('QuotaExceededError'); this.map.set(k, v); }
  removeItem(k: string) { this.live(); this.map.delete(k); }
  private live() { if (this.dies-- <= 0) throw new Dead(); }
  copy() { return Object.fromEntries(this.map); }
}
class Dead extends Error {}
const src = (f: string) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
/** What a game is, as far as these tests go. `who` never changes in one game, and no two have the same. */
interface Toy { who: string; at: number; cash: number; moored: boolean; over?: boolean }
let born = 0;
/** One life of the page: it reads the game from the storage, plays, and writes it down like src/main.ts does. */
class Page {
  disk: Disk; here: string; toy: Toy; career: Career; next: { place: string; params: Record<string, string> } | null = null; lost = 0; failed = 0; room = false;
  constructor(disk: Disk, at: { place: string; params: Record<string, string> } = { place: '', params: {} }) {
    this.disk = disk; finishSwitch(disk); this.here = placeInfo(at.place || disk.getItem('place')).id;
    const fresh = at.params.newgame === '1'; this.career = new Career({ storage: disk, write: () => this.write(), ended: () => !!this.toy.over, room: () => this.room, lost: () => this.lost++, failed: () => this.failed++, go: (place, params) => { this.next = { place, params }; },
      meta: () => ({ placeId: this.here, placeName: placeInfo(this.here).name, boatId: 'runabout', boatName: this.toy.who, cash: this.toy.cash, moneyOn: true, rank: 'Deckhand', odoNm: 0, ownedBoats: 1, harbors: 0, dockName: '' }) });
    if (at.params.title === '0') this.career.play();
    const trip = disk.getItem(this.key('trip')); this.toy = trip ? JSON.parse(trip) as Toy : { who: disk.getItem('garage') ?? `game ${++born}`, at: 0, cash: Number(disk.getItem('cash') ?? 140), moored: true };
    if (fresh) { this.set('garage', this.toy.who); this.career.seed(); this.story(); } else this.career.settle();
  }
  key(k: string) { return isPerPlace(k) ? keyFor(placeInfo(this.here), k) : k; }
  private set(k: string, v: string) { return this.career.set(k, this.key(k), v); }
  story() { this.career.play(); this.set('garage', this.toy.who); this.set('story', '1'); this.career.seed(); }
  write() { this.set('cash', String(this.toy.cash)); this.set('garage', this.toy.who); this.keep(); this.set('place', this.here); }
  /** What the page does every few seconds, when it is hidden and as it closes. */
  keep() { this.set('trip', JSON.stringify(this.toy)); this.set('hour', String(this.toy.at % 24)); this.set('odo', String(this.toy.at)); }
  continue() { if (this.career.stale) this.career.reopen(this.here); else if (livePlayed(this.disk)) this.career.play(); else { const m = mostRecentSlot(this.disk); if (m) this.career.load(m.meta.slot, true); } return this; }
  sail(n: number, cash = this.toy.cash) { this.toy = { ...this.toy, at: this.toy.at + n, cash, moored: false }; this.set('cash', String(cash)); this.set('garage', this.toy.who); this.keep(); return this; }
  tie() { this.toy.moored = true; this.keep(); return this; }
  /** Away from the page: the next one opens where this one went, or on the title if it was only closed. */
  close(): Page { if (this.next) this.sail(1); /* a slow connection: the old page goes on */ this.keep(); return new Page(this.disk, this.next ?? undefined); }
}
const start = (d = new Disk(), slot: SlotId = 1) => { const t = new Page(d); assert.equal(t.career.begin('foghorn', slot), null); return t.close(); };
const inSlot = (d: Disk, n: SlotId): Toy | null => { const s = readSlot(d, n), k = s && Object.keys(s.keys).find((v) => v.startsWith('trip')); return s && k ? JSON.parse(s.keys[k]) as Toy : null; };

test('a new game over the slot being played starts fresh, tied up or not, at sea or from the title', () => {
  for (const moored of [true, false]) for (const fromTitle of [true, false]) {
    let p = start().sail(500, 777); if (moored) p.tie(); const old = p.toy.who; if (fromTitle) { assert.equal(p.career.toTitle(p.here), null); p = p.close(); assert.equal(p.career.state, 'title'); }
    assert.equal(p.career.begin('foghorn', 1), null); const n = p.close(); assert.notEqual(n.toy.who, old); assert.equal(n.toy.at, 0, 'not at the last position'); assert.equal(n.toy.cash, 140); assert.ok(!JSON.stringify(n.disk.copy()).includes(`"${old}\\`), 'nothing of the old game is left');
  }
});
test('a loaded save opens exactly as it was saved, whatever happened since', () => {
  let p = start().sail(40, 300).tie(); assert.equal(p.career.save(1), null); const was = { ...p.toy }; p.sail(900, 5); assert.ok(p.career.loses(1), 'and she is told that something is lost'); assert.equal(p.career.load(1, true), null); p = p.close(); assert.deepEqual(p.toy, was); assert.equal(p.disk.getItem('cash'), '300'); assert.ok(!p.career.loses(1));
});
test('the game being left is kept in its own slot, and only there', () => {
  let p = start().sail(10, 200); assert.equal(p.career.begin('flamingo', 2), null); p = p.close().sail(20, 50); assert.equal(inSlot(p.disk, 1)!.cash, 200); const one = p.disk.getItem('slot.1');
  assert.equal(p.career.load(1), null); p = p.close(); assert.equal(p.toy.cash, 200); assert.equal(p.here, 'foghorn'); assert.equal(inSlot(p.disk, 2)!.cash, 50); assert.equal(p.disk.getItem('slot.1'), one);
  assert.equal(p.career.load(2), null); p = p.close(); assert.equal(p.here, 'flamingo'); assert.equal(p.toy.cash, 50);
});
test('a deleted save stays gone, and takes nothing else with it', () => {
  let p = start().sail(10, 200); assert.equal(p.career.begin('foghorn', 2), null); p = p.close().sail(5, 60).tie(); const two = p.toy.who;
  assert.equal(p.career.remove(2, p.here), 'elsewhere', 'not the one being played'); assert.equal(p.career.toTitle(p.here), null); p = p.close(); assert.equal(p.career.remove(2, p.here), null); p = p.close();
  assert.equal(p.toy.cash, 200, 'the next save takes its place'); assert.equal(p.career.slot, 1); assert.ok(!JSON.stringify(p.disk.copy()).includes(two)); assert.equal(p.career.remove(1, p.here), null); p = p.close(); assert.equal(mostRecentSlot(p.disk), null); assert.ok(!livePlayed(p.disk)); assert.deepEqual(listSlots(p.close().disk), [null, null, null]);
  let q = start().sail(3, 90); assert.equal(q.career.save(2), null); assert.equal(q.career.remove(1, q.here), null); q.sail(3); q = q.close().continue().sail(1); assert.equal(readSlot(q.disk, 1), null); assert.equal(q.career.slot, 2);
});
test('closing the page at any time goes on from there, and Continue never goes back to an older save', () => {
  let p = start().sail(10, 200); assert.equal(p.career.save(1), null); p.sail(70, 90); p = p.close(); assert.equal(p.career.state, 'title'); p.continue(); assert.equal(p.toy.at, 80); assert.equal(p.next, null); p.sail(1); assert.equal(inSlot(p.disk, 1)!.at, 10);
  p.disk.map.set('place', 'great-leaks'); p = p.close().continue(); assert.equal(p.next, null, 'another place, the same game'); assert.equal(p.here, 'great-leaks'); assert.equal(p.disk.getItem('cash'), '90');
});
test('a page on the title writes nothing by itself', () => { const p = start().sail(10, 200).close(), was = JSON.stringify(p.disk.copy()); p.sail(50, 1); p.write(); assert.equal(JSON.stringify(p.disk.copy()), was); assert.ok(p.career.set('me', 'me', '{"hat":1}'), 'but how he looks is hers to change there'); });
test('a full storage is said, and every save and the game stay as they were', () => {
  let p = start().sail(10, 200); p.career.save(1); p.career.save(2); p.sail(5, 300); const was = p.disk.copy(); p.disk.refuse = /^slot\.[123]$/;
  assert.equal(p.career.save(1), 'full'); assert.equal(p.disk.getItem('slot.1'), was['slot.1']); assert.equal(p.career.slot, 2, 'and it is not in that slot now'); assert.equal(p.career.load(1), 'full'); assert.equal(p.next, null); assert.equal(p.career.begin('foghorn', 3), 'full'); assert.equal(p.career.toTitle(p.here), 'full'); assert.equal(p.next, null); assert.equal(p.disk.getItem('cash'), '300'); assert.equal(p.career.state, 'playing'); p.sail(1, 301); assert.equal(p.disk.getItem('cash'), '301', 'the game goes on');
  p.disk.refuse = /^trip/; assert.equal(p.career.load(1, true), 'full'); assert.equal(p.failed, 1, 'and it says once that nothing is being saved'); p.disk.refuse = null; assert.equal(p.disk.getItem('cash'), '301'); assert.equal(p.career.load(1, true), null); p = p.close(); assert.equal(p.toy.cash, 200);
  for (const f of ['full', 'elsewhere', 'gone', 'unkept', 'room'] as const) assert.match(excuse(f, 1), /^[A-Z][^\u2014]+\.$/);
});
test('a storage that runs out half way through a load puts everything back', () => {
  const p = start().sail(10, 200); p.career.save(1); for (const q of PLACES) p.disk.map.set(keyFor(q, 'recent'), 'x'.repeat(300)); p.career.save(2); for (const q of PLACES) p.disk.map.delete(keyFor(q, 'recent')); p.career.save(1); p.career.toTitle(p.here); const t = p.close(), was = collectCareerKeys(t.disk);
  let n = 0; for (const [a, b] of t.disk.map) n += a.length + b.length; t.disk.room = n + 600; assert.equal(t.career.load(2), 'full'); assert.deepEqual(collectCareerKeys(t.disk), was); assert.equal(t.career.slot, 1); assert.equal(t.next, null); assert.equal(t.disk.getItem(SWITCH_KEY), null);
});
test('a page that dies in the middle of a switch is made good by the next one', () => {
  for (const what of ['load', 'new', 'delete'] as const) for (let after = 0; after < 40; after++) {
    const p = start().sail(10, 200); p.career.begin('flamingo', 2); const q = p.close().sail(7, 33); q.career.toTitle(q.here); const t = q.close(); t.disk.dies = after; let died = false;
    try { if (what === 'load') t.career.load(1); else if (what === 'new') t.career.begin('foghorn', 2); else t.career.remove(2, t.here); } catch (e) { assert.ok(e instanceof Dead); died = true; }
    t.disk.dies = Infinity; const n = new Page(t.disk).continue(), m = n.next ? n.close() : n; // opened again by hand
    const one = inSlot(t.disk, 1)!; assert.equal(one.cash, 200, `${what} ${after}`); const whole = m.toy.cash === 200 && m.toy.at === 10 || m.toy.cash === 33 && m.toy.at === 7; assert.ok(whole, `${what} ${after}: half a game, ${JSON.stringify(m.toy)}`); assert.equal(m.disk.getItem('cash'), String(m.toy.cash)); if (m.career.slot) assert.ok(inSlot(t.disk, m.career.slot)?.who === m.toy.who || !inSlot(t.disk, m.career.slot), `${what} ${after}: the wrong slot`); if (!died) break;
  }
});
test('of two tabs only the one played last saves, and the other can be reloaded', () => {
  const a = start().sail(10, 200), b = new Page(a.disk); a.sail(5, 250); b.continue(); assert.deepEqual(b.next?.params, { title: '0' }, 'the title had an old position, so it starts again with the new one'); const c = b.close(); assert.equal(c.toy.cash, 250); c.sail(5, 400);
  a.sail(50, 1); a.write(); a.keep(); assert.equal(a.lost, 1, 'told once'); assert.equal(a.disk.getItem('cash'), '400'); assert.equal(a.career.save(1), 'elsewhere'); assert.equal(a.career.load(1, true), 'elsewhere'); assert.equal(a.career.begin('foghorn', 1), 'elsewhere'); assert.equal(a.career.toTitle(a.here), null); assert.equal(a.close().disk.getItem('cash'), '400');
  const t = new Page(c.disk); t.career.remove(1, t.here); c.sail(1, 9); assert.equal(readSlot(c.disk, 1), null, 'deleting it in another tab is final too'); assert.equal(c.disk.getItem('cash'), null);
});
test('giving up the boat ends that game: the last save is there to go on from, and nothing was written over it', () => {
  let p = start().sail(10, 200); p.career.save(1); const was = p.disk.getItem('slot.1'); p.sail(60, -40); p.career.set('finds', 'finds', 'a lighthouse'); p.toy.over = true; p.keep(); assert.equal(p.career.giveUp(p.here), null); assert.deepEqual(p.next!.params, {}); p = p.close(); assert.equal(p.career.state, 'title'); assert.equal(p.disk.getItem('slot.1'), was); p.continue(); assert.equal(p.toy.cash, 200); assert.equal(p.toy.at, 10); assert.ok(!p.toy.over); assert.equal(p.disk.getItem('finds'), 'a lighthouse', 'what was found stays found');
  const d = start().sail(3, 1); d.disk.map.delete('slot.1'); d.toy.over = true; d.keep(); d.career.giveUp(d.here); const e = d.close(); assert.equal(mostRecentSlot(e.disk), null); assert.ok(!livePlayed(e.disk), 'no save, no Continue');
  let o = start().sail(9, 50); o.career.save(1); o.toy.over = true; o.sail(1); o = o.close(); o.career.quit(); o.career.load(1, true); assert.equal(inSlot(o.disk, 1)!.cash, 50, 'an ended game never goes over a save'); assert.ok(!inSlot(o.disk, 1)!.over);
});
test('a game that is in none of the slots gets the first empty one, and is never dropped without asking', () => {
  let p = start().sail(10, 200); p.career.save(1); const was = p.disk.getItem('slot.1'), lose = () => p.disk.map.delete('slot.active'); lose(); p.sail(4, 160); assert.equal(p.career.toTitle(p.here), null); p = p.close(); assert.equal(p.disk.getItem('slot.1'), was); assert.equal(p.career.slot, 2); assert.equal(p.continue().toy.cash, 160);
  p.career.save(3); lose(); assert.equal(p.career.load(1), 'unkept', 'with all three taken she is asked first'); assert.ok(p.career.loses(1)); assert.equal(p.next, null); assert.equal(p.career.load(1, true), null);
});
test('in a room there is no saving and no loading', () => {
  const p = start().sail(10, 200); p.career.save(1); const was = p.disk.getItem('slot.1'); p.room = true;
  for (const f of [p.career.save(1), p.career.save(2), p.career.load(1, true), p.career.begin('foghorn', 2, true), p.career.remove(1, p.here), p.career.adopt({ cash: '1' }, p.here)]) assert.equal(f, 'room'); assert.equal(p.next, null); assert.equal(p.disk.getItem('slot.1'), was); assert.deepEqual(p.career.quit(), { slot: null, fault: null }); assert.equal(p.disk.getItem('slot.1'), was);
  const menu = src('ui/pause.ts'), main = src('main.ts'); assert.match(menu, /`Version \$\{CHANGELOG\[0\]\.v\}`/); assert.match(menu, /room \? \[\] : \[makeBtn\('Save Game'/); assert.match(main, /\$\('oload'\)\.hidden = !hasAnySave \|\| inRoom/);
});
test('everybody starts fresh in a room, in a game that lives in the tab and never touches their own', () => {
  const own = start().sail(10, 200); own.career.set('me', 'me', '{"hat":2}'); own.career.save(1); const was = JSON.stringify(own.disk.copy()), tab = new Map<string, string>(), session = { getItem: (k: string) => tab.get(k) ?? null, setItem: (k: string, v: string) => void tab.set(k, v), removeItem: (k: string) => void tab.delete(k) };
  const board = (goesOn: boolean) => { const g = new RoomGame(session, goesOn, own.disk.getItem('me')), c = new Career({ storage: g, write: () => {}, meta: () => { throw new Error('no slots here'); }, ended: () => false, room: () => true, go: () => {}, lost: () => {}, failed: () => {} }); c.play(); return { g, c }; };
  let r = board(false); assert.equal(r.g.getItem('cash'), null, 'nothing of her own money'); assert.equal(r.g.getItem('trip'), null); assert.equal(r.g.getItem('me'), '{"hat":2}', 'but her own skipper'); assert.ok(r.c.set('cash', 'cash', '900') && r.c.set('trip', 'trip', '{"at":5}')); assert.equal(JSON.stringify(own.disk.copy()), was);
  r = board(true); assert.equal(r.g.getItem('cash'), '900', 'loading the page again carries on'); assert.equal(r.g.getItem('trip'), '{"at":5}'); r = board(false); assert.equal(r.g.getItem('cash'), null, 'another room starts from nothing'); r.c.set('cash', 'cash', '5'); r.g.clear(); assert.equal(tab.size, 0, 'and it is gone once the room is left'); tab.set('room.game', '{broken'); assert.equal(board(true).g.getItem('cash'), null); assert.equal(new RoomGame(null, true, null).getItem('me'), null, 'also where nothing can be kept');
  assert.equal(JSON.stringify(own.disk.copy()), was); own.sail(1, 210); assert.equal(own.disk.getItem('cash'), '210', 'and her own can go on beside it');
  const main = src('main.ts'); assert.match(main, /storage: live, write/); assert.match(main, /\(isCareerKey\(k\) \? live : rawStorage\)\.getItem/); assert.match(main, /live: SlotStorage = roomGame \?\? rawStorage/);
});
test('leaving a room for a fresh start asks for the name again and for a new dock', () => {
  const sent: string[] = [], lines: { onopen?: () => void; onmessage?: (e: { data: string }) => void; onclose?: (e: { code: number }) => void; readyState: number; bufferedAmount: number; send(t: string): void; close(): void; shut?: boolean }[] = []; const docks: string[] = [];
  const f = new Fleet(new URL('ws://x/sail'), () => {}, () => { const l = { readyState: 1, bufferedAmount: 0, send: (t: string) => void sent.push(t), close() { l.shut = true; }, shut: false }; lines.push(l); return l as unknown as WebSocket; }); f.onDock = (d) => { docks.push(d); return true; }; const pose = { boat: 'runabout' as const, x: 1, y: 2, z: 0, h: 0, vx: 0, vy: 0, tied: true, lost: false }, now = () => performance.now();
  f.name = 'Skipper'; f.tick(now(), pose); lines[0].onopen!(); lines[0].onmessage!({ data: JSON.stringify({ welcome: 1, rate: 1, dock: 'A' }) }); f.tick(now(), pose); assert.deepEqual(docks, ['A']);
  assert.equal(f.restart(), 'Skipper'); assert.ok(lines[0].shut, 'her boat is out of everybody\u2019s way'); assert.ok(f.together, 'and she is still on her way back'); assert.equal(f.name, ''); f.tick(now(), pose); assert.equal(lines.length, 1, 'not before she has given a name'); lines[0].onclose!({ code: 1000 }); f.name = 'Skipper2'; f.tick(now(), pose); lines[1].onopen!(); assert.match(sent.at(-1)!, /Skipper2/); lines[1].onmessage!({ data: JSON.stringify({ welcome: 1, rate: 1, dock: 'B' }) }); f.tick(now(), pose); assert.deepEqual(docks, ['A', 'B']);
});
test('a save code goes into an empty slot beside the game being played, or in its place when there is none', () => {
  const other = start().sail(66, 999); other.career.save(1); const code = encodeTransfer((k) => other.disk.getItem(k)), data = decodeTransfer(code)!; let p = start().sail(10, 200); assert.equal(p.career.adopt(data, p.here), null); p = p.close().sail(1); assert.equal(p.career.slot, 2); assert.equal(p.disk.getItem('cash'), '999'); assert.equal(p.disk.getItem('odo'), '1', 'the miles of the trip it began'); assert.equal(inSlot(p.disk, 1)!.cash, 200); assert.equal(readSlot(p.disk, 2)!.keys.cash, '999'); assert.equal(readSlot(p.disk, 2)!.keys.odo, '66', 'the miles come along');
  p.career.save(3); assert.equal(p.career.adopt(data, p.here), null); p = p.close(); assert.equal(p.career.slot, 3); assert.equal(inSlot(p.disk, 1)!.cash, 200); const full = start().sail(1, 5); full.disk.refuse = /^cash/; assert.equal(full.career.adopt(data, full.here), 'full'); full.disk.refuse = null; assert.equal(full.disk.getItem('cash'), '5');
});
test('saves from before this version open as they were, also those from before there were slots', () => {
  const d = new Disk(); for (const [k, v] of Object.entries({ cash: '80', story: '1', garage: 'old', trip: JSON.stringify({ who: 'old', at: 7, cash: 80, moored: true }) })) d.map.set(k, v); let p = new Page(d); assert.equal(p.career.slot, 1); assert.equal(inSlot(d, 1)!.at, 7); const s = JSON.parse(d.getItem('slot.1')!); delete s.keys.odo; delete s.keys.credit; d.map.set('slot.2', JSON.stringify(s)); p = p.continue().sail(5, 90); assert.equal(p.career.load(2), null); p = p.close(); assert.equal(p.toy.at, 7); assert.equal(inSlot(d, 1)!.cash, 90);
  d.map.set('slot.3', '{"v":9,"meta":{"from":"the future"}}'); assert.ok(unreadable(d, 3)); assert.ok(!unreadable(d, 1)); p.disk.map.delete('slot.active'); assert.equal(p.career.quit().slot, null, 'never saved over something that can\u2019t be read'); assert.match(d.getItem('slot.3')!, /future/);
});
test('the first save of a new game that never came is made on the next visit, and a deleted one is not made up', () => { const p = start().sail(4, 30); p.disk.map.delete('slot.1'); const q = p.close(); assert.equal(inSlot(q.disk, 1)!.cash, 30); q.career.remove(1, q.here); assert.deepEqual(listSlots(q.close().disk), [null, null, null]); });

test('two hundred players do anything in any order, and no game is ever lost, mixed up or back from the dead', () => {
  let seed = 7; const R = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  for (let run = 0; run < 200; run++) {
    let p = start(); const d = p.disk, gone = new Set<string>(), names = () => new Set(JSON.stringify(d.copy()).match(/game \d+/g) ?? []); let seen = names();
    for (let step = 0; step < 40; step++) {
      const before = [1, 2, 3].map((n) => d.getItem(slotKey(n as SlotId))), at = p.career.slot, live = { ...p.toy }, slot = (R(3) + 1) as SlotId, had = inSlot(d, slot), place = PLACES[R(PLACES.length)].id, title = p.career.state === 'title'; if (R(8) === 0) d.refuse = [/^slot\.\d/, /^trip/, /^cash/, /./][R(4)];
      const act = R(10); let f: string | null | undefined, touched: (SlotId | null)[] = [at];
      if (act < 3) { if (!title) p.sail(R(90) + 1, R(900)); else if (p.continue().next) { d.refuse = null; p = p.close(); } } else if (act === 3) { if (!title) { f = p.career.save(slot); touched = [slot]; if (!f) assert.deepEqual(inSlot(d, slot), p.toy); } }
      else if (act === 4) { f = p.career.load(slot, true); if (p.next && !f) { d.refuse = null; p = p.close(); if (!had) assert.equal(p.toy.at, 0, `run ${run} step ${step} ${JSON.stringify([slot, at, live, p.toy, before, p.here])} a new game that was never played on`); else assert.deepEqual(p.toy, had, `run ${run} step ${step}`); } }
      else if (act === 5) { f = p.career.begin(place, slot, true); touched = [at, slot]; if (!f) { d.refuse = null; p = p.close(); assert.equal(p.toy.at, 0); assert.equal(p.toy.cash, 140); assert.equal(p.here, place); } }
      else if (act === 6) { f = p.career.remove(slot, p.here); touched = [slot]; if (!f) { assert.equal(readSlot(d, slot), null); d.refuse = null; if (p.next) p = p.close(); } } else if (act === 7) { f = p.career.toTitle(p.here); if (!f) { d.refuse = null; p = p.close(); } } else if (act === 8) { d.refuse = null; p = p.close(); } else { p.career.quit(); touched = [at, null]; d.refuse = null; if (p.career.state === 'left') p = new Page(d); }
      d.refuse = null; for (const n of [1, 2, 3] as const) if (!touched.includes(n) && !(at === null)) assert.equal(d.getItem(slotKey(n)), before[n - 1], `run ${run} step ${step} act ${act}: slot ${n} changed`);
      if (f && at !== null) for (const n of [1, 2, 3] as const) if (n !== at) assert.equal(d.getItem(slotKey(n)), before[n - 1], 'refused, and yet something changed'); assert.equal(d.getItem(SWITCH_KEY), null);
      const now = names(); for (const n of seen) if (!now.has(n)) { gone.add(n); assert.ok(act >= 3 && act <= 6, `run ${run} step ${step} act ${act}: ${n} was lost`); } for (const n of now) assert.ok(!gone.has(n), `run ${run} step ${step} act ${act}: ${n} came back`); seen = now;
    }
  }
});

test('the real trip comes back: where she is, the battery, the damage, the tickets and where she was going', async () => {
  const w = loadWorld(), sim = makeSim(w), law = new Police(); sim.charge = 0.42; sim.body.hull = 0.7; law.tickets = 2; const text = JSON.stringify(save(sim, law)), d = new Disk(), p = start(d); p.write = () => {}; p.career.set('trip', 'trip', text); p.career.save(1); p.career.set('trip', 'trip', '{}'); assert.equal(p.career.load(1, true), null);
  const back = makeSim(w), cop = new Police(), s = read(d.getItem('trip'), w)!; assert.ok(s); restore(back, s, cop); assert.ok(Math.hypot(back.boat.x - sim.boat.x, back.boat.y - sim.boat.y) < 0.1); assert.equal(back.charge, 0.42); assert.equal(back.body.hull, 0.7); assert.equal(cop.tickets, 2); assert.equal(!!back.moored, !!sim.moored);
});

// ---- the source: nothing may go round all this ----
const files = (fs.readdirSync(new URL('../src', import.meta.url), { recursive: true }) as string[]).filter((f) => f.endsWith('.ts'));
test('every key the game stores is either part of a save or listed as a setting', () => {
  const known = new Set<string>([...CAREER_GLOBAL_KEYS, ...CAREER_PLACE_KEYS, ...SETTING_KEYS]); let n = 0;
  for (const f of files) if (!f.endsWith('soundscape.ts')) for (const m of src(f).matchAll(/(?:store\.[gs]et|[fF]lag|career\.set|this\.save|this\.o\.set|(?:\bo\.|\()get)\('([a-z]+)'/g)) { if (/^(?:\(get|o\.get)/.test(m[0]) && !/trips|hunt/.test(f)) continue; n++; assert.ok(known.has(m[1]), `${f} stores '${m[1]}', which src/sim/slots.ts doesn't know`); }
  assert.ok(n > 80, String(n)); assert.equal(known.size, CAREER_GLOBAL_KEYS.length + CAREER_PLACE_KEYS.length + SETTING_KEYS.length, 'in one list only'); assert.equal(allCareerKeys().length, new Set(allCareerKeys()).size); assert.match(src('main.ts'), /get: \(k: StoreKey\)[^\n]+set: \(k: StoreKey/, 'and the types ask for it while building');
});
test('only career.ts opens another game, and only it writes the one being played', () => {
  for (const f of files) { const t = src(f); if (/^(career|sim\/slots)\.ts$/.test(f)) continue; assert.ok(!/\b(loadSlotToLive|clearCareerLive|switchGame|replaceLive|writeSlot|deleteFromTitle|setActiveSlot)\b/.test(t), `${f} changes the saves by itself`); const direct = [...t.matchAll(/localStorage\.setItem\(([^,]+),/g)].map((m) => m[1]); assert.deepEqual(direct, f === 'main.ts' ? ['k'] : f === 'ui/places.ts' ? ["'place'"] : [], f); }
  assert.equal(typeof deleteFromTitle, 'function'); const go = [...src('main.ts').matchAll(/location\.(?:replace\(|assign\(|href = )/g)]; assert.equal(go.length, 1, 'one way out of the page'); assert.ok(PAGE_KEY && !(allCareerKeys().includes(PAGE_KEY)));
});
