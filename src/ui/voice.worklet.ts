// Runs voicework.ts on the browser's sound thread. Built as a file of its own, see voice.ts.
import { Capture, Playback } from '../voicework.ts';

// The sound thread's own globals, which the types for pages leave out.
declare const sampleRate: number;
declare class AudioWorkletProcessor { readonly port: MessagePort; }
declare function registerProcessor(name: string, make: new () => AudioWorkletProcessor): void;

registerProcessor('mic', class extends AudioWorkletProcessor {
  private on = true; private c = new Capture(sampleRate, (p) => this.port.postMessage(p, [p.buffer]));
  constructor() { super(); this.port.onmessage = (e: MessageEvent<{ want?: Capture['want']; echo?: boolean; off?: boolean }>) => { const d = e.data; if (d.want) this.c.want = d.want; if (d.echo !== undefined) this.c.echo = d.echo; if (d.off) this.on = false; }; }
  process(inputs: Float32Array[][]) { const x = inputs[0]?.[0]; if (this.on && x) this.c.hear(x); return this.on; }
});
registerProcessor('mate', class extends AudioWorkletProcessor {
  private on = true; private p = new Playback(sampleRate);
  constructor() { super(); this.port.onmessage = (e: MessageEvent<Uint8Array | 'off'>) => { if (e.data === 'off') this.on = false; else this.p.add(e.data); }; }
  process(_: Float32Array[][], outputs: Float32Array[][]) { const o = outputs[0]?.[0]; if (o) this.p.play(o); return this.on; }
});
