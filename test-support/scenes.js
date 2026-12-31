// Servidor con salas preparadas en estados difíciles, para revisar el diseño.
// node test-support/scenes.js [puerto=8091]  ·  /tv?sala=BUYS, SUBS, TRAT, CASA, ORDN, FINL, DEUD, CART
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { FIGURES, GROUP_CELLS } from '../src/engine/board.js';
import { apply, createGame } from '../src/engine/engine.js';
import { startServer } from '../src/server/index.js';
import { seeded } from './bot.js';

const names = ['Lola', 'Dani', 'Iker', 'Nuria', 'Telmo', 'Verónica', 'Maximiliano', 'Inés'];
const dice = (...f) => () => (f.shift() - 1) / 6 + 0.01;
const base = (n = 4) => {
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, secret: `secreto${i}`, name: names[i], figure: FIGURES[i].id }));
  const g = createGame({ players }, seeded(3));
  return { players, g };
};
const mid = (n = 4) => {
  const { players, g } = base(n);
  Object.assign(g, { order: null, phase: 'roll', turn: { p: 'p0', n: 20, doubles: 0, canRoll: true }, dice: [4, 3] });
  const give = (p, group, levels = []) => GROUP_CELLS[group].forEach((i, k) => { g.props[i].owner = p; g.props[i].level = levels[k] ?? 0; });
  give('p0', 'celeste', [5, 5, 4]); give('p1', 'naranja', [3, 3, 2]); give('p0', 'indigo', [2, 1]); give('p2', 'amarillo', [1, 1, 1]); give('p1', 'verde', [5, 5, 5]);
  for (const [i, p] of [[1, 'p2'], [11, 'p3'], [13, 'p3'], [5, 'p1'], [15, 'p1'], [35, 'p3'], [12, 'p2'], [21, 'p0']]) g.props[i].owner = p;
  g.props[1].mortgaged = g.props[5].mortgaged = true;
  for (const p of Object.values(g.props)) { if (p.level === 5) g.bank.hotels--; else g.bank.houses -= p.level; }
  g.players.forEach((p, k) => { p.pos = [20, 8, 10, 33, 3, 3, 24, 38][k]; p.cash = [642, 1385, 97, 510, 1200, 88, 2340, 415][k]; });
  g.players[2].inJail = true; g.players[0].cards = ['azar'];
  return { players, g };
};
const rooms = {
  BUYS() { const r = mid(); r.g = apply(r.g, 'p0', { type: 'roll' }, dice(1, 2)).state; return r; },
  SUBS() { const r = rooms.BUYS(); r.g = apply(r.g, 'p0', { type: 'decline' }).state; r.g = apply(r.g, 'p1', { type: 'bid', amount: 120 }).state; r.g = apply(r.g, 'p2', { type: 'pass' }).state; return r; },
  TRAT() { const r = mid(); r.g = apply(r.g, 'p3', { type: 'offer', to: 'p0', give: { props: [11, 13], cash: 150 }, get: { props: [21], cards: 1 } }).state; return r; },
  CASA: () => mid(8),
  ORDN() { const r = base(8); r.g = apply(r.g, 'p1', { type: 'roll' }, dice(5, 4)).state; r.g = apply(r.g, 'p4', { type: 'roll' }, dice(2, 1)).state; return r; },
  FINL() { const r = mid(); r.g = apply(r.g, 'p2', { type: 'resign' }).state; for (const t of ['p3', 'p1']) { while (r.g.phase === 'auction') r.g = apply(r.g, null, { type: 'timeout' }).state; r.g = apply(r.g, t, { type: 'resign' }).state; } return r; },
  DEUD() { const r = mid(); r.g.players[0].pos = 28; r.g = apply(r.g, 'p0', { type: 'roll' }, dice(1, 2)).state; return r; },
  CART() { const r = mid(); r.g.decks.azar.unshift('a5'); r.g.players[0].pos = 19; r.g = apply(r.g, 'p0', { type: 'roll' }, dice(1, 2)).state; return r; },
};
const dataDir = await mkdtemp(path.join(os.tmpdir(), 'magnate-escenas-'));
for (const [code, make] of Object.entries(rooms)) {
  const { players, g } = make();
  await writeFile(path.join(dataDir, `${code}.json`), JSON.stringify({ code, players, host: 'p0', limit: 0, game: g, endsAt: null, touched: Date.now() }));
}
const { port } = await startServer({ port: Number(process.argv[2] ?? 8091), dataDir, auctionMs: 3600e3, claimMs: 3600e3 });
console.log(`Escenas en http://localhost:${port}/tv?sala=${Object.keys(rooms).join('|')}`);
