// Todos los sonidos se sintetizan con Web Audio: no hay ficheros que descargar.
// Campanas, metales y reverberación vienen del motor de Bingo en directo.
let ctx; let master; let duckGain; let dry; let noise; let wood = []; let volume = 0.8; let enabled = true;
const rnd = (a, b) => a + Math.random() * (b - a);
const midi = (m) => 440 * 2 ** ((m - 69) / 12);

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = enabled ? volume : 0;
    duckGain = ctx.createGain();
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    dry = ctx.createGain(); dry.connect(duckGain).connect(master).connect(comp).connect(ctx.destination);
    const hall = ctx.createConvolver(); const wet = ctx.createGain(); wet.gain.value = 0.24;
    hall.buffer = ctx.createBuffer(2, 1.5 * ctx.sampleRate, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = hall.buffer.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; }
    dry.connect(hall).connect(wet).connect(duckGain);
    noise = buffer(2, () => Math.random() * 2 - 1);
    wood = Array.from({ length: 6 }, () => { const f = [rnd(700, 1100), rnd(1500, 2300), rnd(2900, 3900)]; const k = rnd(90, 150); return buffer(0.09, (t) => Math.exp(-t * k) * (Math.sin(6.283 * f[0] * t) * 0.7 + Math.sin(6.283 * f[1] * t) * 0.35 + Math.sin(6.283 * f[2] * t) * 0.15 + (Math.random() - 0.5) * 0.4 * Math.exp(-t * 600))); });
  }
  if (ctx.state !== 'running') ctx.resume();
}
export const context = () => ctx;
const level = () => { if (master) master.gain.setTargetAtTime(enabled ? volume : 0, ctx.currentTime, 0.03); };
export const setVolume = (v) => { volume = v; level(); };
export const setEnabled = (v) => { enabled = v; level(); };
export const duck = (on) => { if (duckGain) duckGain.gain.setTargetAtTime(on ? 0.38 : 1, ctx.currentTime, on ? 0.05 : 0.25); };

function buffer(sec, fn) { const b = ctx.createBuffer(1, Math.ceil(sec * ctx.sampleRate), ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = fn(i / ctx.sampleRate); return b; }
function hit(buf, t, gain, { rate = 1, pan = 0, dur, filter, to, attack } = {}) {
  const s = ctx.createBufferSource(); const g = ctx.createGain(); s.buffer = buf; s.playbackRate.value = rate;
  if (attack) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.linearRampToValueAtTime(0.0001, t + dur); } else g.gain.setValueAtTime(gain, t);
  let tail = s;
  if (filter) { const f = ctx.createBiquadFilter(); [f.type] = filter; f.frequency.setValueAtTime(filter[1], t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur); f.Q.value = filter[2] ?? 1; tail = tail.connect(f); }
  tail = tail.connect(g);
  if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; tail = tail.connect(p); }
  tail.connect(dry); s.start(t, dur ? Math.random() * Math.max(0, buf.duration - dur) : 0, dur);
}
function tone(f, t, dur, gain, type = 'sine', to) {
  const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(dry); o.start(t); o.stop(t + dur + 0.02);
}
const bell = (m, t, gain = 0.16, dur = 1) => { const f = midi(m); tone(f, t, dur, gain); tone(f * 2.76, t, dur * 0.45, gain * 0.35); tone(f * 5.4, t, dur * 0.2, gain * 0.18); };
const pluck = (m, t, gain = 0.14, dur = 0.35) => { tone(midi(m), t, dur, gain, 'triangle'); tone(midi(m + 12), t, dur * 0.4, gain * 0.35); };
function brass(m, t, dur, gain = 0.08, bend) {
  const f = ctx.createBiquadFilter(); const g = ctx.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(3200, t + 0.06); f.frequency.linearRampToValueAtTime(1400, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.03); g.gain.setValueAtTime(gain, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  for (const d of [-7, 6]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.detune.value = d; o.frequency.setValueAtTime(midi(m), t); if (bend) o.frequency.linearRampToValueAtTime(midi(m + bend), t + dur); o.connect(f); o.start(t); o.stop(t + dur + 0.05); }
  f.connect(g).connect(dry);
}
const knock = (t, gain = 0.5, rate = 1, pan = 0) => hit(wood[Math.floor(Math.random() * wood.length)], t, gain, { rate, pan });
const thud = (t, gain = 0.4, f = 150) => tone(f, t, 0.2, gain, 'sine', f * 0.4);
const swish = (t, dur = 0.3, gain = 0.2, from = 900, to = 4200) => hit(noise, t, gain, { dur, attack: dur * 0.4, filter: ['bandpass', from, 1.1], to });
const coin = (t, gain = 0.09, pan = 0) => { const f = rnd(3100, 4600); tone(f, t, 0.16, gain); tone(f * 1.48, t, 0.1, gain * 0.6); hit(noise, t, gain * 0.5, { dur: 0.012, filter: ['highpass', 6000], pan }); };
const coins = (t, n, gain = 0.08) => { for (let k = 0; k < n; k++) coin(t + k * 0.055 + rnd(0, 0.03), gain, rnd(-0.5, 0.5)); };
const register = (t) => { knock(t, 0.4, 0.6); hit(noise, t + 0.03, 0.2, { dur: 0.09, filter: ['bandpass', 1700, 2] }); bell(96, t + 0.13, 0.2, 0.9); bell(100, t + 0.13, 0.12, 0.9); };
const applause = (sec, t0) => { for (let i = 0; i < sec * 60; i++) { const t = Math.random() * sec; hit(noise, t0 + t, rnd(0.02, 0.08) * Math.min(1, t * 3, (sec - t) * 1.2), { dur: 0.022, filter: ['bandpass', rnd(900, 2300), 1.6], pan: rnd(-0.9, 0.9) }); } };
// Cada figura tiene su propia sintonía de turno
const MOTIF = { globo: [72, 76, 79], faro: [67, 74, 72], molino: [69, 72, 76], tranvia: [79, 79, 84], cohete: [60, 67, 76], abanico: [76, 77, 81], guitarra: [64, 69, 71], diamante: [84, 83, 88] };

const FX = {
  // Los golpes caen donde rebotan los dados en la escena; ms es lo que dura el evento
  dice(t, ms = 1900) {
    for (let k = 0; k < 7; k++) knock(t + k * 0.045, rnd(0.1, 0.22), rnd(1.3, 1.8), rnd(-0.4, 0.4));
    [0.62, 0.7].forEach((share, die) => [[0.45, 0.6], [0.75, 0.36], [0.92, 0.18]].forEach(([at, g]) => { const u = t + (ms / 1000) * share * at; knock(u, g, rnd(0.9, 1.15), die ? 0.3 : -0.3); thud(u, g * 0.35, 190); }));
  },
  doubles(t) { [79, 84].forEach((m, i) => { bell(m, t + i * 0.13, 0.17, 0.6); bell(m + 4, t + i * 0.13, 0.1, 0.6); }); },
  step(t, k = 0) { knock(t, 0.34, 0.85 + (k % 12) * 0.035); tone(midi(64 + (k % 12)), t, 0.07, 0.035, 'triangle'); },
  land(t) { thud(t, 0.35, 170); knock(t, 0.45, 0.6); },
  salary(t) { register(t); [72, 76, 79, 84, 88].forEach((m, i) => bell(m, t + 0.2 + i * 0.075, 0.13, 0.8)); coins(t + 0.35, 9); },
  gain(t, amount = 50) { coins(t + 0.1, Math.min(12, 2 + Math.ceil(amount / 40))); pluck(76, t + 0.05, 0.1); pluck(81, t + 0.15, 0.12, 0.45); },
  loss(t, amount = 50) { swish(t, 0.28, 0.16, 3000, 700); pluck(64, t + 0.08, 0.12); pluck(60, t + 0.2, 0.12, 0.4); if (amount >= 400) { thud(t + 0.1, 0.6, 90); brass(46, t + 0.1, 0.55, 0.08, -2); } },
  rent(t, amount = 50) { swish(t, 0.22, 0.14); pluck(67, t + 0.05, 0.1); coins(t + 0.28, Math.min(12, 2 + Math.ceil(amount / 60))); if (amount >= 400) { thud(t, 0.6, 85); brass(48, t, 0.6, 0.08, -2); } },
  tax(t) { thud(t, 0.5, 120); knock(t, 0.6, 0.45); brass(53, t + 0.12, 0.2, 0.07); brass(50, t + 0.34, 0.4, 0.07); },
  buy(t) { knock(t, 0.6, 0.5); thud(t, 0.45, 140); [67, 72, 76, 79].forEach((m, i) => bell(m + 5, t + 0.12 + i * 0.07, 0.13, 0.7)); },
  complete(t) { [[60, 0, 0.13], [64, 0.14, 0.13], [67, 0.28, 0.13], [72, 0.42, 0.75]].forEach(([m, d, l]) => { brass(m, t + d, l); brass(m - 12, t + d, l, 0.05); brass(m + 4, t + d, l, 0.04); }); for (let k = 0; k < 10; k++) bell(84 + [0, 4, 7, 12][k % 4], t + 0.5 + k * 0.08, 0.06, 0.6); applause(1.4, t + 0.5); },
  house(t) { for (const [d, r] of [[0, 1.5], [0.13, 1.65], [0.26, 1.8]]) { knock(t + d, 0.5, r); tone(1250 * r, t + d, 0.06, 0.05, 'square'); } bell(79, t + 0.42, 0.12, 0.5); },
  hotel(t) { FX.house(t); for (let k = 0; k < 4; k++) knock(t + 0.4 + k * 0.09, 0.4, 1 + k * 0.15); [67, 71, 74, 79].forEach((m, i) => { brass(m, t + 0.76 + i * 0.03, 0.5, 0.05); bell(m + 12, t + 0.8 + i * 0.06, 0.1, 0.8); }); },
  demolish(t) { hit(noise, t, 0.4, { dur: 0.55, attack: 0.03, filter: ['lowpass', 1400], to: 160 }); for (let k = 0; k < 7; k++) knock(t + rnd(0, 0.35), rnd(0.2, 0.5), rnd(0.4, 0.8), rnd(-0.6, 0.6)); },
  mortgage(t) { hit(noise, t, 0.14, { dur: 0.12, filter: ['bandpass', 2400, 1] }); knock(t + 0.16, 0.7, 0.42); thud(t + 0.16, 0.5, 110); pluck(57, t + 0.3, 0.1, 0.5); },
  unmortgage(t) { knock(t, 0.4, 0.8); [64, 69, 73, 76].forEach((m, i) => pluck(m, t + 0.08 + i * 0.07, 0.11)); },
  card(t) { swish(t, 0.34, 0.24); hit(noise, t + 0.42, 0.24, { dur: 0.04, filter: ['highpass', 3000] }); knock(t + 0.44, 0.24, 1.5); },
  good(t) { [72, 76, 79, 84, 88, 91].forEach((m, i) => bell(m, t + i * 0.06, 0.12, 0.9)); swish(t + 0.1, 0.6, 0.05, 4000, 9000); },
  bad(t) { [[58, 0, 0.26], [57, 0.28, 0.26], [56, 0.56, 0.26]].forEach(([m, d, l]) => brass(m, t + d, l, 0.085)); brass(55, t + 0.84, 0.85, 0.095, -2); },
  neutral(t) { [69, 74, 71].forEach((m, i) => bell(m, t + i * 0.13, 0.11, 0.8)); },
  jail(t) { for (let k = 0; k < 3; k++) { tone(620, t + k * 0.42, 0.22, 0.09, 'square', 880); tone(880, t + k * 0.42 + 0.21, 0.21, 0.09, 'square', 620); } const u = t + 1.4; for (let k = 0; k < 5; k++) hit(noise, u + k * 0.05, 0.12, { dur: 0.03, filter: ['bandpass', 3200, 6] }); thud(u + 0.34, 0.9, 95); for (const f of [310, 523, 811, 1240]) tone(f, u + 0.34, 0.9, 0.07); },
  free(t) { for (let k = 0; k < 5; k++) coin(t + k * 0.08, 0.07); hit(noise, t + 0.45, 0.2, { dur: 0.05, filter: ['bandpass', 2600, 4] }); [67, 72, 76, 79].forEach((m, i) => bell(m, t + 0.5 + i * 0.07, 0.12, 0.6)); },
  turn(t, figure) { (MOTIF[figure] ?? MOTIF.globo).forEach((m, i) => bell(m, t + i * 0.11, 0.13, 0.55)); },
  gavel(t) { knock(t, 0.9, 0.55); thud(t, 0.4, 210); knock(t + 0.24, 0.9, 0.55); thud(t + 0.24, 0.4, 210); },
  bid(t, n = 0) { const m = 72 + Math.min(14, n); bell(m, t, 0.15, 0.35); bell(m + 5, t + 0.07, 0.15, 0.4); },
  pass(t) { pluck(62, t, 0.1, 0.2); pluck(57, t + 0.1, 0.1, 0.3); },
  sold(t) { [0, 0.22, 0.44].forEach((d) => { knock(t + d, 0.95, 0.5); thud(t + d, 0.45, 200); }); [72, 76, 79].forEach((m) => bell(m, t + 0.62, 0.12, 1)); applause(0.9, t + 0.6); },
  unsold(t) { knock(t, 0.8, 0.5); pluck(55, t + 0.2, 0.12, 0.5); },
  tick(t, last) { knock(t, last ? 0.7 : 0.45, last ? 1.9 : 1.5); if (last) bell(84, t, 0.1, 0.25); },
  offer(t) { bell(76, t, 0.14, 0.4); bell(83, t + 0.12, 0.14, 0.5); },
  deal(t) { knock(t, 0.4, 0.7); knock(t + 0.13, 0.4, 0.75); [[60, 64, 67], [65, 69, 72], [67, 72, 76]].forEach((c, i) => c.forEach((m) => pluck(m, t + 0.25 + i * 0.17, 0.09, i === 2 ? 0.8 : 0.25))); },
  bankrupt(t) { hit(noise, t, 0.4, { dur: 0.35, filter: ['highpass', 2600] }); for (let k = 0; k < 12; k++) tone(rnd(2200, 5600), t + rnd(0, 0.35), 0.14, 0.05); [[57, 0.35], [53, 0.75], [50, 1.150]].forEach(([m, d]) => { brass(m, t + d, 0.42, 0.09, -1); brass(m - 12, t + d, 0.42, 0.07, -1); }); },
  start(t) { [[60, 0], [64, 0.12], [67, 0.24], [72, 0.36]].forEach(([m, d], i) => { brass(m, t + d, i === 3 ? 0.8 : 0.14); brass(m - 12, t + d, i === 3 ? 0.8 : 0.14, 0.05); }); },
  sit(t) { knock(t, 0.4, 0.8); bell(79, t + 0.05, 0.12, 0.5); bell(84, t + 0.13, 0.12, 0.6); },
  win(t) { for (const [m, d, l] of [[67, 0, 0.14], [67, 0.16, 0.14], [67, 0.32, 0.14], [72, 0.48, 0.42], [67, 0.94, 0.2], [72, 1.18, 0.2], [76, 1.42, 0.2], [79, 1.66, 1.4]]) { brass(m, t + d, l); brass(m - 5, t + d, l, 0.055); brass(m - 12, t + d, l, 0.065); } for (let k = 0; k < 16; k++) bell(84 + [0, 4, 7, 12][k % 4], t + 1.7 + k * 0.09, 0.07, 0.7); applause(6, t + 1.2); },
  tap(t) { knock(t, 0.22, 1.4); },
};
export const EFFECTS = Object.keys(FX);
// Un fallo de audio nunca debe parar la partida
export function play(name, ...args) {
  if (!ctx || !enabled || ctx.state !== 'running') return false;
  try { FX[name](ctx.currentTime + 0.01, ...args); return true; } catch (e) { console.error('Sonido', name, e); return false; }
}
