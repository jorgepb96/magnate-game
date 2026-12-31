import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD, GROUP_CELLS, NOTES, START_NOTES, RULES, unmortgageCost } from '../src/engine/board.js';
import { DECKS } from '../src/engine/cards.js';
import * as R from '../src/engine/rules.js';
import { apply, createGame, publicView, timerKey } from '../src/engine/engine.js';
import { seeded } from '../test-support/bot.js';

// Azar guionizado: cada número es la cara de un dado
const dice = (...faces) => () => { assert.ok(faces.length, 'tirada no prevista'); return (faces.shift() - 1) / 6 + 0.01; };
const none = dice();
const FIG = ['globo', 'faro', 'molino', 'tranvia', 'cohete', 'abanico', 'guitarra', 'diamante'];
function game(n = 3) {
  const s = createGame({ players: Array.from({ length: n }, (_, i) => ({ id: 'abcdefgh'[i], name: 'ABCDEFGH'[i], figure: FIG[i] })) }, seeded(1));
  Object.assign(s, { order: null, phase: 'roll' });
  s.turn = { p: 'a', n: 1, doubles: 0, canRoll: true };
  return s;
}
const own = (s, id, ...cells) => cells.forEach((i) => { s.props[i].owner = id; });
const build = (s, i, level) => { s.props[i].level = level; if (level === 5) s.bank.hotels--; else s.bank.houses -= level; };
const P = R.player;
const go = (s, id, type, extra = {}, rng = none) => apply(s, id, { type, ...extra }, rng).state;
const roll = (s, id, ...f) => go(s, id, 'roll', {}, dice(...f));

test('composición del juego', () => {
  const n = (t) => BOARD.filter((c) => c.type === t).length;
  assert.equal(BOARD.length, 40);
  assert.deepEqual([n('street'), n('rail'), n('util'), n('card'), n('tax')], [22, 4, 2, 6, 2]);
  assert.equal(GROUP_CELLS.estacion.length, 4);
  for (const d of Object.values(DECKS)) { assert.equal(d.length, 16); assert.equal(d.filter((c) => c.keep).length, 1); }
  assert.equal(NOTES.reduce((t, v) => t + v * START_NOTES[v], 0), RULES.startCash);
  assert.equal(BOARD.reduce((t, c) => t + (c.price ?? 0), 0), 5690);
});

test('orden inicial con empate', () => {
  let s = createGame({ players: ['a', 'b', 'c'].map((id, i) => ({ id, name: id, figure: FIG[i] })) }, seeded(1));
  assert.throws(() => go(s, 'a', 'endTurn'));
  s = roll(s, 'a', 6, 5); s = roll(s, 'b', 5, 6); s = roll(s, 'c', 1, 1);
  assert.deepEqual(s.order.pending.sort(), ['a', 'b']);
  s = roll(s, 'a', 1, 2); s = roll(s, 'b', 3, 4);
  assert.equal(s.turn.p, 'b'); assert.equal(s.phase, 'roll');
});

test('comprar, cobrar renta y duplicarla con el color completo', () => {
  let s = game();
  s = roll(s, 'a', 1, 2); assert.equal(s.phase, 'buy');
  s = go(s, 'a', 'buy'); assert.equal(P(s, 'a').cash, 1440); assert.equal(s.phase, 'manage');
  s = go(s, 'a', 'endTurn'); s = roll(s, 'b', 1, 2);
  assert.equal(P(s, 'b').cash, 1496); assert.equal(P(s, 'a').cash, 1444);
  own(s, 'a', 1); assert.equal(R.rentFor(s, 3, 7), 8);
  s.props[1].mortgaged = true; assert.equal(R.rentFor(s, 3, 7), 8); assert.equal(R.rentFor(s, 1, 7), 0);
});

test('estaciones y servicios', () => {
  const s = game();
  own(s, 'a', 5); assert.equal(R.rentFor(s, 5, 7), 25);
  own(s, 'a', 15, 25, 35); assert.equal(R.rentFor(s, 5, 7), 200); assert.equal(R.rentFor(s, 5, 7, 'double'), 400);
  own(s, 'a', 12); assert.equal(R.rentFor(s, 12, 7), 28); assert.equal(R.rentFor(s, 12, 7, 'x10'), 70);
  own(s, 'a', 28); assert.equal(R.rentFor(s, 12, 7), 70);
});

test('dobles: repite tirada, y al tercero va a la cárcel', () => {
  let s = game(); own(s, 'a', 6, 11, 12, 18);
  P(s, 'a').pos = 2;
  s = roll(s, 'a', 2, 2); assert.equal(s.phase, 'roll'); // 6
  s = roll(s, 'a', 3, 3); assert.equal(P(s, 'a').pos, 12);
  s = roll(s, 'a', 3, 3);
  assert.ok(P(s, 'a').inJail); assert.equal(P(s, 'a').pos, 10); assert.equal(s.phase, 'manage');
});

test('cárcel: dobles, fianza, carta y tercer intento', () => {
  const jail = () => { const s = game(); Object.assign(P(s, 'a'), { pos: 10, inJail: true }); own(s, 'a', 12, 14, 16, 11, 13); return s; };
  let s = roll(jail(), 'a', 1, 1);
  assert.equal(P(s, 'a').pos, 12); assert.equal(s.phase, 'manage', 'salir con dobles no da otra tirada');
  s = go(jail(), 'a', 'payJail'); assert.equal(P(s, 'a').cash, 1450);
  s = roll(s, 'a', 1, 1); assert.equal(s.phase, 'roll', 'tras pagar, los dobles sí repiten');
  s = jail(); P(s, 'a').cards = ['azar']; s.decks.azar = s.decks.azar.filter((c) => c !== 'a9');
  s = go(s, 'a', 'useCard'); assert.equal(s.decks.azar.at(-1), 'a9'); assert.ok(!P(s, 'a').inJail);
  s = jail(); P(s, 'a').jailTurns = 2;
  s = roll(s, 'a', 1, 2); assert.equal(P(s, 'a').cash, 1450); assert.equal(P(s, 'a').pos, 13);
  s = jail(); s = roll(s, 'a', 1, 2); assert.ok(P(s, 'a').inJail); assert.equal(s.phase, 'manage');
});

test('salida, impuestos, descanso y casilla de ir a la cárcel', () => {
  let s = game(); P(s, 'a').pos = 39; own(s, 'a', 3);
  s = roll(s, 'a', 1, 3); assert.equal(P(s, 'a').cash, 1700);
  s = game(); s = roll(s, 'a', 1, 3); assert.equal(P(s, 'a').cash, 1300);
  s = game(); P(s, 'a').pos = 17; s = roll(s, 'a', 1, 2); assert.equal(P(s, 'a').cash, 1500);
  s = game(); P(s, 'a').pos = 27; s = roll(s, 'a', 1, 2); assert.ok(P(s, 'a').inJail); assert.equal(P(s, 'a').cash, 1500);
});

const draw = (id, deck, from, prep = () => {}, ...faces) => {
  let s = game(); s.decks[deck] = [id, ...s.decks[deck].filter((c) => c !== id)];
  P(s, 'a').pos = from - 3; prep(s);
  s = roll(s, 'a', 1, 2); assert.equal(s.phase, 'card');
  return go(s, 'a', 'ack', {}, dice(...faces));
};
test('cartas', () => {
  let s = draw('a10', 'azar', 36); assert.equal(P(s, 'a').pos, 33); assert.equal(s.phase, 'card', 'retroceder encadena la carta de Barrio');
  s = draw('a5', 'azar', 22, (x) => own(x, 'b', 25)); assert.equal(P(s, 'b').cash, 1550);
  s = draw('a7', 'azar', 22, (x) => own(x, 'b', 28), 4, 5); assert.equal(P(s, 'b').cash, 1590);
  s = draw('a7', 'azar', 36); assert.equal(P(s, 'a').pos, 12); assert.equal(P(s, 'a').cash, 1700); assert.equal(s.phase, 'buy');
  s = draw('a15', 'azar', 7); assert.equal(P(s, 'a').cash, 1400); assert.equal(P(s, 'c').cash, 1550);
  s = draw('b9', 'barrio', 17); assert.equal(P(s, 'a').cash, 1520);
  s = draw('b14', 'barrio', 17, (x) => { own(x, 'a', 37, 39); build(x, 37, 4); build(x, 39, 5); }); assert.equal(P(s, 'a').cash, 1500 - 160 - 115);
  s = draw('b6', 'barrio', 33); assert.ok(P(s, 'a').inJail); assert.equal(P(s, 'a').cash, 1500);
  s = draw('a9', 'azar', 7); assert.deepEqual(P(s, 'a').cards, ['azar']); assert.equal(s.decks.azar.length, 15);
});

test('subasta: puja quien declina, mínimo 10, y puede quedar desierta', () => {
  let s = roll(game(), 'a', 1, 2);
  s = go(s, 'a', 'decline'); assert.equal(s.phase, 'auction');
  assert.throws(() => go(s, 'b', 'bid', { amount: 9 })); assert.throws(() => go(s, 'b', 'bid', { amount: 5000 }));
  const k = timerKey(s);
  let e = go(s, 'a', 'bid', { amount: 10 }); assert.notEqual(timerKey(e), k);
  assert.throws(() => go(e, 'b', 'bid', { amount: 10 }));
  e = go(e, 'b', 'bid', { amount: 11 }); e = go(e, 'c', 'pass'); e = go(e, 'a', 'pass');
  assert.equal(e.props[3].owner, 'b'); assert.equal(P(e, 'b').cash, 1489); assert.equal(e.phase, 'manage');
  s = apply(s, null, { type: 'timeout' }, none).state; assert.equal(s.props[3].owner, null);
  assert.throws(() => apply(s, 'a', { type: 'timeout' }, none));
});

test('edificar por igual, hasta hotel, y vender a mitad', () => {
  let s = game(); own(s, 'b', 6, 8);
  assert.match(R.checkBuild(s, 'b', { 6: 1 }).error, /todas/);
  own(s, 'b', 9);
  assert.match(R.checkBuild(s, 'b', { 6: 2 }).error, /por igual/);
  s = go(s, 'b', 'build', { levels: { 6: 5, 8: 5, 9: 5 } }); // fuera de su turno
  assert.equal(P(s, 'b').cash, 750); assert.deepEqual(s.bank, { houses: 32, hotels: 9 });
  assert.throws(() => go(s, 'b', 'mortgage', { prop: 6 }));
  assert.match(R.checkSell(s, 'b', { 6: 3 }).error, /por igual/);
  s = go(s, 'b', 'sell', { levels: { 6: 4 } }); assert.equal(P(s, 'b').cash, 775); assert.equal(s.bank.houses, 28);
  s.bank.houses = 2; assert.match(R.checkSell(s, 'b', { 8: 4 }).error, /banca/);
  s.props[6].level = 0; s.props[8].level = 0; s.props[9].level = 0; s.props[8].mortgaged = true;
  assert.match(R.checkBuild(s, 'b', { 6: 1 }).error, /hipotecada/);
});

test('escasez de casas: se pregunta y se subasta', () => {
  let s = game(); own(s, 'a', 1, 3); own(s, 'b', 6, 8, 9); s.bank.houses = 1;
  s = go(s, 'a', 'build', { levels: { 1: 1 } }); assert.equal(s.phase, 'claim'); assert.deepEqual(s.tasks[0].waiting, ['b']);
  const no = go(s, 'b', 'claim', { want: false }); assert.equal(no.props[1].level, 1); assert.equal(P(no, 'a').cash, 1450);
  s = go(s, 'b', 'claim', { want: true }); assert.equal(s.phase, 'auction');
  assert.throws(() => go(s, 'c', 'bid', { amount: 60 })); assert.throws(() => go(s, 'b', 'bid', { amount: 49 }));
  s = go(s, 'b', 'bid', { amount: 60 }); s = go(s, 'a', 'pass'); assert.equal(s.phase, 'place');
  s = go(s, 'b', 'place', { prop: 9 }); assert.equal(s.props[9].level, 1); assert.equal(s.bank.houses, 0); assert.equal(P(s, 'b').cash, 1440);
});

test('hipotecas: mitad del precio y 10 % al levantar', () => {
  let s = game(); own(s, 'a', 12);
  s = go(s, 'a', 'mortgage', { prop: 12 }); assert.equal(P(s, 'a').cash, 1575);
  s = go(s, 'a', 'unmortgage', { prop: 12 }); assert.equal(P(s, 'a').cash, 1492); assert.equal(unmortgageCost(1), 33);
});

test('tratos, con hipoteca incluida', () => {
  let s = game(); own(s, 'a', 1); own(s, 'b', 3); s.props[1].mortgaged = true; P(s, 'a').cards = ['azar'];
  assert.throws(() => go(s, 'a', 'offer', { to: 'b', give: { props: [1] }, get: {} }));
  assert.throws(() => go(s, 'a', 'offer', { to: 'b', give: { cash: -5, props: [1] }, get: { cash: 5 } }));
  assert.throws(() => go(s, 'a', 'offer', { to: 'b', give: { props: [3] }, get: { cash: 5 } }));
  s = go(s, 'a', 'offer', { to: 'b', give: { props: [1], cards: 1 }, get: { cash: 100, props: [3] } });
  assert.throws(() => go(s, 'c', 'accept', { trade: s.trades[0].id }));
  s = go(s, 'b', 'accept', { trade: s.trades[0].id });
  assert.equal(s.phase, 'transfer'); assert.equal(P(s, 'a').cash, 1600); assert.deepEqual(P(s, 'b').cards, ['azar']);
  const keep = go(s, 'b', 'transfer', { lift: false }); assert.equal(P(keep, 'b').cash, 1397); assert.ok(keep.props[1].mortgaged);
  const lift = go(s, 'b', 'transfer', { lift: true }); assert.equal(P(lift, 'b').cash, 1367); assert.ok(!lift.props[1].mortgaged);
});

test('deuda: hay que vender antes de arruinarse', () => {
  let s = game(); P(s, 'a').cash = 10; own(s, 'a', 39);
  s = roll(s, 'a', 1, 3); assert.equal(s.phase, 'debt');
  s = go(s, 'a', 'mortgage', { prop: 39 }); assert.equal(s.phase, 'manage'); assert.equal(P(s, 'a').cash, 10);
  s = game(); P(s, 'a').cash = 180; own(s, 'a', 39);
  s = roll(s, 'a', 1, 3); assert.throws(() => go(s, 'a', 'bankrupt'));
});

test('quiebra ante otra persona y ante la banca', () => {
  let s = game(); own(s, 'b', 37, 39); build(s, 37, 5); build(s, 39, 5);
  own(s, 'a', 1, 3); build(s, 1, 1); build(s, 3, 1); own(s, 'a', 12); s.props[12].mortgaged = true; P(s, 'a').cash = 100; P(s, 'a').pos = 34; P(s, 'a').cards = ['azar'];
  s = roll(s, 'a', 1, 2); s = go(s, 'a', 'bankrupt');
  assert.equal(P(s, 'b').cash, 1500 + 100 + 50); assert.equal(s.props[1].owner, 'b'); assert.equal(s.props[1].level, 0);
  assert.equal(s.phase, 'transfer'); assert.deepEqual(P(s, 'b').cards, ['azar']);
  s = go(s, 'b', 'transfer', { lift: false }); assert.equal(s.turn.p, 'b'); assert.equal(s.bank.houses, 32);

  s = game(); own(s, 'a', 1); s.props[1].mortgaged = true; P(s, 'a').cash = 50;
  s = roll(s, 'a', 1, 3); s = go(s, 'a', 'bankrupt');
  assert.equal(s.phase, 'auction'); assert.ok(!s.props[1].mortgaged); assert.deepEqual(s.tasks[0].active, ['b', 'c']);
});

test('final por último en pie y por tiempo', () => {
  let s = game(2); s = go(s, 'a', 'resign'); assert.equal(s.phase, 'over'); assert.equal(s.result.winner, 'b');
  s = game(); own(s, 'c', 1); s = roll(s, 'a', 4, 6);
  s = apply(s, null, { type: 'timeUp' }, none).state; s = go(s, 'a', 'endTurn');
  assert.equal(s.result.reason, 'time'); assert.equal(s.result.winner, 'c'); assert.equal(s.result.ranking[0].worth, 1560);
});

test('el orden de las cartas no sale del servidor', () => {
  assert.deepEqual(publicView(game()).decks, { azar: 16, barrio: 16 });
});

test('acciones hostiles se rechazan', () => {
  const s = game();
  for (const a of [null, {}, { type: 'constructor' }, { type: '__proto__' }, { type: 'build' }, { type: 'build', levels: { 1: 1.5 } },
    { type: 'build', levels: { zz: 1 } }, { type: 'mortgage', prop: 'x' }, { type: 'mortgage', prop: 0 },
    { type: 'offer', to: 'b', give: { cash: '5' }, get: { cash: 1 } }, { type: 'offer', to: 'zz', give: { cash: 5 }, get: { cash: 1 } }]) {
    assert.throws(() => apply(s, 'a', a, none), undefined, JSON.stringify(a));
  }
});
