import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { startServer } from '../src/server/index.js';
import { botMove, seeded } from '../test-support/bot.js';

const tmp = () => mkdtemp(path.join(os.tmpdir(), 'magnate-'));
async function client(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const c = { inbox: [], waiters: [], send: (o) => ws.send(JSON.stringify(o)), close: () => ws.close() };
  const pump = () => { c.waiters = c.waiters.filter((w) => { const k = c.inbox.findIndex(w.f); if (k < 0) return true; w.ok(c.inbox.splice(0, k + 1).at(-1)); return false; }); };
  ws.on('message', (d) => { c.inbox.push(JSON.parse(d)); pump(); });
  c.next = (f) => new Promise((ok, ko) => { const t = setTimeout(() => ko(new Error('sin respuesta')), 3000); c.waiters.push({ f, ok: (m) => { clearTimeout(t); ok(m); } }); pump(); });
  c.err = () => c.next((m) => m.t === 'error');
  await new Promise((ok) => ws.on('open', ok));
  return c;
}
const room = (f = () => true) => (m) => m.t === 'room' && f(m.room);

test('sala, asientos, permisos, reconexión y reinicio', async (t) => {
  const dataDir = await tmp();
  let srv = await startServer({ port: 0, quiet: true, dataDir });
  t.after(() => srv.close().catch(() => {}));
  const tv = await client(srv.port); tv.send({ t: 'tv' });
  const { code } = (await tv.next(room())).room;
  const a = await client(srv.port); const b = await client(srv.port);
  a.send({ t: 'join', code: code.toLowerCase(), name: '  Ana <b>  ', figure: 'faro' });
  const ja = await a.next((m) => m.t === 'joined');
  b.send({ t: 'join', code, name: 'Beto', figure: 'faro' }); assert.match((await b.err()).msg, /figura/);
  b.send({ t: 'join', code, name: 'Beto', figure: 'globo' }); const jb = await b.next((m) => m.t === 'joined');
  b.send({ t: 'lobby', a: { type: 'start' } }); assert.match((await b.err()).msg, /creó/);
  a.send({ t: 'lobby', a: { type: 'start' } });
  const v = await tv.next(room((r) => r.game));
  assert.equal(JSON.stringify(v).includes(ja.secret), false); assert.equal(v.room.game.decks.azar, 16);
  tv.send({ t: 'act', a: { type: 'roll' } }); assert.match((await tv.err()).msg, /sala/);
  b.send({ t: 'join', code, id: ja.id, secret: jb.secret }); assert.match((await b.err()).msg, /tuyo/);
  b.send({ t: 'join', code, id: ja.id, claim: true }); assert.match((await b.err()).msg, /uso/);
  b.send({ t: 'act', a: { type: 'roll' } }); await tv.next(room((r) => r.game?.order?.rolls[jb.id]));
  await srv.close();

  srv = await startServer({ port: 0, quiet: true, dataDir });
  const a2 = await client(srv.port);
  a2.send({ t: 'join', code, id: ja.id, secret: ja.secret });
  const back = await a2.next(room((r) => r.game)); assert.ok(back.room.game.order.rolls[jb.id]);
  const b2 = await client(srv.port); b2.send({ t: 'join', code, id: jb.id, claim: true });
  assert.notEqual((await b2.next((m) => m.t === 'joined')).secret, jb.secret);
  a2.close(); b2.close();
});

test('la subasta se cierra sola al agotarse el tiempo', async (t) => {
  const srv = await startServer({ port: 0, quiet: true, dataDir: await tmp(), auctionMs: 50 });
  t.after(() => srv.close());
  const r = srv.rooms.create();
  const conn = (n, f) => { const c = { send() {}, sendRaw() {} }; srv.rooms.join(c, { code: r.code, name: n, figure: f }); return c; };
  const a = conn('A', 'faro'); conn('B', 'globo');
  srv.rooms.lobby(a, { type: 'start' });
  const rng = seeded(5);
  while (r.game.phase !== 'buy') { const [id, act] = botMove(r.game, rng); srv.rooms.act(r, id, act); }
  srv.rooms.act(r, r.game.tasks[0].p, { type: 'decline' });
  assert.equal(r.game.phase, 'auction');
  await new Promise((ok) => setTimeout(ok, 900));
  assert.notEqual(r.game.phase, 'auction');
});

test('HTTP: páginas, módulos y sin salirse de las carpetas', async (t) => {
  const srv = await startServer({ port: 0, quiet: true, dataDir: await tmp() });
  t.after(() => srv.close());
  const get = (p) => fetch(`http://127.0.0.1:${srv.port}${p}`);
  for (const p of ['/health', '/', '/tv', '/engine/board.js', '/fonts/bungee.woff2', '/fonts/sofia.woff2', '/qr.svg?t=hola']) assert.equal((await get(p)).status, 200, p);
  for (const p of ['/..%2fpackage.json', '/engine/..%2f..%2fpackage.json', '/nada']) assert.equal((await get(p)).status, 404, p);
  assert.equal((await get('/%E0%A4%A')).status, 400);
});
