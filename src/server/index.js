import http from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { WebSocketServer } from 'ws';
import { GameError } from '../engine/engine.js';
import { Rooms } from './rooms.js';
import { speak } from './voice.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};
const PAGES = { '/': 'public/index.html', '/tv': 'public/tv.html' };
const FONTS = {
  '/fonts/bungee.woff2': 'node_modules/@fontsource/bungee/files/bungee-latin-400-normal.woff2',
  '/fonts/sofia.woff2': 'node_modules/@fontsource-variable/sofia-sans-condensed/files/sofia-sans-condensed-latin-wght-normal.woff2',
};
const VENDOR = Object.fromEntries(['three.module.js', 'three.core.js'].map((f) => [`/vendor/${f}`, `node_modules/three/build/${f}`]));
const HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws: wss:; base-uri 'none'; form-action 'self'",
};

function resolveFile(p) {
  if (PAGES[p]) return path.join(ROOT, PAGES[p]);
  if (FONTS[p] ?? VENDOR[p]) return path.join(ROOT, FONTS[p] ?? VENDOR[p]);
  for (const [prefix, dir] of [['/engine/', 'src/engine'], ['/', 'public']]) {
    if (!p.startsWith(prefix)) continue;
    const base = path.join(ROOT, dir);
    const file = path.join(base, p.slice(prefix.length));
    return file.startsWith(base + path.sep) ? file : null;
  }
  return null;
}

export async function startServer({
  port = Number(process.env.PORT ?? 8080), dataDir = process.env.DATA_DIR ?? path.join(ROOT, 'data'),
  publicUrl = process.env.PUBLIC_URL ?? '', lanUrl = process.env.LAN_URL ?? '', burst = 40, quiet = false, ...opts
} = {}) {
  // Registro mínimo para diagnosticar «el móvil no carga»: qué aparato llega y a qué dirección. Sin nombres ni IP.
  const device = (req) => (/(iPhone|iPad|Android TV|Android|Macintosh|Windows|Linux)/.exec(req.headers['user-agent'] ?? '')?.[1] ?? 'desconocido');
  const note = (what, req) => { if (!quiet) console.log(`${new Date().toISOString().slice(11, 19)} ${what} · ${device(req)} · ${String(req.headers.host ?? '').replace(/[^\w.:[\]-]/g, '').slice(0, 60)}`); };
  const rooms = new Rooms({ dataDir, ...opts });
  await rooms.load();

  // Huella de lo que ejecutan las pantallas: tras una actualización, se recargan solas al reconectar
  const hash = createHash('sha1');
  for (const dir of ['public', 'src/engine']) for (const f of (await readdir(path.join(ROOT, dir))).sort()) hash.update(await readFile(path.join(ROOT, dir, f)));
  const version = hash.digest('hex').slice(0, 10);

  const server = http.createServer(async (req, res) => {
    const send = (code, body, type = 'text/plain; charset=utf-8', extra = {}) => {
      res.writeHead(code, { ...HEADERS, 'Content-Type': type, ...extra });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    try {
      if (!['GET', 'HEAD'].includes(req.method)) return send(405, 'Método no permitido');
      const url = new URL(req.url, 'http://x');
      const p = decodeURIComponent(url.pathname);
      if (p === '/health') return send(200, 'ok');
      if (p === '/config') return send(200, JSON.stringify({ publicUrl, lanUrl }), 'application/json', { 'Cache-Control': 'no-store' });
      if (p === '/voz.wav') {
        const wav = await speak(url.searchParams.get('t') ?? '');
        return wav ? send(200, wav, 'audio/wav', { 'Cache-Control': 'private, max-age=3600' }) : send(404, 'Sin voz');
      }
      if (p === '/qr.svg') {
        const text = url.searchParams.get('t') ?? '';
        if (!text || text.length > 300) return send(400, 'QR no válido');
        const svg = await QRCode.toString(text, { type: 'svg', margin: 2, color: { dark: '#0F2A5F', light: '#FFFFFF' } });
        return send(200, svg, TYPES['.svg']);
      }
      if (PAGES[p]) note(p === '/tv' ? 'abre la tele' : 'abre el móvil', req);
      const file = resolveFile(p);
      const info = file && await stat(file).catch(() => null);
      if (!info?.isFile()) return send(404, 'No encontrado');
      const etag = `"${info.size}-${Math.trunc(info.mtimeMs)}"`;
      const extra = { ETag: etag, 'Cache-Control': p.startsWith('/fonts/') ? 'public, max-age=604800' : 'no-cache' };
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ...HEADERS, ...extra }); return res.end(); }
      res.writeHead(200, { ...HEADERS, ...extra, 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Content-Length': info.size });
      if (req.method === 'HEAD') return res.end();
      createReadStream(file).on('error', () => res.destroy()).pipe(res);
    } catch (e) {
      if (e instanceof URIError) return send(400, 'Ruta no válida');
      console.error(e);
      if (!res.headersSent) send(500, 'Error interno'); else res.destroy();
    }
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  wss.on('connection', (ws, req) => {
    note('conecta', req);
    const conn = {
      room: null, pid: null,
      sendRaw: (s) => ws.readyState === 1 && ws.send(s),
      send: (o) => conn.sendRaw(JSON.stringify(o)),
    };
    conn.send({ t: 'hello', v: version });
    let budget = burst;
    ws.alive = true;
    ws.refill = () => { budget = burst; };
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => rooms.detach(conn));
    ws.on('message', (data) => {
      if (--budget < 0) return conn.send({ t: 'error', msg: 'Demasiado rápido: espera un momento.' });
      let m;
      try { m = JSON.parse(data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      try {
        if (m.t === 'ping') conn.send({ t: 'pong' });
        else if (m.t === 'tv') rooms.attach(conn, m.code ? rooms.get(m.code) : rooms.create());
        else if (m.t === 'peek') conn.send({ t: 'peek', room: rooms.view(rooms.get(m.code)) });
        else if (m.t === 'join') conn.send({ t: 'joined', ...rooms.join(conn, m) });
        else if (m.t === 'rooms') conn.send({ t: 'rooms', list: rooms.list() });
        else if (m.t === 'close') { rooms.closeRoom(conn, m.code); conn.send({ t: 'rooms', list: rooms.list() }); } else if (m.t === 'lobby') rooms.lobby(conn, m.a ?? {});
        else if (m.t === 'act') {
          if (!conn.room || !conn.pid) throw new GameError('No estás en ninguna sala.');
          rooms.act(conn.room, conn.pid, m.a);
        }
      } catch (e) {
        if (!(e instanceof GameError)) console.error(e);
        conn.send({ t: 'error', re: m.t, msg: e instanceof GameError ? e.message : 'Algo ha fallado en el servidor.' });
      }
    });
  });
  // Detecta móviles que se van sin despedirse
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false; ws.refill(); ws.ping();
    }
  }, 10000);

  const cleaner = setInterval(() => rooms.sweep(), 60e3);

  await new Promise((ok, ko) => { server.once('error', ko); server.listen(port, ok); });
  const close = async () => {
    clearInterval(beat); clearInterval(cleaner);
    for (const ws of wss.clients) ws.terminate();
    wss.close();
    await new Promise((ok) => { server.close(ok); server.closeAllConnections(); });
    await rooms.close();
  };
  return { port: server.address().port, rooms, close };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { port, close } = await startServer();
  console.log(`MAGNATE en marcha. Tele: ${process.env.PUBLIC_URL || process.env.LAN_URL || 'http://IP-DE-ESTE-EQUIPO:' + port}/tv`);
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => close().then(() => process.exit(0)));
}
