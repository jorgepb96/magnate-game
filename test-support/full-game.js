// Partidas completas por red: un servidor de verdad, una tele y de 2 a 8 móviles por WebSocket.
// Repite partidas hasta cubrir la lista de casos y, en cada jugada, comprueba que todas las
// pantallas reciben lo mismo. Uso directo: npm run partida
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { BOARD, FIGURES, GROUP_CELLS } from '../src/engine/board.js';
import { DECKS } from '../src/engine/cards.js';
import { createGame } from '../src/engine/engine.js';
import * as R from '../src/engine/rules.js';
import { startServer } from '../src/server/index.js';
import { botMove, seeded } from './bot.js';

const CASES = [
  ...BOARD.map((c, i) => `casilla ${i}: ${c.name}`),
  ...Object.entries(DECKS).flatMap(([d, cs]) => cs.map((c) => `carta ${d} ${c.id}`)),
  ...['roll', 'payJail', 'useCard', 'buy', 'decline', 'bid', 'pass', 'ack', 'endTurn', 'build', 'claim', 'place', 'sell', 'mortgage', 'unmortgage', 'transfer', 'offer', 'accept', 'reject', 'bankrupt', 'resign'].map((a) => `acción ${a}`),
  'empate en el orden inicial', 'dobles', 'cárcel por casilla', 'cárcel por carta', 'cárcel por tres dobles', 'salir con dobles', 'salir pagando', 'salir con carta', 'salir al tercer intento',
  'subasta ganada', 'subasta desierta', 'subasta cerrada por tiempo', 'subasta de casa', 'subasta de hotel', 'escasez: alguien reclama', 'escasez: nadie reclama', 'escasez: se agota el tiempo',
  'renta de solar', 'renta doble por color', ...[1, 2, 3, 4].map((n) => `renta con ${n} casas`), 'renta con hotel', ...[1, 2, 3, 4].map((n) => `renta con ${n} estaciones`), 'renta con 1 servicio', 'renta con 2 servicios', 'propiedad hipotecada no cobra', 'caer en propiedad propia',
  'edificar hotel', 'deshacer hotel', 'color completado', 'hipoteca heredada: se levanta', 'hipoteca heredada: se mantiene', 'trato con dinero', 'trato con carta de la cárcel', 'oferta rechazada', 'oferta retirada',
  'deuda resuelta vendiendo', 'quiebra ante un jugador', 'quiebra ante la banca', 'final por último en pie', 'final por tiempo', 'premios al final',
  'reconexión con su asiento', 'recuperar asiento desde otro móvil', 'reinicio del servidor a media partida', 'retirar a un desconectado', 'segunda tele', 'jugar otra en la misma sala', 'salir y quitar en la sala de espera', 'cambio de anfitrión', 'ajustes de sonido',
  'rechazo: fuera de turno', 'rechazo: mensaje corrupto', 'rechazo: suplantar asiento', 'rechazo: puja sin fondos', 'rechazo: entrar empezada',
];

class Client {
  constructor(port) { this.port = port; this.rooms = []; this.other = []; this.waiting = []; }
  async open() {
    this.ws = new WebSocket(`ws://127.0.0.1:${this.port}/ws`);
    this.ws.on('message', (d) => {
      const raw = String(d); const m = JSON.parse(raw); m.raw = raw; if (m.t === 'hello') return;
      (m.t === 'room' ? this.rooms : this.other).push(m); this.waiting.splice(0).forEach((f) => f());
    });
    await new Promise((ok, ko) => { this.ws.once('open', ok); this.ws.once('error', ko); });
    return this;
  }
  send(o) { this.ws.send(typeof o === 'string' ? o : JSON.stringify(o)); }
  async take(list, what, ms = 4000) {
    const end = Date.now() + ms;
    while (!list.length) {
      if (Date.now() > end) throw new Error(`Sin respuesta: ${what}`);
      await new Promise((ok) => { const t = setTimeout(ok, 50); this.waiting.push(() => { clearTimeout(t); ok(); }); });
    }
    return list.shift();
  }
  room(what = 'estado') { return this.take(this.rooms, what); }
  async reply(kind) { const m = await this.take(this.other, kind); assert.equal(m.t, kind, m.msg); return m; }
  async close() { if (this.ws.readyState === 3) return; await new Promise((ok) => { this.ws.once('close', ok); this.ws.close(); }); }
}

export async function runFullTest({ maxGames = 80, log = () => {} } = {}) {
  const seen = new Set(); const mark = (c) => { if (c) { assert.ok(CASES.includes(c), `Caso sin declarar: ${c}`); seen.add(c); } };
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'magnate-partida-'));
  // Quedarse sin edificios es rarísimo: se parte de tres partidas guardadas a punto de ocurrir
  const scarce = (code, level, bank) => {
    const players = ['a', 'b', 'c'].map((id, k) => ({ id, secret: `secreto-${code}-${id}`, name: `J${k}`, figure: FIGURES[k].id }));
    const g = createGame({ players }, seeded(9)); Object.assign(g, { order: null, phase: 'roll', turn: { p: 'a', n: 1, doubles: 0, canRoll: true } });
    for (const [id, group] of [['a', 'marron'], ['b', 'celeste']]) for (const i of GROUP_CELLS[group]) Object.assign(g.props[i], { owner: id, level });
    // Lo que falta en la banca está edificado en las calles de c, para que las cuentas cuadren
    let houses = 32 - 5 * level; let hotels = 12; const spare = { house: bank[0], hotel: bank[1] };
    for (const group of ['verde', 'rojo', 'amarillo', 'naranja', 'magenta', 'indigo']) {
      const cells = GROUP_CELLS[group]; cells.forEach((i) => { g.props[i].owner = 'c'; });
      if (hotels - cells.length >= spare.hotel) { cells.forEach((i) => { g.props[i].level = 5; }); hotels -= cells.length; continue; }
      while (houses > spare.house && cells.some((i) => g.props[i].level < 4)) { const i = cells.reduce((x, y) => (g.props[y].level < g.props[x].level ? y : x)); g.props[i].level++; houses--; }
    }
    g.bank = { houses, hotels };
    return { code, players, host: 'a', limit: 0, game: g, endsAt: null, touched: Date.now() };
  };
  const saves = [scarce('CASX', 0, [1, 12]), scarce('HOTX', 4, [2, 1]), scarce('NADX', 0, [1, 12]), scarce('TMPX', 0, [1, 12])];
  for (const x of saves) await writeFile(path.join(dataDir, `${x.code}.json`), JSON.stringify(x));
  const total = { games: 0, moves: 0, messages: 0, restarts: 0, races: 0 };
  let dieRng = seeded(2027);
  const options = { port: 0, dataDir, auctionMs: 25, claimMs: 25, minuteMs: 12, animate: false, quiet: true, maxRooms: 1e3, burst: 1e9, rng: () => dieRng() };
  let srv = await startServer(options);
  const open = () => new Client(srv.port).open();

  async function game(seed, n, { limit = 0, incidents = false, patient = false, saved = null, script = [] } = {}) {
    dieRng = seeded(seed * 7919 + 1); const rng = seeded(seed + 5000);
    let tv = await open(); tv.send({ t: 'tv', code: saved?.code }); const { code } = (await tv.room()).room;
    let seats = []; let extra = null;
    // Todas las pantallas reciben el mismo mensaje, idéntico byte a byte
    const settle = async () => {
      const all = [tv, ...(extra ? [extra] : []), ...seats.filter((s) => s.c).map((s) => s.c)];
      const got = await Promise.all(all.map((c) => c.room())); total.messages += got.length;
      // timerMs avanza entre envíos de la misma difusión solo si el servidor la recalculase: no debe
      got.forEach((m) => assert.equal(m.raw, got[0].raw, 'Las pantallas no ven lo mismo'));
      seats.forEach((s) => assert.ok(!got[0].raw.includes(s.secret), 'Se filtra un secreto'));
      return got[0];
    };
    const sit = async (k) => {
      const c = await open(); c.send({ t: 'join', code, name: `J${k}`, figure: FIGURES[k].id });
      const { id, secret } = await c.reply('joined'); seats.push({ id, secret, c, name: `J${k}` }); return settle();
    };
    let m;
    if (saved) for (const p of saved.players) { const c = await open(); c.send({ t: 'join', code, id: p.id, secret: p.secret }); await c.reply('joined'); seats.push({ ...p, c }); m = await settle(); } else for (let k = 0; k < n; k++) m = await sit(k);
    const lobby = async (s, a) => { s.c.send({ t: 'lobby', a }); return settle(); };
    if (incidents) {
      await sit(n); const gone = seats.pop(); gone.c.send({ t: 'lobby', a: { type: 'leave' } }); seats.push(gone);
      seats = seats.filter((s) => s !== gone); await settle(); await gone.c.close();
      await sit(n); const out = seats.pop(); seats[0].c.send({ t: 'lobby', a: { type: 'remove', id: out.id } }); await settle(); await out.c.close(); mark('salir y quitar en la sala de espera');
      const first = seats.shift(); first.c.send({ t: 'lobby', a: { type: 'leave' } }); m = await settle(); await first.c.close(); assert.equal(m.room.host, seats[0].id); mark('cambio de anfitrión');
      for (const on of [false, true]) { m = await lobby(seats[0], { type: 'sound', key: 'cards', on }); assert.equal(m.room.sound.cards, on); }
      seats[1].c.send({ t: 'lobby', a: { type: 'sound', key: 'voice', on: false } }); await seats[1].c.reply('error'); mark('ajustes de sonido');
    }
    if (limit) await lobby(seats[0], { type: 'limit', minutes: limit });
    if (!saved) m = await lobby(seats[0], { type: 'start' });
    let g = m.room.game; let moves = 0; let quiet = 0;

    const observe = (msg, prev, action) => {
      const now = msg.room.game;
      if (action) mark(`acción ${action.type}`);
      for (const e of msg.events) {
        const p = prev.players.find((x) => x.id === e.p);
        if (e.type === 'dice' && e.double && !prev.order) mark('dobles');
        if (e.type === 'move') mark(`casilla ${e.to}: ${BOARD[e.to].name}`);
        if (e.type === 'move' && e.mode === 'jail') mark({ cell: 'cárcel por casilla', card: 'cárcel por carta', doubles: 'cárcel por tres dobles' }[e.why]);
        if (e.type === 'move' && e.mode === 'walk' && prev.props[e.to]?.owner === e.p) mark('caer en propiedad propia');
        if (e.type === 'card') mark(`carta ${e.deck} ${e.id}`);
        if (e.type === 'free') mark({ doubles: 'salir con dobles', fine: 'salir pagando', card: 'salir con carta', third: 'salir al tercer intento' }[e.how]);
        if (e.type === 'auction_end') { mark(e.winner ? 'subasta ganada' : 'subasta desierta'); if (!action) mark('subasta cerrada por tiempo'); }
        if (e.type === 'auction' && e.unit) mark(`subasta de ${e.unit}`);
        if (e.type === 'build' && e.level === 5) mark('edificar hotel');
        if (e.type === 'build' && e.down && prev.props[e.prop].level === 5) mark('deshacer hotel');
        if (e.type === 'complete') mark('color completado');
        if (e.type === 'trade') { if (e.give.cash || e.get.cash) mark('trato con dinero'); if (e.give.cards || e.get.cards) mark('trato con carta de la cárcel'); }
        if (e.type === 'bankrupt') mark(e.to ? 'quiebra ante un jugador' : 'quiebra ante la banca');
        if (e.type === 'note' && /Empate a/.test(e.msg)) mark('empate en el orden inicial');
        if (e.type === 'note' && /está hipotecada: no cobra/.test(e.msg)) mark('propiedad hipotecada no cobra');
        if (e.type === 'over') { mark(now.result.reason === 'time' ? 'final por tiempo' : 'final por último en pie'); if (Object.keys(now.stats).length) mark('premios al final'); }
        if (e.type === 'money' && e.tag === 'rent') {
          const at = now.players.find((x) => x.id === e.from).pos; const c = BOARD[at]; const own = now.props[at];
          if (own?.owner === e.to && !prev.tasks.some((t) => t.t === 'debt')) {
            const k = GROUP_CELLS[c.group].filter((i) => prev.props[i].owner === e.to).length;
            if (c.type === 'rail') mark(`renta con ${k} estaciones`); else if (c.type === 'util') mark(`renta con ${k} servicio${k > 1 ? 's' : ''}`);
            else if (own.level) { mark(own.level === 5 ? 'renta con hotel' : `renta con ${own.level} casas`); assert.equal(e.amount, c.rents[own.level]); } else { mark(R.ownsGroup(prev, e.to, c.group) ? 'renta doble por color' : 'renta de solar'); assert.equal(e.amount, c.rents[0] * (R.ownsGroup(prev, e.to, c.group) ? 2 : 1)); }
          }
        }
        assert.ok(!e.p || p, 'Evento de alguien que no juega');
      }
      if (prev.phase === 'claim' && now.phase !== 'claim') { if (now.phase === 'auction') mark('escasez: alguien reclama'); else mark(action ? 'escasez: nadie reclama' : 'escasez: se agota el tiempo'); }
      if (action?.type === 'transfer') mark(action.lift ? 'hipoteca heredada: se levanta' : 'hipoteca heredada: se mantiene');
      if (prev.phase === 'debt' && ['sell', 'mortgage'].includes(action?.type) && now.phase !== 'debt') mark('deuda resuelta vendiendo');
      if (action?.type === 'reject') mark(prev.trades.find((t) => t.id === action.trade).to === action.by ? 'oferta rechazada' : 'oferta retirada');
      // Invariantes que tiene que cumplir cada pantalla
      let houses = now.bank.houses; let hotels = now.bank.hotels;
      Object.values(now.props).forEach((q) => { if (q.level === 5) hotels++; else houses += q.level; });
      assert.deepEqual([houses, hotels], [32, 12], 'No cuadran los edificios');
      now.players.forEach((q) => assert.ok(Number.isInteger(q.cash) && q.cash >= 0, 'Saldo imposible'));
      assert.equal(typeof now.decks.azar, 'number', 'Se ve el montón');
    };
    const tick = async () => { const prev = g; m = await settle(); g = m.room.game; observe(m, prev, null); };
    const act = async (id, a) => {
      const s = seats.find((x) => x.id === id); const by = { ...a, by: id };
      moves++; total.moves++;
      s.c.send({ t: 'act', a });
      if (!['auction', 'claim'].includes(g.phase)) { const prev = g; m = await settle(); g = m.room.game; return observe(m, prev, by); }
      // Aquí también manda el reloj, que puede adelantarse a la jugada. La respuesta a «peek» llega
      // después de todo lo anterior, así que marca cuántos mensajes hay que recoger.
      s.c.send({ t: 'peek', code }); let refused = null; let r;
      do { r = await s.c.take(s.c.other, 'peek'); if (r.t === 'error') refused = r.msg; } while (r.t !== 'peek');
      let mine = !refused; const type = { bid: 'bid', pass: 'pass' }[a.type];
      if (refused) { total.races++; assert.ok(s.c.rooms.length, `Rechazada sin que el reloj se adelantara: ${refused}`); }
      for (let k = s.c.rooms.length; k > 0; k--) {
        const prev = g; m = await settle(); g = m.room.game;
        const own = mine && (!type || m.events.some((e) => e.type === type && e.p === id)); if (own) mine = false;
        observe(m, prev, own ? by : null);
      }
      return undefined;
    };
    const refuse = async (s, msg, label) => { const before = tv.rooms.length; s.c.send(msg); await s.c.reply('error'); assert.equal(tv.rooms.length, before, 'Un rechazo no debe cambiar nada'); mark(label); };

    for (const step of script) { if (step === null) await tick(); else if (g.phase !== step.in) throw new Error(`Guion: se esperaba ${step.in} y está en ${g.phase}`); else await act(step.p, step.a); }
    while (g.phase !== 'over') {
      if (moves > 6000) throw new Error('La partida no termina');
      const calm = ['roll', 'manage'].includes(g.phase);
      if (incidents && calm && moves > 40 && quiet < 7) {
        const [a, b, c] = seats; quiet++;
        if (quiet === 1) {
          const other = seats.find((s) => s.id !== g.turn.p);
          await refuse(other, { t: 'act', a: { type: 'roll' } }, 'rechazo: fuera de turno');
          await refuse(other, { t: 'act', a: { type: '__proto__', levels: { a: 1 } } }, 'rechazo: mensaje corrupto');
          other.c.send('{esto no es json'); other.c.send('null');
          await refuse(other, { t: 'join', code, id: a.id === other.id ? b.id : a.id, secret: 'x'.repeat(32) }, 'rechazo: suplantar asiento');
          const late = await open(); late.send({ t: 'join', code, name: 'Tarde', figure: 'diamante' }); await late.reply('error'); await late.close(); mark('rechazo: entrar empezada');
        } else if (quiet === 2) { // se corta la red de un móvil y vuelve
          await b.c.close(); b.c = null; m = await settle(); assert.equal(m.room.players.find((p) => p.id === b.id).online, false);
          const again = await open(); again.send({ t: 'join', code, id: b.id, secret: b.secret }); await again.reply('joined'); b.c = again; m = await settle(); assert.ok(m.room.players.every((p) => p.online)); assert.deepEqual(m.room.game, g); mark('reconexión con su asiento');
        } else if (quiet === 3) { // otro móvil recupera un asiento vacío
          await c.c.close(); c.c = null; await settle(); const other = await open(); other.send({ t: 'join', code, id: c.id, claim: true }); const r = await other.reply('joined'); assert.notEqual(r.secret, c.secret); c.secret = r.secret; c.c = other; await settle(); mark('recuperar asiento desde otro móvil');
        } else if (quiet === 4) { extra = await open(); extra.send({ t: 'tv', code }); await settle(); mark('segunda tele'); await extra.close(); extra = null; await settle(); } else if (quiet === 5) { // apagón
          const before = g; await srv.close(); srv = await startServer(options); total.restarts++;
          tv = await open(); tv.send({ t: 'tv', code }); await tv.room(); for (const s of seats) s.c = null;
          for (const s of seats) { s.c = await open(); s.c.send({ t: 'join', code, id: s.id, secret: s.secret }); await s.c.reply('joined'); m = await settle(); }
          assert.deepEqual(m.room.game, before); mark('reinicio del servidor a media partida');
        } else if (quiet === 6 && seats.length > 3) { // alguien se va y el anfitrión lo retira
          const gone = seats.at(-1); await gone.c.close(); gone.c = null; await settle(); const prev = g; m = await lobby(seats[0], { type: 'kick', id: gone.id }); g = m.room.game; observe(m, prev, { type: 'resign' }); seats = seats.filter((s) => s !== gone); mark('retirar a un desconectado');
        }
        continue;
      }
      // Con límite de tiempo se deja correr el reloj hasta que avisa
      if (limit && moves > 30 && !g.timeUp) { await tick(); continue; }
      // De vez en cuando nadie contesta y decide el reloj
      if (['auction', 'claim'].includes(g.phase) && (!patient || rng() < 0.5) && rng() < 0.06) { await tick(); continue; }
      let [id, a] = botMove(g, rng);
      if (!seats.some((s) => s.id === id)) continue;
      if (g.phase === 'auction' && !seen.has('rechazo: puja sin fondos')) { const s = seats.find((x) => x.id === id); s.c.send({ t: 'act', a: { type: 'bid', amount: 999999 } }); await s.c.reply('error'); mark('rechazo: puja sin fondos'); while (tv.rooms.length) await tick(); }
      if (calm && seats.length > 5 && rng() < 0.0015) a = { type: 'resign' };
      await act(id, a);
    }
    assert.equal(g.result.ranking.length, g.players.length);
    if (incidents) { m = await lobby(seats[0], { type: 'again' }); assert.equal(m.room.game, null); m = await lobby(seats[0], { type: 'start' }); assert.equal(m.room.game.phase, 'order'); mark('jugar otra en la misma sala'); }
    for (const s of seats) await s.c?.close(); await tv.close();
    total.games++; log(`Partida ${total.games}: ${n} jugadores, ${moves} jugadas, gana ${g.players.find((p) => p.id === g.result.winner).name}. Casos ${seen.size}/${CASES.length}`);
  }

  try {
    await game(1, 6, { incidents: true });
    await game(2, 4, { limit: 60 });
    const ask = (levels) => ({ in: 'roll', p: 'a', a: { type: 'build', levels } }); const reply = (want) => ({ in: 'claim', p: 'b', a: { type: 'claim', want } });
    await game(91, 3, { saved: saves[0], script: [ask({ 1: 1 }), reply(true)] });
    await game(92, 3, { saved: saves[1], script: [ask({ 1: 5 }), reply(true)] });
    await game(93, 3, { saved: saves[2], script: [ask({ 1: 1 }), reply(false)] });
    await game(94, 3, { saved: saves[3], script: [ask({ 1: 1 }), null] });
    for (let k = 3; k <= maxGames && seen.size < CASES.length; k++) { if (k === 30) log(`Faltan: ${CASES.filter((c) => !seen.has(c)).join(' · ')}`); await game(k, 2 + (k % 7), { patient: k % 2 === 0 }); }
  } finally { await srv.close(); await rm(dataDir, { recursive: true, force: true }); }
  return { missing: CASES.filter((c) => !seen.has(c)), cases: CASES.length, ...total };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const t = Date.now(); const r = await runFullTest({ log: console.log });
  console.log(`\n${r.cases - r.missing.length} de ${r.cases} casos cubiertos en ${r.games} partidas, ${r.moves} jugadas y ${r.messages} mensajes comprobados. El reloj se adelantó ${r.races} veces a un jugador (${((Date.now() - t) / 1000).toFixed(1)} s).`);
  if (r.missing.length) { console.log('Sin cubrir:', r.missing.join(' · ')); process.exitCode = 1; }
}
