// Sienta jugadores automáticos en una sala abierta, por red, como si fueran móviles.
// node test-support/players.js SALA [cuántos=3] [jugadas=0 sin límite] [prisa=1] [url]
import WebSocket from 'ws';
import { FIGURES } from '../src/engine/board.js';
import { waitingOn } from '../src/engine/rules.js';
import { totalMs } from '../src/engine/timing.js';
import { botMove } from './bot.js';

const [code, count = '3', moves = '0', speed = '1', url = 'ws://localhost:8080/ws'] = process.argv.slice(2);
const names = ['Lola', 'Dani', 'Iker', 'Nuria', 'Telmo', 'Vera', 'Omar', 'Inés'];
const seats = []; let game; let busyUntil = 0; let done = 0;
for (let k = 0; k < Number(count); k++) {
  const ws = new WebSocket(url); const s = { ws };
  await new Promise((ok) => ws.on('open', ok));
  const joined = new Promise((ok, ko) => ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (m.t === 'joined') { s.id = m.id; ok(); }
    if (m.t === 'error') { console.error(names[k], m.msg); ko(new Error(m.msg)); }
    if (m.t === 'room' && k === 0) { game = m.room.game; s.host = m.room.host; busyUntil = Math.max(busyUntil, Date.now()) + totalMs(m.events) / speed; }
  }));
  const used = new Set([...seats.map((x) => x.figure), ...(process.env.TAKEN ?? '').split(',')]); s.figure = FIGURES.filter((f) => !used.has(f.id))[0].id;
  ws.send(JSON.stringify({ t: 'join', code, name: names[k], figure: s.figure })); await joined; seats.push(s);
}
console.log('Sentados:', seats.length);
if (process.env.START) seats[0].ws.send(JSON.stringify({ t: 'lobby', a: { type: 'start' } }));
setInterval(() => {
  if (!game || Date.now() < busyUntil + 350 / speed) return;
  if (game.phase === 'over' || (Number(moves) && done >= Number(moves))) { if (!process.env.STAY) process.exit(0); return; }
  if (!waitingOn(game).some((id) => seats.some((s) => s.id === id))) return;
  for (let k = 0; k < 20; k++) {
    const [id, a] = botMove(game, Math.random); const s = seats.find((x) => x.id === id);
    if (!s) continue;
    s.ws.send(JSON.stringify({ t: 'act', a })); done++; busyUntil = Date.now() + 250 / speed; break;
  }
}, 30);
