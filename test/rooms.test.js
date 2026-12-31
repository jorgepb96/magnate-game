import assert from 'node:assert/strict';
import { mkdtemp, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { IDLE, Rooms } from '../src/server/rooms.js';

const HOUR = 3600e3;
const conn = () => { const c = { room: null, pid: null, got: [], send: (o) => c.got.push(o), sendRaw: (s) => c.got.push(JSON.parse(s)) }; return c; };
async function setup() { const dataDir = await mkdtemp(path.join(os.tmpdir(), 'salas-')); const rooms = new Rooms({ dataDir }); await rooms.load(); return { rooms, dataDir }; }
function table(rooms, start = false) {
  const tv = conn(); const room = rooms.create(); rooms.attach(tv, room);
  const [a, b] = [conn(), conn()]; rooms.join(a, { code: room.code, name: 'Ana', figure: 'faro' }); rooms.join(b, { code: room.code, name: 'Beto', figure: 'globo' });
  if (start) rooms.lobby(a, { type: 'start' });
  return { room, tv, a, b };
}

test('las salas abandonadas se cierran solas según su estado', async () => {
  const { rooms, dataDir } = await setup(); const now = Date.now();
  const empty = rooms.create(); const lobby = table(rooms); const game = table(rooms, true); const open = table(rooms, true);
  for (const x of [lobby, game]) for (const c of [x.tv, x.a, x.b]) rooms.detach(c);
  rooms.sweep(now + 9 * 60e3); assert.equal(rooms.rooms.size, 4);
  rooms.sweep(now + 11 * 60e3); assert.equal(rooms.rooms.has(empty.code), false); assert.equal(rooms.rooms.size, 3);
  rooms.sweep(now + 3 * HOUR); assert.equal(rooms.rooms.has(lobby.room.code), false); assert.equal(rooms.rooms.size, 2);
  rooms.sweep(now + 47 * HOUR); assert.equal(rooms.rooms.size, 2);
  rooms.sweep(now + 49 * HOUR); assert.equal(rooms.rooms.size, 0, 'ni con la tele encendida dura para siempre');
  assert.equal(open.a.got.at(-1).t, 'closed'); assert.equal(open.a.room, null);
  await rooms.close(); assert.deepEqual(await readdir(dataDir), []);
  assert.ok(Object.values(IDLE).every((x) => x.away <= x.idle));
});

test('cerrar a mano: solo quien puede, y sin dejar rastro', async () => {
  const { rooms, dataDir } = await setup(); const { room, tv, a, b } = table(rooms, true); const other = conn();
  assert.throws(() => rooms.closeRoom(b, room.code), /creó/);
  assert.throws(() => rooms.closeRoom(other, room.code), /gente jugando/);
  const [row] = rooms.list(); assert.equal(row.stage, 'playing'); assert.equal(row.online, 2); assert.doesNotMatch(JSON.stringify(row), new RegExp(room.players[0].secret));
  rooms.closeRoom(a, room.code);
  for (const c of [tv, a, b]) assert.equal(c.got.at(-1).t, 'closed');
  assert.throws(() => rooms.act(room.sockets, a.pid, {}), /./); assert.equal(rooms.list().length, 0);
  const next = table(rooms); rooms.closeRoom(next.tv, next.room.code);
  const alone = table(rooms); rooms.detach(alone.a); rooms.detach(alone.b); rooms.closeRoom(other, alone.room.code);
  await rooms.close(); assert.deepEqual(await readdir(dataDir), []);
});

test('el turno pasa solo únicamente si se activa, y las pantallas ajenas no se tocan', async () => {
  const { rooms } = await setup(); rooms.animate = false; const { room, tv, a, b } = table(rooms, true);
  const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
  const manage = () => { Object.assign(room.game, { order: null, phase: 'manage', tasks: [] }); Object.assign(room.game.turn, { p: a.pid, canRoll: false }); };
  assert.equal(rooms.view(room).autoEnd, 0); manage(); rooms.arm(room); assert.equal(room.deadline, null, 'desactivado de serie');
  assert.throws(() => rooms.lobby(b, { type: 'autoEnd', seconds: 3 }), /creó/); assert.throws(() => rooms.lobby(a, { type: 'autoEnd', seconds: 4 }), /válido/);
  rooms.lobby(a, { type: 'autoEnd', seconds: 3 }); assert.ok(rooms.view(room).timerMs > 2500);
  room.autoEnd = 0.2; rooms.arm(room); room.game.props[1].owner = a.pid; room.game.props[6].owner = b.pid; await wait(120);
  rooms.act(room, b.pid, { type: 'mortgage', prop: 6 }); assert.ok(rooms.view(room).timerMs < 100, 'lo que hagan otros no alarga el turno');
  rooms.act(room, a.pid, { type: 'mortgage', prop: 1 }); assert.ok(rooms.view(room).timerMs > 150, 'si actúa, la cuenta empieza de nuevo');
  await wait(260); assert.equal(room.game.turn.p, b.pid); assert.equal(room.game.phase, 'roll'); assert.equal(rooms.view(room).timerMs, null);
  rooms.act(room, a.pid, { type: 'unmortgage', prop: 1 }); assert.equal(room.game.props[1].mortgaged, false, 'puede seguir gestionando lo suyo');
  rooms.lobby(a, { type: 'screen', d: -5 }); assert.deepEqual(tv.got.at(-1), { t: 'screen', d: -5 }); assert.notEqual(b.got.at(-1).t, 'screen');
  assert.throws(() => rooms.lobby(b, { type: 'screen', d: 5 }), /creó/);
  rooms.lobby(a, { type: 'autoEnd', seconds: 0 }); await rooms.close();
});

test('quien se desconecta no pierde nada: se le espera, se le salta y vuelve', async () => {
  const { rooms, dataDir } = await setup(); rooms.animate = false; const { room, a, b } = table(rooms, true); const { pid } = b; const me = room.players[1];
  Object.assign(room.game, { order: null, phase: 'roll', tasks: [] }); Object.assign(room.game.turn, { p: pid, canRoll: true }); room.game.props[1].owner = pid;
  rooms.detach(b); assert.equal(room.game.turn.p, pid, 'por sí sola, la partida espera');
  assert.throws(() => rooms.lobby(a, { type: 'skip', id: pid }), /segundos/); assert.throws(() => rooms.lobby(a, { type: 'skip', id: 'nadie' }), /./);
  room.gone[pid] -= 16e3; rooms.lobby(a, { type: 'skip', id: pid }); assert.equal(room.game.turn.p, a.pid);
  Object.assign(room.game, { phase: 'manage' }); room.game.turn.canRoll = false; rooms.act(room, a.pid, { type: 'endTurn' });
  assert.equal(room.game.turn.p, a.pid, 'se le sigue saltando sin volver a pedirlo');
  const p = room.game.players.find((x) => x.id === pid); assert.equal(p.cash, 1500); assert.equal(p.bankrupt, false); assert.equal(room.game.props[1].owner, pid);
  const again = conn(); rooms.join(again, { code: room.code, id: pid, secret: me.secret }); assert.equal(room.skip.size, 0);
  Object.assign(room.game, { phase: 'manage' }); room.game.turn.canRoll = false; rooms.act(room, a.pid, { type: 'endTurn' }); assert.equal(room.game.turn.p, pid, 'al volver, le toca');
  rooms.act(room, pid, { type: 'roll' });
  rooms.detach(again); const other = conn(); rooms.join(other, { code: room.code, id: pid, claim: true }); assert.equal(rooms.online(room, pid), true, 'también desde otro móvil');
  rooms.detach(a); assert.equal(rooms.view(room).host, a.pid); room.gone[a.pid] -= 61e3; assert.equal(rooms.view(room).host, pid, 'alguien releva a quien creó la sala');
  assert.throws(() => rooms.closeRoom(other, room.code), /creó/); rooms.join(conn(), { code: room.code, id: a.pid, secret: room.players[0].secret }); assert.equal(rooms.view(room).host, a.pid);
  await rooms.close(); const next = new Rooms({ dataDir }); await next.load(); assert.equal(next.view(next.get(room.code)).players.length, 2); await next.close();
});
test('seguir sin alguien resuelve cualquier decisión suya', async () => {
  const { rooms } = await setup(); rooms.animate = false;
  for (const [phase, task] of [['buy', { t: 'buy', prop: 1 }], ['card', { t: 'card', deck: 'azar', id: 'a5' }], ['transfer', { t: 'transfer', prop: 6 }], ['manage', null], ['order', null]]) {
    const { room, a, b } = table(rooms, true); const { pid } = b; rooms.detach(b); room.gone[pid] = 0; const g = room.game;
    if (phase === 'order') g.order = { pending: [pid], rolls: { [a.pid]: 1 } }; else { g.order = null; Object.assign(g.turn, { p: pid, canRoll: false }); }
    g.phase = phase; g.tasks = task ? [{ ...task, p: pid }] : []; Object.assign(g.props[6], { owner: pid, mortgaged: true }); if (task?.t === 'card') g.decks.azar = g.decks.azar.filter((x) => x !== 'a5');
    rooms.lobby(a, { type: 'skip', id: pid });
    assert.ok(room.game.phase === 'auction' || room.game.turn.p === a.pid, `${phase} → ${room.game.phase}`); assert.equal(room.game.props[6].owner, pid);
  }
  await rooms.close();
});
