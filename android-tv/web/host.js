// El servidor de MAGNATE dentro de la tele: mismas salas que en Docker; Java pone la red y los archivos
import { connect } from './protocol.js';
import { svg } from './qr.js';
import { Rooms } from './rooms.js';

const app = window.MagnateHost; const version = app.version(); const links = new Map();
const rooms = new Rooms({});
await rooms.load();
window.hostOpen = (id) => links.set(id, connect(rooms, (text) => app.send(id, text), { version }));
window.hostHear = (id, text) => links.get(id)?.hear(text);
window.hostShut = (id) => { links.get(id)?.leave(); links.delete(id); };
window.hostQr = (id, text) => { let s = ''; try { s = svg(text, { margin: 2, color: { dark: '#0F2A5F', light: '#FFFFFF' } }); } catch { /* texto demasiado largo */ } app.qrDone(id, s); };
setInterval(() => { for (const l of links.values()) l.refill(); }, 10e3);
setInterval(() => rooms.sweep(), 60e3);
app.ready();
