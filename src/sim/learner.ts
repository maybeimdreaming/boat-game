// Self-learning in the game. This is the whole interface for the UI:
//
//   const learner = createLearner(sim.ap);              // loads any weights learned earlier and puts them in charge at once
//   learner.onUpdate((l) => { ... });                   // about twice a second while practising, and on every change; returns an unsubscribe
//   learner.start(); learner.stop();                    // practise in a background worker / stop. Safe to call twice
//   learner.rest(true);  learner.rest(false);           // pause, keeping what has been measured so far / carry on
//   learner.reset();                                    // forget everything learned here, back to the shipped model
//
//   learner.version   model number now driving. The shipped model's number, +1 for each better one found here
//   learner.trips     practice trips behind it, shipped and local together; learner.localTrips for just this machine
//   learner.score     % lower cost than the hand-written driver on a fixed set of check runs (NaN until first measured)
//   learner.history   [{ version, trips, score, at }], oldest first, one per adopted model
//   learner.running, learner.doing ('idle' | 'loading' | 'measuring' | 'practising' | 'checking'), learner.progress 0..1
//   learner.last      { change, margin, adopted } of the last comparison: cost change, negative = better, and its 95% margin
//   learner.error     why practice stopped, or ''
//
// What the driver is thinking right now is on the autopilot, not here: `sim.ap.decision` (see Decision in brain.ts) holds
// every candidate with its score, points, whether it was ruled out, the chosen one and the confidence. `decision.id`
// changes with each new choice, about 4 a second while under way. `sim.ap.brain = null` selects the hand-written driver.
import { SIZE, awaken, pack, unpackWeights, usable } from './brain.ts';
import type { Brain } from './brain.ts';
import type { CoachNews, Milestone } from './practice.ts';
import type { ToWorker } from './practice.worker.ts';
import { SHIPPED, SHIPPED_TRIPS, SHIPPED_VERSION } from './weights.ts';

export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export interface LearnerOpts {
  /** Folder holding the maps. Default: ./data/ beside the page. */ data?: string; /** Share of one CPU core to use, 0..1. Default 0.5. */ duty?: number;
  /** For tests. */ store?: Store | null; worker?: () => Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>;
}
export interface Learner {
  readonly version: number; readonly trips: number; readonly localTrips: number; readonly score: number; readonly history: readonly Milestone[]; readonly running: boolean; readonly doing: 'idle' | 'loading' | CoachNews['doing']; readonly progress: number;
  readonly last: { change: number; margin: number; adopted: boolean } | null; readonly error: string;
  start(): void; stop(): void; /** Pauses practice while the page is hidden, and picks up where it was. */ rest(on: boolean): void; reset(): void; onUpdate(f: (l: Learner) => void): () => void;
}
const KEY = 'driver.learned';
interface Saved { from: number; version: number; trips: number; score: number | null; w: string; history: Milestone[] }

export function createLearner(ap: { brain: Brain | null }, o: LearnerOpts = {}): Learner {
  let store: Store | null = null; try { store = o.store === undefined ? localStorage : o.store; } catch { /* private mode: learn for this visit only */ }
  const subs = new Set<(l: Learner) => void>(); let w = SHIPPED, wk: ReturnType<NonNullable<LearnerOpts['worker']>> | null = null, saved = 0;
  const s = { version: SHIPPED_VERSION, trips: SHIPPED_TRIPS, score: NaN, history: [] as Milestone[], running: false, doing: 'idle' as Learner['doing'], progress: 0, last: null as Learner['last'], error: '' };
  const fresh = () => { w = SHIPPED; Object.assign(s, { version: SHIPPED_VERSION, trips: SHIPPED_TRIPS, score: NaN, history: [], last: null, progress: 0, error: '' }); }, tell = () => { for (const f of subs) f(api); };
  try {
    const q = JSON.parse(store?.getItem(KEY) ?? 'null') as Saved | null, lw = q && q.from === SHIPPED_VERSION ? unpackWeights(q.w) : null;
    if (q && lw && usable(lw) && Number.isFinite(q.trips) && Array.isArray(q.history)) { w = lw; Object.assign(s, { version: q.version, trips: Math.max(q.trips, SHIPPED_TRIPS), score: q.score ?? NaN, history: q.history.slice(-200) }); }
  } catch { /* damaged: start again from the shipped model */ }
  const save = () => { saved = Date.now(); if (w) try { store?.setItem(KEY, JSON.stringify({ from: SHIPPED_VERSION, version: s.version, trips: s.trips, score: Number.isFinite(s.score) ? s.score : null, w: pack(w), history: s.history } satisfies Saved)); } catch { /* storage full or refused */ } };
  const use = () => { ap.brain = awaken(w, s.version); };
  const halt = (why = '') => { wk?.terminate(); wk = null; s.running = false; s.doing = 'idle'; s.progress = 0; s.error = why; };
  const api: Learner = {
    get version() { return s.version; }, get trips() { return s.trips; }, get localTrips() { return s.trips - SHIPPED_TRIPS; }, get score() { return s.score; }, get history() { return s.history; }, get running() { return s.running; }, get doing() { return s.doing; }, get progress() { return s.progress; }, get last() { return s.last; }, get error() { return s.error; },
    start() {
      if (s.running || !w || w.length !== SIZE) return; s.running = true; s.doing = 'loading'; s.error = '';
      try { wk = o.worker ? o.worker() : new Worker(new URL('./practice.worker.ts', import.meta.url), { type: 'module' }); } catch (e) { halt(String(e)); tell(); return; }
      wk.onerror = () => { halt('Practice could not start'); tell(); };
      wk.onmessage = (e: MessageEvent<CoachNews | { error: string }>) => {
        const m = e.data; if (!s.running) return; if ('error' in m) { halt(m.error); tell(); return; }
        s.trips = m.trips; s.doing = m.doing; s.progress = m.progress; if (m.doing !== 'measuring') s.score = m.score; if (m.last) s.last = m.last;
        if (m.adopted && usable(m.adopted.w)) { w = m.adopted.w; s.version = m.adopted.milestone.version; s.score = m.adopted.milestone.score; s.history.push(m.adopted.milestone); if (s.history.length > 200) s.history.splice(0, s.history.length - 200); use(); save(); } else if (Date.now() - saved > 15_000) save(); tell();
      };
      wk.postMessage({ type: 'start', data: o.data ?? new URL('./data/', document.baseURI).href, from: { w, version: s.version, trips: s.trips }, duty: Math.min(1, Math.max(0.05, o.duty ?? 0.5)) } satisfies ToWorker); tell();
    },
    rest(on) { if (s.running) wk?.postMessage({ type: 'rest', on } satisfies ToWorker); },
    stop() { if (!s.running) return; halt(); save(); tell(); },
    reset() { const again = s.running; halt(); fresh(); try { store?.removeItem(KEY); } catch { /* nothing to forget */ } use(); if (again) api.start(); else tell(); },
    onUpdate(f) { subs.add(f); return () => subs.delete(f); },
  };
  use(); return api;
}
