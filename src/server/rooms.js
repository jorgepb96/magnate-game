// Salas: asientos, conexiones, relojes y guardado. Las reglas están en src/engine.
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { FIGURES, RULES } from '../engine/board.js';
import { apply, createGame, GameError, publicView, timerKey } from '../engine/engine.js';
import { waitingOn } from '../engine/rules.js';
import { totalMs } from '../engine/timing.js';

export const AWAY = { skip: 15e3, host: 60e3 }; // cuánto se espera antes de seguir sin alguien o de prestar el mando de la sala
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // sin vocales: ni confusiones ni palabras
const fair = () => randomInt(2 ** 32) / 2 ** 32;
export const SOUND = { sfx: true, voice: true, cards: true, dice: true, plays: true };
const AUTO_END = [0, 3, 5, 10]; // segundos tras los que el turno pasa solo; 0, nunca
const TIME_LIMITS = [0, 60, 90, 120];
const MAX_ROOMS = 50;
// Cuánto aguanta una sala sin que nadie haga nada. «away»: sin nadie conectado; «idle»: con la tele o algún móvil abiertos
const MIN = 60e3; const HOUR = 60 * MIN;
export const IDLE = {
  empty: { away: 10 * MIN, idle: 12 * HOUR }, lobby: { away: 2 * HOUR, idle: 12 * HOUR },
  over: { away: 2 * HOUR, idle: 12 * HOUR }, playing: { away: 48 * HOUR, idle: 48 * HOUR },
};
const stage = (r) => (r.game ? (r.game.phase === 'over' ? 'over' : 'playing') : r.players.length ? 'lobby' : 'empty');
const same = (a, b) => typeof a === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const bad = (m) => { throw new GameError(m); };

export class Rooms {
  constructor({ dataDir, auctionMs = 15000, claimMs = 20000, minuteMs = 60e3, animate = true, maxRooms = MAX_ROOMS, rng = fair }) {
    Object.assign(this, { dataDir, auctionMs, claimMs, minuteMs, animate, maxRooms, rng, rooms: new Map(), writes: new Map() });
  }

  async load() {
    await mkdir(this.dataDir, { recursive: true });
    for (const f of await readdir(this.dataDir)) {
      if (!/^[A-Z]{4}\.json$/.test(f)) continue;
      try {
        const saved = JSON.parse(await readFile(path.join(this.dataDir, f), 'utf8'));
        const room = { sound: { ...SOUND }, autoEnd: 0, ...saved, sockets: new Set(), skip: new Set(), gone: {} };
        for (const p of room.players) room.gone[p.id] = Date.now();
        this.rooms.set(room.code, room);
        this.arm(room);
      } catch (e) { console.error(`No se pudo recuperar la sala ${f}:`, e.message); }
    }
  }

  sweep(now = Date.now()) {
    for (const r of this.rooms.values()) {
      if (this.closesIn(r, now) <= 0) this.shut(r, 'La sala se ha cerrado por falta de actividad.');
    }
  }
  closesIn(r, now = Date.now()) {
    const { away, idle } = IDLE[stage(r)];
    return r.sockets.size ? r.touched + idle - now : Math.max(r.touched, r.leftAt ?? 0) + away - now;
  }
  shut(room, msg) {
    clearTimeout(room.timer); clearTimeout(room.limitTimer);
    this.rooms.delete(room.code);
    for (const c of room.sockets) { c.room = null; c.pid = null; c.send({ t: 'closed', code: room.code, msg }); }
    room.sockets.clear();
    this.queue(room.code, () => rm(path.join(this.dataDir, `${room.code}.json`), { force: true }))
      .then(() => { if (!this.rooms.has(room.code)) this.writes.delete(room.code); });
  }
  // La lista sirve para retomar o limpiar salas desde la tele: nunca lleva secretos
  list() {
    const now = Date.now();
    return [...this.rooms.values()].sort((a, b) => b.touched - a.touched).map((r) => ({
      code: r.code, stage: stage(r), players: r.players.map((p) => p.name), online: r.players.filter((p) => this.online(r, p.id)).length,
      idleMs: Math.max(0, now - r.touched), closesMs: Math.max(0, this.closesIn(r, now)),
    }));
  }
  // Cierra la tele de esa sala o quien la creó; las ajenas, solo si no hay nadie sentado con el móvil abierto
  closeRoom(conn, code) {
    const room = this.get(code);
    const own = conn.room === room && (!conn.pid || conn.pid === room.host);
    if (!own && conn.room === room) bad('Eso lo decide quien creó la sala.');
    if (!own && [...room.sockets].some((c) => c.pid)) bad('Hay gente jugando en esa sala.');
    this.shut(room, 'La sala se ha cerrado.');
  }

  // Escrituras en serie por sala y con rename: un corte de luz no deja un JSON a medias
  queue(code, job) {
    const p = (this.writes.get(code) ?? Promise.resolve()).then(job)
      .catch((e) => console.error(`Error al guardar la sala ${code}:`, e.message));
    this.writes.set(code, p);
    return p;
  }
  save(room) {
    room.touched = Date.now();
    const { code, players, host, limit, autoEnd, sound, game, endsAt, touched } = room;
    const json = JSON.stringify({ code, players, host, limit, autoEnd, sound, game, endsAt, touched });
    const file = path.join(this.dataDir, `${code}.json`);
    this.queue(code, async () => { await writeFile(`${file}.tmp`, json); await rename(`${file}.tmp`, file); });
  }

  create() {
    this.sweep();
    if (this.rooms.size >= this.maxRooms) bad('Hay demasiadas salas abiertas en este servidor.');
    let code;
    do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); while (this.rooms.has(code));
    const room = { code, players: [], host: null, limit: 0, autoEnd: 0, sound: { ...SOUND }, game: null, endsAt: null, sockets: new Set(), skip: new Set(), gone: {} };
    this.rooms.set(code, room);
    this.save(room);
    return room;
  }
  get(code) { return this.rooms.get(String(code ?? '').toUpperCase()) ?? bad('No existe esa sala. Mira el código en la tele.'); }

  online(room, id) { return [...room.sockets].some((c) => c.pid === id); }

  awayMs(room, id) { return this.online(room, id) ? 0 : Date.now() - (room.gone[id] ?? 0); }
  // Si quien creó la sala no está, su papel lo hace otra persona hasta que vuelva
  hostOf(room) {
    if (!room.host || this.awayMs(room, room.host) < AWAY.host) return room.host;
    return room.players.find((p) => this.online(room, p.id) && !room.game?.players.find((x) => x.id === p.id)?.bankrupt)?.id ?? room.host;
  }

  attach(conn, room, pid = null) {
    if (conn.room && conn.room !== room) this.detach(conn);
    Object.assign(conn, { room, pid });
    room.sockets.add(conn);
    if (pid) { room.skip.delete(pid); delete room.gone[pid]; }
    this.broadcast(room);
  }
  detach(conn) {
    const { room, pid } = conn;
    if (!room) return;
    room.sockets.delete(conn);
    if (pid && !this.online(room, pid)) {
      room.gone[pid] = Date.now();
      if (pid === room.host) setTimeout(() => this.rooms.get(room.code) === room && this.broadcast(room), AWAY.host + 100).unref();
    }
    room.leftAt = Date.now();
    conn.room = null;
    this.broadcast(room);
  }

  // Sentarse, volver con el secreto guardado o recuperar un asiento desconectado
  join(conn, { code, name, figure, id, secret, claim }) {
    const room = this.get(code);
    if (id !== undefined) {
      const p = room.players.find((x) => x.id === id);
      if (!p) bad('Ese asiento ya no existe.');
      if (claim) {
        if (this.online(room, id)) bad('Ese asiento está en uso.');
        p.secret = randomBytes(16).toString('hex');
        this.save(room);
      } else if (!same(secret, p.secret)) bad('Ese asiento ya no es tuyo.');
      this.attach(conn, room, p.id);
      return { code: room.code, id: p.id, secret: p.secret };
    }
    if (room.game) bad('La partida ya ha empezado.');
    if (room.players.length >= RULES.maxPlayers) bad('La sala está completa.');
    const clean = String(name ?? '').replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12);
    if (!clean) bad('Escribe tu nombre.');
    if (room.players.some((p) => p.name.toLowerCase() === clean.toLowerCase())) bad('Ese nombre ya está cogido.');
    if (!FIGURES.some((f) => f.id === figure)) bad('Elige una figura.');
    if (room.players.some((p) => p.figure === figure)) bad('Esa figura ya está cogida.');
    const p = { id: randomBytes(4).toString('hex'), secret: randomBytes(16).toString('hex'), name: clean, figure };
    room.players.push(p);
    room.host ??= p.id;
    this.save(room);
    this.attach(conn, room, p.id);
    return { code: room.code, id: p.id, secret: p.secret };
  }

  // Acciones de sala
  lobby(conn, a) {
    const { room, pid } = conn;
    if (!room) bad('No estás en ninguna sala.');
    if (a.type === 'sound') { // desde la propia tele o el móvil de quien creó la sala
      if (pid && pid !== this.hostOf(room)) bad('Eso lo decide quien creó la sala.');
      if (!Object.hasOwn(SOUND, a.key) || typeof a.on !== 'boolean') bad('Ajuste no válido.');
      room.sound = { ...room.sound, [a.key]: a.on };
      this.save(room);
      return this.broadcast(room);
    }
    if (!pid) bad('No estás en ninguna sala.');
    const host = () => this.hostOf(room) === pid || bad('Eso lo decide quien creó la sala.');
    if (a.type === 'autoEnd') { // también a media partida
      host();
      if (!AUTO_END.includes(a.seconds)) bad('Tiempo no válido.');
      room.autoEnd = a.seconds; this.arm(room);
    } else if (a.type === 'screen') { // cambia el tamaño en la tele cuando el mando no ayuda; no se guarda aquí
      host();
      if (![-5, 0, 5].includes(a.d)) bad('Tamaño no válido.');
      for (const c of room.sockets) if (!c.pid) c.send({ t: 'screen', d: a.d });
      return undefined;
    } else if (a.type === 'leave' && !room.game) this.remove(room, pid);
    else if (a.type === 'remove' && !room.game) { host(); this.remove(room, a.id); }
    else if (a.type === 'limit' && !room.game) {
      host();
      if (!TIME_LIMITS.includes(a.minutes)) bad('Duración no válida.');
      room.limit = a.minutes;
    } else if (a.type === 'start' && !room.game) {
      host();
      room.game = createGame({ players: room.players, timeLimit: room.limit }, this.rng);
      room.endsAt = room.limit ? Date.now() + room.limit * this.minuteMs : null;
      this.arm(room);
    } else if (a.type === 'again' && room.game?.phase === 'over') { host(); room.game = null; room.endsAt = null; this.arm(room); }
    else if (a.type === 'skip' && room.game) {
      host();
      if (!room.players.some((p) => p.id === a.id) || this.awayMs(room, a.id) < AWAY.skip) bad('Dale unos segundos para volver.');
      room.skip.add(a.id);
      return this.follow(room);
    } else if (a.type === 'kick' && room.game) {
      host();
      if (this.online(room, a.id)) bad('Solo puedes retirar a quien se ha desconectado.');
      return this.act(room, a.id, { type: 'resign' });
    } else bad('Ahora no se puede hacer eso.');
    this.save(room);
    this.broadcast(room);
  }
  remove(room, id) {
    room.players = room.players.filter((p) => p.id !== id);
    if (room.host === id) room.host = room.players[0]?.id ?? null;
    for (const c of room.sockets) {
      if (c.pid !== id) continue;
      c.send({ t: 'left' });
      room.sockets.delete(c); c.room = null; c.pid = null;
    }
  }

  act(room, pid, action) {
    if (!room.game) bad('La partida no ha empezado.');
    const { state, events } = apply(room.game, pid, action, this.rng);
    room.game = state;
    if (pid === state.turn.p) room.moves = (room.moves ?? 0) + 1; // si hace algo, su cuenta empieza de nuevo
    this.publish(room, events);
  }
  publish(room, events) {
    events.push(...this.skipAbsent(room));
    this.arm(room, this.animate ? totalMs(events) : 0);
    this.save(room);
    this.broadcast(room, events);
  }
  follow(room) { this.publish(room, []); }
  // Juega lo mínimo por quienes no están, solo si alguien pidió seguir sin ellos
  skipAbsent(room) {
    const out = [];
    for (let k = 0; k < 12 && room.skip.size; k++) {
      const g = room.game;
      if (['auction', 'claim', 'over', 'debt'].includes(g.phase)) break;
      const p = waitingOn(g).find((id) => room.skip.has(id));
      if (!p) break;
      const { state, events } = apply(g, null, { type: 'skip', p }, this.rng);
      room.game = state; out.push(...events);
    }
    return out;
  }

  // Un solo temporizador de decisión por sala; se rearma cuando cambia timerKey
  arm(room, animMs = 0) {
    const g = room.game;
    const auto = g?.phase === 'manage' && room.autoEnd ? `m${room.autoEnd}:${g.turn.n}:${room.moves ?? 0}` : null;
    const key = g && g.phase !== 'over' ? timerKey(g) ?? auto : null;
    if (key !== room.key) {
      clearTimeout(room.timer);
      room.key = key;
      room.deadline = key ? Date.now() + animMs + { a: this.auctionMs, c: this.claimMs, m: room.autoEnd * 1000 }[key[0]] : null;
      if (key) room.timer = setTimeout(() => this.system(room, 'timeout'), room.deadline - Date.now());
    }
    clearTimeout(room.limitTimer);
    if (room.endsAt && room.game?.phase !== 'over' && !room.game?.timeUp) {
      room.limitTimer = setTimeout(() => this.system(room, 'timeUp'), Math.max(0, room.endsAt - Date.now()));
    }
  }
  system(room, type) {
    try { this.act(room, null, { type }); } catch (e) { console.error(`Reloj de la sala ${room.code}:`, e.message); }
  }

  view(room) {
    return {
      code: room.code, host: this.hostOf(room), owner: room.host, limit: room.limit, autoEnd: room.autoEnd, sound: room.sound,
      players: room.players.map((p) => ({ id: p.id, name: p.name, figure: p.figure, online: this.online(room, p.id), awayMs: this.awayMs(room, p.id), skip: room.skip.has(p.id) })),
      tv: [...room.sockets].some((c) => !c.pid),
      game: room.game && publicView(room.game),
      // Tiempo restante, no hora: los relojes de tele y móvil no tienen por qué coincidir
      timerMs: room.deadline ? Math.max(0, room.deadline - Date.now()) : null,
      endsMs: room.endsAt ? Math.max(0, room.endsAt - Date.now()) : null,
    };
  }
  broadcast(room, events = []) {
    const msg = JSON.stringify({ t: 'room', room: this.view(room), events });
    for (const c of room.sockets) c.sendRaw(msg);
  }
  close() {
    for (const r of this.rooms.values()) { clearTimeout(r.timer); clearTimeout(r.limitTimer); }
    return Promise.all(this.writes.values());
  }
}
