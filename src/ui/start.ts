// Start screen: a film of Sock Boy, his boats and the four places plays behind the menu.
// The film is shot in the game itself by tools/film and lives in public/title. Its first picture is also the still that shows until it
// plays, and instead of it for anyone who asks for less movement, saves data or is offline.
import { still } from './a11y.ts';
import type { Level } from '../render/level.ts';

export type Shape = 'wide' | 'tall';
export const shapeOf = (w: number, h: number): Shape => (w > h ? 'wide' : 'tall');

/** Sizes and rates as cut by tools/film/cut.sh. */
const CLIPS = {
  wide: { av1: { width: 1920, height: 1080, bitrate: 2_300_000 }, h264: { width: 1280, height: 720, bitrate: 3_100_000 } },
  tall: { av1: { width: 900, height: 1600, bitrate: 2_000_000 }, h264: { width: 720, height: 1280, bitrate: 2_500_000 } },
} as const;

/** The fine version where the machine decodes it without effort, otherwise the one that everything plays. */
export async function clipFor(shape: Shape, level: Level): Promise<string> {
  const plain = `./title/${shape}.mp4`;
  if (level === 'light' || typeof navigator === 'undefined' || !navigator.mediaCapabilities) return plain;
  try {
    const can = await navigator.mediaCapabilities.decodingInfo({ type: 'file', video: { contentType: 'video/webm; codecs="av01.0.08M.08"', framerate: 30, ...CLIPS[shape].av1 } });
    return can.supported && (can.powerEfficient || (level === 'full' && can.smooth)) ? `./title/${shape}.webm` : plain;
  } catch { return plain; }
}

/** Whether the film may play at all, and whether it may start before the game has finished loading. */
export function filmPlan(o: { still: boolean; saveData: boolean; slow: boolean; phone: boolean; level: Level }): 'never' | 'later' | 'now' {
  if (o.still || o.saveData) return 'never';
  return o.slow || o.phone || o.level === 'light' ? 'later' : 'now';
}

interface Net { saveData?: boolean; effectiveType?: string; downlink?: number }

export class StartScreen {
  private film: HTMLVideoElement;
  private level: Level;
  private shape: Shape | null = null;
  private running = false;
  private ready = false;
  /** Stopped by the player, with the button in the corner. */
  private held = false;
  private disposed = false;

  constructor(film: HTMLVideoElement, level: Level = 'full') {
    this.film = film;
    this.level = level;
    film.muted = true; // phones only play a film by themselves when it has no sound
    film.addEventListener('playing', this.onPlaying);
    document.addEventListener('visibilitychange', this.sync);
    window.addEventListener('resize', this.sync);
  }

  private plan() {
    const net = (navigator as Navigator & { connection?: Net }).connection, mq = (s: string) => typeof matchMedia === 'function' && matchMedia(s).matches;
    return filmPlan({ still: still(), saveData: !!net?.saveData, slow: /2g|3g/.test(net?.effectiveType ?? '') || (net?.downlink ?? 10) < 4, phone: mq('(pointer: coarse)'), level: this.level });
  }

  private readonly onPlaying = () => { this.film.classList.add('on'); };

  /** Plays or pauses to match what is wanted now, and changes film when the screen is turned. */
  private readonly sync = () => {
    if (this.disposed) return;
    const plan = this.plan(), go = this.running && !this.held && !document.hidden && (plan === 'now' || (plan === 'later' && this.ready));
    if (!go) { this.film.pause(); return; }
    const shape = shapeOf(window.innerWidth, window.innerHeight);
    if (shape === this.shape) { this.play(); return; }
    this.shape = shape;
    this.film.classList.remove('on');
    void clipFor(shape, this.level).then((src) => { if (this.disposed || this.shape !== shape) return; this.film.src = src; this.sync(); });
  };

  private play() {
    if (!this.film.src || !this.film.paused) return;
    this.film.play()?.catch(() => { /* the still stays */ });
  }

  start() { this.running = true; this.sync(); }
  stop() { this.running = false; this.sync(); }
  /** The game has loaded, so a slow line or a small machine has time for the film as well. */
  loaded() { this.ready = true; this.sync(); }
  /** Whether there is a film to stop, for the button. */
  get moves() { return this.plan() !== 'never'; }
  /** The player's own stop button. True when it now stands still. */
  hold(on = !this.held) { this.held = on; this.sync(); return on; }

  dispose() {
    if (this.disposed) return;
    this.stop();
    this.disposed = true;
    this.film.removeEventListener('playing', this.onPlaying);
    document.removeEventListener('visibilitychange', this.sync);
    window.removeEventListener('resize', this.sync);
    this.film.removeAttribute('src'); // lets go of the decoder and whatever was still downloading
    this.film.load();
  }
}
