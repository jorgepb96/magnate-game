// Prueba el servidor de la app sin una tele: node android-tv/prueba/probar.mjs  (antes, ./android-tv/compilar.sh)
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path'; import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import WebSocket from 'ws';
import { FIGURES } from '../../src/engine/board.js';
import { waitingOn } from '../../src/engine/rules.js';
import { botMove } from '../../test-support/bot.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'); process.chdir(ROOT);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'magnate-app-')); const www = path.join(tmp, 'www'); const saves = path.join(tmp, 'salas');
fs.mkdirSync(saves); execFileSync('python3', ['android-tv/recursos.py', www]); fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
const PORT = Number(process.env.PORT ?? 8399); const url = `http://127.0.0.1:${PORT}`; const wsUrl = `ws://127.0.0.1:${PORT}/ws`;
const box = spawn('docker', ['run', '--rm', '-i', '-p', `127.0.0.1:${PORT}:8383`, '-v', `${ROOT}/android-tv:/a:ro`, '-v', `${www}:/www:ro`, 'magnate-apk', 'sh', '-c',
  'mkdir /tmp/c && javac -encoding UTF-8 -d /tmp/c /a/src/com/magnate/tv/Server.java /a/prueba/Banco.java && exec java -cp /tmp/c com.magnate.tv.Banco'], { stdio: ['pipe', 'pipe', 'inherit'] });
const put = (op, id, t) => box.stdin.write(`${op} ${id} ${encodeURIComponent(t)}\n`);
const f = (c) => path.join(saves, `${c}.json`);
globalThis.window = globalThis;
globalThis.MagnateHost = {
  ready: () => put('R', 0, ''), send: (id, t) => put('M', id, t), qrDone: (id, s) => put('Q', id, s), version: () => 'prueba',
  list: () => JSON.stringify(fs.readdirSync(saves).map((x) => x.slice(0, 4))), read: (c) => fs.readFileSync(f(c), 'utf8'), write: (c, j) => { fs.writeFileSync(f(c), j); return true; }, remove: (c) => fs.rmSync(f(c), { force: true }),
};
readline.createInterface({ input: box.stdout }).on('line', (l) => {
  const [op, id, t] = l.split(' '); const x = decodeURIComponent((t ?? '').replace(/\+/g, ' '));
  if (op === 'O') hostOpen(+id); else if (op === 'H') hostHear(+id, x); else if (op === 'S') hostShut(+id); else if (op === 'Q') hostQr(+id, x);
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let n = 0; const ok = (what) => { n++; console.log(`✓ ${what}`); };
for (let k = 0; k < 100; k++) { try { if ((await fetch(`${url}/health`)).ok) break; } catch { await sleep(200); } }
const early = new WebSocket(wsUrl); await sleep(400); assert.equal(early.readyState, 0); // espera a que las salas estén cargadas
await import(pathToFileURL(path.join(www, 'server/host.js'))); await new Promise((r) => early.once('open', r)); early.close(); ok('las conexiones esperan a que carguen las salas');

const get = (p, o) => fetch(url + p, o);
for (const p of ['/', '/tv', '/tv.js', '/phone.css', '/engine/rules.js', '/vendor/three.core.js', '/fonts/sofia.woff2', '/favicon.svg']) {
  const r = await get(p); assert.equal(r.status, 200, p); assert.ok((await r.arrayBuffer()).byteLength > 50); assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
}
assert.equal((await get('/tv.js', { headers: { 'if-none-match': '"prueba"' } })).status, 304); ok('sirve todas las páginas');
for (const p of ['/server/host.html', '/server/rooms.js', '/nada', '/%2e%2e/etc/passwd', '/engine/', '/version', '/voz.wav?t=hola']) assert.equal((await get(p)).status, 404, p);
assert.equal((await get('/', { method: 'POST' })).status, 405); assert.equal((await get('/ws')).status, 426); ok('no enseña lo que no debe');
assert.equal((await (await get('/config')).json()).lanUrl, 'http://192.168.1.50:8383');
assert.match(await (await get(`/qr.svg?t=${encodeURIComponent('http://192.168.1.50:8383/?sala=ABCD')}`)).text(), /^<svg/); assert.equal((await get('/qr.svg')).status, 400); ok('dibuja el QR');
const raw = (bytes) => new Promise((r) => { const s = net.connect(PORT, '127.0.0.1', () => s.write(bytes)); s.on('error', r); s.on('close', r); s.resume(); setTimeout(() => { s.destroy(); r(); }, 1500); });
await Promise.all([raw('GET /../../etc/passwd HTTP/1.1\r\n\r\n'), raw('basura\r\n\r\n'), raw(`GET / HTTP/1.1\r\nX: ${'a'.repeat(20000)}\r\n\r\n`), raw(Buffer.from([0xff, 0, 0xff, 0]))]);
assert.equal((await get('/health')).status, 200); ok('aguanta peticiones rotas');

const open = () => new Promise((r, no) => { const ws = new WebSocket(wsUrl); ws.log = []; ws.on('message', (d) => ws.log.push(JSON.parse(d))); ws.on('open', () => r(ws)); ws.on('error', no); });
const until = async (test, what, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(10)) { const v = test(); if (v) return v; } throw new Error(`No llegó: ${what}`); };
const say = (ws, o) => ws.send(JSON.stringify(o));
const big = await open(); big.on('error', () => {}); big.send('x'.repeat(20000)); await until(() => big.readyState === 3, 'cierre por mensaje enorme');
const odd = await open(); odd.send('{"t":"pi', { fin: false }); odd.send('ng"}', { fin: true }); await until(() => odd.log.some((m) => m.t === 'pong'), 'mensaje en trozos');
odd.send('no es json'); odd.send('null'); say(odd, { t: 'tv', code: 'ñandú "€"\n\u2028' }); await until(() => odd.log.some((m) => m.t === 'error'), 'error legible'); odd.close(); ok('mensajes enormes, partidos y raros');

const tv = await open(); say(tv, { t: 'tv' }); const code = (await until(() => tv.log.find((m) => m.t === 'room'), 'sala')).room.code;
const seats = []; const names = ['Íñigo', 'Zoë 🎲', "O'Hara", 'Lola'];
for (const [k, name] of names.entries()) { const ws = await open(); say(ws, { t: 'join', code, name, figure: FIGURES[k].id }); const j = await until(() => ws.log.find((m) => m.t === 'joined'), 'asiento'); seats.push({ ws, ...j }); }
assert.deepEqual(tv.log.at(-1).room.players.map((p) => p.name), names); ok('cuatro jugadores sentados, con tildes y emojis');
say(seats[0].ws, { t: 'lobby', a: { type: 'start' } });
let game; let cut = false; let acts = 0; tv.log = []; const t0 = Date.now();
tv.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'room') game = m.room.game; tv.log.length = 0; });
await until(() => game, 'inicio');
for (let last = null; game.phase !== 'over' && Date.now() - t0 < 45000;) {
  if (game === last || !waitingOn(game).length) { await sleep(1); if (game === last) continue; }
  last = game; const [id, a] = botMove(game, Math.random); const s = seats.find((x) => x.id === id);
  if (!s) continue;
  if (acts === 60 && !cut) { // corte brusco y vuelta con el asiento guardado
    cut = true; seats[1].ws.terminate(); await sleep(100); const ws = await open(); say(ws, { t: 'join', code, id: seats[1].id, secret: seats[1].secret });
    await until(() => ws.log.find((m) => m.t === 'joined'), 'vuelta'); seats[1].ws = ws; last = null; continue;
  }
  s.ws.log.length = 0; say(s.ws, { t: 'act', a }); acts++;
  const before = game; for (let k = 0; k < 400 && game === before; k++) { if (s.ws.log.some((m) => m.t === 'error')) break; await sleep(1); }
  if (game === before) { last = null; }
}
console.log(`  ${acts} jugadas en ${((Date.now() - t0) / 1000).toFixed(1)} s, fase ${game.phase}, turno ${game.turn.n}`); assert.ok(acts > 60 && cut); ok(game.phase === 'over' ? 'partida completa, con corte y vuelta' : 'partida larga, con corte y vuelta');
await sleep(300); assert.equal(JSON.parse(fs.readFileSync(f(code), 'utf8')).game.turn.n, game.turn.n); ok('la partida queda guardada');
console.log(`${n} comprobaciones correctas`); box.stdin.end(); setTimeout(() => process.exit(0), 300);
