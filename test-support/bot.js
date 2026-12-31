// Jugador automático para tests: elige acciones legales con algo de criterio.
import { BOARD, GROUP_CELLS, GROUPS, mortgageFee } from '../src/engine/board.js';
import * as R from '../src/engine/rules.js';

export const seeded = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list, rng) => list[Math.floor(rng() * list.length)];

function raise(s, id) {
  for (const [g, cells] of Object.entries(GROUP_CELLS)) {
    if (!GROUPS[g].house || !R.ownsGroup(s, id, g) || !R.groupHasBuildings(s, g)) continue;
    const top = Math.max(...R.groupLevels(s, g));
    const i = cells.find((c) => s.props[c].level === top);
    for (const levels of [{ [i]: top - 1 }, Object.fromEntries(cells.map((c) => [c, 0]))]) {
      if (!R.checkSell(s, id, levels).error) return { type: 'sell', levels };
    }
  }
  const i = R.ownedBy(s, id).find((c) => !R.checkMortgage(s, id, c).error);
  return i === undefined ? null : { type: 'mortgage', prop: i };
}

export function botMove(s, rng) {
  const id = pick(R.waitingOn(s), rng);
  const me = R.player(s, id);
  const t = s.tasks[0];
  const act = (a) => [id, a];
  switch (s.phase) {
    case 'order': return act({ type: 'roll' });
    case 'buy': return act(me.cash >= BOARD[t.prop].price + 50 ? { type: 'buy' } : { type: 'decline' });
    case 'card': return act({ type: 'ack' });
    case 'claim': return act({ type: 'claim', want: rng() < 0.7 });
    case 'place': return act({ type: 'place', prop: pick(R.placeable(s, id, t.unit, t.paid), rng) });
    case 'transfer': return act({ type: 'transfer', lift: me.cash > 600 });
    case 'debt': return act(R.liquid(s, id) < t.amount ? { type: 'bankrupt' } : raise(s, id));
    case 'auction': {
      const min = R.minBidFor(s, id, t);
      const cap = t.unit ? 260 : BOARD[t.prop].price * 1.1;
      return act(min <= Math.min(cap, me.cash) && rng() < 0.8 ? { type: 'bid', amount: Math.min(me.cash, min + Math.floor(rng() * 15)) } : { type: 'pass' });
    }
    default:
  }
  // Fase libre: tratos, edificación e hipotecas de cualquiera
  const offer = s.trades[0];
  if (offer && rng() < 0.15) return [offer.from, { type: 'reject', trade: offer.id }];
  if (offer) return [offer.to, { type: rng() < 0.6 ? 'accept' : 'reject', trade: offer.id }];
  const who = pick(R.active(s), rng);
  if (rng() < 0.12) {
    const o = pick(R.active(s).filter((x) => x !== who), rng);
    const free = (x) => R.ownedBy(s, x.id).filter((i) => !R.groupHasBuildings(s, BOARD[i].group));
    const [a, b] = [free(who), free(o)];
    if (a.length && b.length) {
      const deal = { to: o.id, give: { props: [pick(a, rng)], cash: Math.min(who.cash, 50), cards: who.cards.length }, get: { props: [pick(b, rng)] } };
      if (!R.checkTrade(s, R.cleanTrade({ ...deal, from: who.id })).error) return [who.id, { type: 'offer', ...deal }];
    }
  }
  for (const [g, cells] of Object.entries(GROUP_CELLS)) {
    if (!GROUPS[g].house || !R.ownsGroup(s, who.id, g)) continue;
    const low = Math.min(...R.groupLevels(s, g));
    const levels = Object.fromEntries(cells.map((c) => [c, Math.max(s.props[c].level, Math.min(5, low + 1))]));
    const r = R.checkBuild(s, who.id, levels);
    if (!r.error && who.cash - r.total > 100) return [who.id, { type: 'build', levels }];
  }
  const m = R.ownedBy(s, who.id).find((i) => s.props[i].mortgaged);
  if (m !== undefined && who.cash > 500 + mortgageFee(m)) return [who.id, { type: 'unmortgage', prop: m }];
  if (s.phase === 'manage') return act({ type: 'endTurn' });
  if (me.inJail && me.cards.length) return act({ type: 'useCard' });
  if (me.inJail && me.cash > 500) return act({ type: 'payJail' });
  return act({ type: 'roll' });
}
