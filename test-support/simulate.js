import assert from 'node:assert/strict';
import { GROUP_CELLS, RULES, FIGURES } from '../src/engine/board.js';
import { apply, createGame } from '../src/engine/engine.js';
import { botMove, seeded } from './bot.js';

const FIG = FIGURES.map((f) => f.id);

// Juega las partidas [from, to) y comprueba los invariantes tras cada acción
export function simulate(from, to) {
  const seen = {}; let over = 0; let steps = 0;
  for (let g = from; g < to; g++) {
    const rng = seeded(g + 1);
    const n = 2 + (g % 7);
    let s = createGame({ players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, figure: FIG[i] })) }, rng);
    let cash = n * RULES.startCash;
    for (let k = 0; k < 6000 && s.phase !== 'over'; k++) {
      if (k === 5000) s = apply(s, null, { type: 'timeUp' }, rng).state;
      const [id, a] = botMove(s, rng);
      const r = apply(s, id, a, rng);
      steps++;
      seen[a.type] = (seen[a.type] ?? 0) + 1;
      for (const e of r.events) if (e.type === 'money') cash += (e.to ? e.amount : 0) - (e.from ? e.amount : 0);
      s = r.state;
      let houses = 0; let hotels = 0;
      for (const [grp, cells] of Object.entries(GROUP_CELLS)) {
        const ls = cells.map((i) => s.props[i].level);
        assert.ok(Math.max(...ls) - Math.min(...ls) <= 1);
        if (ls.some((l) => l)) assert.ok(cells.every((i) => s.props[i].owner && s.props[i].owner === s.props[cells[0]].owner && !s.props[i].mortgaged), grp);
        ls.forEach((l) => { if (l === 5) hotels++; else houses += l; });
      }
      assert.equal(houses + s.bank.houses, 32); assert.equal(hotels + s.bank.hotels, 12);
      assert.ok(s.bank.houses >= 0 && s.bank.hotels >= 0);
      for (const p of s.players) assert.ok(p.cash >= 0 && Number.isInteger(p.cash));
      const held = s.players.flatMap((p) => p.cards).length + (s.phase === 'card' ? 1 : 0);
      if (s.phase !== 'over') assert.equal(s.decks.azar.length + s.decks.barrio.length + held, 32);
      if (!r.events.some((e) => e.type === 'bankrupt') ) assert.equal(s.players.reduce((t, p) => t + p.cash, 0), cash);
      else cash = s.players.reduce((t, p) => t + p.cash, 0);
    }
    assert.equal(s.phase, 'over'); if (s.result.reason === 'last') over++;
  }
  // La escasez de edificios (claim, place) es demasiado rara para el azar: la cubre siempre full-game.js
  for (const a of ['transfer', 'bankrupt', 'sell', 'useCard', 'accept', 'unmortgage']) assert.ok(seen[a], `sin probar: ${a}`);
  return { over, steps };
}
