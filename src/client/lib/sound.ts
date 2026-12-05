// Synthesised sounds (no files): hops, fly gulps, sizzles, splashes and a little home fanfare.
// Silenced when the page is hidden.
import { store } from './platform';

let ctx: AudioContext | null = null;
// On by default: sounds only play after the player taps to start a run (browsers allow audio after a tap). A mute is remembered.
let on = store.get('sound') !== '0';
const audio = (): AudioContext | null => {
  if (!on) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ctx) void ctx.suspend();
});
function tone(f: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.08) {
  const a = audio();
  if (!a) return;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.value = f;
  const t = a.currentTime + start;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}
function noise(start: number, dur: number, freq: number, vol = 0.15) {
  const a = audio();
  if (!a) return;
  const len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = buf;
  f.type = 'lowpass';
  f.frequency.value = freq;
  g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination);
  src.start(a.currentTime + start);
}
export const sound = {
  get enabled() {
    return on;
  },
  toggle() {
    on = !on;
    store.set('sound', on ? '1' : '0');
    if (on) this.fly();
    return on;
  },
  hop(big = false) {
    const a = audio();
    if (!a) return;
    const o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
    o.type = 'square';
    o.frequency.setValueAtTime(big ? 260 : 340, t);
    o.frequency.exponentialRampToValueAtTime(big ? 700 : 620, t + 0.09);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.035, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + 0.14);
  },
  fly() {
    tone(1175, 0, 0.09, 'triangle', 0.06);
    tone(1568, 0.06, 0.14, 'triangle', 0.06);
  },
  ribbit() {
    tone(180, 0, 0.08, 'sawtooth', 0.05);
    tone(150, 0.1, 0.12, 'sawtooth', 0.05);
  },
  sizzle() {
    noise(0, 0.7, 5000, 0.12);
    tone(140, 0, 0.4, 'sawtooth', 0.04);
  },
  splash() {
    noise(0, 0.35, 1400, 0.18);
    tone(300, 0, 0.25, 'sine', 0.06);
  },
  bonk() {
    tone(660, 0, 0.08, 'square', 0.05);
    tone(330, 0.07, 0.25, 'triangle', 0.06);
  },
  chomp() {
    noise(0, 0.08, 2000, 0.2);
    noise(0.12, 0.08, 1600, 0.2);
  },
  world() {
    [523, 659, 784].forEach((f, i) => tone(f, i * 0.08, 0.3, 'triangle', 0.05));
  },
  home() {
    [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, i * 0.1, 0.5, 'triangle', 0.06));
  },
  count(go = false) {
    tone(go ? 880 : 440, 0, go ? 0.35 : 0.15, 'triangle', 0.06);
  },
};
