let ctx: AudioContext | null = null; let on = true;
export const setSound = (v: boolean) => { on = v; };
function tone(freq: number, at: number, len: number, gain = 0.09, type: OscillatorType = 'sine') {
  if (!on) return; try { ctx ??= new AudioContext(); void ctx.resume(); } catch { return; }
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at; o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + 0.05);
}
export const chime = {
  engage() { tone(523, 0, 0.22); tone(784, 0.13, 0.4); }, disengage() { tone(659, 0, 0.2); tone(440, 0.13, 0.4); }, arrive() { [523, 659, 784].forEach((f, i) => tone(f, i * 0.12, 0.5)); },
  alert() { for (let i = 0; i < 3; i++) { tone(880, i * 0.28, 0.12, 0.12, 'square'); tone(698, i * 0.28 + 0.13, 0.12, 0.12, 'square'); } }, tap() { tone(1200, 0, 0.05, 0.03); },
};
