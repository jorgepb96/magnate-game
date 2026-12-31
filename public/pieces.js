// Piezas HTML comunes a la tele y al móvil
import { BOARD, GROUPS, RAIL_RENT, money, mortgageValue } from '/engine/board.js';
import { DECK_NAMES, cardMood, findCard } from '/engine/cards.js';
import { ownsGroup } from '/engine/rules.js';
import { icon } from './icons.js';

export const houses = (n) => (n === 5 ? 'Hotel' : n === 1 ? '1 casa' : `${n} casas`);
export function deed(i, game) {
  const c = BOARD[i]; const g = GROUPS[c.group]; const s = game?.props[i];
  let rows; let sub; let foot = `Hipoteca: ${money(mortgageValue(i))}`;
  if (c.type === 'street') {
    const full = s?.owner && ownsGroup(game, s.owner, c.group);
    const cur = !s?.owner || s.mortgaged ? -1 : s.level ? s.level + 1 : full ? 1 : 0;
    rows = [['Solar', c.rents[0]], ['Con todo el color', c.rents[0] * 2], ...c.rents.slice(1).map((r, k) => [houses(k + 1), r])].map((r, k) => [...r, k === cur]);
    sub = `${g.name} · ${money(c.price)}`; foot += ` · Cada edificio: ${money(g.house)}`;
  } else if (c.type === 'rail') {
    rows = RAIL_RENT.slice(1).map((r, k) => [k ? `${k + 1} estaciones` : '1 estación', r]); sub = `Estación · ${money(c.price)}`;
  } else { rows = [['Con un servicio', '4 × dados'], ['Con los dos', '10 × dados']]; sub = `Servicio · ${money(c.price)}`; }
  return `<div class="deed" style="--g:${g.color};--gi:${g.ink}"><header><b>${c.name}</b><span>${sub}</span></header>
    <table>${rows.map(([a, b, on]) => `<tr class="${on ? 'on' : ''}"><td>${a}</td><td>${typeof b === 'number' ? money(b) : b}</td></tr>`).join('')}</table><footer>${foot}</footer></div>`;
}
// Compara una puja con lo que cuesta la propiedad en la banca
export const versus = (amount, price) => {
  const d = amount - price;
  return d < 0 ? { cls: 'under', long: `${money(-d)} por debajo de su precio`, short: `${money(-d)} menos` }
    : d > 0 ? { cls: 'over', long: `${money(d)} por encima de su precio`, short: `${money(d)} más` } : { cls: 'even', long: 'Justo su precio', short: 'Su precio' };
};
export const MOODS = { good: 'Buena suerte', bad: 'Mala suerte', neutral: 'En movimiento' };
export const gcard = (deck, id) => `<div class="gcard ${cardMood(findCard(deck, id))}" style="--g:${deck === 'azar' ? '#E4572E' : '#17805A'}"><header>${icon(deck)}<b>${DECK_NAMES[deck]}</b></header><p>${findCard(deck, id).text}</p><footer>${MOODS[cardMood(findCard(deck, id))]}</footer></div>`;

export function socket({ onOpen, onMessage, onStatus }) {
  let ws; let delay = 500; let retry; let probe; let version;
  const api = { send: (o) => (ws?.readyState === 1 ? (ws.send(JSON.stringify(o)), true) : false) };
  const open = () => {
    clearTimeout(retry); clearTimeout(probe);
    if (ws) { ws.onopen = ws.onmessage = ws.onclose = null; ws.close(); }
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => { delay = 500; onStatus(true); onOpen(); };
    ws.onmessage = (e) => {
      clearTimeout(probe); const m = JSON.parse(e.data);
      if (m.t === 'pong') return undefined;
      if (m.t === 'hello') { if (version && version !== m.v) location.reload(); version = m.v; return undefined; }
      return onMessage(m);
    };
    ws.onclose = () => { onStatus(false); retry = setTimeout(open, delay); delay = Math.min(delay * 1.6, 5000); };
  };
  // Al desbloquear el móvil la conexión puede parecer viva y no estarlo: se comprueba y, si no responde, se rehace
  const wake = () => {
    if (document.hidden) return;
    if (ws.readyState > 1) { open(); return; }
    clearTimeout(probe); api.send({ t: 'ping' }); probe = setTimeout(() => { onStatus(false); open(); }, 2500);
  };
  document.addEventListener('visibilitychange', wake); addEventListener('online', wake); addEventListener('pageshow', (e) => { if (e.persisted) wake(); });
  open();
  return api;
}
export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
};

// Premios del final: solo se entrega el que alguien se ha ganado
const PRIZES = [
  ['rent', 'Casero del año', (n) => `${money(n)} en rentas`], ['built', 'Gran constructor', (n) => `${n} edificios`], ['laps', 'Trotamundos', (n) => `${n} vueltas completas`],
  ['jail', 'Cliente habitual', (n) => `${n} visitas a la cárcel`], ['doubles', 'Mano caliente', (n) => `${n} tiradas dobles`], ['deals', 'Pico de oro', (n) => `${n} tratos cerrados`],
];
export const prizes = (game) => PRIZES.map(([key, title, text]) => {
  const [id, st] = Object.entries(game.stats ?? {}).sort((a, b) => (b[1][key] ?? 0) - (a[1][key] ?? 0))[0] ?? [];
  const n = st?.[key] ?? 0; return n > 1 ? { player: game.players.find((p) => p.id === id), title, text: text(n) } : null;
}).filter(Boolean);
