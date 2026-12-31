// Abre una sala sin tele e imprime su código: node test-support/room.js [url]
import WebSocket from 'ws';
const ws = new WebSocket(process.argv[2] ?? 'ws://localhost:8080/ws');
ws.on('open', () => ws.send('{"t":"tv"}'));
ws.on('message', (d) => { const m = JSON.parse(d); if (m.t !== 'room') return; console.log(m.room.code); ws.close(); });
