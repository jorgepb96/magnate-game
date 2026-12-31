// Versión de src/server/platform.js para la app: guarda en la tele a través de Java
const app = window.MagnateHost;
export const hex = (bytes) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
export function int(max) {
  const top = Math.floor(2 ** 32 / max) * max; const one = new Uint32Array(1);
  do crypto.getRandomValues(one); while (one[0] >= top); // sin sesgo
  return one[0] % max;
}
export function same(a, b) {
  if (typeof a !== 'string' || a.length !== b.length) return false;
  let d = 0; for (let k = 0; k < a.length; k++) d |= a.charCodeAt(k) ^ b.charCodeAt(k);
  return d === 0;
}
export async function openStore() {
  return {
    list: async () => JSON.parse(app.list()), read: async (code) => app.read(code),
    write: async (code, json) => { if (!app.write(code, json)) throw new Error('no hay espacio'); }, remove: async (code) => app.remove(code),
  };
}
