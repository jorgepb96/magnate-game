// Lo único que las salas necesitan del sistema. La app de la tele trae su propia versión (android-tv/web/platform.js).
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const hex = (bytes) => randomBytes(bytes).toString('hex');
export const int = (max) => randomInt(max);
export const same = (a, b) => typeof a === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function openStore(dir) {
  await mkdir(dir, { recursive: true });
  const file = (code) => path.join(dir, `${code}.json`);
  return {
    list: async () => (await readdir(dir)).filter((f) => /^[A-Z]{4}\.json$/.test(f)).map((f) => f.slice(0, 4)),
    read: (code) => readFile(file(code), 'utf8'),
    // Con rename, un corte de luz no deja un JSON a medias
    write: async (code, json) => { await writeFile(`${file(code)}.tmp`, json); await rename(`${file(code)}.tmp`, file(code)); },
    remove: (code) => rm(file(code), { force: true }),
  };
}
