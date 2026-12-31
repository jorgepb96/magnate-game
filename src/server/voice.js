// Voz de reserva para teles sin voz española (la misma idea que en Bingo en directo): espeak-ng, si está instalado.
import { spawn } from 'node:child_process';

const MAX_TEXT = 240; const MAX_CACHE = 200; const MAX_JOBS = 3;
const cache = new Map();
let jobs = 0;

export function speak(raw) {
  const text = String(raw).replace(/[\p{C}<>]/gu, ' ').trim();
  if (!text || text.length > MAX_TEXT) return Promise.resolve(null);
  if (cache.has(text)) return cache.get(text);
  if (jobs >= MAX_JOBS) return Promise.resolve(null); // mejor callar que ahogar el servidor
  jobs++;
  const job = new Promise((resolve) => {
    // El texto va por la entrada estándar: nunca se interpreta como opción ni pasa por un shell
    const child = spawn('espeak-ng', ['-v', 'es', '-s', '150', '-p', '45', '--stdin', '--stdout'], { stdio: ['pipe', 'pipe', 'ignore'], timeout: 5000 });
    const out = [];
    child.stdout.on('data', (d) => out.push(d));
    child.on('error', () => resolve(null));
    child.on('close', (code) => resolve(code === 0 && out.length ? Buffer.concat(out) : null));
    child.stdin.on('error', () => {});
    child.stdin.end(text);
  }).finally(() => { jobs--; });
  cache.set(text, job);
  job.then((wav) => { if (!wav) cache.delete(text); });
  if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
  return job;
}
