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
