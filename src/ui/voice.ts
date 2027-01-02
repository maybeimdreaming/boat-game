// The microphone and the voices of a room, in the browser. The sound itself is worked out by voicework.ts on the browser's sound thread. This opens
// the microphone when asked, hands pieces of speech to the room, and puts every captain's voice where their boat is. Nothing is recorded.
import { LAST, edge, loudness, side } from '../voice.ts';
import type { Fleet } from '../fleet.ts';

export type Mode = 'hold' | 'open';
/** `ready`: on, but nothing goes out until the button is held. `open`: on, and listening for speech. */
export type Mic = 'off' | 'asking' | 'ready' | 'open' | 'talking';
export interface VoiceHost {
  /** Where voices go in, or null without audio. */ way(): { c: AudioContext; to: AudioNode } | null;
  /** The address of voice.worklet.ts once built. */ worklet: string;
  /** Turns the game down a little while somebody near speaks. */ stepBack(on: boolean): void;
  say(title: string, sub: string): void;
  muted(name: string): boolean;
  /** This player's boat. */ me(): { x: number; y: number; h: number };
  /** There is a keyboard to talk with. */ keys: boolean;
  /** The microphone changed state. */ changed(): void;
}
interface Mate { name: string; node: AudioWorkletNode; dull: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode | null; at: number; talking: boolean }
/** How long after the last piece somebody still counts as speaking, and how long a silent captain's sound is kept ready, in ms. */
const PAUSE = 400, KEPT = 15_000;
/** Out of sight for longer than this, the microphone goes off for good. */
const AWAY = 60_000;
type Session = { set type(v: string) };

export class Voice {
  mic: Mic = 'off'; mode: Mode;
  private readonly s: Fleet; private readonly o: VoiceHost; private readonly mates = new Map<number, Mate>(); private readonly held = new Set<string>();
  private loaded: Promise<unknown> | null = null; private ready = false; private turn = 0; private stream: MediaStream | null = null; private source: MediaStreamAudioSourceNode | null = null; private node: AudioWorkletNode | null = null; private loud = false; private hiddenAt = 0;
  constructor(session: Fleet, mode: Mode, o: VoiceHost) { this.s = session; this.mode = mode; this.o = o; session.onVoice = (from, piece) => this.hear(from, piece); document.addEventListener('visibilitychange', this.sight); }
  /** Whether the microphone is on, talking or not. */
  get on() { return this.mic !== 'off' && this.mic !== 'asking'; }
  /** How many captains are near enough to hear this one. */
  get audience() { const m = this.o.me(); return this.s.players.filter((p) => loudness(Math.hypot(p.x - m.x, p.y - m.y)) > 0).length; }
  /** Who is speaking, and can be heard. */
  talking(now = performance.now()) { return [...this.mates].filter(([, m]) => m.talking && now - m.at < PAUSE).map(([id, m]) => ({ id, name: m.name })); }

  private go(mic: Mic) { if (this.mic === mic) return; this.mic = mic; this.o.changed(); }
  private load(c: AudioContext) { return (this.loaded ??= c.audioWorklet.addModule(this.o.worklet).then(() => { this.ready = true; }, (e) => { this.loaded = null; throw e; })); }

  // ---- talking ----
  /** The talk button, key or controller button goes down. Turns the microphone on if it is off, and an open one off. */
  press(by: string) {
    if (this.held.has(by)) return; this.held.add(by);
    if (this.mic === 'off') void this.start(); else if (this.mic === 'asking') return; else if (this.mode === 'open') this.stop(); else this.aim();
  }
  release(by?: string) { if (by) { if (!this.held.delete(by)) return; } else this.held.clear(); this.aim(); }
  /** Tells the sound thread what to send. */
  private aim() { this.node?.port.postMessage({ want: !this.on ? 'nothing' : this.mode === 'open' ? 'speech' : this.held.size ? 'all' : 'nothing' }); }
  setMode(m: Mode) { this.mode = m; this.held.clear(); if (this.on) this.go(m === 'open' ? 'open' : 'ready'); this.aim(); }

  async start() {
    if (this.mic !== 'off') return; const way = this.o.way(), turn = ++this.turn;
    if (!this.s.voices) { this.o.say('No voice in this room', this.s.id ? 'Its server needs an update first' : 'Waiting for the server'); return; }
    if (!way?.c.audioWorklet || !navigator.mediaDevices?.getUserMedia) { this.o.say('No microphone here', isSecureContext ? 'This browser can\u2019t use one in a game' : 'Voice only works at an address that starts with https'); return; }
    const c = way.c, sorry = () => { this.held.clear(); this.calm(); this.go('off'); this.o.say('The microphone won\u2019t start', 'Another app may be using it. You still hear the others'); }, session = (navigator as { audioSession?: Session }).audioSession; this.go('asking'); let stream: MediaStream | null = null;
    try {
      if (session) session.type = 'play-and-record'; // an iPhone changes how it plays sound while a microphone is on, and is better told beforehand
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); await this.load(c);
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop()); this.calm(); if (turn !== this.turn) return; const k = (e as Error)?.name; this.held.clear(); this.go('off');
      if (k === 'NotAllowedError') this.o.say('Microphone not allowed', 'You still hear the others. Allow it for this site in your browser, then press again'); else if (k === 'NotFoundError') this.o.say('No microphone found', 'You still hear the others'); else sorry(); return;
    }
    if (turn !== this.turn) { stream.getTracks().forEach((t) => t.stop()); this.calm(); return; } // left, or turned off, while the browser was asking
    if (c.state !== 'running' && !document.hidden) void c.resume().catch(() => { /* the next touch wakes it */ });
    this.stream = stream; for (const t of stream.getAudioTracks()) t.onended = () => { if (this.stream === stream) this.stop('The microphone went off', 'Press the button to turn it on again'); };
    let node: AudioWorkletNode; try {
      node = this.node = new AudioWorkletNode(c, 'mic', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' }); this.source = c.createMediaStreamSource(stream); this.source.connect(node).connect(c.destination); // it puts out silence, but some browsers only run what leads somewhere
    } catch { this.stream = this.node = null; stream.getTracks().forEach((t) => { t.onended = null; t.stop(); }); sorry(); return; }
    node.port.onmessage = (e: MessageEvent<Uint8Array>) => { if (this.node !== node || !this.on || document.hidden) return; this.s.speak(e.data); this.go(e.data[0] === LAST ? (this.mode === 'open' ? 'open' : 'ready') : 'talking'); };
    this.held.clear(); /* a button let go while the browser was asking may never have said so */ this.go(this.mode === 'open' ? 'open' : 'ready'); this.aim(); if (this.loud) node.port.postMessage({ echo: true });
    this.o.say('Microphone on', this.mode === 'open' ? 'Captains near you hear you when you speak' : `Hold the button${this.o.keys ? ', or B,' : ''} to talk to captains near you`);
  }
  /** Lets go of the microphone altogether, so that the browser's own sign for it goes out too. */
  stop(title = '', sub = '') {
    this.turn++; this.held.clear(); if (this.mic === 'off') return; this.node?.port.postMessage({ off: true }); this.source?.disconnect(); this.node?.disconnect(); this.stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); if (this.stream) this.calm(); this.node = this.source = this.stream = null; this.go('off'); if (title) this.o.say(title, sub);
  }
  /** Without this an iPhone can stay quiet after the microphone has gone off. */
  private calm() { const s = (navigator as { audioSession?: Session }).audioSession; if (!s) return; try { s.type = 'playback'; setTimeout(() => { if (!this.stream && this.mic !== 'asking') s.type = 'auto'; }, 300); } catch { /* as it was */ } }
  private sight = () => {
    if (document.hidden) { this.hiddenAt = performance.now(); this.release(); } else if (this.on && performance.now() - this.hiddenAt > AWAY) { this.stop('Microphone off', 'You were away a while. Press the button to turn it on again'); return; }
    for (const t of this.stream?.getAudioTracks() ?? []) t.enabled = !document.hidden;
  };

  // ---- listening ----
  private hear(from: number, piece: Uint8Array) {
    const p = this.s.players.find((q) => q.id === from), me = this.o.me(); if (!p || document.hidden || this.o.muted(p.name) || !loudness(Math.hypot(p.x - me.x, p.y - me.y))) return;
    const way = this.o.way(); if (!way?.c.audioWorklet) return; if (!this.ready) { void this.load(way.c).catch(() => { /* tried again with the next piece */ }); return; }
    let m = this.mates.get(from); if (m && m.name !== p.name) { this.drop(from, m); m = undefined; }
    if (!m) {
      const c = way.c, node = new AudioWorkletNode(c, 'mate', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] }), dull = c.createBiquadFilter(), gain = c.createGain(), pan = typeof c.createStereoPanner === 'function' ? c.createStereoPanner() : null;
      dull.type = 'lowpass'; dull.Q.value = 0.3; node.connect(dull).connect(gain); if (pan) gain.connect(pan).connect(way.to); else gain.connect(way.to); m = { name: p.name, node, dull, gain, pan, at: 0, talking: false }; this.mates.set(from, m); this.place(m, p, me, c, true);
    }
    m.at = performance.now(); m.talking = piece[0] !== LAST; m.node.port.postMessage(piece);
  }
  private place(m: Mate, p: { x: number; y: number }, me: { x: number; y: number; h: number }, c: AudioContext, now = false) {
    const dx = p.x - me.x, dy = p.y - me.y, d = Math.hypot(dx, dy), set = (a: AudioParam, v: number) => { if (now) a.value = v; else a.setTargetAtTime(v, c.currentTime, 0.08); };
    const v = this.o.muted(m.name) ? 0 : 1.5 * loudness(d); set(m.gain.gain, v); set(m.dull.frequency, edge(d)); if (m.pan) set(m.pan.pan, side(dx, dy, me.h)); return v;
  }
  private drop(id: number, m: Mate) { m.node.port.postMessage('off'); m.node.disconnect(); (m.pan ?? m.gain).disconnect(); this.mates.delete(id); }
  /** Ten times a second. Moves every voice along with its boat. */
  tick(now = performance.now()) {
    if (this.on && !this.s.together) this.stop(); const way = this.s.voices && !document.hidden ? this.o.way() : null; if (way?.c.audioWorklet && !this.loaded) void this.load(way.c).catch(() => { /* again next time */ });
    const me = this.o.me(); let loud = false;
    for (const [id, m] of this.mates) { const p = this.s.players.find((q) => q.id === id && q.name === m.name); if ((!p && now - m.at > 1000) || now - m.at > KEPT) { this.drop(id, m); continue; } if (p && way && now - m.at < 1000 && this.place(m, p, me, way.c) > 0.12 && m.talking && now - m.at < PAUSE) loud = true; }
    if (loud !== this.loud) { this.loud = loud; this.o.stepBack(loud); this.node?.port.postMessage({ echo: loud }); }
  }
  remove() { this.stop(); document.removeEventListener('visibilitychange', this.sight); this.s.onVoice = () => {}; for (const [id, m] of this.mates) this.drop(id, m); this.o.stepBack(false); }
}
