// Motor de MAGNATE. Sin red, sin reloj y sin DOM: apply(estado, jugador, acción, azar).
// Lo que queda por resolver vive en `tasks` (una pila), así una carta puede encadenar
// movimiento, renta, deuda y quiebra sin casos especiales. Todo el estado es JSON.
import {
  BOARD, FIGURES, GROUPS, GROUP_CELLS, RULES, isOwnable, money, mortgageFee, mortgageValue, unmortgageCost,
} from './board.js';
import { DECKS, DECK_NAMES, findCard } from './cards.js';
import {
  active, buildingsOf, canRaise, canSpend, canTrade, checkBuild, checkMortgage, checkSell, checkTrade,
  checkUnmortgage, cleanTrade, liquid, minBidFor, ownedBy, placeable, player, rentFor, unitDemand, unitFloor, worth,
} from './rules.js';

export class GameError extends Error {}
const fail = (m) => { throw new GameError(m); };
const need = (cond, m) => cond || fail(m);

let events; // eventos de la acción en curso; apply() los reinicia y los devuelve
const emit = (s, type, data = {}, msg) => {
  const ev = { type, ...data };
  if (msg) { ev.msg = msg; s.log.push({ n: ++s.seq, msg }); if (s.log.length > 60) s.log.shift(); }
  events.push(ev);
};
const nameOf = (s, id) => (id ? player(s, id).name : 'la banca');
const die = (rng) => 1 + Math.floor(rng() * 6);
const shuffle = (list, rng) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

export function createGame({ players, timeLimit = 0 }, rng) {
  need(players.length >= RULES.minPlayers && players.length <= RULES.maxPlayers, 'Hacen falta entre 2 y 8 jugadores.');
  const props = {};
  BOARD.forEach((c, i) => { if (isOwnable(i)) props[i] = { owner: null, mortgaged: false, level: 0 }; });
  return {
    v: 1, seq: 0, timeLimit, timeUp: false,
    players: players.map((p) => ({
      id: p.id, name: p.name, figure: p.figure, color: FIGURES.find((f) => f.id === p.figure).color,
      cash: RULES.startCash, pos: 0, inJail: false, jailTurns: 0, cards: [], bankrupt: false, outAt: null,
    })),
    props,
    bank: { houses: RULES.houses, hotels: RULES.hotels },
    decks: { azar: shuffle(DECKS.azar.map((c) => c.id), rng), barrio: shuffle(DECKS.barrio.map((c) => c.id), rng) },
    order: { pending: players.map((p) => p.id), rolls: {} },
    turn: { p: players[0].id, n: 0, doubles: 0, canRoll: true },
    dice: null, tasks: [], trades: [], phase: 'order', log: [], result: null, stats: {},
  };
}

// ---------- dinero ----------
// Contadores para los premios del final
const stat = (s, id, key, n = 1) => { const mine = ((s.stats ??= {})[id] ??= {}); mine[key] = (mine[key] ?? 0) + n; };

// tag dice de qué va el dinero: la tele elige con él sonido, voz y efecto
function pay(s, from, to, amount, why, tag) {
  if (!amount) return;
  if (from) player(s, from).cash -= amount;
  if (to) player(s, to).cash += amount;
  const msg = from
    ? `${nameOf(s, from)} paga ${money(amount)} a ${nameOf(s, to)}${why ? `: ${why}` : ''}.`
    : `${nameOf(s, to)} cobra ${money(amount)}${why ? `: ${why}` : ''}.`;
  emit(s, 'money', { from, to, amount, tag }, msg);
  if (tag === 'rent') stat(s, to, 'rent', amount);
  if (tag === 'salary') stat(s, to, 'laps');
}
const debt = (p, to, amount, why, tag) => ({ t: 'debt', p, to, amount, why, tag });

// ---------- movimiento ----------
function goJail(s, p, why) {
  const from = p.pos;
  Object.assign(p, { pos: RULES.jailPos, inJail: true, jailTurns: 0 });
  if (s.turn.p === p.id) s.turn.canRoll = false;
  emit(s, 'move', { p: p.id, from, to: p.pos, mode: 'jail', why }, `${p.name} va a la cárcel.`);
  stat(s, p.id, 'jail');
}
function move(s, { p: id, steps }) {
  const p = player(s, id);
  const from = p.pos;
  p.pos = (from + steps + 40) % 40;
  emit(s, 'move', { p: id, from, to: p.pos, steps, mode: 'walk' }, `${p.name} llega a «${BOARD[p.pos].name}».`);
  if (steps > 0 && from + steps >= 40) pay(s, null, id, RULES.salary, 'pasa por la Salida', 'salary');
}
function land(s, { p: id, mult }, rng) {
  const p = player(s, id);
  const i = p.pos;
  const c = BOARD[i];
  if (isOwnable(i)) {
    const { owner, mortgaged } = s.props[i];
    if (!owner) return void s.tasks.unshift({ t: 'buy', p: id, prop: i });
    if (owner === id) return;
    if (mortgaged) return void emit(s, 'note', {}, `${c.name} está hipotecada: no cobra renta.`);
    let total = s.dice[0] + s.dice[1];
    if (mult === 'x10') {
      const d = [die(rng), die(rng)];
      total = d[0] + d[1];
      emit(s, 'dice', { p: id, dice: d }, `${p.name} tira de nuevo y saca ${total}.`);
    }
    s.tasks.unshift(debt(id, owner, rentFor(s, i, total, mult), `renta de ${c.name}`, 'rent'));
  } else if (c.type === 'tax') s.tasks.unshift(debt(id, null, c.amount, c.name, 'tax'));
  else if (c.type === 'gotojail') goJail(s, p, 'cell');
  else if (c.type === 'card') {
    const card = s.decks[c.deck].shift();
    s.tasks.unshift({ t: 'card', p: id, deck: c.deck, id: card });
    emit(s, 'card', { p: id, deck: c.deck, id: card }, `${p.name} roba una carta de ${DECK_NAMES[c.deck]}.`);
  }
}
function applyCard(s, t) {
  const p = player(s, t.p);
  const c = findCard(t.deck, t.id);
  if (c.keep) { p.cards.push(t.deck); return; } // sale del montón hasta que se use
  s.decks[t.deck].push(t.id);
  const others = active(s).filter((o) => o.id !== p.id);
  if (c.goto !== undefined || c.nearest) {
    let to = c.goto;
    if (c.nearest) for (to = (p.pos + 1) % 40; BOARD[to].type !== c.nearest;) to = (to + 1) % 40;
    s.tasks.unshift({ t: 'move', p: p.id, steps: (to - p.pos + 40) % 40 },
      { t: 'land', p: p.id, mult: c.nearest && (c.nearest === 'rail' ? 'double' : 'x10') });
  } else if (c.back) s.tasks.unshift({ t: 'move', p: p.id, steps: -c.back }, { t: 'land', p: p.id });
  else if (c.jail) goJail(s, p, 'card');
  else if (c.cash > 0) pay(s, null, p.id, c.cash, DECK_NAMES[t.deck], 'card');
  else if (c.cash < 0) s.tasks.unshift(debt(p.id, null, -c.cash, DECK_NAMES[t.deck], 'card'));
  else if (c.each > 0) s.tasks.unshift(...others.map((o) => debt(o.id, p.id, c.each, 'cumpleaños', 'card')));
  else if (c.each < 0) s.tasks.unshift(...others.map((o) => debt(p.id, o.id, -c.each, 'invita la casa', 'card')));
  else if (c.repairs) {
    const b = buildingsOf(s, p.id);
    const total = b.houses * c.repairs[0] + b.hotels * c.repairs[1];
    if (total) s.tasks.unshift(debt(p.id, null, total, 'obras', 'card'));
    else emit(s, 'note', {}, `${p.name} no tiene edificios: no paga obras.`);
  }
}
const returnJailCard = (s, deck) => s.decks[deck].push(DECKS[deck].find((c) => c.keep).id);

// ---------- subastas ----------
const auctionProp = (s, prop) => ({ t: 'auction', id: ++s.seq, prop, high: 0, bidder: null, active: active(s).map((p) => p.id) });
function closeAuction(s) {
  const t = s.tasks.shift();
  const what = t.unit ? `una ${t.unit === 'casa' ? 'casa' : 'plaza de hotel'}` : BOARD[t.prop]?.name;
  if (!t.bidder) return void emit(s, 'auction_end', { prop: t.prop, winner: null }, `Nadie puja por ${what}.`);
  pay(s, t.bidder, null, t.high, `subasta de ${what}`, 'buy');
  if (t.unit) s.tasks.unshift({ t: 'place', p: t.bidder, unit: t.unit, paid: t.high });
  else s.props[t.prop].owner = t.bidder;
  emit(s, 'auction_end', { prop: t.prop, winner: t.bidder, amount: t.high }, `${nameOf(s, t.bidder)} gana la subasta de ${what} por ${money(t.high)}.`);
}
function closeClaim(s) {
  const t = s.tasks.shift();
  if (!t.claimants.length) return doBuild(s, t.p, t.levels);
  const n = Math.min(t.units, t.unit === 'hotel' ? s.bank.hotels : s.bank.houses);
  for (let k = 0; k < n; k++) {
    s.tasks.unshift({ t: 'auction', id: ++s.seq, unit: t.unit, high: 0, bidder: null, active: [t.p, ...t.claimants] });
  }
  emit(s, 'note', {}, `Varios quieren edificar y no hay para todos: se subasta.`);
}

// ---------- edificar ----------
function setLevel(s, i, level) {
  const p = s.props[i];
  if (p.level === 5) s.bank.hotels++; else s.bank.houses += p.level;
  if (level === 5) s.bank.hotels--; else s.bank.houses -= level;
  p.level = level;
}
function doBuild(s, id, levels) {
  const r = checkBuild(s, id, levels);
  if (r.error) return void emit(s, 'note', {}, `${nameOf(s, id)} ya no puede edificar.`);
  pay(s, id, null, r.total, 'edificación', 'build');
  r.cells.forEach((i, k) => {
    if (r.target[k] === s.props[i].level) return;
    stat(s, id, 'built', r.target[k] - s.props[i].level);
    setLevel(s, i, r.target[k]);
    emit(s, 'build', { p: id, prop: i, level: r.target[k] },
      `${nameOf(s, id)} tiene ahora ${r.target[k] === 5 ? 'un hotel' : r.target[k] === 1 ? '1 casa' : `${r.target[k]} casas`} en ${BOARD[i].name}.`);
  });
}

// ---------- quiebra y final ----------
function bankrupt(s, id, creditor) {
  const p = player(s, id);
  const mine = ownedBy(s, id);
  for (const i of mine) {
    if (!s.props[i].level) continue;
    p.cash += (s.props[i].level * GROUPS[BOARD[i].group].house) / 2;
    setLevel(s, i, 0);
  }
  p.bankrupt = true;
  p.outAt = s.turn.n;
  s.tasks = s.tasks.filter((t) => t.p !== id && t.to !== id);
  s.trades = s.trades.filter((t) => t.from !== id && t.to !== id);
  if (s.order) { s.order.pending = s.order.pending.filter((x) => x !== id); delete s.order.rolls[id]; }
  const to = creditor && player(s, creditor);
  emit(s, 'bankrupt', { p: id, to: creditor ?? null }, `${p.name} se arruina${to ? ` y todo pasa a ${to.name}` : ''}.`);
  if (to) {
    to.cash += p.cash; to.cards.push(...p.cards);
    for (const i of mine) s.props[i].owner = to.id;
    s.tasks.unshift(...mine.filter((i) => s.props[i].mortgaged).map((i) => ({ t: 'transfer', p: to.id, prop: i })));
  } else {
    p.cards.forEach((d) => returnJailCard(s, d));
    for (const i of mine) Object.assign(s.props[i], { owner: null, mortgaged: false });
    s.tasks.unshift(...mine.map((i) => auctionProp(s, i)));
  }
  p.cash = 0; p.cards = [];
  if (active(s).length === 1) finish(s, 'last');
}
function finish(s, reason) {
  const ranking = s.players.map((p) => ({ id: p.id, worth: p.bankrupt ? 0 : worth(s, p.id), out: p.outAt }))
    .sort((a, b) => b.worth - a.worth || (b.out ?? Infinity) - (a.out ?? Infinity) || 0);
  s.tasks = []; s.trades = []; s.order = null; s.phase = 'over';
  s.result = { reason, winner: ranking[0].id, ranking };
  emit(s, 'over', { winner: ranking[0].id }, `${nameOf(s, ranking[0].id)} gana la partida.`);
}
function startTurn(s, id) {
  s.turn = { p: id, n: s.turn.n + 1, doubles: 0, canRoll: true };
  emit(s, 'turn', { p: id }, `Turno de ${nameOf(s, id)}.`);
}
function nextTurn(s) {
  if (s.timeUp) return finish(s, 'time');
  const n = s.players.length;
  let k = s.players.findIndex((p) => p.id === s.turn.p);
  do k = (k + 1) % n; while (s.players[k].bankrupt);
  startTurn(s, s.players[k].id);
}
function resolveOrder(s) {
  if (s.order.pending.length) return false;
  const rolls = Object.entries(s.order.rolls);
  const top = Math.max(...rolls.map(([, v]) => v));
  const best = rolls.filter(([, v]) => v === top).map(([id]) => id);
  if (best.length > 1) {
    s.order = { pending: best, rolls: {} };
    emit(s, 'note', {}, `Empate a ${top}: vuelven a tirar ${best.map((id) => nameOf(s, id)).join(' y ')}.`);
    return false;
  }
  s.order = null;
  startTurn(s, best[0]);
  return true;
}

// Avanza hasta que alguien tenga que decidir algo
function run(s, rng) {
  for (;;) {
    if (s.phase === 'over') return;
    if (s.order && !resolveOrder(s)) { s.phase = 'order'; return; }
    const t = s.tasks[0];
    if (!t) {
      if (player(s, s.turn.p).bankrupt) { nextTurn(s); continue; }
      s.phase = s.turn.canRoll ? 'roll' : 'manage';
      return;
    }
    if (t.t === 'move') { s.tasks.shift(); move(s, t); continue; }
    if (t.t === 'land') { s.tasks.shift(); land(s, t, rng); continue; }
    if (t.t === 'debt' && player(s, t.p).cash >= t.amount) {
      s.tasks.shift(); pay(s, t.p, t.to, t.amount, t.why, t.tag); continue;
    }
    if (t.t === 'auction') {
      t.active = t.active.filter((id) => !player(s, id).bankrupt && (!t.unit || unitFloor(s, id, t.unit)));
      if (!t.active.length || (t.active.length === 1 && t.active[0] === t.bidder)) { closeAuction(s); continue; }
      if (!t.open) {
        t.open = true;
        emit(s, 'auction', { prop: t.prop, unit: t.unit }, `Sale a subasta ${t.unit ? `1 ${t.unit}` : BOARD[t.prop].name}.`);
      }
    }
    if (t.t === 'claim' && !t.waiting.length) { closeClaim(s); continue; }
    s.phase = t.t;
    return;
  }
}

// ---------- acciones ----------
const myTask = (s, id, type) => {
  need(s.phase === type && s.tasks[0].p === id, 'Ahora no te toca hacer eso.');
  return s.tasks[0];
};
const myRoll = (s, id) => need(s.phase === 'roll' && s.turn.p === id, 'No es tu turno de tirar.');
const checked = (r) => { need(!r.error, r.error); return r; };

const ACTIONS = {
  roll(s, id, a, rng) {
    const p = player(s, id);
    const d = [die(rng), die(rng)];
    const total = d[0] + d[1];
    if (s.phase === 'order') {
      need(s.order.pending.includes(id), 'Ya has tirado.');
      s.order.pending = s.order.pending.filter((x) => x !== id);
      s.order.rolls[id] = total;
      return emit(s, 'dice', { p: id, dice: d }, `${p.name} saca ${total}.`);
    }
    myRoll(s, id);
    const dbl = d[0] === d[1];
    s.dice = d;
    s.turn.canRoll = false;
    if (dbl) stat(s, id, 'doubles');
    emit(s, 'dice', { p: id, dice: d, double: dbl }, `${p.name} saca ${total}${dbl ? ', dobles' : ''}.`);
    const go = [{ t: 'move', p: id, steps: total }, { t: 'land', p: id }];
    if (p.inJail) {
      if (dbl) {
        p.inJail = false; s.tasks.unshift(...go);
        return emit(s, 'free', { p: id, how: 'doubles' }, `${p.name} sale de la cárcel con dobles.`);
      }
      if (++p.jailTurns < 3) return emit(s, 'note', {}, `${p.name} sigue en la cárcel.`);
      p.inJail = false;
      emit(s, 'free', { p: id, how: 'third' }, `Tercer intento: ${p.name} paga y sale.`);
      return s.tasks.unshift(debt(id, null, RULES.jailFine, 'fianza', 'jail'), ...go);
    }
    if (dbl && ++s.turn.doubles === 3) {
      emit(s, 'note', {}, `Tercer doble seguido de ${p.name}.`);
      return goJail(s, p, 'doubles');
    }
    s.turn.canRoll = dbl;
    s.tasks.unshift(...go);
  },
  payJail(s, id) {
    myRoll(s, id);
    const p = player(s, id);
    need(p.inJail, 'No estás en la cárcel.');
    need(p.cash >= RULES.jailFine, 'No te llega para la fianza.');
    pay(s, id, null, RULES.jailFine, 'fianza', 'jail');
    p.inJail = false;
    emit(s, 'free', { p: id, how: 'fine' }, `${p.name} sale de la cárcel.`);
  },
  useCard(s, id) {
    myRoll(s, id);
    const p = player(s, id);
    need(p.inJail && p.cards.length, 'No puedes usar esa carta ahora.');
    returnJailCard(s, p.cards.shift());
    p.inJail = false;
    emit(s, 'free', { p: id, how: 'card' }, `${p.name} usa su carta y sale de la cárcel.`);
  },
  buy(s, id) {
    const t = myTask(s, id, 'buy');
    const { price, name } = BOARD[t.prop];
    need(player(s, id).cash >= price, 'No te llega el dinero.');
    s.tasks.shift();
    pay(s, id, null, price, `compra ${name}`, 'buy');
    s.props[t.prop].owner = id;
    emit(s, 'buy', { p: id, prop: t.prop }, `${name} es de ${nameOf(s, id)}.`);
  },
  decline(s, id) {
    const t = myTask(s, id, 'buy');
    s.tasks[0] = auctionProp(s, t.prop);
  },
  bid(s, id, { amount }) {
    need(s.phase === 'auction', 'No hay ninguna subasta.');
    const t = s.tasks[0];
    need(t.active.includes(id), 'Ya no estás en esta subasta.');
    need(t.bidder !== id, 'Tu puja ya es la más alta.');
    need(Number.isInteger(amount), 'Puja no válida.');
    const min = minBidFor(s, id, t);
    need(amount >= min, `La puja mínima es ${money(min)}.`);
    need(amount <= player(s, id).cash, 'No tienes tanto dinero.');
    t.high = amount; t.bidder = id;
    emit(s, 'bid', { p: id, amount }, `${nameOf(s, id)} puja ${money(amount)}.`);
  },
  pass(s, id) {
    need(s.phase === 'auction' && s.tasks[0].active.includes(id), 'No estás en ninguna subasta.');
    const t = s.tasks[0];
    need(t.bidder !== id, 'Tu puja es la más alta: no puedes retirarla.');
    t.active = t.active.filter((x) => x !== id);
    emit(s, 'pass', { p: id }, `${nameOf(s, id)} se retira de la subasta.`);
  },
  ack(s, id) {
    const t = myTask(s, id, 'card');
    s.tasks.shift();
    applyCard(s, t);
  },
  endTurn(s, id) {
    need(s.phase === 'manage' && s.turn.p === id, 'No puedes terminar el turno ahora.');
    nextTurn(s);
  },
  build(s, id, { levels }) {
    need(canSpend(s), 'Espera a que se resuelva la jugada.');
    const r = checked(checkBuild(s, id, levels ?? {}));
    // Escasez: si tras esta compra apenas queda nada y otra persona también querría, se le pregunta.
    for (const [unit, n, stock] of [['casa', r.newHouses, s.bank.houses], ['hotel', r.newHotels, s.bank.hotels]]) {
      const left = stock - n;
      if (!n || left >= 4) continue;
      const rivals = active(s).filter((o) => o.id !== id && unitDemand(s, o.id, unit) > 0);
      if (rivals.reduce((k, o) => k + unitDemand(s, o.id, unit), 0) <= left) continue;
      s.tasks.unshift({ t: 'claim', id: ++s.seq, p: id, levels, unit, units: n, waiting: rivals.map((o) => o.id), claimants: [] });
      return emit(s, 'note', {}, `${nameOf(s, id)} quiere edificar y la banca va justa. ¿Alguien más?`);
    }
    doBuild(s, id, levels);
  },
  claim(s, id, { want }) {
    need(s.phase === 'claim' && s.tasks[0].waiting.includes(id), 'No hay nada que reclamar.');
    const t = s.tasks[0];
    t.waiting = t.waiting.filter((x) => x !== id);
    if (want) t.claimants.push(id);
  },
  place(s, id, { prop }) {
    const t = myTask(s, id, 'place');
    need(placeable(s, id, t.unit, t.paid).includes(prop), 'Ahí no se puede edificar.');
    s.tasks.shift();
    setLevel(s, prop, s.props[prop].level + 1);
    emit(s, 'build', { p: id, prop, level: s.props[prop].level }, `${nameOf(s, id)} edifica en ${BOARD[prop].name}.`);
  },
  sell(s, id, { levels }) {
    need(canRaise(s), 'Espera a que se resuelva la jugada.');
    const r = checked(checkSell(s, id, levels ?? {}));
    r.cells.forEach((i, k) => {
      if (r.target[k] === s.props[i].level) return;
      setLevel(s, i, r.target[k]);
      emit(s, 'build', { p: id, prop: i, level: r.target[k], down: true });
    });
    pay(s, null, id, r.total, 'venta de edificios', 'sell');
  },
  mortgage(s, id, { prop }) {
    need(canRaise(s), 'Espera a que se resuelva la jugada.');
    const r = checked(checkMortgage(s, id, prop));
    s.props[prop].mortgaged = true;
    pay(s, null, id, r.total, `hipoteca ${BOARD[prop].name}`, 'mortgage');
  },
  unmortgage(s, id, { prop }) {
    need(canSpend(s), 'Espera a que se resuelva la jugada.');
    const r = checked(checkUnmortgage(s, id, prop));
    s.props[prop].mortgaged = false;
    pay(s, id, null, r.total, `levanta la hipoteca de ${BOARD[prop].name}`, 'unmortgage');
  },
  transfer(s, id, { lift }) {
    const t = myTask(s, id, 'transfer');
    const name = BOARD[t.prop].name;
    if (lift) {
      need(player(s, id).cash >= unmortgageCost(t.prop), 'No te llega el dinero.');
      s.tasks.shift();
      s.props[t.prop].mortgaged = false;
      pay(s, id, null, unmortgageCost(t.prop), `levanta la hipoteca de ${name}`, 'unmortgage');
    } else s.tasks[0] = debt(id, null, mortgageFee(t.prop), `10 % de la hipoteca de ${name}`, 'fee');
  },
  offer(s, id, a) {
    need(canTrade(s), 'Espera a que se resuelva la jugada.');
    const t = cleanTrade({ ...a, from: id });
    checked(checkTrade(s, t));
    s.trades = s.trades.filter((x) => !(x.from === id && x.to === t.to));
    s.trades.push({ id: ++s.seq, ...t });
    emit(s, 'offer', { p: id, to: t.to }, `${nameOf(s, id)} propone un trato a ${nameOf(s, t.to)}.`);
  },
  accept(s, id, { trade }) {
    need(canTrade(s), 'Espera a que se resuelva la jugada.');
    const t = s.trades.find((x) => x.id === trade && x.to === id) ?? fail('Ese trato ya no existe.');
    checked(checkTrade(s, t));
    const pending = [];
    for (const [a, b, side] of [[t.from, t.to, t.give], [t.to, t.from, t.get]]) {
      player(s, a).cash -= side.cash; player(s, b).cash += side.cash;
      for (const i of side.props) {
        s.props[i].owner = b;
        if (s.props[i].mortgaged) pending.push({ t: 'transfer', p: b, prop: i });
      }
    }
    const [A, B] = [player(s, t.from), player(s, t.to)];
    const aOut = A.cards.splice(0, t.give.cards); const bOut = B.cards.splice(0, t.get.cards);
    A.cards.push(...bOut); B.cards.push(...aOut);
    s.trades = s.trades.filter((x) => x !== t);
    emit(s, 'trade', { from: t.from, to: t.to, give: t.give, get: t.get }, `${A.name} y ${B.name} cierran un trato.`);
    stat(s, A.id, 'deals'); stat(s, B.id, 'deals');
    s.tasks.unshift(...pending);
  },
  reject(s, id, { trade }) {
    const t = s.trades.find((x) => x.id === trade && (x.to === id || x.from === id)) ?? fail('Ese trato ya no existe.');
    s.trades = s.trades.filter((x) => x !== t);
    emit(s, 'note', {}, t.to === id ? `${nameOf(s, id)} rechaza el trato de ${nameOf(s, t.from)}.` : `${nameOf(s, id)} retira su oferta.`);
  },
  bankrupt(s, id) {
    const t = myTask(s, id, 'debt');
    need(liquid(s, id) < t.amount, 'Aún puedes pagar: vende edificios o hipoteca.');
    bankrupt(s, id, t.to);
  },
  resign(s, id) {
    need(!['auction', 'claim'].includes(s.phase), 'Espera a que acabe la subasta.');
    bankrupt(s, id, s.phase === 'debt' && s.tasks[0].p === id ? s.tasks[0].to : null);
  },
};

// Acciones del reloj del servidor, nunca de un jugador
const SYSTEM = {
  timeout(s) {
    need(['auction', 'claim', 'manage'].includes(s.phase), 'No hay nada que cerrar.');
    if (s.phase === 'auction') closeAuction(s); else if (s.phase === 'claim') closeClaim(s); else nextTurn(s);
  },
  // Resuelve lo que espera a una persona ausente con lo que menos la compromete: no compra, no vende y no tira
  skip(s, _, { p }, rng) {
    if (s.phase === 'order') return ACTIONS.roll(s, p, {}, rng);
    need((s.tasks[0]?.p ?? s.turn.p) === p, 'No le toca.');
    if (s.phase === 'roll') { emit(s, 'note', {}, `${nameOf(s, p)} no está: se salta su turno.`); return nextTurn(s); }
    if (s.phase === 'manage') return nextTurn(s);
    if (s.phase === 'buy') return ACTIONS.decline(s, p);
    if (s.phase === 'card') return ACTIONS.ack(s, p);
    if (s.phase === 'transfer') return ACTIONS.transfer(s, p, { lift: false });
    if (s.phase === 'place') return ACTIONS.place(s, p, { prop: placeable(s, p, s.tasks[0].unit, s.tasks[0].paid)[0] });
    return fail('Tiene una deuda pendiente: hay que esperar a que vuelva.');
  },
  timeUp(s) { s.timeUp = true; emit(s, 'note', {}, 'Se acabó el tiempo: este es el último turno.'); },
};

const WHOLE = { estacion: 'las cuatro estaciones', servicio: 'los dos servicios' };
// Color, estaciones o servicios que ya tienen un único dueño
const fullGroups = (s) => Object.fromEntries(Object.entries(GROUP_CELLS)
  .map(([g, cells]) => [g, s.props[cells[0]].owner && cells.every((i) => s.props[i].owner === s.props[cells[0]].owner) ? s.props[cells[0]].owner : null]).filter(([, o]) => o));

export function apply(state, id, action, rng) {
  need(state.phase !== 'over', 'La partida ha terminado.');
  const table = id === null ? SYSTEM : ACTIONS;
  need(typeof action?.type === 'string' && Object.hasOwn(table, action.type), 'Acción desconocida.');
  if (id !== null) need(player(state, id) && !player(state, id).bankrupt, 'Ya no juegas esta partida.');
  const s = structuredClone(state);
  events = [];
  const before = fullGroups(s);
  table[action.type](s, id, action, rng);
  run(s, rng);
  if (s.phase !== 'over') {
    for (const [group, owner] of Object.entries(fullGroups(s))) {
      if (before[group] !== owner) emit(s, 'complete', { p: owner, group }, `${nameOf(s, owner)} completa ${WHOLE[group] ?? `el color ${GROUPS[group].name.toLowerCase()}`}.`);
    }
  }
  s.trades = s.trades.filter((t) => !checkTrade(s, t).error);
  return { state: s, events };
}

// Cambia cuando hay que reiniciar la cuenta atrás
export function timerKey(s) {
  const t = s.tasks[0];
  if (s.phase === 'auction') return `a${t.id}:${t.high}`;
  if (s.phase === 'claim') return `c${t.id}`;
  return null;
}

// Lo que pueden ver las pantallas: el orden de los montones es secreto
export function publicView(s) {
  const { decks, ...rest } = s;
  return { ...rest, decks: { azar: decks.azar.length, barrio: decks.barrio.length } };
}
