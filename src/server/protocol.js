// Lo que se dicen el servidor y cada pantalla, sin saber por dónde viaja: WebSocket de Node o la app de la tele.
import { GameError } from '../engine/engine.js';

export function connect(rooms, sendRaw, { version, burst = 40 } = {}) {
  const conn = { room: null, pid: null, sendRaw, send: (o) => sendRaw(JSON.stringify(o)) };
  let budget = burst;
  conn.send({ t: 'hello', v: version });
  return {
    refill() { budget = burst; },
    leave() { rooms.detach(conn); },
    hear(data) {
      if (--budget < 0) return conn.send({ t: 'error', msg: 'Demasiado rápido: espera un momento.' });
      let m;
      try { m = JSON.parse(data); } catch { return undefined; }
      if (!m || typeof m !== 'object') return undefined;
      try {
        if (m.t === 'ping') conn.send({ t: 'pong' });
        else if (m.t === 'tv') rooms.attach(conn, m.code ? rooms.get(m.code) : rooms.create());
        else if (m.t === 'peek') conn.send({ t: 'peek', room: rooms.view(rooms.get(m.code)) });
        else if (m.t === 'join') conn.send({ t: 'joined', ...rooms.join(conn, m) });
        else if (m.t === 'rooms') conn.send({ t: 'rooms', list: rooms.list() });
        else if (m.t === 'close') { rooms.closeRoom(conn, m.code); conn.send({ t: 'rooms', list: rooms.list() }); }
        else if (m.t === 'lobby') rooms.lobby(conn, m.a ?? {});
        else if (m.t === 'act') {
          if (!conn.room || !conn.pid) throw new GameError('No estás en ninguna sala.');
          rooms.act(conn.room, conn.pid, m.a);
        }
      } catch (e) {
        if (!(e instanceof GameError)) console.error(e);
        conn.send({ t: 'error', re: m.t, msg: e instanceof GameError ? e.message : 'Algo ha fallado en el servidor.' });
      }
      return undefined;
    },
  };
}
