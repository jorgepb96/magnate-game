// Narrador. Usa la mejor voz española del dispositivo (en la app de la tele, la de Android); si no hay, la del servidor (como en Bingo en directo).
import { context, duck } from './sound.js';

const synth = window.speechSynthesis;
const app = window.MagnateVoz; // puente de la app de Android TV
let ended = null; window.magnateVozFin = (id) => { if (ended?.id === id) ended.done(); };
export const opts = { on: true, volume: 1, voice: '' };
let list = []; let queue = []; let now = null; let keep = null; let source = null; let turn = 0; let guard;

function load() {
  if (app) { try { list = JSON.parse(app.voices()); } catch { list = []; } return; }
  const good = /natural|neural|premium|enhanced|mejorada|google|siri|m[oó]nica|marisol|jorge|elvira|[aá]lvaro/i;
  const score = (v) => (/^es[-_]ES/i.test(v.lang) ? 4 : 0) + (good.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0);
  list = (synth?.getVoices() ?? []).filter((v) => /^es([-_]|$)/i.test(v.lang)).sort((a, b) => score(b) - score(a));
}
export function init() { load(); synth?.addEventListener?.('voiceschanged', load); }
window.magnateVozLista = load;
export const voices = () => list;
export const current = () => list.find((v) => v.voiceURI === opts.voice) ?? list[0] ?? null;

// Para que el texto suene natural: «1.385 €» se lee «1385 euros»
export const spoken = (t) => t.replace(/(\d)\.(\d{3})/g, '$1$2').replace(/\b1 €/g, '1 euro').replace(/ ?€/g, ' euros').replace(/ ?%/g, ' por ciento').replace(/[«»]/g, '');

export function stop() {
  turn++; queue = []; now = null; keep = null; clearTimeout(guard); ended = null; synth?.cancel(); app?.stop();
  try { source?.stop(); } catch { /* ya parada */ } source = null; duck(false);
}
// p: 0 comentario, 1 jugada, 2 carta o momento clave. Lo importante corta lo anterior; lo viejo se descarta.
export function say(text, p = 1) {
  if (!opts.on || !text) return;
  if (now && p > now.p) stop();
  if (p === 0 && (now || queue.length)) return;
  queue.push({ text: spoken(text), p, at: performance.now() });
  while (queue.length > 2) queue.splice(queue.findIndex((q) => q.p === Math.min(...queue.map((x) => x.p))), 1);
  if (!now) next();
}
function next() {
  queue = queue.filter((q) => q.p === 2 || performance.now() - q.at < 4500);
  now = queue.shift() ?? null;
  if (!now) return duck(false);
  duck(true);
  const mine = ++turn; const done = () => { if (mine !== turn) return; clearTimeout(guard); keep = null; next(); };
  guard = setTimeout(done, 2500 + now.text.length * 130); // hay navegadores que no avisan al terminar
  const rate = now.p === 2 ? 0.98 : queue.length ? 1.18 : 1.06;
  if (app && list.length) { ended = { id: String(mine), done }; return app.speak(now.text, String(mine), current().voiceURI, rate, opts.volume); }
  if (!synth || !list.length) return fromServer(now.text, mine, done);
  const u = new SpeechSynthesisUtterance(now.text);
  u.voice = current(); u.lang = u.voice.lang; u.volume = opts.volume; u.pitch = 1.04; u.rate = rate;
  u.onend = u.onerror = done; keep = u; // Chrome corta la frase si nadie guarda la referencia
  synth.speak(u);
}
async function fromServer(text, mine, done) {
  const ctx = context(); if (!ctx) return done();
  try {
    const res = await fetch(`/voz.wav?t=${encodeURIComponent(text)}`);
    if (!res.ok) return done();
    const buf = await ctx.decodeAudioData(await res.arrayBuffer());
    if (mine !== turn) return;
    const g = ctx.createGain(); g.gain.value = opts.volume * 1.4;
    source = ctx.createBufferSource(); source.buffer = buf; source.onended = done; source.connect(g).connect(ctx.destination); source.start();
  } catch { done(); }
}
