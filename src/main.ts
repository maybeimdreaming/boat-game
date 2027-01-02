import '@fontsource-variable/inter';
import './style.css';
import './ui/screen.css';
import './ui/revive.css';
import './ui/driving.css';
import * as THREE from 'three';
import { boatDiagram, tier } from './ui/condition.ts';
import { StartScreen } from './ui/start.ts';
import { BOATS, boatById } from './sim/boats.ts';
import type { BoatId } from './sim/boats.ts';
import { fitImageSize } from './render/texfit.ts';
import { frameGap, readTuning } from './render/tuning.ts'; import { drawGraphics } from './ui/graphics.ts'; import { drawSound } from './ui/soundpage.ts'; import type { SoundPage } from './ui/soundpage.ts'; import type { GraphicsPage } from './ui/graphics.ts';
import { Metronome, Stutters } from './ui/pace.ts'; import { chores } from './render/chores.ts'; import { spent } from './sim/spent.ts'; import { CHANGELOG } from './changelog.ts';
import { below, crispLight, drawing, light, needsTest, readSaved, startLevel } from './render/level.ts';
import type { Choice, Level } from './render/level.ts';
import { probe } from './render/machine.ts';
import { boot, easier, gaveUp, reason, during } from './boot.ts'; import { isApple, spare as oneCopy } from './render/spare.ts';
import { filterPlaces, fsdFaults, fsdSlowReason, fsdWheelState, nextRate, weatherSymbol } from './ui/hud.ts';
import type { PlaceFilter } from './ui/hud.ts';
import { World, clamp, gunzip, wrap } from './sim/world.ts';
import type { Meta, Place } from './sim/world.ts';
import { City, unpackStreets } from './sim/city.ts';
import { AWAY, Finder, SAYS, WHAT, findsOf, solids } from './sim/finds.ts';
import { DT, Sim } from './sim/sim.ts';
import { findBerths } from './sim/berths.ts';
import type { Berth } from './sim/berths.ts';
import { KN, LAND_KN, MPH, PROFILES, zoneLimit } from './sim/autopilot.ts';
import { PACE, ROOM_PACE, ease, paceAt, wait } from './sim/pace.ts';
import type { Goal, PlanFn, ProfileName } from './sim/autopilot.ts';
import type { SimpleView } from './render/simple.ts';
import type { Prep, RealView } from './render/real/real.ts';
import type { CityData } from './render/real/land.ts';
import { screenAt, sunAt, waterAt } from './render/view.ts';
import { daylight } from './sim/sun.ts';
import { Follow } from './sim/follow.ts';
import type { CamMode, View } from './render/view.ts';
import { ChartMap } from './ui/map.ts';
import { Shore, rideOf } from './sim/shore.ts';
import { Cheats, Combo, Gate, STEPS } from './sim/cheats.ts';
import type { Dir } from './sim/cheats.ts';
import { drawCheats, tapsOpen } from './ui/cheats.ts';
import { JumpButton } from './ui/jump.ts';
import { FREE_CHARGE, FREE_MEND, Purse, START_CASH, berthAt, chargeCost, nearestMarina, repairCost, stationAt, stations, towTo } from './sim/stations.ts';
import { BOAT_PRICES, Garage, PAINT_COST, STARTER_BOAT, upgradeById } from './sim/upgrades.ts';
import type { EnsignId, UpgradeId } from './sim/upgrades.ts';
import { buildIncidentDossier } from './sim/incidents.ts';
import type { IncidentDossier } from './sim/incidents.ts';
import { COVERED, DAY as POLICY_DAY, premium, share } from './sim/insurance.ts';
import { MarinaModal } from './ui/marina.ts';
import type { MarinaTab } from './ui/marina.ts';
import { drawCharacter, fresh, zoomOf } from './ui/character.ts';
import { OFFER, Rides, heads, listed, partyName, waiting, worth } from './sim/rides.ts';
import { Deckster } from './sim/deckster.ts';
import { LocationEggs, hornReply } from './sim/eggs.ts';
import { Shipwrecked, offshore } from './sim/shipwrecked.ts';
import { Gigs, unmanned } from './sim/gigs.ts';
import { CLEAN_DOCK_BONUS, Logbook, encodeTransfer, rankFor } from './sim/progress.ts';
import { Career, PAGE_KEY, RoomGame, excuse } from './career.ts'; import type { Meta as SlotCard } from './career.ts';
import { isCareerKey, isPerPlace, listSlots, livePlayed, mostRecentSlot } from './sim/slots.ts';
import type { SlotId, SlotStorage, StoreKey } from './sim/slots.ts';
import { PauseMenu } from './ui/pause.ts';
import { PhotoMode, drawLogbook } from './ui/logbook.ts';
import { player } from './sim/look.ts';
import { Lens, tellStory } from './ui/story.ts';
import { CAMERAS } from './sim/cameras.ts';
import { BlindSpot, SIDE_CAM } from './sim/blindspot.ts';
import { Lens as Glass } from './sim/fisheye.ts';
import { TALL, WIDE } from './sim/picture.ts';
import { Police } from './sim/police.ts';
import { WISHES, skyKn } from './sim/weather.ts';
import { crippled, safeKn } from './sim/damage.ts';
import { label } from './sim/traffic.ts';
import { DAY, DAY_PRICE, FREE_DAYS, Subscription } from './sim/subscription.ts';
import { carry, read, restore, save } from './sim/save.ts';
import { knit } from './ui/knit.ts';
import { HuntPages } from './ui/hunt.ts';
import { SALESMAN } from './sim/hunt.ts';
import { BoatScreen, roomForMap } from './ui/screen.ts';
import { PATIENCE, pictureGone, watchPicture } from './ui/revive.ts';
import { beat, depthTone, See } from './ui/see.ts';
import { Schlooper } from './ui/schlooper.ts';
import { Lockdown } from './ui/lockdown.ts';
import { Alerts } from './ui/alerts.ts';
import { Chats } from './ui/chats.ts';
import { Quiet } from './ui/quiet.ts';
import { drawChangelog } from './ui/changelog.ts';
import { Panel, icon } from './ui/controls.ts';
import { Pads, arrowTo, pagesOf } from './ui/pad.ts'; import type { Scope } from './ui/pad.ts';
import { B, brandOf, doingIn, readPrefs } from './ui/padmap.ts'; import type { Action } from './ui/padmap.ts'; import { spoken } from './ui/padmap.ts'; import { Prompts, drawPad, notAsking } from './ui/padhints.ts'; import { Sense } from './ui/sense.ts'; import type { Hid } from './ui/dslink.ts'; import type { Hint, PadPage } from './ui/padhints.ts';
import { Swipes } from './ui/swipes.ts';
import { Mind } from './ui/mind.ts';
import { Trips } from './ui/trips.ts';
import { awaken, newborn } from './sim/brain.ts';
import { createLearner } from './sim/learner.ts';
import { PLACES, keyFor, placeInfo } from './places.ts';
import { PLACE, choosePlace } from './ui/places.ts';
import { ambient, chime, hush, onRumble, readMix, readVolume, sample, setBoatSound, setMix, setPlain, setSound, setVolume, wake } from './ui/sound.ts';
import { crewUI } from './ui/crew.ts';
import { Fleet, freeDock, validRoom } from './fleet.ts';
import { Jinx, jinxed } from './sim/jinx.ts';
import { Earshot, QUIET } from './sim/earshot.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const text = (id: string, v: string) => { const e = $(id); if (e && e.textContent !== v) e.textContent = v; };
const app = $('app'), root = document.documentElement, q = new URLSearchParams(location.search);
const here = placeInfo(PLACE), key = (k: StoreKey) => (isPerPlace(k) ? keyFor(here, k) : k);
/** The browser's storage. Writing throws when it is full, and whoever writes has to answer for that. */
const rawStorage: SlotStorage = {
  getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => localStorage.setItem(k, v),
  removeItem: (k) => { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};
/** A room with other players. Everybody starts fresh in it, in a game apart from their own (`RoomGame`). A page loaded again in the same tab goes on with it. */
const room = q.get('room') ?? '', inRoom = validRoom(room) && here.ready, berthed = `${here.id}:${room}`, session = (() => { try { return sessionStorage; } catch { return null; } })();
const roomGame = inRoom ? new RoomGame(session, session?.getItem('room') === berthed, rawStorage.getItem('me')) : null, live: SlotStorage = roomGame ?? rawStorage;
/** The game being played, and the only way to another one (career.ts). `pen` is how it reaches the game once there is one. Everything of the game goes through `store.set`, which is silent once the page has been left. */
const pen = { write: () => {}, meta: (): SlotCard => ({ placeId: here.id, placeName: here.name, boatId: STARTER_BOAT, boatName: '', cash: 0, moneyOn: true, rank: '', odoNm: 0, ownedBoats: 1, harbors: 0, dockName: '' }), ended: () => false, room: () => false, lost: () => {}, failed: () => {} };
const career = new Career({
  storage: live, write: () => pen.write(), meta: () => pen.meta(), ended: () => pen.ended(), room: () => pen.room(), lost: () => pen.lost(), failed: () => pen.failed(),
  go: (place, params) => {
    const u = new URL(location.href); for (const k of ['from', 'to', 'go', 'place', 'title', 'newgame', 'boat', 'room', 'seed', 'hour', 'day', 'rate', 'weather', 'gig', 'egg', 'deckster']) u.searchParams.delete(k); // whatever a link had set up is for the game it opened
    u.searchParams.set('place', place); for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v); location.replace(u.href); // not a page to come back to with Back
  },
});
const store = { get: (k: StoreKey) => (isCareerKey(k) ? live : rawStorage).getItem(key(k)), set: (k: StoreKey, v: string) => { if (isCareerKey(k)) career.set(k, key(k), v); else try { rawStorage.setItem(key(k), v); } catch { /* only a setting */ } } };
// Links can also set the pace, the weather, the boat or a guest, for trying things out. In a room with other players that would not be fair.
if (inRoom) for (const k of ['rate', 'weather', 'boat', 'gig', 'egg', 'deckster']) q.delete(k);
/** Also when the page was loaded again before the story was over. */
const isNewGame = q.get('newgame') === '1' || (q.get('title') === '0' && !q.has('to') && !inRoom && career.slot !== null && !livePlayed(rawStorage));
if (isNewGame) {
  try { const u = new URL(location.href); u.searchParams.delete('newgame'); history.replaceState(null, '', u.href); } catch { /* ignore */ }
}

// The knitted name greets you while the place loads and stays for the title screen. Links that already say where to go skip it.
const titled = q.get('title') !== '0' && !q.has('to') && !isNewGame && !inRoom, wordmark = () => { const wide = innerWidth > innerHeight; try { knit($<HTMLCanvasElement>('knit'), wide ? [{ text: "SOCK BOY'S", rows: 17 }, { text: 'BOAT ADVENTURE', rows: 10 }] : [{ text: "SOCK BOY'S", rows: 17 }, { text: 'BOAT', rows: 13 }, { text: 'ADVENTURE', rows: 13 }], Math.min(innerWidth - 32, wide ? Math.min(620, innerWidth * 0.46, innerHeight * 0.95) : 460)); } catch (e) { boot.note(e); /* only the lettering */ } }; if (!titled) career.play();
if (!titled) { $('lmsg').textContent = `Loading ${here.name}`; } // the title belongs to the whole game, so it names no place
wordmark(); void document.fonts.load("850 40px 'Inter Variable'").then(wordmark, () => { /* the plain letters do */ }); addEventListener('resize', () => { if (!$('load').classList.contains('done')) wordmark(); });

// How much to draw, settled before anything is: a weak machine starts light instead of stuttering first.
const graphics = readSaved(store.get('graphics')); { const asked = readSaved(JSON.stringify({ choice: q.get('graphics') })).choice; if (asked !== 'auto') graphics.choice = asked; drawing.level = startLevel(graphics, graphics.choice === 'auto' ? probe(needsTest(graphics)) : { gpu: '', touch: false, cores: 0, memory: 0 }); }
// A page that closed by itself gives something up this time.
const picked = drawing.level, eased = easier(picked, boot.deaths, matchMedia('(pointer: coarse)').matches, oneCopy.on = isApple()), told = gaveUp(eased, picked); drawing.level = eased.level; drawing.thrift = eased.thrift; if (boot.last && !eased.stop) boot.say(told);
drawing.crisp = !eased.plain && crispLight(drawing.level, picked, graphics, () => probe(false)); boot.level = `${drawing.thrift ? `lean ${drawing.thrift} ` : drawing.crisp ? 'sharp ' : ''}${drawing.level}`;
const tuning = readTuning(store.get('tuning')), lower = () => drawing.level !== 'full'; document.documentElement.dataset.gfx = drawing.level;
// The film behind the title, and the boat you were last in, if she is still yours.
const initGarage = new Garage(store.get('garage'));
const newToBoats = store.get('garage') === null; // from before boats could be bought
const initOwned: BoatId[] = BOATS.filter((b) => initGarage.canUseBoat(b.id, false)).map((b) => b.id);
let chosenBoat: BoatId = boatById(q.get('boat') ?? store.get('boat') ?? STARTER_BOAT).id;
if (!q.has('boat') && !initOwned.includes(chosenBoat)) chosenBoat = initOwned[0] ?? STARTER_BOAT;
let startScreen: StartScreen | null = null, onBoatPick: ((id: BoatId) => void) | null = null;
if (titled) {
  startScreen = new StartScreen($<HTMLVideoElement>('film'), drawing.level);
  if (!boot.deaths) startScreen.start(); // no film either where the page has closed by itself
  const hold = $('tfilm'), show = (held: boolean) => { hold.setAttribute('aria-pressed', String(held)); hold.querySelector('use')!.setAttribute('href', held ? '#i-play' : '#i-pause'); };
  hold.hidden = !startScreen.moves || boot.deaths > 0; if (store.get('film') === '0') show(startScreen.hold(true));
  hold.onclick = () => { if (!startScreen) return; const held = startScreen.hold(); store.set('film', held ? '0' : '1'); show(held); };
}

const phone = matchMedia('(pointer: coarse)').matches, wantReal = () => !eased.plain && q.get('view') !== 'simple' /* Simple View is for the boat's own screen; a link can still ask for nothing else */;
const simpleCode = () => import('./render/simple.ts').then((m) => m.SimpleView); // each way of drawing loads only when it's wanted
let drawer: THREE.WebGLRenderer | null = null; const renderer = () => (drawer ??= new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('viz'), antialias: phone ? drawing.level === 'light' : !lower() || !wantReal(), powerPreference: 'high-performance' }));
interface Scenery { city: CityData; /** Its streets, where it has them. */ town: (w: World) => City | null; photo: THREE.Texture; make: (sim: Sim) => Promise<RealView> }
let sceneryP: Promise<Scenery> | null = null, mapP: ReturnType<typeof load> | null = null;
const scenery = () => (sceneryP ??= (async () => {
  boot.begin('land');   const get = async (f: string) => { const r = await fetch(`./data/${f}`); if (!r.ok) throw new Error(`${f} ${r.status}`); return r; };
  const code = import('./render/real/real.ts'), prep: Promise<Prep> = code.then((m) => during('graphics', async () => new m.Prep(renderer(), startHour(), lower(), chosenBoat))); void Promise.all([mapP, prep]).then(([w, p]) => { if (w) p.sea(w.world); }).catch(() => { /* the main load reports it */ }); const [m, p, city, streets, photo] = await Promise.all([code, prep, get(here.city).then((r) => r.arrayBuffer()).then(gunzip).then(async (b) => (await code).unpackCity(b)), here.streets ? get(here.streets).then((r) => r.arrayBuffer()).then(gunzip).then(unpackStreets).catch(() => null) : null /* the town does without */, get(lower() ? here.landSmall : here.land).then((r) => r.blob()).then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })).then(async (i) => { const pr = await prep, maxTex = pr.r.capabilities.maxTextureSize || 4096, fit = fitImageSize(i.width, i.height, lower() ? Math.min(drawing.thrift === 2 ? 1024 : 4096, maxTex) : maxTex); let img = i; if (fit) { img = await createImageBitmap(i, { resizeWidth: fit[0], resizeHeight: fit[1], resizeQuality: 'high' }); i.close(); } const t = new THREE.Texture(img); pr.photo(t, lower()); return t; })]); boot.end('land');
  const warm = () => p.warm();
  void warm(); let made: City | null = null; const town = (w: World) => (made?.world === w ? made : (made = streets && new City(w, streets, city))); return { city, town, photo, make: async (sim: Sim) => { p.sea(sim.world); await during('graphics', warm); const v = new m.RealView(renderer(), sim, city, photo, lower(), p, town(sim.world)); v.setBoat(sim.spec.id); const box = $('stage').getBoundingClientRect(); await v.ready(box.width, box.height); return v; } };
})().catch((e) => { sceneryP = null; throw e; }));

const startHour = () => { const raw = q.get('hour') ?? store.get('hour'), n = raw === null ? 18.35 : Number(raw); return clamp(Number.isFinite(n) ? n : 18.35, 0, 24); };

/** Moves the loading bar on, never back, and says what is happening. */
function loaded(pc: number, what = '') { const p = $('lprog'), v = Math.max(Number(p.getAttribute('aria-valuenow')), Math.round(pc)); p.setAttribute('aria-valuenow', String(v)); boot.at(v); $('lbar').style.width = `${v}%`; if (what) $('lmsg').textContent = what; }

/** Downloads the map and has a worker unpack it; the same worker then plans routes. */
async function load(): Promise<{ world: World; plan: PlanFn }> {
  const wk = new Worker(new URL('./planner.worker.ts', import.meta.url), { type: 'module' });
  try {
    boot.begin('map'); const [meta, bin] = await Promise.all([fetch(`./data/${here.map}`).then((r) => { if (!r.ok) throw new Error(`map ${r.status}`); return r.json() as Promise<Meta>; }), (async () => {
      const r = await fetch(`./data/${here.bin}`); if (!r.ok || !r.body) throw new Error(`map ${r.status}`); const total = Number(r.headers.get('content-length')) || 1_700_000, rd = r.body.getReader(), parts: Uint8Array[] = []; let n = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; loaded(Math.min(70, (n / total) * 70)); }
      return new Blob(parts as BlobPart[]).arrayBuffer();
    })()]);
    boot.end('map'); boot.begin('unpack'); loaded(74, wantReal() ? 'Loading the scenery' : 'Reading the chart');
    const g = await new Promise<{ z: Int16Array; cur: Int8Array; clear: Uint8Array; reach: Uint8Array; open: Uint8Array }>((ok, no) => { wk.onmessage = (e) => (e.data.error ? no(new Error(e.data.error)) : ok(e.data)); wk.onerror = (e) => no(new Error(e.message || 'worker')); wk.postMessage({ meta, bin }, [bin]); });
    const world = new World(meta, g.z, g.cur, g, g.open); boot.end('unpack'); return { world, plan: workerPlanner(wk) };
  } catch (e) {
    wk.terminate();
    throw e;
  }
}

function workerPlanner(wk: Worker): PlanFn {
  const wait = new Map<number, (p: number[] | null) => void>(); let id = 0;
  wk.onerror = () => { for (const fn of wait.values()) fn(null); wait.clear(); };
  wk.onmessage = (e: MessageEvent<{ id: number; path: number[] | null }>) => { wait.get(e.data.id)?.(e.data.path); wait.delete(e.data.id); };
  return (...a) => new Promise((ok) => { wait.set(++id, ok); wk.postMessage({ id, q: a }); });
}

let prompt: (Event & { prompt(): Promise<void> }) | null = null;
const install = async () => { await prompt?.prompt(); prompt = null; };

async function start({ world, plan }: { world: World; plan: PlanFn }, land: Scenery | null) {
  const rawSeed = q.get('seed'), seed = rawSeed !== null && Number.isFinite(Number(rawSeed)) ? Number(rawSeed) : (Math.random() * 1e6) | 0;
  const garage = new Garage(store.get('garage'));
  const sim = new Sim(world, { seed, weather: true, hazards: 1, boat: chosenBoat, plan }), ap = sim.ap;
  sim.setGarage(garage);
  const home = world.meta.places.find((p) => p.n === (q.get('from') ?? store.get('last') ?? here.start) && p.mode === 'dock') ?? world.meta.places[0]; sim.startAtBerth(berthAt(world, home.x, home.y, 450, sim.berthBlockers(), sim.spec) ?? findBerths(world, home.x, home.y, 450, 1)[0]);
  if (q.get('from') === 'wreck') { const o = offshore(world); if (o) { sim.moored = null; Object.assign(sim.boat, o); } }
  if (!garage.homePort) { garage.setHomePort(home.n); store.set('garage', garage.save()); }
  // The trip carries on where it was left. A link that sets up a trip of its own neither reads the saved one nor writes over it.
  const law = new Police(), keep = !['from', 'to', 'seed'].some((k) => q.has(k)), saved = keep ? read(store.get('trip'), world) : null; if (keep && !saved) carry(sim, store.get('trip'), PLACES.map((p) => p.name), law); let resume = !!saved && restore(sim, saved, law); if (!q.has('boat') && sim.spec.id !== chosenBoat) { chosenBoat = sim.spec.id;  } else if (q.has('boat')) { sim.setBoat(chosenBoat); } if (saved?.boat && newToBoats) { garage.grantBoat(sim.spec.id); store.set('garage', garage.save()); } let asleep = titled && !!saved && !sim.moored && !sim.over; // out on the water, she waits for the title screen
  const sky = sim.weather!, link = WISHES.find((w) => w === q.get('weather')) ?? 'changing'; let bolts = sky.flashes; if (link !== 'changing') sky.ask(link, sim.boat.x, sim.boat.y, true);
  const touch = phone, vizC = $<HTMLCanvasElement>('viz'), mapC = $<HTMLCanvasElement>('map'), stage = $('stage'), map = new ChartMap(mapC, sim), miniC = $<HTMLCanvasElement>('mini'), mini = new ChartMap(miniC, sim, true);
  let real: RealView | null = null, simple: SimpleView | null = null, Simple: Awaited<ReturnType<typeof simpleCode>> | null = null, viz!: View, camMode: CamMode = 'chase', loadingReal: Promise<void> | null = null;
  if (land) try { real = await during('build', () => land!.make(sim)); real.dress(player(store.get('me'))); real.setCosmetics(garage.cosmeticsFor(sim.spec.id)); real.tune(tuning); } catch (e) { console.error(e); boot.note(e); } if (!real) Simple = await simpleCode();
  const ears = new Earshot(world); let heard = QUIET; if (land) ears.town(land.city); setPlain(light());
  const alerts = new Alerts($('alert'), $('glow')), lockdown = new Lockdown($('alert')), trips = new Trips(sim, store.get, store.set);
  const /** The world everybody in the room has, once the server tells of it. */ shared = new Follow(sim);
  /** The room this browser tab is in, so reloading the page carries on from where she was. */
  const tab = { get: () => { try { return sessionStorage.getItem('room') ?? ''; } catch { return ''; } }, set: (v: string) => { try { sessionStorage.setItem('room', v); } catch { /* private mode */ } } };
  const again = { name: '', dock: '' }; let reloaded = !!saved && tab.get() === berthed; if (!inRoom) tab.set('');
  let fleet: Fleet | undefined, crew: ReturnType<typeof crewUI> | undefined;
  /** Out of the room, for good: the game played in it ends with it, and the title has her own. */
  function leaveRoom() {
    fleet?.leave();
    fleet = map.fleet = mini.fleet = undefined;
    deckGun?.remove();
    deckGun = undefined;
    crew?.remove();
    crew = undefined;
    tab.set('');
    career.exit(rawStorage.getItem('place') ?? here.id);
    roomGame?.clear();
  }
  let fleetViews: import('./render/fleet.ts').FleetViews | undefined, deckGun: import('./ui/gun.ts').DeckGun | undefined, gunWords: typeof import('./ui/gun.ts').gunHelp | undefined;
  if (inRoom) {
    const endpoint = new URL('/sail', location.href);
    endpoint.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    endpoint.search = new URLSearchParams({ room, place: here.id }).toString();
    fleet = new Fleet(endpoint, message => alerts.show('Multiplayer', message, 'blue'));
    map.fleet = mini.fleet = fleet;
    fleet.onWorld = (news, me, at) => shared.hear(news, me, at); fleet.act = (me) => shared.act(me);
    fleet.onDock = (name) => startAt(name);
    fleet.onHit = (from, blow) => { if (!asleep) sim.struck(from, blow); };
    fleet.onTime = (t, at, first) => sim.mates.clock.hear(t, at, first); fleet.reckon = (heard) => { sim.mates.sync(heard); return sim.mates.drawn(acc / DT); };
    void import('./render/fleet.ts').then(m => { fleetViews = new m.FleetViews(); });
    void import('./ui/gun.ts').then(m => { if (!fleet) return; gunWords = m.gunHelp; deckGun = new m.DeckGun({ sim, fleet, stage, canvas: $('viz'), ready: (to, o, done) => { if (real && to === real.scene) real.ahead(o, done); else done(); }, say: (title, text, tone, ms) => alerts.show(title, text, tone, ms), away: () => asleep }); });
    addEventListener('pagehide', e => { if (!e.persisted) fleet?.leave(); });
  }

  /** In a room with other players: time runs at one speed for everybody, nobody can stop it, and most of the hidden page is off. */
  const together = () => !!fleet?.together;
  let givenUp = false;
  let wasTogether = false; const downed = new Set<number>();
  const meetRoom = () => {
    if (shared.on && (!together() || shared.stale(performance.now()))) shared.leave();
    if (fleet && !together() && !givenUp) { givenUp = true; alerts.show(fleet.status === 'Session full' ? 'This room is full' : 'This room doesn\u2019t answer', 'Back to the title in a moment', 'blue', 6000); setTimeout(() => { if (fleet) leaveRoom(); }, 4000); }
    const yes = together(), all = yes ? fleet!.players : []; if (!all.length) sim.mates.sync(all);
    for (const p of all) if (p.lost !== downed.has(p.id)) { if (p.lost) { downed.add(p.id); alerts.show(`${p.name} is out of action`, 'Back at a marina soon', 'plain', 4000); } else downed.delete(p.id); }
    for (const { mate, x, y, vx, vy } of sim.mates.list) if (mate.slap) { const k = mate.slap, dx = x - sim.boat.x, dy = y - sim.boat.y, d = Math.hypot(dx, dy); mate.slap = 0; if (d > 500 || paused) continue; chime.slam((0.3 + k * 0.7) * (1 - d / 520), clamp((dx * Math.cos(sim.boat.h) - dy * Math.sin(sim.boat.h)) / 60, -1, 1)); if (viz === real) real!.spatter(x, y, k * 0.8, vx, vy); }
    if (yes === wasTogether) return; if (!yes) saveGarage();
    wasTogether = yes; sim.mates.on = cheats.shared = yes; sim.mates.send = yes ? (to, t) => fleet?.hit(to, t) : null; if (!yes) sim.mates.clear();
    document.body.classList.toggle('together', yes); useCheats(); redrawTab('Cheats'); setRate(1); if (yes && paused) setPause(false); bank();
  };
  /** Everyone in a room pays for insurance by the day, for the boat they are sailing. `dt` is by the clock on the wall. */
  const insure = (dt: number) => {
    const c = garage.policy; if (!fleet?.id || !purse.on || sim.over || asleep) return;
    if (c.tick(dt, BOAT_PRICES[sim.spec.id])) { if (purse.cash < c.due) { chime.notice(); alerts.show('Insurance not paid', `You owe ${usd(c.due)}. It comes out once you have it`, 'blue', 6000); } saveGarage(); redrawTab('Trips'); }
    if (c.due > 0 && purse.cash >= c.due) { const n = c.due; c.due = 0; purse.bill(n, 'insurance'); bank(); saveGarage(); alerts.show('Insurance paid', `${usd(n)} for a day in ${here.name}. Now ${usd(policyRate())} a day`, 'plain', 5000); redrawTab('Trips'); }
  };
  /** One name gets a rough welcome in a room. It goes with the room. */
  let jinx: Jinx | null = null;
  const pester = (dt: number) => {
    if (!fleet || !together() || !jinxed(fleet.name)) { if (jinx) jinx = sim.quirk = null; return; }
    jinx ??= new Jinx(); sim.quirk = jinx.helm; if (!fleet.id || sim.over || asleep) return;
    const p = jinx.tick(dt, { cash: purse.on ? purse.cash : 0, steering: !ap.engaged && !sim.moored && !sim.tying && !sim.anchor && !sim.ashore && sim.speedKn > 4 }); if (!p) return;
    if (p.kind === 'hello') { chime.squeak(); alerts.show('Oh. It\u2019s you, Ahsok', 'The sea remembers', 'blue', 6000); }
    else if (p.kind === 'squeak') { chime.squeak(); alerts.show('Your horn went off by itself', 'Everyone looked', 'plain', 3500); }
    else if (p.kind === 'pull') alerts.show('The boat wants to go this way', 'It won\u2019t say why', 'plain', 3000);
    else if (p.kind === 'tax') { purse.bill(p.cost, 'being Ahsok'); bank(); chime.notice(); alerts.show(p.title, `${usd(p.cost)}. ${p.sub}`, 'plain', 4500); }
    else chats.take([{ who: p.who, text: p.text }]);
  };
  const policyRate = () => premium(BOAT_PRICES[sim.spec.id], garage.policy.accidents);
  type Mode = 'reality' | 'map' | 'calm'; let mode: Mode = 'reality', back: Mode = 'reality';
  let paused = false, rate = clamp(Number(q.get('rate')) || 1, 1, 4), hour = startHour(), dark = false, evN = 0, arrivedAt: { name: string; t: number } | null = null, legLen = 1;
  const flag = (k: StoreKey, d = true) => { const v = store.get(k); return v === null ? d : v === '1'; }, setFlag = (k: StoreKey, v: boolean) => store.set(k, v ? '1' : '0');

  // ---- view, camera, time of day ----
  // The clock runs with the simulation, faster than life so a day goes by as you play. Speeding time up stops helping it past 4x, or the sky would flicker.
  const DAYS = [['24', '24 min'], ['60', '1 hour'], ['1440', 'Real time'], ['0', 'Stopped']] as const; type DayLen = (typeof DAYS)[number][0]; let dayLen: DayLen = DAYS.find(([k]) => k === (q.get('day') ?? store.get('day')))?.[0] ?? '24';
  let hourT = sim.t, painted = hour, kept = hour; const daySpeed = () => (dayLen === '0' ? 0 : 1440 / Number(dayLen)), realTime = () => dayLen === '1440' && !shared.on;
  /** Her own time of day, kept while she goes by the room's. */ let ownHour: number | null = null;
  const passTime = () => {
    if (shared.on) { ownHour ??= hour; hourT = sim.t; if (posing || photo.active) return; hour = shared.hour; viz.setHour(hour); if (Math.abs(hour - painted) > 0.04) paint(); return; }
    if (ownHour !== null) { const h = ownHour; ownHour = null; setHour(h); }
    const d = sim.t - hourT; hourT = sim.t; if (posing || photo.active || d <= 0 || d > 60) return; hour = (hour + (d / 3600) * daySpeed() * (realTime() ? 1 : Math.min(1, 4 / rate)) / sim.pace) % 24; viz.setHour(hour); if (Math.abs(hour - painted) > 0.04) paint(); if (Math.abs(hour - kept) > 0.25) { kept = hour; store.set('hour', hour.toFixed(2)); } };
  const clockAt = (s = 0) => { const h = (((hour + s / 3600) % 24) + 24) % 24; return `${((Math.floor(h) + 11) % 12) + 1}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
  const paint = (instant = false) => {
    painted = hour; const up = sunAt(hour)[1], light = up > 0.1, bright = light && ((viz !== real && mode === 'reality') || (mode === 'map' && !map.sat)); dark = up < 0.08; root.dataset.theme = bright ? 'day' : 'night'; root.dataset.view = viz === real ? 'real' : 'simple'; root.dataset.sky = light ? 'day' : 'night'; map.theme(light ? 'day' : 'night'); mini.theme(bright ? 'day' : 'night'); viz.setHour(hour, instant); $('bskyi').setAttribute('href', light ? '#i-sun' : '#i-moon');
  };
  const setHour = (h: number) => { if (shared.on) return; hour = h % 24; hourT = sim.t; store.set('hour', String(h)); paint(); };
  const TIMES = [['Dawn', 6.05], ['Day', 13.5], ['Sunset', 18.35], ['Night', 22]] as const;
  const CAMS = [['chase', 'Chase'], ['helm', 'Helm'], ['orbit', 'Cinematic'], ['top', 'Overhead']] as const, setCam = (m: CamMode) => { camMode = m; viz.setCam(m); };
  /** How the boat's own screen draws what is around her: as her cameras see it, or as plain shapes. */
  type Look3 = 'real' | 'simple'; let style: Look3 = store.get('view') === 'simple' ? 'simple' : 'real'; const onScreen = (): Look3 => (real ? style : 'simple');
  const setStyle = async (k: Look3) => { style = k; store.set('view', k); if (screen.stage === 'on') { await showView(onScreen()); screen.refit(); } panel.redraw(); };
  /** The clear schematic view, made the first time anything wants it. */
  const getSimple = async () => {
    try { Simple ??= await simpleCode(); } catch (e) { console.error(e); return null; }
    if (!simple) { simple = new Simple(renderer(), sim, touch, sim.spec.id); simple.setCosmetics(garage.cosmeticsFor(sim.spec.id)); simple.rides = rides; showFlags(); } return simple;
  };
  const showView = async (k: Look3) => {
    if (k === 'real' && !real) {
      if (!loadingReal) {
        alerts.show('Loading Reality View', '', 'plain', 20_000);
        loadingReal = (async () => {
          try {
            land = await scenery();
            ears.town(land.city); if (sim.coast) sim.setLand(coast()); if (sim.jump.on) sim.jump.land = coast();
            real = await land.make(sim); real.tune(tuning);
            real.dress(player(store.get('me')));
            real.setBoat(sim.spec.id);
            real.setCosmetics(garage.cosmeticsFor(sim.spec.id));
            setSat(flag('sat'));
            alerts.clear();
          } catch (e) {
            console.error(e);
            alerts.show('Reality View unavailable', 'It didn\u2019t load. Try again later.');
          } finally {
            loadingReal = null;
          }
        })();
      }
      await loadingReal;
      if (!real) return;
      showFlags();
    }
    if (k === 'simple' && !(await getSimple())) { alerts.show('Simple view unavailable', 'It didn\u2019t load. Try again later.'); return; }
    if (viz && (k === 'real' ? real! : simple!) !== viz) viz.survey(null); viz = k === 'real' ? real! : simple!; viz.artifact(hunt.hunt.open, true); $('tags').replaceChildren(); tagEl.clear(); spotKey = ''; viz.spots = []; viz.pin = pick ? [pick.x, pick.y] : null; viz.setCam(camMode); paint(true); fit(); panel.redraw();
  };
  // ---- how much is drawn ----
  let swapping = false, rest: { n: number; ms: number } | null = null, rested = false, usual = 1 / 60;
  /** Changes how much is drawn, on the spot: the last picture stays up, with the world held still, while the new view is made. */
  const setLevel = async (l: Level) => {
    if (l === drawing.level || swapping || loadingReal || posing) return; const old = real, showing = !!old && viz === old, held = paused; swapping = showing; if (showing) setPause(true);
    if (old) { real = null; old.dispose(); } drawing.level = root.dataset.gfx = l; drawing.thrift = l === 'balanced' && oneCopy.on ? 1 : 0; drawing.crisp = crispLight(l, l, graphics, () => probe(false)); land = sceneryP = null; rested = false;
    if (old) try { await showView('real'); if (!real) await showView('simple'); if (screen.stage === 'on') { await showView(onScreen()); screen.refit(); } } finally { swapping = false; if (showing) setPause(held); }
  };
  const chooseGraphics = (c: Choice) => { boot.forget(); graphics.choice = c; delete graphics.found; delete graphics.gpu; store.set('graphics', JSON.stringify(graphics)); return setLevel(c === 'auto' ? startLevel(graphics, probe()) : c); };
  const gfxPage: GraphicsPage = { tuning, level: () => drawing.level, choice: () => graphics.choice, choose: chooseGraphics, view: () => (real ? 'real' : 'simple'), apply: () => { store.set('tuning', JSON.stringify(tuning)); real?.tune(tuning); }, redraw: () => { redrawTab('Display'); if (pauseMenu.currentView === 'graphics') pauseMenu.draw(); } };
  /** When even the last economies were not enough: draws nothing for a moment to see whether the drawing really is what takes the time (and not a screen or a battery saver that only shows 30 a second), and if so moves down a level for good. True while it looks. */
  const tooMuch = (dt: number): boolean => {
    if (!real?.tired || rested || viz !== real || paused || graphics.choice !== 'auto') { rest = null; return false; } const next = below(drawing.level); if (!next) { rested = true; return false; }
    rest ??= { n: 0, ms: 0 }; if (++rest.n > 2) rest.ms += dt; if (rest.n < 12) return true; const quick = rest.ms / 10 < usual * 0.75; rest = null; rested = true;
    if (quick) { graphics.found = next; graphics.gpu = probe(false).gpu; store.set('graphics', JSON.stringify(graphics)); void setLevel(next).then(() => alerts.show('Lighter graphics', 'This device was struggling. You can change it back under Display.', 'plain', 7000)); } return quick;
  };
  // ---- an even beat, and a list of what was late ----
  const ticks = new Metronome(), late = new Stutters(), copyStutters = async () => {
    const t = late.report(`Sock Boy's Boat Adventure ${CHANGELOG[0].v}, ${here.name}, ${viz === real ? drawing.level : 'simple'} graphics${/look=(\w+)/.exec(location.search)?.[0] ? ` (${/look=(\w+)/.exec(location.search)![0]})` : ''}, self-driving ${ap.engaged ? 'on' : 'off'}, screen ${Math.round(1000 / ticks.period)} a second, ${innerWidth} by ${innerHeight} at ${devicePixelRatio}, sharpness ${real ? Math.round((real.scale / devicePixelRatio) * 100) : 100}%, ${navigator.userAgent}`);
    try { await navigator.clipboard.writeText(t); alerts.show('Copied', 'Paste it wherever you want to pass it on.', 'plain', 4000); } catch { prompt_(t); }
  }, prompt_ = (t: string) => { const d = document.createElement('textarea'); d.value = t; d.readOnly = true; d.style.cssText = 'position:fixed;inset:10%;z-index:99;width:80%;height:80%;font:12px/1.4 monospace'; d.onblur = () => d.remove(); document.body.append(d); d.focus(); d.select(); };
  const showFlags = () => { if (real) real.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; const f = { labels: flag('labels'), sensing: flag('sensing') }; if (real) real.show = f; if (simple) simple.show = f; };
  const setMode = (m: Mode) => {
    if (m === 'map' && screen.stage !== 'on') { screen.enter(() => setMode('map')); return; } /* the chart is a page of the boat's screen */ if (m === 'calm' && mode !== 'calm') back = mode; mode = m; app.dataset.mode = m; $('nav').hidden = m !== 'map'; if (m === 'map') split = false; if (m === 'calm') closeOverlays(); else { closeSearch(); hidePick(); } const toMap = m === 'reality'; $('bmapi').setAttribute('href', toMap ? '#i-map' : '#i-road'); $('bmap').lastElementChild!.textContent = toMap ? 'Map' : 'Reality'; $('bmap').setAttribute('aria-label', toMap ? 'Map' : 'Reality'); paint(); fit(); if (m === 'map') map.redraw();
  };
  // ---- what the self-driving sees, in the corner of the driving view ----
  const see = new See($<HTMLCanvasElement>('vis'), store.get('see') === 'map' ? 'map' : 'view', beat(phone, lower()), {
    make: getSimple, renderer, hour: () => hour, able: () => !!real && drawing.level !== 'light' && viz === real && !real.tired && !sim.ashore, // it knows the water, not the streets
    up: () => mode === 'reality' && screen.stage === 'off' && !swapping && !posing && !sim.over && !document.body.classList.contains('titled') && $('load').classList.contains('done'),
  });
  // ---- the side camera, in the same corner, while she moves over ----
  const spot = new BlindSpot(), blind = $('blind'), pane = blind.firstElementChild as HTMLCanvasElement, paneG = pane.getContext('2d', { alpha: false })!, paneIm = new ImageData(pane.width, pane.height), glass = new Map<string, Glass>();
  const glance = (dt: number, now: number) => {
    const up = flag('blind') && mode === 'reality' && screen.stage === 'off' && !swapping && !posing && !sim.over && !document.body.classList.contains('titled') && $('load').classList.contains('done'), side = up ? spot.tick(sim, dt) : (spot.side = 0); if (blind.hidden !== !side) blind.hidden = !(see.covered = !!side); if (!side) return;
    const i = side < 0 ? SIDE_CAM.port : SIDE_CAM.starboard, key = `${i} ${sim.spec.id}`; let lens = glass.get(key); if (!lens) glass.set(key, (lens = new Glass(CAMERAS[i], pane.width, pane.height, sim.spec))); const was = seen, p = sim.eyes.glance(i, world, sim.boat, sim.traffic.list, now, phone || lower() ? 10 : 20); seen = `${key} ${p.n}`;
    const tone = spot.gap < 10 ? 'red' : spot.gap < 30 ? 'amber' : 'plain', say = `${side < 0 ? 'Port' : 'Starboard'} side${spot.gap < 30 ? `, ${Math.max(1, Math.round(spot.gap))} m` : ''}`, cap = blind.lastElementChild!; if (blind.dataset.tone !== tone) blind.dataset.tone = tone; if (cap.textContent !== say) cap.textContent = say;
    if (seen !== was) { lens.draw(p, paneIm.data, sim.eyes.light); paneG.putImageData(paneIm, 0, 0); }
  }; let seen = '';
  const flip = () => { see.want = see.shown === 'view' ? 'map' : 'view'; store.set('see', see.want); chime.tap(); fit(); hud(); };
  // ---- the boat's own screen ----
  let holding = false, letGo = false, split = false; const loose = () => !ap.engaged && !sim.moored && !sim.anchor && !sim.tying && !sim.over;
  /** With nobody else at the helm the game waits while you read the screen, unless you have set it going again yourself. */
  const hold = () => { if (!screen.open || !loose() || together()) { letGo = false; if (holding && !paused) holding = false; return; } if (paused || letGo) return; if (holding) { letGo = true; holding = false; return; } holding = true; setPause(true); };
  const pageOpen = () => panel.isOpen || schloop.isOpen, screen: BoatScreen = new BoatScreen({
    view: () => viz, spec: () => sim.spec, flies: () => viz === real && !!real && !still.matches && mode === 'reality', page: pageOpen, card: () => Math.max(0, ridH), shown: () => mode === 'reality' && !sim.over,
    swap: async (on) => { await showView(on ? onScreen() : real ? 'real' : 'simple'); viz.zoom = 1; },
    opening: () => { closeSearch(); hidePick(); keys.clear(); readKeys(); hold(); if (style === 'simple') void simpleCode().then((m) => { Simple ??= m; }).catch(() => { /* showView says so */ }); },
    closed: () => { if (holding && paused) setPause(false); holding = letGo = false; fit(); }, changed: () => { document.activeElement instanceof HTMLElement && document.activeElement.offsetParent === null && document.activeElement.blur(); fit(); hud(); },
  }); const still = matchMedia('(prefers-reduced-motion: reduce)');
  const leaveScreen = () => { closeOverlays(); if (mode !== 'reality') setMode('reality'); screen.leave(); };
  const pageTurned = () => { app.dataset.page = pageOpen() ? 'open' : ''; if (pageOpen()) screen.enter(); fit(); };
  // Labels that ride along with tracked vessels and the destination (in both Reality and Simple views).
  /* What lies over the picture. A label out in the world that ends up under one of these fades instead of showing through. */ let covers: DOMRect[] = [], coversAt = 0; const covered = (x: number, y: number) => { const now = performance.now(); if (now - coversAt > 200) { coversAt = now; const o = stage.getBoundingClientRect(); covers = ['ride', 'thumb', 'crew-chat'].flatMap((id) => { const r = document.getElementById(id)?.getBoundingClientRect(); return r?.width ? [new DOMRect(r.x - o.x, r.y - o.y, r.width, r.height)] : []; }); } return covers.some((r) => x > r.left - 45 && x < r.right + 45 && y > r.top && y < r.bottom + 50); };
  const tagEl = new Map<string, HTMLElement>(), drawTags = () => { const tags = viz === real ? real?.tags : viz === simple ? simple?.tags : null; if (!tags) return; const live = new Set<string>(); for (const t of tags) { live.add(t.id); let e = tagEl.get(t.id); if (!e) { e = document.createElement('div'); e.append(document.createElement('b'), document.createElement('span')); $('tags').append(e); tagEl.set(t.id, e); } e.className = covered(t.x, t.y) ? `${t.kind} under` : t.kind; e.style.transform = `translate(${t.x.toFixed(1)}px, ${t.y.toFixed(1)}px) translate(-50%, -100%)`; if (e.firstChild!.textContent !== t.title) e.firstChild!.textContent = t.title; if (e.lastChild!.textContent !== t.sub) e.lastChild!.textContent = t.sub; } for (const [k, e] of tagEl) if (!live.has(k)) { e.remove(); tagEl.delete(k); } };

  // ---- pace, profile, sound ----
  const names = Object.keys(PROFILES) as ProfileName[];
  /** Speeds are in knots on the water and miles an hour on land. */
  const speedIn = (kn: number) => Math.round(sim.ashore ? kn * MPH : kn), unit = () => (sim.ashore ? 'mph' : 'kn');
  const profileTop = (p: ProfileName) => sim.ashore ? LAND_KN : Math.min(p === 'Hurry' ? Math.max(PROFILES.Hurry.kn, sim.spec.topKn) : PROFILES[p].kn, sim.spec.topKn);
  const portraitPhone = () => matchMedia('(max-width: 700px) and (orientation: portrait)').matches;
  const setRate = (r: number) => { if (together()) r = fleet!.rate; rate = r; const txt = `${r}\u00d7`; $('ratev').textContent = txt; const f = $('fast'); f.dataset.rate = txt; f.setAttribute('aria-label', portraitPhone() ? `Time speed ${txt}, tap to cycle` : 'Speed time up'); };
  const step = (d: number, wrap = false) => { if (together()) { alerts.show('Time runs the same for everyone', 'You can change it again once you leave the room', 'plain', 2600); return; } setRate(nextRate(rate, d, wrap)); };
  let syncPause: ((v: boolean) => void) | null = null;
  /** Does nothing in a room: the others sail on, so a boat that stopped in time would be in their way and out of reach. */
  const setPause = (v: boolean) => {
    if (v && together()) return;
    paused = v;
    document.body.classList.toggle('paused', v);
    $('pause').classList.toggle('on', v);
    $('pausep').setAttribute('d', v ? 'M7 4l13 8-13 8z' : 'M7 5h3v14H7zM14 5h3v14h-3z');
    $('pause').setAttribute('aria-label', v ? 'Resume' : 'Pause');
    syncPause?.(v);
  };
  const playPause = () => { if (!paused && together()) alerts.show('No pausing in a room', 'The others are still sailing. Tie up at a dock to be safe', 'plain', 3200); else setPause(!paused); };
  /** The top speed the player has chosen, whatever the weather or the damage allows just now. */
  const capKn = () => Math.min(ap.maxKn ?? 99, profileTop(ap.profile));
  const setCap = (kn: number) => { const top = profileTop(ap.profile), v = clamp(Math.round(kn), 4, top); ap.setSpeedCap(v >= top ? null : v); $('capv').textContent = String(speedIn(v)); };
  const setProfile = (p: ProfileName) => { ap.profile = p; ap.maxKn = null; store.set('profile', p); $('prof').textContent = p; $('capv').textContent = String(speedIn(profileTop(p))); };
  let sound = store.get('sound') !== 'off', volume = readVolume(store.get('volume'));
  /** Whether anything is to be heard: at 0% that is no, whatever the switch says. */
  const loud = () => sound && volume > 0;
  const showSnd = () => { $('bvol').classList.toggle('off', !loud()); $('volw').setAttribute('d', loud() ? 'M14.5 9a4.5 4.5 0 0 1 0 6M17 6.5a8 8 0 0 1 0 11' : 'M15 9.5l5 5M20 9.5l-5 5'); };
  const setSnd = (on: boolean) => { sound = on; setSound(on); store.set('sound', on ? 'on' : 'off'); if (on && !volume) setVol(0.5); showSnd(); };
  const setVol = (v: number) => { volume = clamp(Math.round(v * 20) / 20, 0, 1); store.set('volume', String(volume)); setVolume(volume); if (volume && !sound) setSnd(true); showSnd(); }, bumpVol = (d: number) => { setVol(volume + d); chime.tap(); redrawTab('Sound'); alerts.show('Volume', `${Math.round(volume * 100)}%`, 'plain', 900); };
  const mix = readMix(store.get('mix'), store.get('ambient'), store.get('nearby'));
  const soundPage: SoundPage = { on: loud, setOn: setSnd, volume: () => volume, setVolume: setVol, mix, apply: () => { store.set('mix', JSON.stringify(mix)); setMix(mix); }, sample, redraw: () => { redrawTab('Sound'); if (pauseMenu.currentView === 'sound') pauseMenu.draw(); } };
  setMix(mix); setBoatSound(sim.spec.id); setVolume(volume); setRate(rate); setSound(sound); showSnd(); setProfile(names.find((p) => p === (store.get('profile') ?? '').replace('Drift', 'Sloth')) ?? 'Standard');

  // ---- destinations ----
  const near = (m: number) => sim.ashore ? (m < 300 ? `${Math.round((m * 3.281) / 50) * 50} ft` : `${(m / 1609).toFixed(1)} mi`) : (m < 185 ? `${Math.round(m / 10) * 10} m` : `${(m / 1852).toFixed(1)} nmi`), far = (x: number, y: number) => Math.hypot(x - sim.boat.x, y - sim.boat.y);
  const closeSearch = () => { $('search').hidden = true; ($<HTMLInputElement>('findin')).blur(); };
  const noWay = () => (sim.ashore ? alerts.show('Can\u2019t get there by road', 'Pick somewhere near a road, or drive up to one first') : alerts.show('Can\u2019t get there by boat', 'Pick open water or a pier'));
  const setGoal = (g: Goal | null) => {
    closeSearch(); hidePick(); $('arrive').hidden = true; if (!g) { noWay(); return false; }
    if (sub.grace && ap.engaged) { alerts.show('This trip is the last one', `Self-driving switches off when you arrive. It costs ${usd(DAY_PRICE)} a day`, 'blue', 5000); return false; }
    if ((sim.moored || sim.anchor) && far(g.x, g.y) < 6) { alerts.show('You\u2019re already here'); return false; }
    chime.tap(); arrivedAt = null; sim.setDestination(g); legLen = 0; if (mode === 'map') map.fit([[sim.boat.x, sim.boat.y], [g.x, g.y]]); return true;
  };
  const go = (x: number, y: number, name = '', prefer: 'dock' | 'anchor' | null = null) => setGoal(sim.reachable(x, y, name, prefer));
  const marinaNames = new Set(stations(world).filter((s) => s.marina).map((s) => s.name));
  let searchKind: PlaceFilter = 'all';
  let byRoad: Set<string> | null = null; /* where the roads go from here, while she is on land */ const drawSearch = () => {
    const ul = $('places'); ul.replaceChildren();
    const all = world.meta.places.map((p) => ({ ...p, d: far(p.x, p.y) })).filter((p) => (p.d > 60 || !sim.moored) && (!byRoad || byRoad.has(p.n))).sort((a, b) => a.d - b.d);
    const list = filterPlaces(all, $<HTMLInputElement>('findin').value, searchKind, marinaNames);
    if (!list.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = byRoad && !all.length ? 'No roads lead anywhere from here' : 'No matching destinations'; ul.append(li); return; }
    if (searchKind === 'all' && !$<HTMLInputElement>('findin').value.trim() && !rides.busy) { const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('span'); n.textContent = 'No destination'; s.textContent = sim.ashore ? 'Just drive around' : 'Just sail around'; b.append(icon('helm'), n, document.createElement('em'), s); b.onclick = justDrive; li.append(b); ul.append(li); }
    for (const p of list) {
      const isMarina = p.mode === 'dock' && marinaNames.has(p.n);
      const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('span'), e = document.createElement('em');
      if (isMarina) b.className = 'marina-row';
      n.textContent = p.n;
      if (isMarina) { const chip = document.createElement('i'); chip.className = 'mchip'; chip.textContent = 'Marina'; n.append(chip); }
      const c = p.mode === 'dock' ? stations(world).find((v) => v.name === p.n) : null;
      s.textContent = isMarina
        ? (purse.on && c ? `Full-Service Marina \u00b7 ${usd(purse.price(c))}/kWh` : 'Full-Service Marina \u00b7 Upgrades & Boats')
        : (purse.on && c ? `${p.sub}, ${usd(purse.price(c))}/kWh` : p.sub);
      e.textContent = near(p.d);
      b.append(icon(isMarina ? 'marina' : p.mode), n, e, s);
      b.onclick = () => go(p.x, p.y, p.n, p.mode);
      li.append(b); ul.append(li);
    }
  };
  /** Self-driving with nowhere to go. */
  const justDrive = () => { closeOverlays(); if (law.holding) { lockdown.refuse(); return; } legLen = 0; trips.start(); if (sim.roam()) setPause(false); };
  const openSearch = () => {
    if (sim.over) return;
    closeOverlays('search'); if (mode === 'calm') setMode('map');
    const inp = $<HTMLInputElement>('findin'); inp.value = ''; searchKind = 'all'; byRoad = sim.ashore && sim.coast ? new Set(sim.coast.roadmap.linked(sim.boat.x, sim.boat.y, sim.boat.heave - rideOf(sim.spec), world.meta.places).map((p) => p.n)) : null;
    for (const b of $('wfilt').querySelectorAll<HTMLButtonElement>('button')) b.classList.toggle('on', b.dataset.f === 'all');
    drawSearch(); $('search').hidden = false;
    if (!touch) inp.focus({ preventScroll: true });
  };
  $<HTMLInputElement>('findin').addEventListener('input', drawSearch);
  $<HTMLInputElement>('findin').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
    else if (e.key === 'Enter') { const first = $('places').querySelector<HTMLButtonElement>('button'); if (first) { e.preventDefault(); first.click(); } }
  });
  for (const b of $('wfilt').querySelectorAll<HTMLButtonElement>('button')) b.onclick = () => { searchKind = (b.dataset.f as PlaceFilter) ?? 'all'; for (const q of $('wfilt').querySelectorAll<HTMLButtonElement>('button')) q.classList.toggle('on', q === b); drawSearch(); };
  const recent = (): string[] => { const l = (store.get('recent') ?? '').split('|').filter((n) => world.meta.places.some((p) => p.n === n)); for (const n of here.favourites) if (!l.includes(n)) l.push(n); return l; }, remember = (n: string) => { if (world.meta.places.some((p) => p.n === n)) store.set('recent', [n, ...recent().filter((k) => k !== n)].slice(0, 5).join('|')); };
  let favKey = ''; const drawFavs = () => { const l = recent().filter((n) => { const p = world.meta.places.find((v) => v.n === n)!; return !(sim.moored && far(p.x, p.y) < 450); }).slice(0, 2), k = l.join('|'); if (k === favKey) return; favKey = k; $('tfav').replaceChildren(...l.map((n) => { const p = world.meta.places.find((v) => v.n === n)!, b = document.createElement('button'), s = document.createElement('span'); s.textContent = n; b.append(icon(p.mode), s); b.onclick = () => go(p.x, p.y, p.n, p.mode); return b; })); };
  const logbook = new Logbook(store.get('logbook'));
  const saveLogbook = () => store.set('logbook', logbook.save());
  let lastContactT = -999, paidDock = '';
  let pausedBeforePhoto = false, photoPauseCaptured = false, photoHourPreview: number | null = null;
  const photoKeys = new Set<string>();
  const photo = new PhotoMode({
    canvas: vizC,
    capturePhoto: () => {
      if (mode === 'reality' && viz?.capturePhoto) return viz.capturePhoto();
      if (mode === 'reality' && viz) {
        syncVizSize();
        viz.render({ x: sim.boat.x, y: sim.boat.y, h: sim.boat.h, z: sim.boat.heave, pitch: sim.boat.pitch, roll: sim.boat.roll }, 0, 0, 0);
      }
      return vizC.toDataURL('image/png');
    },
    getParams: () => {
      const p = viz?.getPhotoParams?.() ?? { fov: 48, roll: 0 };
      return { fov: p.fov, roll: p.roll, hour: photoHourPreview ?? hour };
    },
    onParams: (p) => {
      if (p.fov !== undefined || p.roll !== undefined) viz?.setPhotoParams?.({ fov: p.fov, roll: p.roll });
      if (p.hour !== undefined) {
        photoHourPreview = ((p.hour % 24) + 24) % 24;
        viz?.setHour(photoHourPreview, true);
      }
    },
    onReset: () => {
      viz?.resetPhotoCam?.();
      if (photoHourPreview !== null) {
        photoHourPreview = null;
        viz?.setHour(hour, true);
      }
    },
    onShutter: () => chime.tap(),
    onChange: (on) => {
      if (on) {
        closeOverlays();
        hidePick();
        photoKeys.clear();
        photoHourPreview = null;
        if (!photoPauseCaptured) pausedBeforePhoto = paused;
        photoPauseCaptured = false;
        setPause(true);
        $('tags').replaceChildren();
        tagEl.clear();
        mind.clear();
        viz?.setPhotoMode?.(true);
        fit();
      } else {
        photoKeys.clear();
        viz?.setPhotoMode?.(false);
        if (photoHourPreview !== null) {
          photoHourPreview = null;
          viz?.setHour(hour, true);
        }
        setPause(pausedBeforePhoto);
        fit();
      }
    },
  });
  const enterPhotoMode = async (savedPause?: boolean) => {
    if (sim.over || posing || photo.active) return;
    pausedBeforePhoto = savedPause ?? paused;
    photoPauseCaptured = true;
    setPause(true);
    if (mode !== 'reality') setMode('reality');
    await screen.snap();
    if (viz !== real && real) await showView('real');
    photo.enter();
  };
  /** By hand: lines ashore if there is a berth beside her, or else the anchor. */
  const tieUp = () => {
    if (paused) return;
    if (sim.tieSpot()) {
      if (sim.tieUp()) {
        chime.tieUp();
        const nearest = world.meta.places.find((p) => far(p.x, p.y) < 350);
        const disc = nearest ? logbook.visit(world.meta.id, nearest.n) : null;
        const clean = sim.t - lastContactT > 30, bonus = clean && purse.on && !!nearest && nearest.n !== paidDock; // once a dock, not over and over at the same one
        if (clean) { logbook.recordCleanDock(); if (bonus) { paidDock = nearest!.n; purse.earn(CLEAN_DOCK_BONUS); bank(); } }
        if (disc?.fresh && purse.on) { purse.earn(disc.bonus); bank(); }
        if (clean || disc?.fresh) {
          saveLogbook();
          const parts = [
            disc?.fresh ? `Discovered ${nearest!.n}${purse.on ? ` (+${usd(disc.bonus)})` : ''}` : '',
            clean ? `Clean manual docking${bonus ? ` (+${usd(CLEAN_DOCK_BONUS)})` : ''}` : '',
          ].filter(Boolean);
          alerts.show(parts[0], parts[1] ?? '', 'plain', 4200);
          redrawTab('Trips');
        }
      }
    } else if (sim.anchorHere()) {
      chime.anchorDrop();
      const nearest = world.meta.places.find((p) => far(p.x, p.y) < 350);
      const disc = nearest ? logbook.visit(world.meta.id, nearest.n) : null;
      if (disc?.fresh) {
        if (purse.on) { purse.earn(disc.bonus); bank(); }
        saveLogbook();
        alerts.show(`Discovered ${nearest!.n}`, purse.on ? `+${usd(disc.bonus)} discovery bonus` : 'Logged in Harbor Passport', 'plain', 4200);
        redrawTab('Trips');
      }
    }
  };
  const engage = () => { if (law.holding) { lockdown.refuse(); return; } legLen = 0; trips.start(); if (sim.engage()) setPause(false); };
  const toggle = () => { if (sim.over) return; if (law.holding) { lockdown.refuse(); return; } if (ap.engaged) { sim.disengage(); if (screen.open) leaveScreen(); /* somebody has to steer */ } else if (!ap.goal && rides.busy) openSearch(); /* riders want to get somewhere */ else engage(); };
  const endTrip = () => { if (!ap.goal) return; if (ap.engaged) sim.disengage('Trip ended'); sim.setDestination(null); };

  // Tap the water to send the boat there, or tap an arrow to take that berth.
  let pick: { g: Goal; x: number; y: number; until: number } | null = null; const hidePick = () => { pick = null; $('pick').hidden = true; if (viz) viz.pin = null; };
  const offer = (x: number, y: number) => {
    const g = sim.reachable(x, y); if (!g) { hidePick(); noWay(); return; }
    pick = { g, x: g.x, y: g.y, until: performance.now() + 7000 }; viz.pin = sim.ashore ? null : [g.x, g.y]; const b = $('pick').firstElementChild!; b.children[0].textContent = g.mode === 'dock' ? 'Dock here' : g.mode === 'anchor' ? 'Anchor here' : sim.ashore ? 'Drive here' : 'Go here'; b.children[1].textContent = near(far(g.x, g.y)); $('pick').hidden = false;
  };
  const takeBerth = (s: Berth) => { const g = sim.resolve(s.x, s.y, ap.goal && Math.hypot(ap.goal.x - s.x, ap.goal.y - s.y) < 500 ? ap.goal.name : '', 'dock', 30); if (setGoal(g) && !ap.engaged) engage(); };
  let stageW = 0, stageH = 0;
  const tap = (px: number, py: number) => { if (posing || paused) return;
    if (!$('search').hidden) { closeSearch(); return; } const w = stageW || stage.clientWidth, h = stageH || stage.clientHeight; if (mode !== 'reality' || screen.stage !== 'off') return;
    let s: Berth | null = null, best = touch ? 46 : 34; for (const b of viz.spots) { const q = screenAt(viz.cam, b.x, b.y, 2, w, h); if (q) { const d = Math.hypot(q[0] - px, q[1] - 14 - py); /* the arrow stands above its berth */ if (d < best) { best = d; s = b; } } } if (s) { takeBerth(s); return; }
    const p = waterAt(viz.cam, px, py, w, h, sim.ashore ? sim.boat.heave - rideOf(sim.spec) : 0); if (!p || pick) hidePick(); else offer(p[0], p[1]);
  };
  $('pick').firstElementChild!.addEventListener('click', () => { const g = pick?.g; if (g && setGoal(g) && !ap.engaged) engage(); });
  map.onPick = (x, y) => { if (!$('search').hidden) closeSearch(); else if (pick) hidePick(); else offer(x, y); };
  const mapAt = (x: number, y: number): [number, number] => { const p = map.at(x, y); if (!split) return p; const m = $('nav'); return [p[0] + m.offsetLeft, p[1] + m.offsetTop]; };
  const placePick = () => { if (!pick) return; if (performance.now() > pick.until) { hidePick(); return; } const p = mode === 'map' || split ? mapAt(pick.x, pick.y) : screenAt(viz.cam, pick.x, pick.y, 1, stageW || stage.clientWidth, stageH || stage.clientHeight); $('pick').style.visibility = p ? 'visible' : 'hidden'; if (p) $('pick').style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`; };
  // Open berths worth pointing out: around the destination, or around you when creeping along by hand.
  let spotKey = ''; const findSpots = () => {
    const g = ap.goal, b = sim.boat, c = g?.mode === 'dock' && far(g.x, g.y) < 520 && ap.phase !== 'dock' ? [g.x, g.y] : !ap.engaged && !sim.moored && !sim.anchor && sim.speedKn < 9 && world.structDist(b.x, b.y, 90) < 80 ? [b.x, b.y] : null, key = c ? `${Math.round(c[0] / 25)},${Math.round(c[1] / 25)},${g ? 1 : 0},${sim.spec.id}` : ''; if (key === spotKey) return; spotKey = key;
    viz.spots = c ? findBerths(world, c[0], c[1], g ? 150 : 95, 9, sim.spec).filter((s) => !(g && Math.hypot(s.x - g.x, s.y - g.y) < 9) && !sim.isBerthOccupied(s)) : [];
  };

  // ---- learning ----
  // The driver keeps practising in a background worker while you play, and only takes on what tests better.
  // ---- money ----
  let wail = 0, wasAshore = false;
  const purse = new Purse(); { const c = Number(store.get('cash') ?? START_CASH); purse.cash = Number.isFinite(c) ? c : START_CASH; } purse.auto = store.get('plug') !== '0'; purse.limit = clamp(Number(store.get('limit')) || 1, 0.4, 1); purse.level = Math.max(0, Math.floor(Number(store.get('debts')) || 0)); let cashKept = purse.cash;
  const sub = new Subscription(); { const l = store.get('plan'); if (l !== null && Number.isFinite(Number(l))) sub.left = clamp(Number(l), 0, FREE_DAYS * DAY); } sub.renew = store.get('renew') !== '0';
  const castaway = new Shipwrecked(sim.world), finder = new Finder(store.get('finds')), sights = () => { if (!sim.coast) return; AWAY.deckster = guest.caught; const id = world.meta.id, f = finder.tick(id, sim.boat.x, sim.boat.y, sim.ashore, 0.09); if (!f) return; store.set('finds', finder.save()); const [name, line] = SAYS[f.kind]; chime.notice(); alerts.show(name, `${line}${/[.?!]$/.test(line) ? '' : '.'} Found ${finder.count(id)} of ${findsOf(id).length} here`, 'blue', 6500); }, rides = new Rides(), guest = (rides.guest = new Deckster(Math.random, store.get('deckster'), q.get('deckster'))), eggs = (rides.eggs = new LocationEggs(Math.random, store.get('eggs'), q.get('egg'))), gigs = (rides.gigs = new Gigs(Math.random, store.get('gigs'), q.get('gig'))); rides.seats = sim.spec.seats;
  // ---- the hidden page ----
  // Damage, money and the patrol were once ordinary settings, so the first time round the old choices are put away with the page.
  const cheats = new Cheats(), backOn = store.get('cheats') === null ? cheats.carry({ harm: store.get('harm'), money: store.get('money'), police: store.get('police') }) : []; if (backOn.length && store.get('harm') === '0') sim.harm = 0;
  /** The land to drive on, worked out the first time it is wanted. Buildings are only solid once there is a city to read them from. */
  let ground: Shore | null = null, townIn = false; const coast = () => { if (!ground || (!townIn && land)) { townIn = !!land; ground = new Shore(world, land?.city ?? null, (k) => sim.bridges.list[k]?.state === 'shut', (k) => sim.bridges.list[k]?.up === 0); const town = land?.town(world); if (town) { ground.streets = (x, y) => town.paved(x, y); ground.bank = (x, y, g) => town.bank(x, y, g); ground.lanes = town.streets; for (const f of findsOf(world.meta.id)) for (const q of solids(f)) ground.box(q.x, q.y, q.r * 1.8, q.r * 1.8, -f.a, q.h, WHAT[f.kind]); } } return ground; };
  /** Puts the choices into effect, or the normal game while the page is locked or switched off. */
  let hopButton: JumpButton | null = null; const useCheats = (first = false) => {
    const c = cheats.now, soft = !sim.harm || !sim.drain; sim.harm = Number(c.harm); sim.drain = c.endless ? 0 : 1; if (c.endless) sim.charge = 1; else if (soft && sim.harm && !sim.moored) sim.charge = Math.max(sim.charge, 0.3); /* enough to get home, now that it counts again */
    sim.jump.on = c.jump; if (c.jump) sim.jump.land = coast(); hopButton?.show(c.jump);
    purse.on = !c.noMoney; purse.freePower = c.freePower; purse.freeWork = c.freeRepairs; purse.sync(sim); sub.free = c.freeDriving || garage.hasLifetimeFsd(); garage.allBoats = c.allBoats; if (!c.noPatrol) sim.police = law; else if (sim.police) { law.clear(); sim.police = null; } rides.on = !c.noRides; if (c.driveOnLand !== !!sim.coast && sim.setLand(c.driveOnLand ? coast() : null)) { Object.assign(prev, { x: sim.boat.x, y: sim.boat.y, h: sim.boat.h, z: sim.boat.heave, pitch: 0, roll: 0 }); alerts.show('Back in the water', '', 'plain', 3000); } { const w = c.weather === 'changing' ? link : c.weather; if (sky.wish !== w) sky.ask(w, sim.boat.x, sim.boat.y, first && !saved); } $('bsky').hidden = !cheats.active || cheats.shared;
  }; useCheats(true); store.set('cheats', 'off'); // only says that the old settings have been seen to
  const usd = (v: number) => { const n = Math.abs(v); return `${v < -0.004 ? '\u2212' : ''}$${n < 100 && n % 1 > 0.004 ? n.toFixed(2) : Math.round(n).toLocaleString('en-US')}`; }, dock = () => (sim.moored ? stationAt(world, sim.moored.x, sim.moored.y) : null), bank = (force = false) => { if (force || purse.cash !== cashKept) { cashKept = purse.cash; store.set('cash', cashKept.toFixed(2)); store.set('debts', String(purse.level)); } sim.tough = law.strict = purse.on && !together() ? purse.hard : 1; };
  // In Career mode (money on, no URL override), make sure starting craft is an owned boat (defaulting to STARTER_BOAT).
  if (!q.has('boat') && !garage.canUseBoat(sim.spec.id, !purse.on)) { chosenBoat = STARTER_BOAT; store.set('boat', STARTER_BOAT); sim.setBoat(STARTER_BOAT); setBoatSound(STARTER_BOAT); real?.setBoat(STARTER_BOAT); }
  /** Nobody should have to wonder whether it worked: a fanfare, a wash of light, a buzz where the phone has one, and the page itself. */
  const unlock = () => { cheats.unlocked = true; useCheats(); closeOverlays('panel'); panel.open('Cheats'); chime.fanfare(); alerts.clear(); alerts.sweep(); alerts.show('Cheats unlocked', '', 'plain', 5000); navigator.vibrate?.([60, 50, 60, 50, 180]); };
  /** One more direction, by swipe or controller. Past half way each right one answers, so whoever knows it can tell they are being heard. */
  const oneStep = (d: Dir | null) => { const n = combo.hit(d, performance.now()); if (n === STEPS) unlock(); else if (n >= STEPS / 2) { chime.step(n - STEPS / 2); alerts.blink(); navigator.vibrate?.(20); } }, combo = new Combo();
  const redrawTab = (...tabs: string[]) => { if (panel.isOpen && tabs.includes(panel.tab)) panel.redraw(); };
  type Overlay = 'panel' | 'schloop' | 'marina' | 'search' | 'arrive' | 'pick' | 'pause';
  const closeOverlays = (keep?: Overlay) => {
    if (keep !== 'panel' && panel.isOpen) panel.close();
    if (keep !== 'schloop' && schloop.isOpen) schloop.close();
    if (keep !== 'marina' && marinaModal.isOpen) marinaModal.close();
    if (keep !== 'pause' && pauseMenu.isOpen) pauseMenu.dismissSilent();
    if (keep !== 'search' && !$('search').hidden) closeSearch();
    if (keep !== 'arrive') $('arrive').hidden = true;
    if (keep !== 'pick') hidePick();
  };
  /** Writes the trip down, with any bill still waiting for an answer. Not before a saved trip has been picked up again, or its route and its bill would be lost. */
  let keptT = 0, underWay = false; const ownTime = () => store.set('hour', (ownHour ?? hour).toFixed(2));
  const writeTrip = () => { store.set('trip', JSON.stringify(save(sim, law))); store.set('ride', rides.save()); store.set('reviews', rides.log()); store.set('deckster', guest.save()); store.set('eggs', eggs.save()); store.set('gigs', gigs.save()); store.set('credit', purse.owing ? (purse.paid ? '2' : '1') : ''); store.set('owed', purse.ask && !sim.over ? `${purse.ask.n}|${purse.ask.what}` : ''); };
  const keepTrip = () => { if (!underWay) return; if (together()) saveGarage(); keptT = performance.now(); store.set('plan', sub.left.toFixed(0)); ownTime(); trips.keep(); if (keep) writeTrip(); };
  const carryOn = () => { asleep = false; if (backOn.length) setTimeout(() => alerts.show('A change to the game', `${backOn.join(', ').replace(/^./, (s) => s.toUpperCase()).replace(/, ([^,]*)$/, ' and $1')} ${backOn.length > 1 ? 'are' : 'is'} back on for everyone`, 'plain', 8000), 2500); if (sim.over) overAt = performance.now() + 900; else if (resume) { resume = false; engage(); } const rawOwed = keep ? store.get('owed') : null; if (rawOwed && !purse.ask) { const [nStr, what] = rawOwed.split('|'), n = Number(nStr); store.set('owed', ''); if (Number.isFinite(n) && what) { if (n > 0) charge(n, what, what === 'tow' ? towIn : () => {}); else if (purse.on && purse.cash <= 0) { purse.ask = { n: 0, fee: purse.fee, what, then: () => { purse.lend = true; } }; borrow(); } } } underWay = true; if (career.failing) setTimeout(pen.failed, 1500); /* it went wrong before there was anybody to tell */ };
  /** Everything stops while the page is out of sight, the sound with it. */
  document.addEventListener('visibilitychange', () => { hush(document.hidden); if (document.hidden) keepTrip(); }); addEventListener('pagehide', keepTrip);
  // Another tab may have gone on with the game, and a page that was left can be brought back by the browser as it was.
  addEventListener('storage', (e) => { if (e.key === null || e.key === PAGE_KEY) career.check(); }); document.addEventListener('visibilitychange', () => { if (!document.hidden) career.check(); }); addEventListener('pageshow', (e) => { if (e.persisted && (career.state === 'left' || !career.check() || (career.state === 'title' && career.stale))) location.reload(); });
  pen.lost = () => { if (!together()) setPause(true); alerts.hold('elsewhere', true, 'Playing in another tab', 'This one has stopped saving. Reload it to play here', 'blue'); };
  pen.failed = () => alerts.show('Your progress isn\u2019t being saved', 'This browser\u2019s storage is full or switched off', 'blue', 12_000);
  // ---- Schlooper, the ride app ----
  if (saved) { rides.load(store.get('ride'), sim); const c = store.get('credit'); if (c) purse.again(sim, c === '2'); } { const s = (store.get('ridden') ?? '').split('|').map(Number); if (s.length === 3 && s.every(Number.isFinite)) [rides.count, rides.total, rides.rating] = s; } rides.readLog(store.get('reviews')); let thanksAt = 0, ridH = 0, tripH = 128, ridT = 0, ridW = performance.now(); const stars = (n: number) => `${n.toFixed(1)} \u2605`;
  const keepRides = () => { store.set('ridden', [rides.count, rides.total, rides.rating.toFixed(3)].join('|')); store.set('reviews', rides.log()); store.set('deckster', guest.save()); store.set('eggs', eggs.save()); store.set('gigs', gigs.save()); };
  const chats = new Chats($('cards').appendChild(document.createElement('div')), { usd: () => (purse.on ? usd : null), open: (review) => { chime.tap(); closeOverlays('schloop'); schloop.open(review ? 'Reviews' : 'Rides'); }, ping: () => chime.text() }), quiet = new Quiet();
  /** How long something takes, in words. */
  const span = (s: number) => (s < 90 ? `${Math.max(10, Math.round(s / 10) * 10)} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} hr ${Math.round((s % 3600) / 60)} min`), /** The same for time on the water, which goes by quicker than the player's own, and for time tied up at a dock. */ mins = (s: number) => span(wait(s, sim.ashore, together())), stay = (s: number) => span(s / PACE.dock);
  const ferry = () => {
    rides.sock = me.head === 'sock'; gigs.hour = hour; if (simple) simple.rides = rides; if (real) real.rides = rides; const now = performance.now(), wall = Math.min(0.5, (now - ridW) / 1000), d = sim.t - ridT; ridW = now; ridT = sim.t; if (paused || asleep || resume || document.body.classList.contains('titled') || d < 0 || d > 60) return; const r = rides.step(sim, d, wall); if (!r) return;
    if (r === 'offer' || r === 'call') { thanksAt = 0; chime.offer(); if (mode === 'map') { const p = rides.pins.find((q) => q.ask)?.at; if (p) map.fit([[sim.boat.x, sim.boat.y], [p.x, p.y], ...(ap.goal ? [[ap.goal.x, ap.goal.y] as [number, number]] : [])]); } } else if (r === 'aboard') legLen = 0;
    else if (r === 'paid') { const p = rides.last!; purse.earn(p.fare + p.tip); bank(); keepRides(); chime.payout(); thanksAt = now + 11_000; } else if (r === 'joined') thanksAt = 0; else if (r === 'next') { thanksAt = 0; legLen = 0; } else if (r === 'dump') setRate(1); else if (r === 'bag') chime.plop(); else if (r === 'bust' || r === 'taken') { const w = guest.news; if (r === 'bust') { chime.alert(); setRate(1); closeOverlays(); } else { chime.notice(); keepRides(); } if (r !== 'bust') alerts.show(w.title, w.sub, w.tone, w.ms); else alerts.clear(); /* the lockdown sign says it */ }
    chats.take(rides.texts); redrawTab('Boat', 'Dock', 'Trips');
  };
  map.waiting = mini.waiting = () => rides.pins;
  /** Shows the line and the flare for a boat being fetched. When a trip is over the flare is her own. */
  let towShown = false; const drawTow = () => { const t = sim.astern; if (sim.over) { towShown = false; return; } if (t) { viz.setTowTarget?.({ x: t.v.x, y: t.v.y, hooked: t.hooked, flare: !t.hooked, heading: t.v.h, length: t.v.len }); towShown = true; } else if (towShown) { viz.setTowTarget?.(null); towShown = false; } };
  const drawRide = () => {
    const r = rides.ride, p = (thanksAt > performance.now() && r?.leg !== 'ride') || (r?.leg === 'leave' && !r.void) ? rides.last : null, box = $('ride'), side = $('side'), show = !sim.over && (!!p || !!r); if (box.hidden === show) { box.hidden = !show; ridH = -1; if (mode === 'map') fit(); } if (!show) side.classList.remove('ask'); tripH = $('trip').offsetHeight || tripH; const up = screen.stage === 'on' ? Math.max(0, side.offsetHeight - tripH) : show ? box.offsetHeight + 10 : 0; if (up !== ridH) { ridH = up; root.style.setProperty('--ride', `${up}px`); } if (!show) return; const call = rides.call, offer = r?.leg === 'offer' || !!call, lost = p || call ? null : rides.astray(sim); $('rbtn').hidden = !offer && !lost; { const ask = offer || !!lost; box.classList.toggle('ask', ask); side.classList.toggle('ask', ask); } $('rline').hidden = !offer; text('ryes', lost ? `Go to ${lost.n}` : 'Accept'); text('rno', lost ? 'Cancel ride' : 'Decline');
    if (p && !offer) { text('rtitle', purse.on ? `${p.name} paid you` : `Thanks from ${p.name}`); text('rfare', purse.on ? usd(p.fare + p.tip) : ''); text('rway', `${stars(p.stars)}${!purse.on ? '' : p.tip ? `   ${usd(p.tip)} tip${p.fast ? `, ${usd(p.fast)} for speed` : ''}` : '   No tip'}`); text('rsub', ''); return; } if (!r) return; const off = (q: Place) => { const m = far(q.x, q.y); return m < 560 ? `Waiting here at ${q.n}` : `Waiting at ${q.n}, ${near(m)} away`; };
    if (call) { const q = call.party, n = q.people.length; text('rtitle', `${partyName(q)} want${n > 1 ? '' : 's'} a lift`); text('rfare', purse.on ? usd(q.fare) : ''); text('rway', off(q.from)); text('rsub', `Going to ${q.to.n}\nYou have room. Adds about ${mins(call.extra / 5.6 + 90)}`); ($('rline').firstElementChild as HTMLElement).style.width = `${(1 - call.t / OFFER) * 100}%`; return; }
    const on = waiting(r), n = heads(on), brief = (l: typeof on) => (l.length === 1 ? partyName(l[0]) : listed(l.map((q) => `${q.name}${q.people.length > 1 ? ` + ${q.people.length - 1}` : ''}`))); text('rfare', r.void || !purse.on ? '' : usd(worth(on))); const job = gigs.card(r);
    text('rtitle', job?.title || (offer ? (n > 1 ? `${n} people want a lift` : `${on[0].name} wants a lift`) : r.leg === 'pickup' ? `Pick up ${listed(on.map((q) => q.name))}` : r.void ? 'Ride cancelled' : r.leg === 'board' ? 'Hold still' : r.say ?? `Next stop, ${r.to.n}`)); text('rway', offer ? job?.way || off(r.from) : !rides.topUp && job?.way ? job.way : rides.topUp ? `Charging to ${pc(rides.topUp)}, leaving in ${stay(Math.max(30, (rides.topUp - sim.charge) * sim.chargeSeconds(sim.shore.fast)))}` : r.leg === 'pickup' ? off(r.from) : r.leg === 'board' ? unmanned(r.gig) ? r.gig!.what : `${listed(on.filter((q) => !q.on && q.from === r.from).map((q) => q.name))} stepping aboard` : r.void ? 'Getting off' : (on.some((q) => !q.on && q.from === r.to) ? `Pick up ${brief(on.filter((q) => !q.on && q.from === r.to))}` : brief(on.filter((q) => q.to === r.to))) + (r.way.length > 1 ? `, then ${listed(r.way.slice(1).map((q) => q.n))}` : ''));
    text('rsub', offer && job ? `${job.sub}${r.gig?.kind === 'salvage' ? `\n${near(far(r.from.x, r.from.y))} away` : ''}` : offer ? [...on.map((q) => `${q.name}${q.people.length > 1 ? ` + ${q.people.length - 1}` : ''} to ${q.to.n}${purse.on ? `, ${usd(q.fare)}` : ''}`), [r.busy > 1 ? `Busy, ${r.busy.toFixed(1)}\u00d7` : ''].filter(Boolean).join('   ')].filter(Boolean).join('\n') : r.leg === 'pickup' || r.void || !on.length ? '' : `${stars(Math.round(Math.min(...on.map((q) => q.stars)) * 2) / 2)}   ${heads(on.filter((q) => q.on))} aboard`); if (unmanned(r.gig) && !offer) text('rsub', ''); if (offer) ($('rline').firstElementChild as HTMLElement).style.width = `${(1 - r.t / OFFER) * 100}%`;
  };
  const schloop = new Schlooper($('stage'), { rides, sim, paid: () => purse.on, usd, mins, stay, away: (q) => { const m = far(q.x, q.y); return m < 560 ? `Waiting here at ${q.n}` : `Waiting at ${q.n}, ${near(m)} away`; }, fee: () => (purse.on && !sub.free ? DAY_PRICE : 0), yes: () => $('ryes').click(), no: () => { chime.tap(); rides.decline(); drawRide(); }, cancel: () => { dropRide(); drawRide(); }, opened: () => { $('bsch').classList.toggle('on', schloop.isOpen); pageTurned(); } });
  const openApp = () => { chime.tap(); closeOverlays('schloop'); schloop.open(rides.ride || rides.call || !rides.count ? 'Rides' : undefined); }; $('rapp').onclick = openApp; $('bsch').onclick = () => (schloop.isOpen ? schloop.close() : openApp());
  $('ryes').onclick = () => { chime.tap(); if (rides.astray(sim) && !rides.call) rides.back(sim); else rides.accept(sim); legLen = 0; trips.start(); setPause(false); drawRide(); }; $('rno').onclick = () => { chime.tap(); if (rides.call || rides.ride?.leg === 'offer') rides.decline(); else dropRide(); drawRide(); }; const dropRide = () => { rides.cancel(sim); keepRides(); };
  /** Pays for whatever the dock has just done, and says when a job is finished. */
  const dues = () => { const r = sub.step(sim, purse, DT, rides.busy); if (!r) return; if (r === 'renewed') alerts.show('Self-driving renewed', `${usd(DAY_PRICE)} for another day`, 'plain', 3600); else { chime.notice(); if (r === 'ending') alerts.show('Self-driving is ending', rides.busy ? 'It will finish this ride, then switch off' : 'It will finish this trip, then switch off', 'blue', 6000); else alerts.show('Self-driving is off', `It costs ${usd(DAY_PRICE)} a day. Give rides by hand to earn it`, 'blue', 6000); } redrawTab('Self-Driving', 'Dock'); };
  const till = () => { const r = purse.step(sim); dues(); if (purse.ask && $('debt').hidden) borrow(); if (!r) return; if (r === 'charged') alerts.show('Charging complete', `${pc(sim.charge)}, ${usd(purse.power)}`, 'plain', 4200); else if (r === 'repaired') { chime.arrive(); alerts.show('Repairs finished', usd(purse.work), 'plain', 4200); } else { chime.notice(); alerts.show('Overdraft fee', 'You\u2019re still in debt, and it\u2019s getting harder', 'blue', 5000); } redrawTab('Dock', 'Boat'); };
  /** Takes payment, asking first if there isn't enough. */
  const charge = (n: number, what: string, then: (paid: number) => void) => { purse.bill(n, what, then); if (purse.ask) borrow(); };
  const borrow = () => {
    const a = purse.ask!, row = (k: string, v: string) => { const d = document.createElement('div'), t = document.createElement('dt'), b = document.createElement('dd'); t.textContent = k; b.textContent = v; d.append(t, b); return d; }; chime.alert(); setPause(true); closeOverlays(); alerts.clear();
    text('debtd', `You can\u2019t cover the ${a.what}. Borrow, and every bill you can\u2019t pay will carry a fee and make life a little harder. Say no, and the game is over.`); $('debts').replaceChildren(row('You have', usd(purse.cash)), ...(a.n ? [row('The bill', usd(a.n))] : []), row('Overdraft fee', usd(a.fee)), row('Balance after', usd(purse.cash - a.n - a.fee))); $('debt').hidden = false; $('dyes').focus({ preventScroll: true });
  };
  const settle = (yes: boolean) => { if (!purse.ask) return; $('debt').hidden = true; setPause(false); if (purse.answer(yes)) { chime.tap(); alerts.show('You\u2019re in debt', usd(purse.cash), 'blue', 4200); } else { sim.bankrupt(); overAt = performance.now() + 900; $('over').hidden = true; } bank(); }; $('dyes').onclick = () => settle(true); $('dno').onclick = () => settle(false);
  const learner = createLearner(ap, { duty: 0.4 }), mind = new Mind($<HTMLCanvasElement>('mind')); let brain = ap.brain, live: (() => void) | null = null, thinking = flag('mind', false); if (!flag('brain')) ap.brain = null;
  let lastWheel = '';
  const drawWheel = () => {
    const learning = learner.running && learner.doing !== 'idle';
    const st = fsdWheelState(ap.engaged, learning);
    if (st === lastWheel) return;
    lastWheel = st;
    const el = $('fsd-wheel');
    el.hidden = st === 'hidden';
    el.dataset.state = st;
    const tip = st === 'engaged' ? 'Self-Driving engaged' : st === 'learning' ? 'Self-Driving learning in background' : '';
    el.title = tip;
    el.setAttribute('aria-label', tip || 'Self-Driving status');
  };
  /** Whether there is processor time over for extras. */ const spare = () => !phone && drawing.level !== 'light';
  const practise = () => { if (!flag('learn', spare()) || !flag('brain') || q.get('learn') === '0') learner.stop(); else if (!paused && !document.hidden && !document.body.classList.contains('titled')) { learner.start(); learner.rest(false); } else learner.rest(true); drawWheel(); }; setTimeout(practise, 15_000); document.addEventListener('visibilitychange', practise);
  learner.onUpdate(() => { brain = ap.brain ?? brain; if (!flag('brain')) ap.brain = null; drawWheel(); });

  let reading = flag('reading', spare()); // how she drives on a computer; a phone or an old machine has less to spend, so there it waits to be asked for

  // ---- the state of the boat ----
  const big = boatDiagram(chosenBoat), small = boatDiagram(chosenBoat), ended = boatDiagram(chosenBoat); $('cond').prepend(small.el); $('overb').append(ended.el); $('cond').onclick = () => panel.open('Boat'); $('cash').onclick = () => panel.open('Dock');
  const pc = (v: number) => `${Math.round(v * 100)}%`, state = (): [string, string][] => { const h = sim.body; return [['Hull', pc(h.hull)], ['Motors', pc(h.motors)], ['Steering', pc(h.steering)], ['Water aboard', h.water < 0.005 ? 'None' : pc(Math.min(1, h.water))], ['Battery', pc(sim.charge)], ['Range', `${Math.round(trips.range())} nmi`]]; };
  onBoatPick = (id) => {
    const next = boatById(id), needed = rides.ride && !rides.ride.void ? heads(waiting(rides.ride)) : 0;
    if (!garage.canUseBoat(next.id, !purse.on)) {
      chosenBoat = sim.spec.id; store.set('boat', chosenBoat);
      alerts.show('Available at a Marina', `Buy ${next.name} (${usd(Math.round(BOAT_PRICES[next.id] * purse.hard))}) at any full-service Marina`, 'blue', 3800);
      return;
    }
    if (needed > next.seats) {
      chosenBoat = sim.spec.id; store.set('boat', chosenBoat);
      alerts.show('Not enough seats', `${next.name} only seats ${next.seats}; finish the current ride first`, 'blue', 3600);
      return;
    }
    sim.setBoat(next.id);
    store.set('boat', next.id);
    if (sim.moored) { const b = findBerths(world, sim.boat.x, sim.boat.y, 80, 1, sim.spec)[0]; if (b) sim.startAtBerth(b); }
    setBoatSound(next.id);
    rides.seats = sim.spec.seats; big.setBoat(next.id); small.setBoat(next.id); ended.setBoat(next.id); real?.setBoat(next.id); real?.setCosmetics(garage.cosmeticsFor(next.id)); simple?.setBoat(next.id); simple?.setCosmetics(garage.cosmeticsFor(next.id)); setProfile(ap.profile); spotKey = ''; redrawTab('Boat', 'Self-Driving', 'Dock');
  };
  const saveGarage = () => { store.set('garage', garage.save()); };
  const syncCosmetics = () => { saveGarage(); const c = garage.cosmeticsFor(sim.spec.id); real?.setCosmetics(c); simple?.setCosmetics(c); };
  const chargePaint = (): boolean => {
    if (!purse.on) return true;
    const fee = Math.round(PAINT_COST * purse.hard);
    if (purse.cash < fee) { alerts.show('Not enough cash', `Boatyard paint & flags cost ${usd(fee)}`, 'blue', 3000); return false; }
    purse.cash -= fee; bank();
    return true;
  };
  const setHullColor = (hex: number | null): boolean => {
    const cur = garage.cosmetics.hullColor ?? sim.spec.hullColor;
    if (hex === null ? garage.cosmetics.hullColor === null : hex === cur) return false;
    if (hex !== null && !chargePaint()) return false;
    garage.cosmetics.hullColor = hex;
    syncCosmetics();
    if (hex !== null) chime.payout(); else chime.tap();
    return true;
  };
  const setAccentColor = (hex: number): boolean => {
    const cur = garage.cosmetics.accentColor ?? sim.spec.accentColor;
    if (hex === cur) return false;
    if (!chargePaint()) return false;
    garage.cosmetics.accentColor = hex;
    syncCosmetics();
    chime.payout();
    return true;
  };
  const setEnsign = (id: EnsignId): boolean => {
    if (garage.cosmetics.ensign === id) return false;
    if (!chargePaint()) return false;
    garage.cosmetics.ensign = id;
    syncCosmetics();
    chime.payout();
    return true;
  };
  const buyUpgrade = (id: UpgradeId) => {
    const def = upgradeById(id), next = garage.nextTier(id); if (!next) return;
    const cost = purse.on ? Math.round(next.cost * purse.hard) : 0;
    if (purse.on && purse.cash < cost) { alerts.show('Not enough cash', `${def.name} ${next.label} costs ${usd(cost)}`, 'blue', 3000); return; }
    if (purse.on) { purse.cash -= cost; bank(); }
    garage.install(id); saveGarage(); sim.refreshSpec();
    sub.free = cheats.now.freeDriving || garage.hasLifetimeFsd();
    setProfile(ap.profile);
    chime.payout();
    alerts.show(`${def.name} ${next.label}`, next.detail, 'plain', 3800);
    redrawTab('Boat', 'Dock', 'Self-Driving');
  };
  const buyBoat = (id: BoatId) => {
    const spec = boatById(id), cost = purse.on ? Math.round(BOAT_PRICES[id] * purse.hard) : 0;
    if (purse.on && purse.cash < cost) { alerts.show('Not enough cash', `${spec.name} costs ${usd(cost)}`, 'blue', 3000); return; }
    if (purse.on) { purse.cash -= cost; bank(); }
    const boughtAt = dock()?.name ?? home.n;
    garage.grantBoat(id, boughtAt); saveGarage();
    chosenBoat = id; store.set('boat', id); onBoatPick?.(id);
    chime.payout();
    alerts.show(`Welcome aboard ${spec.name}`, `Hailing port: ${garage.portFor(id)} \u00b7 ${spec.traits[0]}`, 'plain', 4200);
    redrawTab('Boat', 'Dock', 'Trips');
  };
  const marinaModal = new MarinaModal($('marina'), {
    sim, purse, garage, station: dock, busy: () => rides.busy, usd,
    buyUpgrade, buyBoat,
    pickBoat: (id) => { chosenBoat = id; onBoatPick?.(id); chime.tap(); alerts.show(`Boarded ${sim.spec.name}`, sim.spec.traits.join(' \u00b7 '), 'plain', 2800); },
    setName: (v) => { garage.cosmetics.name = v; syncCosmetics(); },
    setHullColor, setAccentColor, setEnsign,
    onToggle: (o) => { $('marina-btn').classList.toggle('on', o); if (o) closeOverlays('marina'); },
  });
  const openMarina = (tab?: MarinaTab) => {
    if (!sim.moored || !dock()?.marina || sim.over) return;
    keys.clear(); readKeys();
    closeOverlays('marina');
    marinaModal.open(tab);
  };

  // ---- tows ----
  /** What a tow from here costs, and where it ends. */
  const towQuote = () => towTo(world, sim.boat.x, sim.boat.y, purse.hard);
  /** A button for one, wherever it makes sense: adrift, or tied up hurt where nobody can mend her. Not with the patrol after her. */
  const towRow = (p: Panel) => {
    const t = towQuote(), chased = law.holding || law.state === 'chase' || law.state === 'ticket'; if (!t || sim.over || chased || sim.speedKn >= 3 || (sim.moored && (dock()?.marina || repairCost(sim.body) <= 0))) return;
    p.button(`Tow to ${t.to.name}, ${t.nmi.toFixed(1)} nmi${purse.on ? `, ${usd(t.fee)}` : ''}`, () => { const now = towQuote(); if (!now || law.holding || sim.speedKn >= 3) return; panel.close(); charge(now.fee, 'tow', (c) => towIn(c)); });
  };

  // ---- the hunt for the artifact ----
  let before = false; const hunt = new HuntPages({ sim, alerts, get: store.get, set: store.set, panel: () => panel, rattle: () => rattle(),
    show: (x, y, dock) => { setMode('map'); map.fit([[x - 500, y - 500], [x + 500, y + 500]]); const g = dock ? sim.resolve(x, y, dock, 'dock') : null; offer(g?.x ?? x, g?.y ?? y); },
    reveal: (then) => { before = paused; void screen.snap(); setPause(true); if (mode !== 'reality') setMode('reality'); viz.zoom = 1; viz.setCam('helm'); if (viz === real) viz.drag(75, 190); viz.artifact(true); setTimeout(then, viz === real ? 3000 : 500); },
    stow: () => { viz.artifact(true, true); viz.setCam(camMode); if (!before) setPause(false); },
    reward: (m, place) => { const paid = purse.on; if (paid) { purse.earn(m.cash); bank(); } rides.text({ who: SALESMAN, text: m.text }); chats.take(rides.texts); alerts.show(`A postcard from ${place}`, paid ? `${usd(m.cash)} tucked behind the stamp` : 'It\u2019s in the Artifact log', 'blue', 5200); },
    prize: () => { const back = purse.on ? garage.grantFsd() : (garage.grantFsd(), 0); saveGarage(); sub.free = true; if (back) { purse.earn(back); bank(); } redrawTab('Self-Driving', 'Dock'); return back ? `, and the ${usd(back)} you paid for the license is back in your account` : ''; },
    figures: () => [['Sailed', `${(trips.odo / 1852).toFixed(1)} nmi`], ['Longest without help', `${(trips.best / 1852).toFixed(1)} nmi`], ['People carried', String(rides.people)], ['Things hit this session', String(sim.stats.collisions)], ['Notes read out loud', 'All of them']] });
  // What the artifact gave is kept, even where the garage has been emptied since. A save from before there was a prize gets it from the first tick instead.
  if (hunt.hunt.given && !garage.hasLifetimeFsd()) { garage.grantFsd(); saveGarage(); sub.free = true; }

  // ---- controls panel ----
  const drawClock = (p: Panel) => {
    const set = p.head('Time of day', clockAt()), s = p.slider('Time of day', 0, 24, 0.05, ((hour % 24) + 24) % 24, (v) => { setHour(v); set(clockAt()); }); p.seg(TIMES.map(([n]) => [n, n] as const), () => { const h = ((hour % 24) + 24) % 24; return h < 4.6 || h >= 20 ? 'Night' : h < 8.5 ? 'Dawn' : h < 16.8 ? 'Day' : 'Sunset'; }, (n) => { const h = TIMES.find((t) => t[0] === n)![1]; setHour(h); s.value = String(h); set(clockAt()); });
  };
  const panel: Panel = new Panel($('controls'), ([
    { icon: 'helm', name: 'Self-Driving', draw: (p: Panel) => {
      p.head('Speed Profile'); p.seg(names.map((n) => [n, n] as const), () => ap.profile, (v) => { setProfile(v); p.redraw(); }); p.note({ Sloth: 'Slow and unhurried, inside the limit, with the widest gaps to other boats.', Chill: 'Keeps to the limit, with gentle speed and early, soft braking.', Standard: 'A balanced pace that goes a touch over the limit, as most people do.', Hurry: 'As fast as is safe for the water around you, whatever the sign says. Riders tip more for a fast trip, and you pay for any tickets.' }[ap.profile]);
      const top = profileTop(ap.profile), say = (v: number) => `${speedIn(v)} ${unit()}`, set = p.head('Top speed', say(capKn())); p.slider(sim.ashore ? 'Top speed in miles an hour' : 'Top speed in knots', 4, top, 1, Math.round(capKn()), (v) => { setCap(v); set(say(v)); });
      if (purse.on && !sub.free) { const say = () => (sub.left > 0 ? `${mins(sub.left)} left` : sub.grace ? 'Ends with this trip' : 'Off'), due = p.head('Subscription', say()); live = () => due(say()); p.note(`${usd(DAY_PRICE)} for each game day, about ${Math.round(wait(DAY) / 60)} minutes of play at normal speed. It only comes out of money you have, never as a debt. Without it you can still steer, tie up, charge and make repairs.`); p.toggle('Renew each day', 'Off lets it run out', () => sub.renew, (v) => { sub.renew = v; store.set('renew', v ? '1' : '0'); p.redraw(); }); }
      p.head('On screen'); p.toggle('Vessel labels', 'Name, distance and speed of boats being tracked', () => flag('labels'), (v) => { setFlag('labels', v); showFlags(); }); p.toggle('Close-range sensing', 'Points on piers and walls when moving slowly', () => flag('sensing'), (v) => { setFlag('sensing', v); showFlags(); }); p.toggle('Show route thinking', 'Highlight candidate routes while self-driving', () => thinking, (v) => { thinking = v; setFlag('mind', v); });
      p.head('Driver'); p.toggle('Learn in background', 'Practises simulated trips while you have the helm; shows a grey wheel on the HUD when active', () => flag('learn', spare()), (v) => { setFlag('learn', v); practise(); });
      const dueUpdate = live;
      const runs = p.head('Practice runs', ''), local = p.head('On this device', '');
      p.note('Runs include short simulations of different choices on the same stretch of water. The driver keeps a change only after it passes two sets of checks.');
      p.toggle('Shadow mode', 'Compare the original untrained judge with the active driver. Only the active driver steers.', () => !!ap.shadow, on => {
        ap.shadow = on ? awaken(newborn()) : null;
        p.redraw();
      });
      const compare = ap.shadow ? p.head('Last decision', '') : null;
      const clip = ap.clips.at(-1);
      if (clip) {
        const last = clip[clip.length - 1];
        p.head('Last takeover', clip.length + ' decisions');
        p.note('At the last recorded decision the boat was making ' + (last.speed / KN).toFixed(1) + ' kn. The driver chose ' + Math.round(last.factor * 100) + '% of target speed.');
      }
      live = () => {
        dueUpdate?.();
        runs(learner.trips.toLocaleString());
        local(learner.localTrips.toLocaleString());
        const frame = ap.lastFrame;
        compare?.(frame?.shadow == null ? 'Waiting' : frame.chosen === frame.shadow ? 'Same choice' : 'Different choice');
      };
      live();
    } },
    { icon: 'cam', name: 'Cameras', draw: (p: Panel) => {
      p.head('Driving view'); p.seg(CAMS, () => camMode, (m) => { setCam(m); chime.tap(); leaveScreen(); });
      const E = sim.eyes, seen = (i: number) => [...E.tracks.values()].filter((k) => k.looks > 1 && k.cam === i && !k.gone).sort((a, b) => a.d - b.d), say = (i: number) => { const k = seen(i), c = CAMERAS[i]; return `${c.name} (${Math.round((c.fov * 180) / Math.PI)}\u00b0): ${k.length ? `${k.length} in view, ${label(k[0].as)} at ${near(k[0].d)}` : 'clear'}`; };
      const shoreTxt = () => (E.pictures ? (Number.isFinite(E.shoreAhead) && E.shoreAhead < 300 ? `Shore / pier ${near(E.shoreAhead)}` : 'Open ahead') : 'Chart only');
      const shoreHead = p.head('What she can see', shoreTxt());
      p.note('Nine cameras on the hardtop find every other vessel, plus nearby shorelines and piers, for the self-driving. Four are fisheyes that each see more than half way round, down to the water beside her. The other five see further. If none of them can make something out, she does not know it is there. Ships, ferries and tugs in view also say by radio how long they are and where they are going, as real ones must.');
      const bent = CAMERAS.map((c) => (c.fisheye ? new Glass(c, 480, 300, sim.spec) : null)), views = CAMERAS.map((_, i) => ({ ...p.screen(bent[i]?.w ?? WIDE, bent[i]?.h ?? TALL), n: -1, im: new ImageData(bent[i]?.w ?? WIDE, bent[i]?.h ?? TALL) })); let from: unknown = null;
      p.head('Blind spots'); p.toggle('Side camera in the corner', 'Shows the side she is moving over to, or coming alongside, and turns amber or red when someone is close there', () => flag('blind'), (v) => setFlag('blind', v));
      p.head('Steering'); p.toggle('Find boats by reading the pictures', 'She steers by what she finds in the pictures above. Off uses less battery, and works out what each camera could see instead', () => reading, (v) => { reading = v; setFlag('reading', v); });
      live = () => { shoreHead(shoreTxt()); const all = E.pics.length ? E.pics : E.look(world, sim.boat, sim.traffic.list, performance.now(), phone ? 1 : 2), fresh = all !== from; from = all; all.forEach((q, i) => {
        const o = views[i], { g, say: tell, im } = o, lens = bent[i], d = im.data; if (o.n === q.n && !fresh) return; o.n = q.n;
        if (lens) lens.draw(q, d, E.light); else for (let a = 0, b = 0; b < q.px.length; a += 4, b += 3) { d[a] = q.px[b]; d[a + 1] = q.px[b + 1]; d[a + 2] = q.px[b + 2]; d[a + 3] = 255; } g.putImageData(im, 0, 0); g.lineWidth = 2;
        for (const k of seen(i)) { const at = E.frame(k, sim.boat); if (!at) continue; const [x0, y0, x1, y1] = at, box = [x0 - 3, Math.max(1, y0 - 3), x1 + 3, Math.min(TALL - 2, y1)] as const; g.strokeStyle = ap.focus?.id === k.as.id ? '#ffa52e' : '#2ecc6f'; if (!lens) { g.strokeRect(box[0], box[1], box[2] - box[0], box[3] - box[1]); continue; } g.beginPath(); for (const [x, y] of lens.outline(box)) g.lineTo(x, y); g.closePath(); g.stroke(); }
        tell(say(i)); }); }; live();
    } },
    { icon: 'hull', name: 'Boat', draw: (p: Panel) => {
      p.head(sim.spec.name, `${sim.spec.seats} seats \u00b7 ${sim.spec.packKwh} kWh \u00b7 ${sim.spec.topKn} kn`); p.note(sim.spec.tagline);
      const st = dock();
      if (sim.moored && st?.marina) {
        p.note(`Moored at ${st.name}. Open the separate Marina & Boatyard terminal to install upgrades, repaint, or board another boat docked outside.`);
        p.button(`Open ${st.name} Boatyard`, () => { panel.close(); openMarina('Brokerage'); });
      } else {
        const nearM = nearestMarina(world, sim.boat.x, sim.boat.y);
        p.note(`Navigate to any covered Full-Service Marina (marked with blue & gold boathouse icons on your chart) to buy upgrades, repaint, or switch vessels.`);
        if (nearM) p.button(`Set course for ${nearM.name}`, () => { panel.close(); if (go(nearM.x, nearM.y, nearM.name, 'dock') && !ap.engaged && sim.selfDriving) engage(); });
      }
      p.head('Schlooper'); p.note('Requests, reviews and what you\u2019ve earned are in the ride app.'); p.button('Open Schlooper', () => openApp());
      p.head('Condition'); const set = p.state(big.el, state()); big.set(sim.body); live = () => { big.set(sim.body); set(state()); };
      p.head('Damage'); p.note(sim.harm === 0 ? 'Nothing breaks and the battery never quite runs out.' : `${sim.harm < 1 ? 'Knocks hurt half as much. ' : ''}Hard hits damage the side they land on, and a side stove in lets water aboard. A trip ends if she sinks, runs out of charge, is stuck hard aground, loses her motors, or hits a person or a whale.`);
      p.button('Shore power & repairs', () => panel.open('Dock')); p.button('Change your character', () => void editMe()); towRow(p);
      hunt.compartment(p);
      p.head('Speed limits'); p.note(!sim.police ? 'The harbor patrol has the day off.' : 'If the harbor patrol sees you speeding or driving dangerously, or somebody calls it in, they come for you. You pay the ticket whoever was driving. Run and be caught, and the trip is over.');
    } },
    { icon: 'bolt', name: 'Dock', draw: (p: Panel) => {
      const st = dock(), lim = Math.round(purse.limit * 100), money = p.head(purse.on ? 'Wallet' : 'Money is off', purse.on ? usd(purse.cash) : undefined);
      if (purse.on && purse.level) p.note(`${purse.cash < 0 ? 'You\u2019re in debt. ' : ''}Bills paid on credit so far: ${purse.level}. Prices, fines and knocks are up ${Math.round((purse.hard - 1) * 100)}%${purse.cash < 0 ? `, and the next bill adds a ${usd(purse.fee)} fee` : ''}.`);
      if (!st) p.note(sim.moored ? 'There is no charging post at this dock.' : 'Tie up at any harbor to charge. Repairs are done at marinas.');
      const pct = p.head(st ? `${st.marina ? 'Supercharging' : 'Charging'} at ${st.name}` : 'Battery', pc(sim.charge)), bar = p.bar(sim.charge), left = () => Math.max(0, purse.limit - sim.charge), rows = (): [string, string][] => [['Status', !st ? 'Not plugged in' : sim.charge >= purse.limit - 0.002 ? 'Complete' : sim.shore.fast ? `${st.marina ? 'Supercharging' : 'Charging'}, ${stay(left() * sim.chargeSeconds(true))} left` : sim.charge < sim.shore.charge - 0.002 ? 'Slow free charge' : 'Stopped'], ...(purse.on && st ? [['Price', `${usd(purse.price(st))}/kWh`], ['This stop', usd(purse.power)], [`Rest, to ${lim}%`, usd(chargeCost(sim.charge, purse.limit, purse.price(st), sim.spec.packKwh))]] as [string, string][] : [])], set = p.stats(rows());
      if (purse.on) { const l = p.head('Charge limit', `${lim}%`); p.slider('Charge limit in percent', 40, 100, 5, lim, (v) => { purse.limit = v / 100; store.set('limit', String(purse.limit)); l(`${v}%`); }); p.toggle('Charge on arrival', `Without it you get a slow free charge up to ${Math.round(FREE_CHARGE * 100)}%`, () => purse.auto, (v) => { purse.auto = v; store.set('plug', v ? '1' : '0'); p.redraw(); }); if (st && purse.auto && purse.cash <= 0 && !purse.lend) { p.note('With nothing in hand, the dock gives you its slow free charge.'); p.button(`Fast charge on credit, with a ${usd(purse.fee)} fee`, () => { purse.lend = true; p.redraw(); }); } }
      let hull: (s: string) => void = () => {}; const due = () => repairCost(sim.body) * purse.hard, cost = due(); if (purse.on && !purse.freeWork && (cost > 0 || purse.repairing)) { hull = p.head('Repairs', usd(cost)); if (st?.marina) { p.note(`The yard slowly patches her up to ${Math.round(FREE_MEND * 100)}% for nothing. You pay for the rest as the work is done.`); p.button(purse.repairing ? 'Stop repairs' : `Repair everything, ${usd(cost)}`, () => { purse.repairing = !purse.repairing; p.redraw(); }); } else { const m = nearestMarina(world, sim.boat.x, sim.boat.y); p.note(`Only a marina can mend her${m ? `, and the nearest is ${m.name}, ${near(far(m.x, m.y))} away` : ''}. Any other dock will plug a hole and pump her out for nothing.${crippled(sim.body) ? ' As she is, self-driving will only take her to a marina, slowly.' : ''}`); towRow(p); } }
      if (sim.moored && st?.marina) {
        p.head('Marina & Boatyard', '2\u00d7 charge & repair');
        p.note(`Full-service facilities are available right here at ${st.name}.`);
        p.button(`Open ${st.name} Boatyard`, () => { panel.close(); openMarina(); });
      } else {
        const nearM = nearestMarina(world, sim.boat.x, sim.boat.y);
        if (nearM) {
          p.head('Nearest Marina', nearM.name);
          p.note(`Covered Full-Service Marinas offer 2\u00d7 supercharging, express repairs, upgrades, boatyard paint, and brokerage (${near(far(nearM.x, nearM.y))} away).`);
          p.button(`Set course for ${nearM.name}`, () => { panel.close(); if (go(nearM.x, nearM.y, nearM.name, 'dock') && !ap.engaged && sim.selfDriving) engage(); });
        }
      }
      p.head('Harbor prices'); p.stats(stations(world).slice().sort((a, b) => a.price - b.price).map((q) => [`${q.name}${q.marina ? ' \u2605 Marina' : ''}`, `${usd(purse.price(q))}/kWh`]));
      live = () => { if (purse.on) money(usd(purse.cash)); pct(pc(sim.charge)); bar(sim.charge); set(rows()); hull(usd(due())); };
    } },
    { icon: 'note', name: 'Artifact', draw: (p: Panel) => hunt.log(p) },
    { icon: 'screen', name: 'Display', draw: (p: Panel) => {
      if (real) { p.head('On this screen'); p.seg([['real', '360 cameras'], ['simple', 'Simple']] as const, () => style, (v) => void setStyle(v)); }
      drawGraphics(p, gfxPage);
      const wxHead = p.head('Weather', sky.name); p.note('It pushes the boat about, raises the sea, and cuts how far you, the cameras and everyone else can see.');
      if (shared.on) { p.head('Time of day', clockAt()); p.note('Everybody in the room has the same time, weather, boats and drawbridges.'); } else { p.head('Length of a day'); p.seg(DAYS, () => dayLen, (v) => { dayLen = v; hourT = sim.t; store.set('day', v); }); }
      p.head('Map'); p.seg([['sat', 'Satellite'], ['chart', 'Chart']] as const, () => (map.sat ? 'sat' : 'chart'), (v) => setSat(v === 'sat'));
      p.head('Performance'); p.toggle('Frame rate', 'How many pictures a second, and how sharp they are drawn', () => flag('fps', false), (v) => { setFlag('fps', v); meter.on(v); });
      p.head('Stutters'); p.note(late.brief()); p.button('Copy the list of stutters', () => void copyStutters());
      live = () => wxHead(sky.name);
    } },
    { icon: 'vol', name: 'Sound', draw: (p: Panel) => drawSound(p, soundPage) },
    { icon: 'trip', name: 'Trips', draw: (p: Panel) => {
      const s = sim.stats, n = (m: number) => `${(m / 1852).toFixed(1)} nmi`;
      if (fleet) {
        const session = fleet, status = p.head('Multiplayer', session.status);
        live = () => status(session.id ? 'Boat ' + session.id + ' · ' + (1 + session.players.length) + '/8' : session.status);
        live();
        p.note('Sail together on ' + here.name + '. Look for colored flags and numbered chart markers. Everybody starts at a dock of their own, and has the same weather and traffic. Your boats can hit, damage and sink each other, except at a dock. Time runs at one speed for everyone. Everybody starts fresh in a room, and your own game stays as you left it.');
        const c = garage.policy, left = Math.max(1, Math.ceil((POLICY_DAY - c.t) / 60));
        p.head('Insurance', `${usd(policyRate())} a day`);
        p.note(`${c.due ? `You owe ${usd(c.due)}. It comes out once you have it. ` : `Next bill in ${left} min. `}The price goes by your boat${c.accidents ? ` and the ${c.accidents === 1 ? 'accident' : `${c.accidents} accidents`} on your record` : ' and any accidents you cause'}. A day without one takes one off. If somebody else sinks you, it pays ${COVERED * 100}% of the claim.`);
        const invite = new URL('/', location.origin);
        invite.search = new URLSearchParams({ title: '0', place: here.id, room }).toString();
        p.button('Chat, voice and captains', () => { panel.close(); crew?.chat(); });
        p.button('Copy invite link', async () => {
          try { await navigator.clipboard.writeText(invite.href); alerts.show('Invite link copied'); }
          catch { window.prompt('Copy this invite link', invite.href); }
        });
        p.button('Leave session', () => {
          panel.close();
          leaveRoom();
        });
      }
      drawLogbook(p, {
        logbook,
        placeId: world.meta.id,
        placeName: here.name,
        places: world.meta.places,
        paid: purse.on,
        marinas: marinaNames,
        stats: { odo: trips.odo, rides: rides.count, harbors: logbook.totalFound(), ownedBoats: garage.owned.size, cleanDocks: logbook.cleanDocks },
        sailTo: (spot) => { panel.close(); if (go(spot.x, spot.y, spot.n, spot.mode) && !ap.engaged && sim.selfDriving) engage(); },
        enterPhotoMode: () => { void enterPhotoMode(); },
        saves: !inRoom,
        exportSave: () => { pen.write(); return encodeTransfer((k) => rawStorage.getItem(k)); },
        importSave: (data) => { const f = career.adopt(data, here.id); return f ? excuse(f) : null; },
      });
      p.head('This session');
      p.stats([['Odometer', n(trips.odo)], ['Self-driven', `${s.distance > 1 ? Math.floor((s.selfDriven / s.distance) * 100 + 0.01) : 0}%`], ['Current streak', n(sim.streak)], ['Best streak', n(trips.best)], ['Interventions', String(s.interventions)], ['Contacts', String(s.collisions + s.groundings)], ['Trips cut short', String(s.failures)], ['Closest pass', Number.isFinite(s.minSep) ? `${Math.max(0, Math.round(s.minSep))} m` : 'None yet']]);
      if ($('tplace').dataset.many && !inRoom) p.button('Sail somewhere else', () => { panel.close(); keepTrip(); $('tplace').click(); });
    } },
    { icon: 'pad', name: 'Controller', draw: (p: Panel) => drawPad(p, padPage) },
    { icon: 'info', name: 'About', draw: (p: Panel) => {
      p.head('Sock Boy\u2019s Boat Adventure'); p.note(`A boat that drives itself. You are sailing ${here.name}.`); if (prompt) p.button('Install app', () => void install());
      p.head('Keyboard'); p.stats([['Start self-driving or take over', 'Space'], ['Throttle and rudder', 'W A S D'], ['Side thrusters', 'Q E'], ['Tie up or drop anchor', 'T'], ['Map, Calm Mode', 'M, K'], ['Camera, and how this screen looks', 'C, V'], ['Horn, and ask a drawbridge to open', 'H'], ['Pause, slower, faster', 'P , .'], ['Talk, in a room', 'B']]);
      p.head('The map'); p.note(here.about); p.link('Licenses for the code and lettering used here', './licenses.txt'); drawChangelog(p);
    } },
    { icon: 'key', name: 'Cheats', hidden: () => !cheats.unlocked, draw: (p: Panel) => drawCheats(p, { cheats, use: useCheats, gunHelp: () => gunWords?.(touch, prompts.on && pp.binds.faster !== null ? spoken(pp.binds.faster, padBrand()) : '') ?? '', clock: drawClock, hide: () => { cheats.unlocked = false; useCheats(); panel.open('Self-Driving'); chime.tap(); alerts.show('Back to the normal game', '', 'plain', 3000); }, sky: () => sky.name, jumpWith: () => (prompts.on ? `Hold ${spoken(B.lb, padBrand())} and ${spoken(B.rb, padBrand())} together.` : touch ? 'Hold the round arrow button beside the thrusters.' : 'Hold J.'), cash: (n) => { purse.earn(n); bank(); chime.tap(); alerts.show('Wallet', usd(purse.cash), 'plain', 1600); } }) },
  ]).map((t) => ({ ...t, draw: (p: Panel) => { live = null; t.draw(p); } })));
  tapsOpen($('cbody'), () => panel.tab === 'About', unlock);
  panel.onToggle = (o) => { pageTurned(); $('bboat').classList.toggle('on', o); if (o) closeOverlays('panel'); else live = null; };
  /** The picture of the land for the chart. Where the page keeps only one copy of things, it is fetched when the chart wants it and let go when it doesn't. */ let aerial: ImageBitmap | null = null;
  const chartPhoto = (v: boolean) => { if (!oneCopy.on) { map.setPhoto((land?.photo.image as CanvasImageSource | undefined) ?? null, v); return; } map.setPhoto(v ? aerial : null, v); if (!v) { aerial?.close(); aerial = null; } else if (land && !aerial) void fetch(`./data/${here.landSmall}`).then((r) => r.blob()).then((b) => createImageBitmap(b)).then((i) => { if (!flag('sat')) { i.close(); return; } aerial = i; setSat(true); panel.redraw(); }).catch(() => { /* the plain chart stays */ }); };
  const setSat = (v: boolean) => { setFlag('sat', v); chartPhoto(v); $('sat').hidden = !land; $('sat').classList.toggle('on', map.sat); paint(); };

  // ---- buttons ----
  const nextCam = () => { if (mode !== 'reality') setMode('reality'); const i = CAMS.findIndex((c) => c[0] === camMode), [m, n] = CAMS[(i + 1) % CAMS.length]; setCam(m); alerts.show(n, '', 'plain', 1000); redrawTab('Display'); };
  const nextTime = () => { if (shared.on) { alerts.show(clockAt(), 'Everybody here has the same time of day', 'plain', 2200); return; } const i = TIMES.findIndex(([, h]) => h > hour % 24 + 0.2), [n, h] = TIMES[i < 0 ? 0 : i]; setHour(h); alerts.show(n, clockAt(), 'plain', 1100); redrawTab('Display', 'Cheats'); };
  const on = (id: string, f: () => void) => { $(id).onclick = f; };
  on('start', toggle); on('take', toggle); on('menu', () => { chime.tap(); if (mode === 'calm') setMode(back); else screen.enter(); }); on('drive', () => { chime.tap(); leaveScreen(); }); on('panchor', () => { const was = holding; if (was) setPause(false); tieUp(); if (loose() && !sim.tying) { if (was) { holding = false; hold(); } alerts.show(sim.speedKn > 2.2 ? 'Slow down first' : 'Can\u2019t anchor here', '', 'plain', 2200); } }); on('flip', flip); on('qanchor', () => $('panchor').click()); on('qcam', () => { chime.tap(); nextCam(); }); on('qhorn', () => $('phorn').click()); on('pcam', () => panel.open('Cameras')); on('phorn', () => { if (holding) chime.horn?.(); else if (!paused) sim.horn(); }); on('phull', () => panel.open('Boat')); on('tie', () => tieUp()); on('marina-btn', () => { chime.tap(); openMarina(); }); on('bmenu', () => { chime.tap(); if (pauseMenu.isOpen) pauseMenu.close(); else openPauseMenu(); }); /* a button that has been clicked lets go of the keyboard, or Space would press it again */ addEventListener('click', (e) => { if (e.detail) (e.target as Element).closest<HTMLElement>('button')?.blur(); }); on('go', toggle); on('mode', () => panel.open('Self-Driving')); on('fsd-wheel', () => panel.open('Self-Driving')); on('bset', () => panel.open('Self-Driving')); on('bboat', () => (panel.isOpen ? panel.close() : panel.open(hunt.hunt.news ? 'Artifact' : undefined))); on('tend', endTrip); on('tadd', openSearch); on('tnav', openSearch); on('bfind', openSearch); on('wclose', closeSearch);
  on('bmap', () => setMode(mode === 'reality' ? 'map' : 'reality')); on('thumb', () => setMode(mode === 'map' ? 'reality' : 'map')); on('bcalm', () => setMode(mode === 'calm' ? back : 'calm')); on('bcam', () => (panel.isOpen && panel.tab === 'Cameras' ? panel.close() : panel.open('Cameras'))); on('bsky', nextTime); on('bhorn', () => { if (!paused) sim.horn(); }); on('bvol', () => { setSnd(!loud()); chime.tap(); redrawTab('Sound'); }); on('volm', () => bumpVol(-0.1)); on('volp', () => bumpVol(0.1)); on('capm', () => setCap(capKn() - 1)); on('capp', () => setCap(capKn() + 1));
  on('slow', () => step(-1)); on('fast', () => step(1, portraitPhone() || screen.stage === 'off')); /* no room for a slower button beside it there */ on('pause', playPause); on('recent', () => { map.follow = true; map.scale = Math.max(map.scale, 0.12); map.zoomBy(1); }); on('zin', () => map.zoomBy(1.6)); on('zout', () => map.zoomBy(1 / 1.6)); on('sat', () => setSat(!map.sat));
  on('pager', () => { const n = (Number($('now').dataset.page) + 1) % 3; $('now').dataset.page = String(n); }); on('tmore', () => { const a = $('arrive'); a.hidden = !a.hidden; });
  for (const b of $('arrive').querySelectorAll<HTMLElement>('button')) b.onclick = () => { const g = ap.goal; if (g) go(g.x, g.y, g.name, b.dataset.a as 'dock' | 'anchor'); };
  addEventListener('pointerdown', (e) => { wake(); const n = e.target as Element; if (!n.closest('#arrive, #tmore')) $('arrive').hidden = true; const boat = screen.stage === 'on' && n.id === 'viz'; /* turning the boat round leaves the page open */ if (panel.isOpen && !boat && !n.closest('#controls, #points, #bar, #mode, #fsd-wheel, #fsd-faults, #bset, #cond, #cash')) panel.close(); if (schloop.isOpen && !boat && !n.closest('#schlooper, #bar, #ride')) schloop.close(); if (!$('search').hidden && !n.closest('#search, #tnav, #tadd, #bfind, #start, #viz, #map')) closeSearch(); }, true); addEventListener('keydown', wake);

  // ---- manual control: keyboard, touch stick, thrusters ----
  const keys = new Set<string>(), stick = { x: 0, y: 0 }, lever = { throttle: 0, rudder: 0, sway: 0 }; let side = 0, stickId = -1; /** Both shoulder buttons of a controller are down. Together they cancel out, so that is free to mean something else. */ let padHop = false;
  const readKeys = () => { const m = sim.manual; sim.jump.held = sim.jump.on && !paused && (keys.has('KeyJ') || !!hopButton?.down || padHop); if (paused) { m.throttle = 0; m.rudder = 0; m.sway = 0; return; } const k = (...c: string[]) => (c.some((v) => keys.has(v)) ? 1 : 0); m.throttle = clamp(k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') * 0.6 + (stick.y > 0 ? stick.y : stick.y * 0.6) + (lever.throttle > 0 ? lever.throttle : lever.throttle * 0.6), -0.6, 1); m.rudder = clamp(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + stick.x + lever.rudder, -1, 1); m.sway = clamp(k('KeyE') - k('KeyQ') + side + lever.sway, -1, 1); };
  // The word for the hidden page is made of keys that steer. With nobody at the helm, a key that may be part of it only counts once it's held, so typing it leaves her tied up, or driving herself.
  const press = (code: string) => { keys.add(code); readKeys(); }, gate = new Gate(press); let was = { self: false, tied: false, hook: false };
  const typedIt = () => { gate.drop(); keys.clear(); readKeys(); unlock(); if (was.self && !ap.engaged) sim.engage(); else if (was.tied && !sim.moored) sim.tieUp(); else if (was.hook && !sim.anchor) sim.anchorHere(); };
  // The arrow keys walk through menus that have the whole screen. This is also how a controller that Steam turns into a keyboard gets about.
  addEventListener('keydown', (e) => {
    if (photo.active) return;
    const d = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as Record<string, Dir>)[e.key], at = e.target as HTMLInputElement; if (!d || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || (at.tagName === 'INPUT' && (at.type !== 'range' || d === 'left' || d === 'right'))) return;
    const s = padScope(); if (s?.whole) { e.preventDefault(); arrowTo(s.root, d); }
  });
  const PHOTO_MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE', 'PageUp', 'PageDown', 'ShiftLeft', 'ShiftRight']);
  addEventListener('keydown', (e) => {
    if (!$('debt').hidden || !$('over').hidden || !$('places2').hidden || posing || !!document.getElementById('tablet') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (pauseMenu.isOpen) {
      if (e.code === 'Escape') { e.preventDefault(); pauseMenu.back(); }
      return;
    }
    if (document.body.classList.contains('titled')) return;
    if (e.code === 'Escape') {
      if (photo.active) { e.preventDefault(); photo.exit(); return; }
      if (marinaModal.isOpen) { marinaModal.close(); return; }
      if (!$('search').hidden) { closeSearch(); return; }
      if (!$('arrive').hidden) { $('arrive').hidden = true; return; }
      if (panel.isOpen) { panel.close(); return; }
      if (schloop.isOpen) { schloop.close(); return; }
      if (pick) { hidePick(); return; }
      if (mode === 'calm') { setMode(back); return; }
      if (screen.open) { leaveScreen(); return; }
      openPauseMenu();
      return;
    }
    if (photo.active) {
      if (PHOTO_MOVE_KEYS.has(e.code)) {
        const at = e.target as HTMLInputElement;
        if (at?.tagName === 'INPUT' && at.type === 'range' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) return;
        if (e.code.startsWith('Arrow') || e.code === 'PageUp' || e.code === 'PageDown') e.preventDefault();
        photoKeys.add(e.code);
      }
      return;
    }
    if (marinaModal.isOpen) return;
    const at = e.target as HTMLInputElement, on = at.tagName; if ((on === 'INPUT' && (at.type !== 'range' || /^(Arrow|Home|End|Page)/.test(e.code))) || (on === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter'))) return; /* the focused control keeps its own keys */
    if (!$('search').hidden) return;
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    if (paused) { if (!e.repeat && e.code === 'KeyP') setPause(false); else if (!e.repeat && screen.stage === 'on' && ['KeyM', 'KeyV'].includes(e.code)) { if (e.code === 'KeyM') $('bmap').click(); else if (real) void setStyle(style === 'real' ? 'simple' : 'real'); } return; }
    const w = e.repeat || cheats.unlocked ? 'now' : gate.hear(e.key, e.timeStamp, ap.engaged || !!sim.moored || !!sim.tying || !!sim.anchor); if (gate.fresh && w !== 'now') was = { self: ap.engaged, tied: !!sim.moored || !!sim.tying, hook: !!sim.anchor }; if (w === 'done') { typedIt(); return; } if (!e.repeat) { if (e.code === 'KeyF' || e.code === 'Space') toggle(); else if (e.code === 'KeyT') tieUp(); else if (e.code === 'KeyM') $('bmap').click(); else if (e.code === 'KeyK') $('bcalm').click(); else if (e.code === 'KeyH') sim.horn(); else if (e.code === 'KeyP') playPause(); else if (e.code === 'KeyC') nextCam(); else if (e.code === 'KeyV') { if (screen.stage === 'on' && real) void setStyle(style === 'real' ? 'simple' : 'real'); } else if (e.code === 'Period') step(1); else if (e.code === 'Comma') step(-1); } if (w === 'wait') gate.hold(e.code); else press(e.code);
  });
  addEventListener('keyup', (e) => { gate.drop(e.code); keys.delete(e.code); photoKeys.delete(e.code); readKeys(); }); addEventListener('blur', () => { gate.drop(); keys.clear(); photoKeys.clear(); stick.x = stick.y = side = 0; stickId = -1; knob.style.transform = ''; vp.clear(); map.clearPointers(); mini.clearPointers(); readKeys(); });
  const st = $('stick'), knob = st.firstElementChild as HTMLElement, mv = (e: PointerEvent) => { const r = st.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / R, y = (R - (e.clientY - r.top)) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = Math.abs(x) < 0.12 ? 0 : x; stick.y = Math.abs(y) < 0.12 ? 0 : y; knob.style.transform = `translate(${x * R * 0.6}px, ${-y * R * 0.6}px)`; readKeys(); }, end = (e: PointerEvent) => { if (e.pointerId !== stickId) return; stickId = -1; stick.x = stick.y = 0; knob.style.transform = ''; readKeys(); };
  st.onpointerdown = (e) => { if (stickId !== -1) return; stickId = e.pointerId; try { st.setPointerCapture(e.pointerId); } catch { /* synthetic */ } mv(e); }; st.onpointermove = (e) => { if (e.pointerId === stickId) mv(e); }; st.onpointerup = st.onpointercancel = end;
  hopButton = new JumpButton($('thr'), readKeys); for (const b of $('thr').querySelectorAll('button')) { b.onpointerdown = (e) => { try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ } side = Number(b.dataset.s); readKeys(); }; b.onpointerup = b.onpointercancel = () => { side = 0; readKeys(); }; }
  // Look around, zoom and tap. Three fingers down for Calm Mode, one finger up to leave it.
  const vp = new Map<number, [number, number]>(); let vs = 0, vMid: [number, number] = [0, 0], travel = 0, downT = 0, fingers = 0, swipe = 0;
  const vspan = () => { const p = [...vp.values()]; return p.length === 2 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0; };
  const vcenter = (): [number, number] => { const p = [...vp.values()]; return p.length === 2 ? [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2] : [0, 0]; };
  const photoPxToM = () => {
    const pp2 = viz?.getPhotoParams?.() ?? { fov: 48, roll: 0, dist: 20 };
    const dist = pp2.dist ?? 20;
    return (dist * 2 * Math.tan((pp2.fov * Math.PI) / 360)) / Math.max(200, stageH || stage.clientHeight || 720);
  };
  const down = (e: PointerEvent) => { try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } if (!vp.size) { travel = swipe = fingers = 0; downT = performance.now(); } vp.set(e.pointerId, [e.clientX, e.clientY]); fingers = Math.max(fingers, vp.size); vs = vspan(); vMid = vcenter(); };
  const move = (e: PointerEvent) => {
    const p = vp.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; vp.set(e.pointerId, [e.clientX, e.clientY]); travel += Math.hypot(dx, dy); swipe += dy / vp.size;
    if (photo.active) {
      if (vp.size === 2) {
        const s = vspan(), c = vcenter();
        if (vs > 0 && s > 0) viz.zoomPhoto?.(Math.log(vs / s));
        const dmx = c[0] - vMid[0], dmy = c[1] - vMid[1];
        if (Math.hypot(dmx, dmy) > 0.2) {
          const sc = photoPxToM();
          viz.movePhoto?.(-dmx * sc, dmy * sc, 0, 0, 0, 'pan');
        }
        vs = s; vMid = c;
      } else if (vp.size === 1) {
        const isPan = (e.buttons & 2) !== 0 || (e.buttons & 4) !== 0 || e.shiftKey;
        if (isPan) {
          const sc = photoPxToM();
          viz.movePhoto?.(-dx * sc, dy * sc, 0, 0, 0, 'pan');
        } else if (e.altKey) {
          viz.movePhoto?.(0, 0, 0, -dx * 0.0045, dy * 0.0038, 'freelook');
        } else {
          viz.movePhoto?.(0, 0, 0, -dx * 0.0055, dy * 0.0045, 'orbit');
        }
      }
      return;
    }
    if (paused && !posing && screen.stage !== 'on') return;
    if (vp.size === 3 && swipe > 70 && mode !== 'calm') { setMode('calm'); vp.clear(); } else if (mode === 'calm') { if (swipe < -60) { setMode(back); vp.clear(); } } else if (vp.size === 2) { const s = vspan(); if (vs) viz.zoom = clamp((viz.zoom * vs) / s, 0.5, 5); vs = s; } else if (vp.size === 1 && travel > 6) viz.drag(dx, dy);
  };
  const up = (e: PointerEvent) => { const had = vp.delete(e.pointerId); vs = vspan(); vMid = vcenter(); if (had && !photo.active && e.type === 'pointerup' && fingers === 1 && travel <= 6 && performance.now() - downT < 450) { const r = vizC.getBoundingClientRect(); tap(e.clientX - r.left, e.clientY - r.top); } };
  vizC.onpointerdown = down; vizC.onpointermove = move; vizC.onpointerup = vizC.onpointercancel = up;
  vizC.addEventListener('contextmenu', (e) => { if (photo.active) e.preventDefault(); });
  const swipes = new Swipes(), OWN = '#talk, #controls, #marina, #marina-btn, #pause-menu, #photobar, #photopill, #schlooper, #search, #stick, #thr, #arrive, #load, #me, #over, #debt, #places2, #tablet, #fsd-wheel, #fsd-faults, input'; // places where a swipe scrolls, steers or means nothing
  addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') swipes.start(e.pointerId, e.clientX, e.clientY, performance.now(), mode !== 'calm' && !posing && !photo.active && !document.body.classList.contains('titled') && !(e.target as Element).closest?.(OWN), e.isPrimary); }, true);
  addEventListener('pointermove', (e) => swipes.move(e.pointerId, e.clientX, e.clientY), true); for (const k of ['pointerup', 'pointercancel'] as const) addEventListener(k, (e) => { const d = swipes.end(e.pointerId, performance.now()); if (d) oneStep(d); }, true);
  vizC.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (photo.active) { if (mode === 'reality') viz.zoomPhoto?.(e.deltaY * 0.0012); return; }
    if (paused && !posing && screen.stage !== 'on') return;
    if (mode === 'reality') viz.zoom = clamp(viz.zoom * Math.exp(e.deltaY * 0.001), 0.5, 5);
  }, { passive: false });

  // ---- the character editor: the skipper steps out onto the swim platform to be looked at ----
  const me = player(store.get('me')); let posing = false, simpleBefore = false, wasPaused = false, modeBefore: Mode = 'reality'; const aimMe = () => { if (!posing || !real) return; const s = stage.getBoundingClientRect(), m = $('me').getBoundingClientRect(), tall = m.width > s.width * 0.8; real.portrait(true, tall ? 0 : -(s.right - m.left) / 2 / s.width, tall ? -(s.bottom - m.top) / 2 / s.height : 0.01); };
  const drawMe = () => drawCharacter($('mebody'), me, (l) => { chime.tap(); real!.dress(l); store.set('me', JSON.stringify(l)); }, hunt.hunt.open, (z) => { viz.zoom = z; });
  const editMe = async () => { if (posing) return; closeOverlays(); startScreen?.stop(); if (mode !== 'reality') setMode('reality'); await screen.snap(); simpleBefore = viz !== real; modeBefore = mode; if (simpleBefore) await showView('real'); if (!real) { if (document.body.classList.contains('titled')) startScreen?.start(); return; } if (mode !== 'reality') setMode('reality'); wasPaused = paused; if (!sim.moored) setPause(true); posing = true; document.body.classList.add('posing'); $('me').hidden = false; viz.zoom = zoomOf(); if (sunAt(hour)[1] < 0.25) viz.setHour(16, true); aimMe(); drawMe(); $('medone').focus({ preventScroll: true }); };
  /** Nobody joins a room before making a character. One made earlier will do, and so will a machine that can't show him. */
  let making: 'no' | 'yes' | 'done' = store.get('me') ? 'done' : 'no'; const labelMe = (join: boolean) => { $('met').textContent = join ? 'Make your character' : 'Character'; $('medone').textContent = join ? 'Continue' : 'Done'; };
  const madeMe = () => {
    if (making === 'no' && !posing && $('load').classList.contains('done')) { making = 'yes'; labelMe(true); void editMe().catch(console.error).then(() => { if (!posing) { making = 'done'; labelMe(false); } }); }
    return making === 'done';
  };
  /** Escape, or back on a controller. While joining it means sailing alone instead, as it does on the page for the name. */
  const backMe = () => { if (making === 'yes') { making = 'no'; labelMe(false); doneMe(); leaveRoom(); return; } doneMe(); };
  const doneMe = () => { if (!posing) return; if (making === 'yes') { making = 'done'; store.set('me', JSON.stringify(me)); if (inRoom && !rawStorage.getItem('me')) try { rawStorage.setItem('me', JSON.stringify(me)); } catch { /* she makes one again next time */ } labelMe(false); } posing = false; $('me').hidden = true; document.body.classList.remove('posing'); real!.portrait(false); viz.zoom = 1; viz.setHour(hour, true); viz.setCam(document.body.classList.contains('titled') ? 'orbit' : camMode); if (!wasPaused) setPause(false); if (simpleBefore) void showView('simple'); if (modeBefore !== mode) setMode(modeBefore); if (document.body.classList.contains('titled')) startScreen?.start(); fit(); };
  $('medone').onclick = doneMe; $('mereset').onclick = () => { Object.assign(me, fresh()); real?.dress(me); store.set('me', JSON.stringify(me)); chime.tap(); drawMe(); };
  $('me').addEventListener('keydown', (e) => { if (e.key === 'Escape') backMe(); e.stopPropagation(); });

  const lens = new Lens(() => viz, () => stage.getBoundingClientRect());
  // Defer WebGL canvas resizing until the top of frame() right before viz.render(), because writing canvas.width
  // inside ResizeObserver or DOM event handlers clears the drawing buffer to black before the next rAF paint.
  let vizWantW = 0, vizWantH = 0, vizDirty = false;
  const syncVizSize = () => {
    if (!vizDirty || !viz || vizWantW <= 1 || vizWantH <= 1) return;
    vizDirty = false;
    viz.resize(vizWantW, vizWantH);
  };
  const fitMini = () => {
    const D = Math.min(devicePixelRatio, 2), c = miniC.parentElement!.getBoundingClientRect();
    mini.resize(c.width, c.height, D); see.resize(c.width, c.height, D);
  };
  /** On a wide window the boat's screen has the map beside the boat, as a car's does, until a page covers it. */
  const fitSplit = () => {
    const was = split; split = screen.stage === 'on' && mode === 'reality' && !pageOpen() && !sim.over && roomForMap(stageW, stageH); app.dataset.split = split ? 'map' : ''; if (mode !== 'map') $('nav').hidden = !split;
    if (split) { const m = $('nav').getBoundingClientRect(); map.pad = 0; map.resize(m.width, m.height, Math.min(devicePixelRatio, 2)); if (!was) { map.follow = true; map.redraw(); } }
  };
  const fit = () => {
    const r = stage.getBoundingClientRect(), D = Math.min(devicePixelRatio, 2);
    stageW = r.width; stageH = r.height;
    if (r.width > 1 && r.height > 1) { vizWantW = r.width; vizWantH = r.height; vizDirty = true; mind.resize(r.width, r.height, D); }
    aimMe(); lens.fit();
    if (mode === 'map') { const portrait = innerWidth < innerHeight && innerWidth <= 700; map.pad = clamp(r.bottom - (portrait ? $('corner') : $('side')).getBoundingClientRect().top + 8, 0, r.height * 0.6); map.resize(r.width, r.height, D); }
    fitSplit(); fitMini();
  };
  const picture = watchPicture(vizC, { away: () => document.hidden, hold: () => { const was = paused; setPause(true); keepTrip(); return () => { vizDirty = true; if (!was) setPause(false); }; }, tell: (w) => { if (w === null && oneCopy.gone) { keepTrip(); boot.reloading('opened again after the phone took the graphics away'); location.reload(); return; } /* not everything could go up again */ pictureGone(w === false, () => { keepTrip(); location.reload(); }); alerts.hold('picture', w === true, 'Getting the picture back', 'The graphics card stopped for a moment', 'blue'); } });
  // It can also have gone while loading, before anybody was watching.
  { const gone = () => renderer().getContext().isContextLost(); if (gone()) { boot.note('graphics lost while loading'); setTimeout(() => { if (gone()) pictureGone(true, () => { keepTrip(); boot.lighter(); location.reload(); }); }, PATIENCE); } }
  const roStage = new ResizeObserver(fit), roMini = new ResizeObserver(fitMini);
  roStage.observe(stage); roMini.observe(miniC.parentElement!); showFlags(); chartPhoto(flag('sat')); $('sat').hidden = !land; $('sat').classList.toggle('on', map.sat); await showView(real ? 'real' : 'simple'); setCam(CAMS.find((c) => c[0] === q.get('cam'))?.[0] ?? 'chase'); if (q.get('mode') === 'map' || q.get('mode') === 'calm') setMode(q.get('mode') as Mode);

  // ---- controller ----
  const pp = readPrefs(store.get('pad')), prompts = new Prompts(document.body); let padId = '', aiming = false, hudRing = false; const padBrand = () => (pp.names === 'auto' ? brandOf(padId) : pp.names);
  const padPage: PadPage = { prefs: pp, brand: padBrand, name: () => padId.replace(/\s*\((?:standard gamepad)?.*\)\s*$/i, '').replace(/ (?:extended )?gamepad$/i, '').replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, '').trim(), save: () => { store.set('pad', JSON.stringify(pp)); if (prompts.on) prompts.show(true, padBrand(), pp); }, redraw: () => { redrawTab('Controller'); if (pauseMenu.currentView === 'pad') pauseMenu.draw(); }, catch: (f) => { pads.catch = f; }, test: () => { sense.show(performance.now()); rumble(220); }, triggers: (p) => sense.draw(p, () => performance.now(), padPage.save, padId) };
  const nav = navigator as Navigator & { hid?: Hid; userAgentData?: { platform: string } }, sense = new Sense(nav.hid ?? null, nav.userAgentData?.platform || nav.platform, pp, () => padPage.redraw()); setInterval(() => sense.watch(performance.now()), 1000); addEventListener('blur', () => sense.rest()); addEventListener('pagehide', () => sense.rest()); document.addEventListener('visibilitychange', () => { if (document.hidden) sense.rest(); });
  const rumble = (ms: number, pattern: number | number[] = ms) => { if (!pp.rumble || sense.tap(pattern) || !prompts.on) return; try { for (const g of navigator.getGamepads()) if (g?.id === padId) void g.vibrationActuator?.playEffect?.('dual-rumble', { duration: Math.min(400, ms * 1.5), strongMagnitude: Math.min(1, 0.25 + ms / 300), weakMagnitude: 0.4 })?.catch(() => {}); } catch { /* cannot shake */ } }; onRumble(rumble);
  const usingPad = (on: boolean) => { if (prompts.on === on) return; prompts.show(on, padBrand(), pp); if (!on) { hudRing = false; aiming = false; pads.drop(); if (pads.catch) { pads.catch = null; notAsking(); padPage.redraw(); } } };
  addEventListener('pointerdown', () => usingPad(false), true); addEventListener('keydown', () => usingPad(false), true); addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && Math.abs(e.movementX) + Math.abs(e.movementY) > 4) usingPad(false); }, { passive: true });
  const speedBy = (d: number) => { step(d); if (!together()) alerts.show(`Game speed ${rate}\u00d7`, '', 'plain', 1000); }, capBy = (d: number) => { setCap(capKn() + d); alerts.show(`Top speed ${$('capv').textContent} ${unit()}`, '', 'plain', 900); };
  const DOES: Record<Action, () => void> = { drive: () => { if (!paused) toggle(); }, horn: () => { if (!paused) sim.horn(); }, tie: tieUp, cam: () => { if (!paused) nextCam(); }, map: () => $('bmap').click(), find: openSearch, hud: () => { hudRing = !hudRing; }, slower: () => speedBy(-1), faster: () => speedBy(1), capup: () => capBy(1), capdown: () => capBy(-1), rides: () => $('bsch').click(), controls: () => { if (screen.stage === 'on') $('bboat').click(); else screen.enter(); }, calm: () => $('bcalm').click(), sky: nextTime, stop: playPause, photo: () => { void enterPhotoMode(); }, mute: () => $('bvol').click(), talk: () => crew?.voice.press('pad') };
  const padScope = (): Scope | null => {
      const dark = document.getElementById('dark'); if (dark) return { root: dark, whole: true }; const tablet = document.getElementById('tablet'), open = (id: string) => !$(id).hidden; if (open('bye')) return { root: $('bye'), whole: true }; if (tablet) return { root: tablet, whole: true }; if (open('places2')) return { root: $('places2'), whole: true, back: () => { $('places2').hidden = true; }, scroll: $('places2').querySelector<HTMLElement>('.sheet') ?? $('places2') }; if (open('debt')) return { root: $('debt'), whole: true }; if (posing) return { root: $('me'), whole: true, back: backMe, scroll: $('mebody') };
      if (crew?.window) return { root: crew.window, whole: true, back: crew.back };
      if (pauseMenu.isOpen) return { root: $('pause-menu'), whole: true, back: () => pauseMenu.back(), scroll: pauseMenu.scrollEl };
      if (document.body.classList.contains('titled')) return { root: $(open('story') ? 'story' : 'tbox'), whole: true }; if (open('over')) return { root: $('over'), whole: true };
      if (photo.active) return { root: document.getElementById('photobar') ?? stage, whole: true, back: () => photo.exit() };
      if (marinaModal.isOpen) return { root: $('marina'), whole: true, back: () => marinaModal.close(), scroll: marinaModal.scrollEl };
      if (panel.isOpen) return { root: $('controls'), whole: false, back: () => panel.close(), scroll: $('cbody') }; if (schloop.isOpen) return { root: $('schlooper'), whole: false, back: () => schloop.close(), scroll: $('schlooper').querySelector<HTMLElement>('.sbody')! }; if (open('search')) return { root: $('search'), whole: false, back: closeSearch, scroll: $('places') };
      if (open('arrive')) return { root: $('arrive'), whole: false, back: () => { $('arrive').hidden = true; } }; if (screen.stage === 'on' && mode === 'reality') return { root: app, whole: false, back: leaveScreen }; if (hudRing) return { root: app, whole: false, back: () => { hudRing = false; } }; return open('ride') && open('rbtn') ? { root: $('rbtn'), whole: false, back: () => {} } : null;
  };
  /** The button that is being held to talk. */ let talkWith = -1;
  const pads = new Pads({
    scope: padScope, layout: () => pp.layout, used: (id) => { if (id !== padId) { padId = id; prompts.on = false; padPage.redraw(); } usingPad(true); },
    idle: () => ap.engaged || !!sim.moored || !!sim.tying || !!sim.anchor, steer: (throttle, rudder, sway) => { Object.assign(lever, { throttle, rudder, sway }); readKeys(); },
    look: (x, y, dt) => { const k = pp.look * dt; if (mode === 'map') { map.pan(x * 620 * k, y * 620 * k); aiming = true; } else if (photo.active && mode === 'reality') viz.movePhoto?.(0, 0, 0, -x * 2.2 * k, y * 1.8 * k * (pp.invert ? -1 : 1), 'orbit'); else if ((!paused || posing || screen.stage === 'on') && mode === 'reality') viz.drag(-x * 460 * k, y * 380 * k * (pp.invert ? -1 : 1)); },
    button: (b) => {
      wake(); if (b === B.start) { if (pauseMenu.isOpen) pauseMenu.close(); else openPauseMenu(); return; }
      if (mode === 'map' && !hudRing) { // on the chart, the middle of the screen is what gets picked
        if (b === B.up || b === B.down) { map.zoomBy(b === B.up ? 1.6 : 1 / 1.6); return; } if (aiming && b === B.a) { if (pick) $('pick').querySelector('button')!.click(); else offer(map.x, map.y); return; } if (aiming && b === B.b) { if (pick) hidePick(); else { aiming = false; $('recent').click(); } return; }
      }
      const a = doingIn(pp.binds, b, together()); if (a === 'faster' && cheats.now.gun) return; /* in a room time has one speed, so that button fires */ if (a === 'talk') talkWith = b; if (a) DOES[a]();
    },
    flick: (d) => { oneStep(d); }, hello: (id) => { padId = id; wake(); usingPad(true); if (!document.body.classList.contains('titled')) alerts.show('Controller ready', 'Change what the buttons do in Controls, Controller', 'plain', 4500); },
  });
  /** What the buttons do right now, for the line of hints. */
  const padHints = () => {
    if (!prompts.on) return; if (map.follow || mode !== 'map') aiming = false; app.classList.toggle('aiming', aiming); if (aiming) { const [x, y] = map.at(map.x, map.y); $('aim').style.translate = `${x}px ${y}px`; document.body.style.setProperty('--aim', `${y + 30}px`); } const s = padScope(), l: Hint[] = [], ride = s?.root === $('rbtn'), ring = s?.root === app;
    if (mode === 'map' && (!s || ride)) { if (aiming) l.push([[B.a], pick ? 'Go' : 'Pick this spot'], [[B.b], pick ? 'Not here' : 'Back to the boat']); if (!ride) l.push([[B.up, B.down], 'Zoom']); }
    if (ride && !aiming) l.push([[B.left, B.right], 'Answer'], [[B.a], 'Select']); else if (s && !ride) { l.push([[B.a], 'Select']); if (s.back) l.push([[B.b], 'Back']); if (!ring && pagesOf(s.root).length) l.push([[B.lb, B.rb], 'Pages']); }
    prompts.hints(l, aiming && (!s || ride) ? 'aim' : !s || ride || ring ? 'top' : !s.whole ? 'bar' : s.root === $('tbox') ? 'title' : 'menu');
  };
  const pollPads = (now: number, dt: number) => { let l: readonly (Gamepad | null)[] = []; try { l = navigator.getGamepads?.() ?? []; } catch { /* not allowed here */ } if (l.some(Boolean) || pads.used) pads.step(l, now, dt, document.hasFocus()); if (talkWith >= 0 && !pads.down.has(talkWith)) { talkWith = -1; crew?.voice.release('pad'); } if (sim.jump.on) { const both = pads.down.has(B.lb) && pads.down.has(B.rb), s = both ? padScope() : null, ok = both && (!s || s.root === $('rbtn')); if (ok !== padHop) { padHop = ok; readKeys(); } } padHints();
    if (sense.minds(padId)) sense.step(now, sim, { here: prompts.on && document.hasFocus(), live: prompts.on && !paused && !asleep && !posing && !photo.active && !sim.over && document.hasFocus() && !document.body.classList.contains('titled') && !padScope()?.whole, idle: ap.engaged || !!sim.moored || !!sim.tying || !!sim.anchor, share: together() || sim.ashore ? 1 : clamp((sim.pace - PACE.dock) / (PACE.open - PACE.dock), 0, 1) /* softer by a dock, where the world goes by more slowly */ }, padId, pp.layout, l.find((p) => p?.id === padId));
  };

  // ---- when a trip is over ----
  // The view stays live in slow cinematic orbit behind the Incident Dossier, firing a red distress flare when stranded.
  let overAt = 0, towName = '', activeDossier: IncidentDossier | null = null; const quirksSeen = new Set<string>();
  const closeOver = (say: string, sub: string) => {
    $('over').hidden = true;
    overAt = 0;
    activeDossier = null;
    viz.setTowTarget?.(null);
    viz.setCam(camMode);
    arrivedAt = null;
    legLen = 1;
    trips.start();
    chime.arrive();
    alerts.clear();
    alerts.show(say, sub, 'plain', 4200);
  };
  /** Joining a room: she starts at the dock the server picked, once the room's boats are there to keep clear of. False means not yet. */
  let landing = 0; const startAt = (name: string) => {
    landing ||= performance.now(); if (!shared.on && performance.now() - landing < 2000) return false;
    tab.set(berthed); if (sim.over || (reloaded && !sim.mates.near(sim.boat.x, sim.boat.y, 60))) return true;
    if (name === again.dock) name = freeDock(world.meta.places.filter((o) => o.mode === 'dock' && o.n !== name), fleet!.players)?.n ?? name; again.dock = name; // after giving up, never the one she had: the server can't know
    const p = world.meta.places.find((o) => o.n === name && o.mode === 'dock'), at = p && berthAt(world, p.x, p.y, 450, sim.berthBlockers(), sim.spec); if (!p || !at) return true;
    rides.towed(sim, 0, true); sim.dropTow(); sim.spawn(at); Object.assign(prev, { x: at.x, y: at.y, h: sim.boat.h }); viz.setTowTarget?.(null); viz.setCam(camMode); arrivedAt = null; legLen = 1; trips.start();
    alerts.show(`You start at ${p.n}`, `Boat ${fleet!.id} \u00b7 Invite friends from Trips`, 'blue', 5000); return true;
  };
  const showOver = () => {
    const o = sim.over!, t = trips.since(trips.trip), dl = $('overs');
    const tow = o.kind === 'charge' || o.kind === 'aground' || o.kind === 'disabled';
    const nearGoal = sim.nearestDock(), hook = towQuote();
    const nearDist = nearGoal ? Math.hypot(nearGoal.x - sim.boat.x, nearGoal.y - sim.boat.y) : Infinity;
    const nearSt = nearGoal ? stationAt(world, nearGoal.x, nearGoal.y) : null;
    towName = (tow && hook?.to.name) || '';

    const dossier = buildIncidentDossier({
      failure: o,
      spec: sim.spec,
      nearestDockDist: nearDist,
      nearestDockName: nearGoal?.name ?? '',
      nearestIsMarina: !!nearSt?.marina,
      hadPassenger: rides.aboard,
      daylight: clamp((sunAt(hour)[1] + 0.1) * 1.5, 0, 1),
      placeId: here.id,
      record: garage.incidents,
      ownedBoats: [...garage.owned],
      baseExcess: purse.excess(sim),
      policeFine: law.fine,
      hard: purse.hard,
      seen: quirksSeen,
      rollSeed: sim.t + sim.stats.failures * 13.7,
    });
    if (o.by) { dossier.claimFee = share(dossier.claimFee, o.by, o.fault); dossier.feeNote = o.fault ? `You ran into ${o.by}, so you pay in full` : `${o.by} hit you. Insurance pays ${COVERED * 100}%`; }
    if (dossier.quirk) quirksSeen.add(dossier.quirk.id);
    $('over-radio').hidden = !dossier.radio.length; $('over-radio').replaceChildren(...dossier.radio.map((r) => { const p = document.createElement('p'), b = document.createElement('b'); b.textContent = r.who; p.append(b, ` ${r.text}`); return p; }));
    activeDossier = dossier;
    if (dossier.quirk?.cashDelta && purse.on) {
      purse.earn(dossier.quirk.cashDelta);
      bank();
    }
    if (dossier.fireFlare) {
      viz.setTowTarget?.({ x: sim.boat.x, y: sim.boat.y, hooked: false, flare: true });
    }

    const overEl = $('over');
    overEl.dataset.tone = dossier.tone;
    text('over-stamp', dossier.stamp);
    ended.set(sim.body);
    text('overt', o.title);
    text('overd', o.detail);

    const quirkBox = $('over-quirk');
    quirkBox.hidden = !dossier.quirk;
    if (dossier.quirk) {
      text('over-qb', dossier.quirk.badge);
      text('over-qt', dossier.quirk.note);
    }

    dl.replaceChildren(...([['Distance', `${(t.d / 1852).toFixed(1)} nmi`], ['Time', span(t.t)], ['Self-driven', `${t.d > 1 ? Math.floor((t.self / t.d) * 100 + 0.01) : 0}%`], ['Battery', pc(sim.charge)]] as const).map(([k, v]) => { const d = document.createElement('div'), a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; d.append(a, b); return d; }));

    const rec = garage.incidents;
    const recParts: string[] = [];
    if (o.kind !== 'broke') recParts.push(dossier.feeNote);
    if (rec.claims > 0) recParts.push(`${rec.claims} prior claim${rec.claims === 1 ? '' : 's'}`);
    if (rec.impounds > 0) recParts.push(`${rec.impounds} impound${rec.impounds === 1 ? '' : 's'}`);
    if (rec.tows > 0) recParts.push(`${rec.tows} tow${rec.tows === 1 ? '' : 's'}`);
    text('over-record', recParts.join(' \u00b7 '));

    const fee = (n: number) => (purse.on && n > 0 ? `, ${usd(n)}` : '');
    $('otow').hidden = !towName;
    $('otow').textContent = `Sea-Tow to ${towName}${hook ? `, ${hook.nmi.toFixed(1)} nmi${fee(share(hook.fee, o.by, o.fault))}` : ''}`;
    $('onew').textContent = o.kind === 'broke'
      ? (together() && fleet ? `Start over in this room with ${usd(START_CASH)}` : 'Back to the title')
      : `${o.kind === 'police' ? 'Pay impound bail' : 'File claim & relaunch'}${fee(dossier.claimFee)}`;
    $('otow').className = 'main';
    $('onew').className = towName ? '' : 'main';

    const backupBtn = $('obackup');
    backupBtn.hidden = !dossier.backupBoat;
    if (dossier.backupBoat) {
      backupBtn.textContent = `Switch to ${dossier.backupBoat.name}${together() ? fee(dossier.claimFee) : ' (Free)'}`;
    }

    const hasAnySave = listSlots(rawStorage).some((s) => s !== null);
    $('oload').hidden = !hasAnySave || inRoom; $('otitle').hidden = o.kind === 'broke'; if (o.kind === 'broke' && hasAnySave && !inRoom) text('over-record', 'Your last save is as you left it');

    closeOverlays();
    overEl.hidden = false;
    $(towName ? 'otow' : 'onew').focus({ preventScroll: true });
  };
  const towIn = (c: number) => {
    const shared = !!sim.over?.by && !sim.over.fault, slow = (towQuote()?.nmi ?? 0) * 450, n = sim.tow(); // seconds behind a tug doing eight knots
    if (n) {
      rides.towed(sim, slow);
      if (!shared) garage.incidents.tows++;
      saveGarage();
      closeOver(`Towed to ${n}`, c ? `Sea-Tow fee ${usd(c)} \u00b7 Charging under way` : 'Charging is under way');
    }
  };
  $('otow').onclick = () => { if (sim.over) charge(share(towQuote()?.fee ?? 0, sim.over.by, sim.over.fault), 'tow', towIn); };
  $('onew').onclick = () => {
    if (!sim.over) return;
    if (sim.over.kind === 'broke') {
      // Alone, that is the end of this game: the title, with the last save to go on from. In a room she joins it again with nothing, as if for the first time.
      if (inRoom && !together()) { leaveRoom(); return; }
      if (!fleet) { chime.tap(); const f = career.giveUp(here.id); if (f === 'elsewhere') career.toTitle(here.id); else if (f) alerts.show('The last save didn\u2019t open', excuse(f), 'blue', 6000); return; }
      purse.reset(); sub.reset(); rides.reset(); law.tickets = law.rest = 0; for (const p of PLACES) career.set('owed', keyFor(p, 'owed'), ''); garage.reset(); garage.setHomePort(home.n, true); saveGarage();
      chosenBoat = STARTER_BOAT; store.set('boat', STARTER_BOAT); onBoatPick?.(STARTER_BOAT);
      if (hunt.hunt.open) { garage.grantFsd(); saveGarage(); } sub.free = cheats.now.freeDriving || garage.hasLifetimeFsd(); store.set('ridden', ''); store.set('reviews', ''); store.set('deckster', guest.save()); store.set('eggs', eggs.save()); store.set('gigs', gigs.save()); store.set('plan', sub.left.toFixed(0));
      bank(true); sim.restart();
      closeOver('A fresh start', `${usd(purse.cash)} and a full battery`); again.name = fleet.restart(); shared.leave(); reloaded = false; landing = 0; tab.set(''); making = 'no';
      return;
    }
    const kind = sim.over.kind;
    const nicked = kind === 'police';
    const amount = activeDossier?.claimFee ?? (nicked ? law.fine * 2 : purse.excess(sim));
    charge(amount, nicked ? 'impound bail' : 'insurance claim', (c) => {
      if (nicked) garage.incidents.impounds++;
      else if (!sim.over?.by) { garage.incidents.claims++; garage.policy.accident(); } else if (sim.over.fault) garage.incidents.claims++; // the crash itself is on the record already
      if (kind === 'sunk') garage.incidents.sinks++;
      saveGarage();
      const n = nicked ? sim.release() : sim.restart(true); // the insurers have her rebuilt at a marina; the patrol hands her back just as she was
      closeOver('Ready to go', `${nicked ? 'Released' : 'Rebuilt and charged'}${n ? ` at ${n}` : ''}${c ? `. ${nicked ? 'Impound bail' : 'Insurance deductible'}: ${usd(c)}` : ''}`);
    });
  };
  $('obackup').onclick = () => {
    const bSpec = activeDossier?.backupBoat;
    if (!sim.over || !bSpec) return;
    // Alone it costs nothing. In a room it would be a way round the claim that everybody else pays.
    charge(together() ? activeDossier?.claimFee ?? 0 : 0, 'insurance claim', (c) => {
      if (sim.over?.kind === 'sunk') garage.incidents.sinks++;
      else if (sim.over?.kind === 'police') garage.incidents.impounds++;
      saveGarage();
      const n = sim.restart();
      chosenBoat = bSpec.id; store.set('boat', bSpec.id);  onBoatPick?.(bSpec.id);
      closeOver(`Switched to ${bSpec.name}`, `Launched from ${n || home.n}${c ? `. Claim: ${usd(c)}` : ' with no claim fee'}`);
    });
  };
  $('oload').onclick = () => {
    chime.tap();
    pauseMenu.open('load');
  };
  $('otitle').onclick = () => { chime.tap(); if (inRoom) leaveRoom(); else career.toTitle(here.id, true); };

  // ---- readouts ----
  const ARROW = { left: 'M19 20v-8a5 5 0 0 0-5-5H5M9 3L5 7l4 4', right: 'M5 20v-8a5 5 0 0 1 5-5h9M15 3l4 4-4 4', pin: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 10.8a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z' };
  const wandering = () => ap.goal?.mode === 'hold' && !!ap.goal.roam;
  /** The next real change of course along the route, or the destination if it is a straight run in. */
  const nextTurn = (): { k: keyof typeof ARROW; d: number; n: string; at: [number, number, number] | null } | null => {
    const end = () => (wandering() ? null : { k: 'pin' as const, d: ap.remaining, n: ap.goal!.name, at: null }), p = ap.path!, at = (s: number) => { const v = p.at(clamp(s, 0, p.length)); return Math.atan2(v[2], v[3]); };
    if (ap.driver) { for (let s = ap.s + 8; s < Math.min(p.length - 24, ap.s + 1500); s += 8) { const d = wrap(at(s + 28) - at(s)); if (Math.abs(d) > 0.7) return { k: d < 0 ? 'left' : 'right', d: s + 14 - ap.s, n: d < 0 ? 'Turn left' : 'Turn right', at: null }; } return end(); }
    for (let s = ap.s + 40; s < p.length - 150; s += 30) { const d = wrap(at(s + 160) - at(s)); if (Math.abs(d) > 0.5) { const m = p.at(s + 80); return { k: d < 0 ? 'left' : 'right', d: s + 80 - ap.s, n: d < 0 ? 'Turn to port' : 'Turn to starboard', at: [m[0], m[1], at(s + 160)] }; } }
    return end();
  };
  const drawTrip = () => {
    const L = (l: ReturnType<typeof trips.since>) => [`${(l.d / 1852).toFixed(1)} nmi`, span(l.t), `${l.e.toFixed(1)} kWh`], a = L(trips.since(trips.trip)), c = L(trips.since(trips.charge)), box = $('pgtrip'), t = trips.since(trips.trip), cells = ['Odometer', 'Current Trip', 'Since Charge', `${(trips.odo / 1852).toFixed(1)} nmi`, a[0], c[0], `${t.d > 1 ? Math.floor((t.self / t.d) * 100 + 0.01) : 100}% self`, a[1], c[1], `${sim.stats.interventions} take-over${sim.stats.interventions === 1 ? '' : 's'}`, a[2], c[2]];
    if (box.children.length !== cells.length) box.replaceChildren(...cells.map((_, i) => document.createElement(i < 3 ? 'dt' : 'dd'))); cells.forEach((v, i) => { const e = box.children[i]; if (e.textContent !== v) e.textContent = v; });
  };
  let energyKey = '';
  const drawEnergy = () => {
    const rng = Math.round(trips.range()), avg = trips.rate();
    text('enr', `Projected range ${rng} nmi`); text('enu', `${avg.toFixed(1)} kWh/nmi`);
    const s = trips.samples, k = `${s.length}:${s[s.length - 1]?.toFixed(2) ?? ''}:${avg.toFixed(1)}:${root.dataset.theme}`;
    if (k === energyKey) return; energyKey = k;
    const c = $<HTMLCanvasElement>('graph'), D = Math.min(devicePixelRatio, 2), W = Math.round(c.clientWidth * D), H = Math.round(c.clientHeight * D); if (W < 4) return; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const g = c.getContext('2d')!, css = getComputedStyle(root), top = Math.max(12, ...s) * 1.12, Y = (v: number) => H - 2 - (v / top) * (H - 6); g.clearRect(0, 0, W, H);
    g.strokeStyle = css.getPropertyValue('--line'); g.lineWidth = D; g.beginPath(); g.moveTo(0, H - D); g.lineTo(W, H - D); g.stroke(); g.setLineDash([5 * D, 5 * D]); g.strokeStyle = css.getPropertyValue('--dim'); g.beginPath(); g.moveTo(0, Y(avg)); g.lineTo(W, Y(avg)); g.stroke(); g.setLineDash([]);
    g.lineWidth = 2.2 * D; g.lineJoin = g.lineCap = 'round'; for (let i = 1; i < s.length; i++) { const x = (k: number) => W - (s.length - 1 - k) * (W / 89); g.strokeStyle = (s[i] + s[i - 1]) / 2 > avg ? '#ff9f2e' : '#2ecc6f'; g.beginPath(); g.moveTo(x(i - 1), Y(s[i - 1])); g.lineTo(x(i), Y(s[i])); g.stroke(); }
  };
  let lastMoorKey = '', lastWxIcon = '', lastFaultKey = '', wasMoored = !!sim.moored, wasAnchored = !!sim.anchor;
  const hud = () => {
    drawRide(); schloop.draw(); marinaModal.tick(); $('bsch').classList.toggle('news', !schloop.isOpen && (rides.ride?.leg === 'offer' || !!rides.call));
    if (performance.now() - keptT > 3000) keepTrip(); const tie = ap.engaged || sim.speedKn > 2.2 ? '' : sim.tieSpot() ? 'Tie up' : sim.anchorSpot() ? 'Drop anchor' : ''; $('tie').hidden = !tie; if (tie) text('tie', tie);
    const curDock = dock(), atMarina = !!sim.moored && !!curDock?.marina && !ap.engaged && !sim.over;
    $('marina-btn').hidden = !atMarina;
    if (atMarina && curDock) text('marina-sub', `${curDock.name} \u00b7 Upgrades, Paint & Boats`);
    if (!paused && !asleep && !document.hidden && !document.body.classList.contains('titled')) {
      if (wasMoored && !sim.moored) chime.castOff();
      if (wasAnchored && !sim.anchor) chime.anchorWeigh();
    }
    wasMoored = !!sim.moored; wasAnchored = !!sim.anchor;
    const b = sim.boat, sh = Math.sin(b.h), ch = Math.cos(b.h), fwd = b.vx * sh + b.vy * ch, parked = !!(sim.moored || sim.anchor) && !ap.engaged, e = sim.env(), clr = world.clearance(b.x, b.y), lim = zoneLimit(clr), body = document.body.classList;
    if (sim.over && screen.stage !== 'off') { if (mode !== 'reality') setMode('reality'); void screen.snap(); } hold(); body.toggle('underway', ap.engaged || (sim.speedKn > 3 && !sim.moored && !sim.anchor)); body.toggle('engaged', ap.engaged); body.toggle('lost', !!sim.over); body.toggle('follow', map.follow); drawWheel(); trips.tick(); alerts.tick(paused); chats.tick(paused); lockdown.update(law.holding, law.raid?.phase === 'aboard', law.gap, !body.contains('titled') && !sim.over, paused); if (!paused && law.holding && Math.abs(sim.manual.throttle) + Math.abs(sim.manual.rudder) + Math.abs(sim.manual.sway) > 0.3) lockdown.refuse(); findSpots(); { const c = ap.engaged ? ap.controls : sim.manual, dead = sim.charge <= 0 || !!sim.over; heard = paused || document.hidden ? heard : ears.hear(sim, hour, daylight(hour), camMode === 'helm' || screen.stage === 'on' ? 1 : 0); ambient({ throttle: dead || sim.moored ? 0 : b.throttle, speed: sim.moored || sim.anchor || sim.ashore ? 0 : Math.hypot(b.vx, b.vy), thrust: dead || sim.moored ? 0 : clamp(Math.abs(c.sway) + Math.abs(c.yaw) * 0.5, 0, 1), charging: !!sim.moored && sim.charge < sim.shore.charge - 0.002, boat: sim.spec.id, slam: b.slam, sea: e.sea }, Math.hypot(e.wx, e.wy), paused || document.hidden, sky.here.rain, sim.ashore ? { heard, roll: sim.wheels.air ? 0 : Math.hypot(b.vx, b.vy), paved: sim.wheels.paved } : { heard }); if (sky.flashes !== bolts) { bolts = sky.flashes; if (!paused && !document.hidden && !body.contains('titled')) chime.thunder(sky.strike, heard.stormPan); } }
    text('speed', String(speedIn(sim.speedKn))); if (sim.ashore !== wasAshore) { wasAshore = sim.ashore; text('unit', sim.ashore ? 'MPH' : 'KN'); text('capv', String(speedIn(capKn()))); $('capv').setAttribute('aria-label', sim.ashore ? 'Top speed in miles an hour' : 'Top speed in knots'); } const m = $('meter').firstElementChild as HTMLElement; m.style.transform = `scaleY(${Math.abs(b.throttle).toFixed(3)})`; m.classList.toggle('rev', b.throttle < 0); const gear = parked ? 'P' : fwd < -0.25 ? 'R' : ap.engaged || b.throttle > 0.03 ? 'D' : 'N'; for (const g of $('gear').children) g.classList.toggle('on', (g as HTMLElement).dataset.g === gear);
    const pct = Math.round(sim.charge * 100); text('bpct', `${pct}%`); $('bfill').style.width = `${pct}%`; $('batt').classList.toggle('low', pct < 20); { const h = sim.body, wet = h.water > 0.02, worst = Math.min(h.hull, h.motors, h.steering, wet ? 1 - h.water * 3 : 1); $('cond').hidden = worst > 0.985; $('cond').className = wet ? 'bad' : tier(worst); if (worst <= 0.985) { small.set(h); text('condv', wet ? `Water ${pc(Math.min(1, h.water))}` : pc(worst)); } }
    if (panel.isOpen) {
      if (panel.tab === 'Dock' || panel.tab === 'Boat') {
        const mk = `${curDock?.name ?? ''}|${sim.moored ? 1 : 0}|${rides.busy ? 1 : 0}`;
        if (mk !== lastMoorKey) { lastMoorKey = mk; panel.redraw(); }
      }
      if (panel.tab === 'Boat' || panel.tab === 'Dock' || panel.tab === 'Cameras' || panel.tab === 'Self-Driving' || panel.tab === 'Display') live?.();
    }
    $('cash').hidden = !purse.on; text('cash', usd(Math.floor(purse.cash))); $('cash').classList.toggle('red', purse.cash < 0); bank(); if (!paused && overAt && performance.now() > overAt && $('over').hidden) showOver(); $('start').classList.toggle('ready', !!ap.goal || !rides.busy); document.body.classList.toggle('ashore', sim.ashore);
    text('zone', sim.ashore ? 'Ashore' : lim <= 5 ? 'Harbor' : lim <= 8 ? 'Near shore' : lim <= 14 ? 'Coastal' : 'Open water'); text('stv', `${(sim.streak / 1852).toFixed(1)} nmi`); $('limit').hidden = parked || lim >= 40 || sim.ashore; text('limitv', String(lim)); $('limit').classList.toggle('over', !ap.engaged && sim.speedKn > lim + 3); if ((law.state === 'chase' || law.raid?.phase === 'closing') && !paused && performance.now() > wail) { wail = performance.now() + 2050; chime.siren(clamp(1 - law.gap / (law.raid ? 900 : 450), 0, 1)); } $('lnav').classList.toggle('on', dark && !parked); $('lanc').classList.toggle('on', !!sim.anchor);
    passTime(); sim.eyes.pictures = reading && rate <= 1; law.light = sim.eyes.light = daylight(hour);
    {
      const wx = weatherSymbol(sky.here, dark), wxEl = $('wx');
      const wxHref = `#i-wx-${wx.icon}`;
      if ($('wxi').getAttribute('href') !== wxHref) $('wxi').setAttribute('href', wxHref);
      text('wxl', wx.label);
      wxEl.dataset.tone = wx.tone;
      wxEl.dataset.icon = wx.icon;
      const tip = `${wx.label} \u2014 ${wx.detail}`;
      if (wxEl.title !== tip) { wxEl.title = tip; wxEl.setAttribute('aria-label', `Weather: ${wx.label}, ${wx.detail}`); }
      if (lastWxIcon && lastWxIcon !== wx.icon) { wxEl.classList.remove('pulse'); void wxEl.offsetWidth; wxEl.classList.add('pulse'); }
      lastWxIcon = wx.icon;
    }
    {
      const normalCapKn = Math.min(ap.maxKn ?? 99, profileTop(ap.profile));
      const diag = {
        engaged: ap.engaged,
        normalCapKn,
        limpKn: ap.limpKn,
        skyLimitKn: skyKn(sky.here),
        damageLimitKn: safeKn(sim.body),
        harm: sim.harm,
        moored: !!sim.moored,
        charge: sim.charge,
        fouled: sim.fouled,
        patrolDuck: sim.patrolDuck,
        towing: sim.towing,
        sight: sim.eyes.sight,
        weather: sky.here,
        body: sim.body,
      };
      const reason = fsdSlowReason(diag), rEl = $('fsd-reason');
      rEl.hidden = !reason;
      if (reason) {
        rEl.dataset.tone = reason.tone;
        text('fsd-rt', reason.title);
        text('fsd-rs', reason.detail);
      }
      const faults = !sim.over && !body.contains('titled') ? fsdFaults(diag).slice(0, 2) : [];
      const fKey = faults.map((f) => `${f.id}:${f.severity}`).join('|');
      const fBox = $('fsd-faults');
      fBox.hidden = !faults.length;
      if (fKey !== lastFaultKey) {
        lastFaultKey = fKey;
        fBox.replaceChildren(
          ...faults.map((f) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `ffault ${f.severity}`;
            const s = document.createElement('span');
            const bEl = document.createElement('b');
            bEl.textContent = f.title;
            const sm = document.createElement('small');
            sm.textContent = f.detail;
            s.append(bEl, sm);
            btn.append(icon('warn'), s);
            btn.onclick = () => { chime.tap(); panel.open(f.tab); };
            return btn;
          }),
        );
      }
    }
    text('clock', clockAt()); text('depth', sim.ashore ? '\u2013' : `${Math.max(0, world.depth(b.x, b.y)).toFixed(1)} m`); text('cur', `${(Math.hypot(e.cx, e.cy) / KN).toFixed(1)} kn`); text('wind', `${(Math.hypot(e.wx, e.wy) / KN).toFixed(0)} kn`);
    const rot = (id: string, x: number, y: number) => { ($(id) as unknown as SVGElement).style.transform = `rotate(${wrap(Math.atan2(x, y) - b.h)}rad)`; }; rot('curA', e.cx, e.cy); rot('windA', e.wx, e.wy);
    const place = arrivedAt?.name ?? ''; const filling = sim.charge < sim.shore.charge - 0.002, fixing = sim.moored && !ap.engaged && (filling || purse.repairing) ? [filling ? `Charging, ${pct}%` : '', purse.repairing ? `Repairing, hull ${pc(sim.body.hull)}` : '', purse.on && purse.power + purse.work > 0.005 ? usd(purse.power + purse.work) : ''].filter(Boolean).join('   ') : ''; const stop = law.state === 'chase' || law.state === 'ticket'; text('stat', paused ? 'Paused' : sim.tying ? 'Tying up' : sim.over ? sim.over.title : law.holding ? 'Held by the patrol' : stop ? (law.state === 'ticket' ? 'Getting a ticket' : ap.engaged ? 'Pulling over' : 'Pull over') : ap.engaged ? ap.status : ap.status === 'No safe route' ? ap.status : ap.goal ? 'Ready to go' : sim.moored ? 'Docked' : sim.anchor ? 'At anchor' : 'You have the helm'); text('det', sim.tying ? 'Lines ashore' : law.holding ? 'Stay where you are' : stop && !sim.over ? (law.state === 'ticket' ? 'Stay where you are' : `Harbor patrol, ${near(law.gap)}`) : ap.engaged ? ap.detail || ap.goal?.name || '' : sim.over ? '' : fixing ? fixing : ap.goal ? (ap.goal.mode === 'dock' ? 'Will dock on arrival' : ap.goal.mode === 'anchor' ? 'Will anchor on arrival' : ap.driver ? 'Will park when she gets there' : 'Will hold position on arrival') : parked ? place || 'Search, or pick a place on the map' : pads.used ? 'Left stick to steer, triggers for power' : touch ? 'Steer with the stick' : 'W A S D to drive, Q E to side-step');
    const run = ap.engaged && ap.path, t = run ? nextTurn() : null, tn = t?.at ? { x: t.at[0], y: t.at[1], h: t.at[2], d: t.d } : null; if (real) real.turn = tn; if (simple) simple.turn = tn;
    $('next').hidden = !t && !arrivedAt; if (t) { $('nextp').setAttribute('d', ARROW[t.k]); text('nextd', near(t.d)); text('nextn', t.n); } else if (arrivedAt) { $('nextp').setAttribute('d', ARROW.pin); text('nextd', 'Arrived'); text('nextn', arrivedAt.name); if (!parked) arrivedAt = null; }
    if (run && ap.remaining > legLen) legLen = ap.remaining; const done = run && !wandering() ? clamp(1 - ap.remaining / Math.max(1, legLen), 0, 1) * 100 : 0; for (const id of ['prog', 'tline']) { const l = $(id); (l.firstElementChild as HTMLElement).style.width = `${done}%`; if (l.children[1]) (l.children[1] as HTMLElement).style.left = `${clamp(done, 2, 98)}%`; }
    $('trip').classList.toggle('has', !!ap.goal); text('go', ap.engaged ? 'Take Over' : 'Start'); $('go').classList.toggle('ready', !ap.engaged); $('take').hidden = !touch || !ap.engaged || mode !== 'reality'; $('touch').hidden = !touch || ap.engaged || (parked && !!ap.goal) || mode !== 'reality'; if (!ap.goal) drawFavs();
    if (ap.goal) { const s = ap.eta(); const about = wandering(); text('tname', about ? (sim.ashore ? 'Just driving around' : 'Just sailing around') : ap.goal.name); text('tat', about ? 'No destination' : !ap.path ? 'Planning route' : realTime() ? clockAt(wait(s, sim.ashore, together())) : mins(s)); text('tleft', !ap.path || about ? '' : realTime() ? `${mins(s)}   ${near(ap.remaining)}` : near(ap.remaining)); { const left = Math.round((sim.charge - (ap.driver ? 0 : sim.chargeFor(ap.remaining, ap.cruiseKn))) * 100); text('tbat', !ap.path ? '' : about ? `${pct}%` : left < 1 ? 'Charge needed' : `${left}% on arrival`); } const a = $('arrive'); if (!a.hidden) { const s0 = a.querySelectorAll('small'); s0[0].textContent = 'Tie up at the nearest open berth'; s0[1].textContent = 'Swing on the hook off the shore'; a.querySelectorAll('button').forEach((n) => n.classList.toggle('on', n.dataset.a === ap.goal!.mode)); } }
    if (mode === 'calm') { const x = $('eta'); x.children[0].textContent = ap.goal && ap.path && !wandering() ? (realTime() ? `Arriving ${clockAt(wait(ap.eta(), sim.ashore, together()))}` : `Arriving in ${mins(ap.eta())}`) : clockAt(); x.children[1].textContent = ap.goal ? ap.goal.name : parked ? place || (sim.anchor ? 'At anchor' : 'Docked') : ''; }
    text('bound', ap.goal && (ap.engaged || !parked) ? (wandering() ? 'No destination' : ap.engaged && ap.path ? `${ap.goal.name}, ${mins(ap.eta())}` : `${ap.goal.name}, ${near(far(ap.goal.x, ap.goal.y))}`) : '');
    app.dataset.see = screen.stage === 'on' ? 'map' : see.shown; $('flip').hidden = !real || drawing.level === 'light' || real.tired || sim.ashore; const toMap = see.shown === 'view'; $('flipi').setAttribute('href', toMap ? '#i-map' : '#i-road'); $('flip').setAttribute('aria-label', toMap ? 'Show the map here' : 'Show what she sees here');
    { const d = Math.max(0, world.depth(b.x, b.y)), box = $('deep'); box.hidden = parked || sim.ashore; box.dataset.tone = depthTone(d, sim.spec.draft); (box.lastElementChild as HTMLElement).textContent = `${d.toFixed(1)} m`; $('qanchor').classList.toggle('on', !!sim.anchor || !!sim.moored); }
    if (screen.stage === 'on') { text('panchor-s', sim.anchor ? 'Down' : sim.moored ? 'Tied up' : sim.tying ? 'Tying up' : ap.engaged ? 'Up' : sim.tieSpot() ? 'Tie up here' : sim.anchorSpot() ? 'Drop it here' : 'Up'); text('pcam-s', CAMS.find(([m]) => m === camMode)![1]); const h = sim.body; text('phull-s', h.water > 0.02 ? `Water ${pc(Math.min(1, h.water))}` : pc(Math.min(h.hull, h.motors, h.steering))); }
    const pg = $('now').dataset.page; if (pg === '1') drawTrip(); else if (pg === '2') drawEnergy();
  };
  const events = () => {
    evN = Math.max(evN, sim.dropped); // counted from the first there ever was, since old ones are let go
    for (; evN < sim.dropped + sim.events.length; evN++) { const { type, msg, hit } = sim.events[evN - sim.dropped], show = quiet.shows(type, msg, { t: sim.t, wall: performance.now() / 1000, driving: ap.engaged, riders: rides.busy, boat: sim.boat, bridges: sim.bridges });
      if (type === 'engage') { chime.engage(); alerts.clear(); alerts.sweep(); } else if (type === 'disengage') chime.disengage(); /* like v15, taking over just hands you the helm */
      else if (type === 'recommend') { chime.notice(); alerts.show('Take over recommended', msg, 'blue', 6000); }
      else if (type === 'takeover') { chime.alert(); alerts.show('Take over immediately', msg, 'red', 6000); }
      else if (type === 'over') {
        const kind = sim.over?.kind ?? 'incident';
        chime.gameOver(kind);
        setRate(1);
        const wait = kind === 'sunk' ? 6800 : 2100;
        overAt = performance.now() + wait;
        viz.setCam('orbit');
        if (kind === 'sunk' || kind === 'charge' || kind === 'aground' || kind === 'disabled') {
          viz.setTowTarget?.({ x: sim.boat.x, y: sim.boat.y, hooked: false, flare: true });
        }
      }
      else if (type === 'ground' || type === 'collision') {
        lastContactT = sim.t;
        const k = clamp(((hit?.cost ?? 0) * 2.2 + (hit?.kn ?? 0) / 40), 0.04, 1), hard = (hit?.cost ?? 0) > 0.004; const pan = hit ? clamp(((hit.x - sim.boat.x) * Math.cos(sim.boat.h) - (hit.y - sim.boat.y) * Math.sin(sim.boat.h)) / 10, -1, 1) : 0; chime.crash(k, pan); if (hit) viz.jolt(hit.x, hit.y, k); if (hard) { chime.alert(); setRate(1); }
        if (type === 'ground') alerts.show('Aground', hard ? msg : 'Back off slowly into deeper water', 'red', 4500); else alerts.show(hard ? 'Collision' : 'Contact', hard ? `${msg}. Your hull ${pc(sim.body.hull)}` : msg, hard ? 'red' : 'plain', hard ? 5000 : 2600);
      }
      else if (type === 'harm') { chime.alert(); alerts.show('Collision', `${msg}. Your hull ${pc(sim.body.hull)}`, 'red', 5000); } // the crash itself was heard and felt when it happened
      else if (type === 'fault') { garage.policy.accident(); saveGarage(); redrawTab('Trips'); setTimeout(() => { if (!sim.over && together()) alerts.show(`You hit ${msg}`, `Your insurance is now ${usd(policyRate())} a day`, 'blue', 5000); }, 5200); /* after the crash itself has been read */ }
      else if (type === 'snap') { const k = clamp((hit?.kn ?? 0) / 40, 0.12, 0.6); chime.crash(k * 0.6, 0); viz.jolt(sim.boat.x, sim.boat.y, k * 0.5); }
      else if (type === 'splash' || type === 'thump') { const k = clamp((hit?.kn ?? 0) / 26, 0.08, 0.8); if (msg === 'down') { chime.slam(0.35 + k * 0.8); navigator.vibrate?.(Math.round(20 + k * 60)); } if (msg !== 'down' || k > 0.45) chime.crash(type === 'splash' ? k : k * 0.6, 0); viz.jolt(sim.boat.x, sim.boat.y, k); }
      else if (type === 'leap') { chime.slam(0.5); viz.jolt(sim.boat.x, sim.boat.y, 0.35); navigator.vibrate?.(25); } else if (type === 'tethered') alerts.show(msg, '', 'plain', 1800);
      else if (type === 'dry') alerts.show('Back in the water', sim.coast ? 'No room to come down there' : 'Turn on Drive on land as well to come down there', 'plain', 3200);
      else if (type === 'note') chime.key(+msg); else if (type === 'strike') { chime.arrive(); alerts.show('Strike!', 'Ten pins, one boat', 'blue', 4000); }
      else if (type === 'wreck') { if (show) { chime.notice(); alerts.show('A boat is sinking', msg, 'plain', 4500); } }
      else if (type === 'sank') { chime.alert(); setRate(1); alerts.show('You sank a boat', msg, 'red', 6000); }
      else if (type === 'unpaid') { chime.notice(); alerts.show('Self-driving is off', sub.renew ? `It costs ${usd(DAY_PRICE)} a day, and you have ${usd(purse.cash)}` : 'Turn on Renew each day to use it again', 'blue', 5500); if (!sub.renew) panel.open('Self-Driving'); }
      else if (type === 'horn') { if (jinx) chime.squeak(); else chime.horn(); const reply = hornReply(sim); if (reply) { rides.text(reply); chats.take(rides.texts); } if (msg && show) alerts.show(msg.endsWith('timetable') ? msg : `Calling ${msg}`, '', 'plain', 2600); } else if (type === 'bridge') { if (show) { chime.bridgeBell(); alerts.show(msg, '', 'plain', 3200); } }
      else if (type === 'ais') { if (show) { chime.notice(); alerts.show('Patrol AIS', msg, 'blue', 3600); } }
      else if (type === 'weather') { /* surfaced via the FSD-style weather symbol (#wx), never as a navigation alert */ }
      else if (type === 'fouled') { chime.notice(); alerts.show('Low power', msg, 'blue', 5000); }
      else if (type === 'speeding') { chime.notice(); alerts.show('Slow down', msg, 'blue', 4500); }
      else if (type === 'police') { chime.alert(); setRate(1); alerts.show('Harbor patrol', msg, 'red', 6000); }
      else if (type === 'ticket') { const fine = Number(msg), danger = law.offence === 'danger', what = danger ? 'Ticket for dangerous driving' : 'Speeding ticket', mind = danger ? 'Give others more room' : 'Mind the limit'; chime.notice(); charge(fine, danger ? 'ticket' : 'speeding ticket', (paid) => alerts.show(what, !purse.on ? mind : paid > fine ? `${usd(fine)}, and a ${usd(paid - fine)} overdraft fee` : `${usd(fine)}. ${mind}`, 'plain', 6000)); }
      else if (type === 'reported') { chime.notice(); setRate(1); alerts.show('You\u2019ve been reported', msg, 'blue', 5000); } else if (type === 'missed') alerts.show('Nobody stopped you', msg, 'plain', 4200);
      else if (type === 'escaped') alerts.show('You got away', msg, 'plain', 4200);
      else if (type === 'flood') { chime.alert(); setRate(1); alerts.show('Taking on water', msg, 'red', 5500); }
      else if (type === 'charge') { chime.notice(); alerts.show(sim.charge < 0.06 ? 'Charge critical' : 'Low charge', msg, sim.charge < 0.11 ? 'red' : 'blue', 5000); }
      else if (type === 'slow') { /* surfaced via the inline FSD slowdown reason (#fsd-reason) and lower-end fault notifications (#fsd-faults) */ } else if (type === 'divert') { chime.notice(); alerts.show('Changing course', msg, 'blue', 6000); }
      else if (type === 'wait') { chime.notice(); alerts.show('Not ready to leave', msg, 'blue', 5000); } else if (type === 'edge') alerts.show('Edge of the chart', msg);
      else if (type === 'arrived') {
        chime.arrive(); if (msg.startsWith('Docked')) chime.tieUp(); setRate(1);
        const p = world.meta.places.find((v) => msg.endsWith(v.n)), name = msg.replace(/^(Docked|Anchored) at /, '');
        if (p?.mode === 'dock') store.set('last', p.n);
        remember(name); arrivedAt = { name, t: sim.t };
        const disc = p ? logbook.visit(world.meta.id, p.n) : null;
        if (disc?.fresh) {
          if (purse.on) { purse.earn(disc.bonus); bank(); }
          saveLogbook(); redrawTab('Trips');
          if (show) alerts.show(`Discovered ${p!.n}`, purse.on ? `+${usd(disc.bonus)} first-visit bonus` : 'Logged in Harbor Passport', 'plain', 5000);
        } else if (show) alerts.show('You have arrived', name === msg ? msg : name, 'plain', 5000);
      }
      else if (msg === 'Rerouting') { if (show) alerts.show('Rerouting', 'Finding another way through'); } else if (msg.startsWith('Anchor down')) { chime.anchorDrop(); alerts.show('Anchor down', msg.replace('Anchor down in ', 'In ') + ' of water'); } }
  };

  // ---- loop ----
  /** Something loose under the dash, heard and seen where it is. */
  let rattleT = 0; const rattle = () => { const e = $('rattle'); e.hidden = true; void e.offsetWidth; e.hidden = false; rattleT = performance.now() + 2000; }, placeRattle = () => { if (!rattleT) return; const at = screen.stage === 'off' && performance.now() < rattleT ? viz.onBoard(-sim.spec.beam * 0.18, 1.7, -sim.spec.length * 0.04) : null; if (!at) { $('rattle').hidden = true; if (performance.now() >= rattleT) rattleT = 0; return; } $('rattle').style.transform = `translate(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px)`; };
  const glInfo = () => drawer?.info ?? { programs: [], memory: { geometries: 0 } }; let last = performance.now(), acc = 0, hudT = 0, mapT = 0; const prev = { x: sim.boat.x, y: sim.boat.y, h: sim.boat.h, z: 0, pitch: 0, roll: 0 };
  // A small readout for checking how smoothly it runs: the average over the last second and the slowest frame in it.
  const meter = (() => { let e: HTMLElement | null = null, t0 = 0, n = 0, was = 0, worst = 0, busy = 0; return { on(v: boolean) { e?.remove(); e = null; if (v) { e = document.createElement('div'); e.style.cssText = 'position:fixed;left:50%;top:max(4px,env(safe-area-inset-top));transform:translateX(-50%);z-index:50;pointer-events:none;font:600 12px/1.4 Inter Variable,sans-serif;font-variant-numeric:tabular-nums;color:#fff;background:#0009;border-radius:8px;padding:2px 8px'; document.body.append(e); } }, /** How long our own code took, in ms: when that is small and the pictures are still few, it is the drawing, or the phone itself, that sets the pace. */ spent(ms: number) { busy += ms; }, tick(now: number) { if (!e) return; n++; worst = Math.max(worst, now - was); was = now; if (now - t0 < 1000) return; e.textContent = `${Math.round((n * 1000) / (now - t0))} a second, slowest ${Math.round(worst)} ms, code ${(busy / Math.max(1, n)).toFixed(0)} ms${viz === real && real ? `, sharpness ${Math.round((real.scale / devicePixelRatio) * 100)}%` : ''}`; t0 = now; n = worst = busy = 0; } }; })(); meter.on(flag('fps', false));
  const pauseTimers = (dtMs: number) => {
    if (dtMs <= 0) return;
    alerts.freeze(dtMs);
    chats.freeze(dtMs);
    lockdown.freeze(dtMs);
    if (pick) pick.until += dtMs;
    if (thanksAt > 0) thanksAt += dtMs;
    if (overAt > 0) overAt += dtMs;
    if (wail > 0) wail += dtMs;
  };
  syncPause = (v) => {
    practise();
    if (v) {
      keys.clear(); stick.x = stick.y = side = 0; stickId = -1; knob.style.transform = ''; readKeys();
      const e = sim.env();
      ambient({ throttle: 0, speed: 0, thrust: 0, charging: false, boat: sim.spec.id, slam: 0, sea: e.sea }, Math.hypot(e.wx, e.wy), true, sky.here.rain);
    }
    hud();
  };
  /** At a quick pace she meets the waves faster than the eye likes, so what is drawn of her nodding and rolling is evened out. */
  const nod = { pitch: 0, roll: 0, z: 0 }; const steady = (p: { z: number; pitch: number; roll: number }, dt: number) => {
    if (sim.ashore || sim.over || sim.jump.up || sim.jump.settle || sim.pace * rate <= 1.01) { nod.pitch = p.pitch; nod.roll = p.roll; nod.z = p.z; return; }
    const t = 0.05 * Math.min(6, sim.pace * rate), k = 1 - Math.exp(-dt / t), kz = 1 - Math.exp((-dt * 2) / t); p.pitch = nod.pitch += (p.pitch - nod.pitch) * k; p.roll = nod.roll += (p.roll - nod.roll) * k; p.z = nod.z += (p.z - nod.z) * kz;
  };
  const frame = (now: number) => {
    requestAnimationFrame(frame); const gap = frameGap(tuning, phone || lower() ? (viz === real && real.pace === 30 ? 1000 / 30 : 1000 / 60) : 0); if (!ticks.due(now, rest ? 0 : gap)) return; real?.lasting(gap && !rest ? ticks.lasts : 0); meter.tick(now); const began = performance.now(), inf = glInfo(); if (paused || asleep || swapping || rest || document.hidden || viz !== real || document.body.classList.contains('titled') || !$('load').classList.contains('done')) late.pause(); else late.picture(now, gap ? ticks.lasts : 0, inf.programs?.length ?? 0, inf.memory.geometries); spent.think = spent.look = chores.spent = 0; const dt = clamp((now - last) / 1000, 0, 0.1); last = now; if (!rest) usual += (dt - usual) * 0.05; pollPads(now, dt);
    if (paused) pauseTimers(dt * 1000);
    if (!paused && !asleep) { const to = rides.ride && sim.moored && (rides.ride.leg === 'board' || rides.ride.leg === 'leave') ? PACE.step : paceAt(world, sim.boat.x, sim.boat.y, sim.ashore); sim.pace = together() ? ROOM_PACE : sim.moored && to !== PACE.step && !(rides.ride) ? to : ease(sim.pace, to, dt); acc += dt * rate * sim.pace; if (shared.on) shared.aim(performance.now()); sim.mates.clock.aim(performance.now()); } let n = 0; const b = sim.boat;
    while (acc >= DT) { prev.x = b.x; prev.y = b.y; prev.h = b.h; prev.z = b.heave; prev.pitch = b.pitch; prev.roll = b.roll; sim.step(); if (document.body.classList.contains('titled')) sim.shore.charge = sim.shore.mend = 0; /* nothing is used up or billed behind the title */ else till(); acc -= DT; if (++n >= 80) { acc = 0; break; } }
    if (Math.abs(b.x - prev.x) + Math.abs(b.y - prev.y) > 30) { prev.x = b.x; prev.y = b.y; prev.h = b.h; prev.z = b.heave; prev.pitch = b.pitch; prev.roll = b.roll; } // put down somewhere else
    const simmed = performance.now(); late.took('think', spent.think); late.took('look', spent.look); late.took('sim', simmed - began - spent.think - spent.look);
    const a = acc / DT, pose = { x: prev.x + (b.x - prev.x) * a, y: prev.y + (b.y - prev.y) * a, h: prev.h + wrap(b.h - prev.h) * a, z: prev.z + (b.heave - prev.z) * a, pitch: prev.pitch + (b.pitch - prev.pitch) * a, roll: prev.roll + (b.roll - prev.roll) * a }; steady(pose, dt);
    if (fleet && !document.body.classList.contains('titled') && madeMe()) {
      crew ??= crewUI(fleet, here.name, leaveRoom, { me: () => sim.boat, say: (title, text) => alerts.show(title, text, 'blue', 4500), store });
      if (again.name) { crew.rejoin(again.name); again.name = ''; }
      fleet.tick(now, () => sim.say(pose.z));
    }
    if (!document.body.classList.contains('titled')) { meetRoom(); insure(dt); pester(dt); }
    glance(paused ? 0 : dt, now);
    if (fleetViews) {
      if (real) fleetViews.update(real.scene, fleet?.players ?? [], pose.x, pose.y, real.others);
      if (simple) fleetViews.update(simple.scene, fleet?.players ?? [], pose.x, pose.y);
      if (!fleet) fleetViews = undefined;
    }
    deckGun?.step({ dt, on: cheats.now.gun, play: mode === 'reality' && stageW > 1 && screen.stage !== 'on' && !paused && !asleep && !posing && !photo.active && !document.body.classList.contains('titled'), view: viz, scene: viz === real ? real.scene : simple?.scene ?? real!.scene, pose, w: stageW, h: stageH, pad: pp.binds.faster !== null && pads.down.has(pp.binds.faster) && !padScope() });
    const loadEl = $('load'), fsdCovers = !!startScreen && !loadEl.classList.contains('done') && !loadEl.classList.contains('telling') && !posing;
    if (mode === 'reality' && !fsdCovers) {
      if (sim.over && !paused && !asleep) {
        viz.drag(dt * 26, 0);
        const k = sim.over.kind;
        if (k === 'sunk' || k === 'charge' || k === 'aground' || k === 'disabled') {
          viz.setTowTarget?.({ x: sim.boat.x, y: sim.boat.y, hooked: false, flare: true });
        }
      }
      if (photo.active && photoKeys.size) {
        const has = (...c: string[]) => (c.some((v) => photoKeys.has(v)) ? 1 : 0);
        const mx = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft');
        const mz = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown');
        const my = has('KeyE', 'PageUp') - has('KeyQ', 'PageDown');
        if (mx || my || mz) {
          const fine = has('ShiftLeft', 'ShiftRight') > 0;
          const dist = viz.getPhotoParams?.().dist ?? 20;
          const speed = (fine ? 3.2 : 14) * clamp(dist / 22, 0.55, 2.6);
          viz.movePhoto?.(mx * speed * dt, my * speed * dt, mz * speed * dt, 0, 0, 'orbit');
        }
      }
      drawTow();
      screen.tick(dt); if (!swapping && !picture.dark && (screen.stage !== 'off' || !tooMuch(dt))) { syncVizSize(); const t0 = performance.now(); if (!photo.active) see.draw(pose, (a - 1) * DT, dt, paused ? 0 : rate * sim.pace); const t1 = performance.now(); viz.render(pose, (a - 1) * DT, dt, paused ? 0 : rate * sim.pace); const t2 = performance.now(); drew = t2 - t0; late.took('corner', t1 - t0); late.took('build', chores.spent); late.took('view', t2 - t1 - chores.spent); screen.place(dt); placeRattle(); }
      if (!photo.active) drawTags();
      if (!photo.active && thinking && ap.engaged && ap.phase === 'cruise' && ap.decision.learned) mind.draw(ap.decision, pose, viz.cam, paused ? 0 : dt);
      else mind.clear();
    } if (mode === 'map' || split) map.draw(pose);
    const showMini = !asleep && !posing && !photo.active && !document.body.classList.contains('titled') && mode !== 'calm' && !sim.over && $('now').dataset.page === '0' && (screen.stage !== 'off' || see.shown === 'map') && !split;
    if (showMini && (mapT += dt) > (lower() ? 0.095 : 0.045)) { mapT = 0; mini.draw(pose); }
    placePick();
    if (!paused) { events(); ferry(); } else { ridW = performance.now(); ridT = sim.t; }
    if ((hudT += dt) > 0.09) { hudT = 0; hud(); if (!paused && !asleep && !posing && !document.body.classList.contains('titled')) { hunt.tick(); sights(); chats.take(castaway.tick(sim)); } }
    { const t = performance.now(); meter.spent(t - began); late.took('dash', t - simmed - drew); drew = 0; }
  }; let drew = 0;
  // ---- 3-slot save system, Pause Menu & Title Screen ----
  let storyDone = !!store.get('story');
  let pausedBeforeMenu = false;

  const buildSlotMeta = () => {
    const curSt = dock();
    const rank = rankFor({ odo: trips.odo, rides: rides.count, harbors: logbook.totalFound(), ownedBoats: garage.owned.size, cleanDocks: logbook.cleanDocks }).rank.title;
    return {
      placeId: here.id,
      placeName: here.name,
      boatId: sim.spec.id,
      boatName: garage.nameFor(sim.spec).title,
      cash: purse.cash,
      moneyOn: purse.on,
      rank,
      odoNm: trips.odo / 1852,
      ownedBoats: garage.owned.size,
      harbors: logbook.totalFound(),
      dockName: curSt ? curSt.name : sim.anchor ? 'At anchor' : sim.moored ? 'Docked' : 'Underway',
    };
  };

  pen.meta = buildSlotMeta; pen.ended = () => !!sim.over; pen.room = () => inRoom;
  /** All of the game at once, for a slot. */
  pen.write = () => { bank(true); saveGarage(); saveLogbook(); keepRides(); trips.keep(); store.set('boat', sim.spec.id); store.set('place', here.id); store.set('plan', sub.left.toFixed(0)); ownTime(); writeTrip(); };
  const loadSlot = (slot: SlotId, sure: boolean) => { const f = career.load(slot, sure); return f && excuse(f); };

  const openPauseMenu = () => {
    if (sim.over || document.body.classList.contains('titled') || posing) return;
    keys.clear(); readKeys();
    closeOverlays('pause');
    pausedBeforeMenu = paused;
    setPause(true);
    pauseMenu.open('pause');
  };

  const pauseMenu = new PauseMenu($('pause-menu'), {
    isTitle: () => document.body.classList.contains('titled'),
    roomed: () => inRoom,
    here: () => here,
    real: wantReal,
    summary: () => ({
      boat: garage.nameFor(sim.spec).title,
      place: here.name,
      cash: purse.on ? usd(Math.floor(purse.cash)) : 'Free Play',
      slot: career.slot,
    }),
    slots: () => listSlots(rawStorage),
    activeSlot: () => career.slot,
    usd,
    tap: () => chime.tap(),
    resume: () => { if (!pausedBeforeMenu) setPause(false); },
    drawPad: (p) => drawPad(p, padPage),
    drawGraphics: (p) => drawGraphics(p, gfxPage),
    drawSound: (p) => drawSound(p, soundPage),
    quit: () => quit(),
    saveToSlot: (slot) => { const f = career.save(slot); if (f) { chime.notice(); return excuse(f, slot); } chime.arrive(); return null; },
    loadSlot,
    loses: (slot) => career.loses(slot),
    unreadable: (slot) => career.unreadable(slot),
    deleteSlot: (slot) => { const f = career.remove(slot, here.id); refreshTitleMenu(); return f && excuse(f); },
    startNewGame: (placeId, slot, sure) => { const f = career.begin(placeId, slot, sure); return f && excuse(f); },
    openControls: () => { if (!pausedBeforeMenu) setPause(false); panel.open('Display'); },
    openPhotoMode: () => { void enterPhotoMode(pausedBeforeMenu); },
    returnToTitle: (sure) => { if (inRoom) { leaveRoom(); return null; } const f = career.toTitle(here.id, sure); return f && excuse(f); },
    options: {
      getView: () => style,
      setView: (v) => void setStyle(v),
      getDayLen: () => dayLen,
      setDayLen: (v) => { dayLen = v as DayLen; hourT = sim.t; store.set('day', v); },
      getSat: () => map.sat,
      setSat: (v) => setSat(v),
      hasStory: () => storyDone,
      playStory: () => story(),
      editCharacter: () => void editMe(),
    },
    onToggle: (o) => { $('bmenu').classList.toggle('on', o); },
  });

  // A game from before there were slots gets one, and so does one whose first save never came. A new game shows up in its slot right away.
  if (isNewGame) career.seed(); else if (!inRoom) career.settle();

  /** Saves, then closes the window. Browsers only let a page close windows it opened itself (or an installed app), so otherwise it says that it is safe to close. */
  const quit = (): string | null => {
    const { slot, fault } = career.quit(); if (fault && !document.body.classList.contains('titled')) return excuse(fault, slot);
    setPause(true); startScreen?.stop(); chime.tap(); window.close();
    setTimeout(() => { text('byet', fault ? excuse(fault, slot) : slot ? 'Saved. See you soon.' : 'See you soon.'); $('bye').hidden = false; $('byeback').focus(); }, 200); return null;
  };
  $('byeback').onclick = () => { if (inRoom) leaveRoom(); else career.exit(here.id); }; $('tquit').onclick = () => void quit();
  const refreshTitleMenu = () => {
    const allSlots = listSlots(rawStorage);
    const used = allSlots.filter(Boolean).length;
    const cont = mostRecentSlot(rawStorage);
    const contBtn = $('tcont'), newBtn = $('tnew');
    // The game that was being played goes on from where it was left. Only without one does Continue open a save.
    const live = livePlayed(rawStorage), any = live || !!cont;
    contBtn.hidden = !any;
    contBtn.classList.toggle('tprimary', any);
    newBtn.classList.toggle('tprimary', !any);
    if (any) { const m = live ? pen.meta() : cont!.meta, n = live ? career.slot : cont!.meta.slot; text('tcont-sub', `${n ? `Slot ${n}` : 'Not in a slot yet'} \u00b7 ${m.placeName}${m.moneyOn ? ` \u00b7 ${usd(Math.floor(m.cash))}` : ''}`); }
    text('tnew-sub', used >= 3 ? 'Choose region & overwrite a slot' : 'Pick waters & start fresh');
    text('tquit-t', any ? 'Save and Quit' : 'Quit'); text('tload-sub', used ? `${used} of 3 slots saved` : 'No saved slots yet');
  };

  const openTitle = () => {
    document.body.classList.add('titled');
    viz.setCam('orbit');
    $('load').classList.add('title');
    $('tmenu').hidden = false;
    startScreen?.loaded();
    refreshTitleMenu();
    fit();
  };
  const story = () => {
    document.body.classList.add('titled');
    startScreen?.stop();
    $('load').classList.remove('done');
    $('load').classList.add('telling');
    tellStory($('story'), (p, first) => { lens.aim(p.shot); if (!first) chime.tap(); }, () => {
      lens.aim(null);
      career.play(); const first = !storyDone; storyDone = true; store.set('story', '1'); if (first) career.seed();
      $('story').hidden = true;
      $('load').classList.remove('telling');
      setSail();
    });
  };
  const setSail = () => {
    if (!document.body.classList.contains('titled') && !isNewGame) return;
    if (!storyDone) { story(); return; }
    chime.shanty(); if (!real && q.get('view') !== 'simple') alerts.show('Simple view', eased.plain ? 'The detailed view closed the page while loading' : 'The detailed view didn\u2019t load this time', 'plain', 9000);
    document.body.classList.remove('titled');
    $('load').classList.remove('title');
    $('load').classList.add('done');
    startScreen?.dispose();
    startScreen = null;
    career.play();
    practise();
    viz.setCam(camMode);
    fit();
    carryOn();
    keepTrip(); saveGarage();
    hud();
  };

  $('tcont').onclick = () => {
    chime.tap();
    if (career.stale) { career.reopen(here.id); return; } // it went on in another tab while this title was up
    if (livePlayed(rawStorage)) { setSail(); return; }
    const cont = mostRecentSlot(rawStorage);
    if (!cont) pauseMenu.open('new'); else { const f = loadSlot(cont.meta.slot, true); if (f) { pauseMenu.open('load'); pauseMenu.say(f); } }
  };
  $('tnew').onclick = () => { chime.tap(); pauseMenu.open('new'); };
  $('tload').onclick = () => { chime.tap(); pauseMenu.open('load'); };
  $('topt').onclick = () => { chime.tap(); pauseMenu.open('options'); };
  choosePlace($('tplace'), $('places2'), here, () => chime.tap(), wantReal);
  // Also update active slot on full career reset after bankruptcy? Keep slots intact so player can load an earlier save!
  if (titled) openTitle();
  else if (isNewGame && !storyDone) story();
  else carryOn();
  mini.draw(prev); hud(); requestAnimationFrame(frame);
  if (q.get('to')) { const p = world.meta.places.find((v) => v.n === q.get('to')); if (p) { go(p.x, p.y, p.n, p.mode); if (q.has('go')) engage(); } }
  Object.assign(window, { game: { sim, map, get view() { return viz; }, setHour, setCam, setView: setStyle, screen, setMode, setBoat: (id: BoatId) => { chosenBoat = id; store.set('boat', id);  onBoatPick?.(id); }, alerts, panel, marinaModal, pauseMenu, trips, learner, rides, schloop, purse, garage, hunt, cheats } }); // handy from the console
}

let startedAt = 0; // when the game began (0: still loading) - see the update check below
const settled = eased.stop ? new Promise<void>((ok) => { boot.wait(); setTimeout(ok, 100); }) : Promise.all([(mapP = load()), wantReal() ? scenery().catch((e) => { console.error(e); boot.note(e); return null; }) : null]).then(async ([w, land]) => {
  loaded(92, 'Getting the boat ready'); await new Promise((ok) => setTimeout(ok, 30)); await during('boat', () => start(w, land)); if (boot.failed) return; loaded(100); startedAt = performance.now(); boot.done(told);
  requestAnimationFrame(() => requestAnimationFrame(() => { if (titled) ($('tcont').hidden ? $('tnew') : $('tcont')).focus({ preventScroll: true }); else if (!isNewGame) $('load').classList.add('done'); }));
}).catch((e) => {
  console.error(e); const { text, lighter } = reason(e, navigator.onLine, here.name); boot.fail(null, e, text, lighter);
  addEventListener('online', () => location.reload(), { once: true }); if ($('tplace').hidden) choosePlace($('tplace'), $('places2'), here, () => {}, wantReal);
});

// ---- installable, offline-capable app, kept up to date ----
// The service worker serves the saved copy first (that's what makes it work offline), so on every
// load it's also asked whether the site has a newer build. A new one installs, takes over (sw.js
// does skipWaiting + clients.claim) and this page then switches to it: by reloading at once while
// the game is still loading or has only just started, else - mid-trip - with a button, so nobody's
// trip is cut short. A first visit has no older copy to replace, so it never reloads.
const JUST_STARTED_MS = 15_000;
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const hadCopy = !!navigator.serviceWorker.controller;
  /** At most one reload by itself in a while: loading twice at once is a lot to ask of a phone, and it must never go round in circles. */
  const mayReload = () => { if (phone && Number($('lprog').getAttribute('aria-valuenow')) >= 74) return false; /* the heavy part is done: a phone keeps what it has, and is offered the button */ try { const t = Date.now(); if (t - Number(sessionStorage.getItem('updated') ?? 0) < 300_000) return false; sessionStorage.setItem('updated', String(t)); return true; } catch { return false; /* nowhere to remember it */ } };
  let switching = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadCopy || switching) return;
    if ((!startedAt || performance.now() - startedAt < JUST_STARTED_MS) && !boot.failed && mayReload()) { switching = true; boot.reloading('reloaded itself for a new version'); location.reload(); return; }
    if (document.getElementById('bupdate')) return;
    const b = document.createElement('div');
    b.id = 'bupdate'; b.setAttribute('role', 'status'); const go = document.createElement('button'), no = document.createElement('button'); go.textContent = 'A new version is ready. Update now'; go.onclick = () => { switching = true; location.reload(); }; no.className = 'shut'; no.setAttribute('aria-label', 'Not now'); no.append(icon('close')); no.onclick = () => b.remove(); /* the next visit gets it anyway */ b.append(go, no);
    document.body.append(b);
  });
  // Saving waits until the game is up, and on a first visit so does the worker itself, so that loading has the memory and the line to itself.
  const later = settled.then(() => new Promise((ok) => setTimeout(ok, 8000)));
  void Promise.all([navigator.serviceWorker.ready, later]).then(([r]) => r.active?.postMessage({ keep: (wantReal() ? [here.map, here.bin, here.city, lower() ? here.landSmall : here.land, ...(here.streets ? [here.streets] : [])] : [here.map, here.bin]).map((f) => `data/${f}`) })); // saves this place for sailing with no connection
  void (hadCopy ? Promise.resolve() : later).then(() => navigator.serviceWorker.register('./sw.js')).then((r) => r.update()).catch(() => { /* offline: the saved copy it is */ });
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e as typeof prompt; });
boot.armed();
