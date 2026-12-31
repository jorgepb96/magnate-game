// Escena 3D de la tele. Solo dibuja y anima; no sabe nada de reglas ni de red.
import * as THREE from '/vendor/three.module.js';
import { BOARD, FIGURES, GROUPS, NOTES, money } from '/engine/board.js';
import { rentFor } from '/engine/rules.js';
import { FIGURE_PATHS, ICONS } from './icons.js';

const C = 2; const CW = 1.45; const CD = 1; // esquina, ancho de casilla frontal, fondo de casilla lateral
const W = C * 2 + CW * 9; const D = C * 2 + CD * 9;
const BAND = 0.42; const TOP = 0.36;
const COBALT = '#14337A'; const INK = '#0F2A5F'; const GLAZE = '#F5F6EF'; const YELLOW = '#FFC72C';
const { sin, cos, PI, min, max, round, random } = Math;

// Casillas en el sentido clásico: Salida delante a la derecha y se avanza hacia la izquierda
export function cellRect(i) {
  const R = W / 2; const F = D / 2; const k = i % 10;
  if (i === 0) return { x: R - C / 2, z: F - C / 2, w: C, d: C, side: 'corner' };
  if (i === 10) return { x: -R + C / 2, z: F - C / 2, w: C, d: C, side: 'corner' };
  if (i === 20) return { x: -R + C / 2, z: -F + C / 2, w: C, d: C, side: 'corner' };
  if (i === 30) return { x: R - C / 2, z: -F + C / 2, w: C, d: C, side: 'corner' };
  if (i < 10) return { x: R - C - CW * (k - 0.5), z: F - C / 2, w: CW, d: C, side: 'front' };
  if (i < 20) return { x: -R + C / 2, z: F - C - CD * (k - 0.5), w: C, d: CD, side: 'left' };
  if (i < 30) return { x: -R + C + CW * (k - 0.5), z: -F + C / 2, w: CW, d: C, side: 'back' };
  return { x: R - C / 2, z: -F + C + CD * (k - 0.5), w: C, d: CD, side: 'right' };
}

const mix = (a, b, t) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
function paint(g, paths, box, x, y, size, color) {
  g.save(); g.translate(x, y); g.scale(size / box, size / box); g.fillStyle = color;
  paths.forEach((d) => g.fill(new Path2D(d), 'evenodd')); g.restore();
}
function fitText(g, text, cx, cy, width, lines, size, { weight = 760, family = 'Sofia', color = INK, lead = 0.98 } = {}) {
  let out;
  for (; ; size -= 2) {
    g.font = `${weight} ${size}px ${family}`;
    out = ['']; 
    for (const w of text.split(' ')) {
      const t = `${out.at(-1)} ${w}`.trim();
      if (g.measureText(t).width <= width || !out.at(-1)) out[out.length - 1] = t; else out.push(w);
    }
    if (size < 20 || (out.length <= lines && out.every((l) => g.measureText(l).width <= width))) break;
  }
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  out.forEach((l, k) => g.fillText(l, cx, cy + (k - (out.length - 1) / 2) * size * lead));
}
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };

export async function createScene(host, { low = false } = {}) {
  await Promise.all([document.fonts.load('40px Bungee'), document.fonts.load('700 40px Sofia')]);
  const renderer = new THREE.WebGLRenderer({ antialias: !low, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = low ? THREE.BasicShadowMap : THREE.PCFShadowMap;
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1D110B');
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 1, 120);
  const aniso = min(low ? 8 : 16, renderer.capabilities.getMaxAnisotropy());
  const texOf = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; };

  // ---------- luz: lámpara cálida sobre la mesa y reflejos de estudio ----------
  if (!low) {
    const env = new THREE.Scene(); env.background = new THREE.Color('#3A3028');
    const panel = (x, y, z, w, h, color, k) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
    };
    panel(0, 9, -3, 9, 5, '#FFF1DC', 7); panel(-9, 5, 3, 4, 7, '#BFD6FF', 2.5); panel(9, 4, 2, 3, 6, '#FFD9A8', 2.5);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(env, 0.04).texture; scene.environmentIntensity = 0.55; pm.dispose();
  }
  const lamp = new THREE.SpotLight('#FFEBD0', 740, 70, 0.62, 0.75, 1.7);
  lamp.position.set(-9, 21, 9); lamp.target.position.set(0, 0, 0.5);
  lamp.castShadow = true; lamp.shadow.mapSize.set(low ? 1024 : 4096, low ? 1024 : 4096);
  lamp.shadow.camera.near = 8; lamp.shadow.camera.far = 40; lamp.shadow.bias = -0.0004; lamp.shadow.normalBias = 0.02; lamp.shadow.radius = 5;
  scene.add(lamp, lamp.target, new THREE.HemisphereLight('#DCE6FF', '#4A2C1A', low ? 1.5 : 0.55));

  // Reflejos y sombras suaves cuestan 100 ms por imagen en la gráfica de una tele (Mali-G52); sin ellos, 35
  const std = (color, { roughness = 0.45, metalness = 0, ...o } = {}) => (low ? new THREE.MeshLambertMaterial({ color, ...o }) : new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o }));
  const BRASS = std('#D9A441', { metalness: 1, roughness: 0.28 });
  const mesh = (geo, mat, x = 0, y = 0, z = 0, parent = null) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    parent?.add(m); return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (a, b, h, n = 32) => new THREE.CylinderGeometry(a, b, h, n);
  function roundBox(w, h, d, r) { // bisel real para que la luz dibuje el canto
    const s = new THREE.Shape(); const x = w / 2 - r; const y = d / 2 - r;
    s.absarc(x, y, r, 0, PI / 2); s.absarc(-x, y, r, PI / 2, PI); s.absarc(-x, -y, r, PI, PI * 1.5); s.absarc(x, -y, r, PI * 1.5, PI * 2);
    const b = min(r, h / 2) * 0.5;
    const g = new THREE.ExtrudeGeometry(s, { depth: h - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 4, curveSegments: 6 });
    g.rotateX(-PI / 2); g.translate(0, -h / 2 + b, 0); return g;
  }

  // Funde las piezas de un grupo en una malla por material: muchas menos llamadas de dibujo
  function bake(o) {
    o.updateMatrixWorld(true);
    const inv = o.matrixWorld.clone().invert(); const by = new Map(); const keep = [];
    const visit = (n) => {
      if (n.name === 'aspas') { keep.push(n); return; }
      if (n.isMesh) { if (!by.has(n.material)) by.set(n.material, []); by.get(n.material).push((n.geometry.index ? n.geometry.toNonIndexed() : n.geometry.clone()).applyMatrix4(inv.clone().multiply(n.matrixWorld))); }
      n.children.forEach(visit);
    };
    o.children.forEach(visit); o.clear(); keep.forEach((k) => { bake(k); o.add(k); });
    for (const [mat, list] of by) {
      const g = new THREE.BufferGeometry();
      for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
        const a = new Float32Array(list.reduce((t, x) => t + x.attributes.position.count, 0) * size); let k = 0;
        for (const x of list) { a.set(x.attributes[name].array, k); k += x.attributes[name].array.length; }
        g.setAttribute(name, new THREE.BufferAttribute(a, size));
      }
      list.forEach((x) => x.dispose()); mesh(g, mat, 0, 0, 0, o);
    }
    return o;
  }

  // ---------- mesa de nogal ----------
  {
    const [c, g] = canvas(2048, 2048);
    for (let p = 0; p < 8; p++) {
      const y = p * 256; const base = mix('#5A3521', '#3C2114', random());
      g.fillStyle = base; g.fillRect(0, y, 2048, 256);
      g.save(); g.beginPath(); g.rect(0, y, 2048, 256); g.clip();
      const knot = random() * 2048; const ky = y + 60 + random() * 130;
      for (let k = 0; k < 90; k++) {
        const y0 = y + random() * 256;
        g.strokeStyle = random() < 0.6 ? `rgba(28,13,6,${0.08 + random() * 0.22})` : `rgba(168,108,66,${0.05 + random() * 0.12})`;
        g.lineWidth = 0.6 + random() * 2.6; g.beginPath();
        for (let x = 0; x <= 2048; x += 32) {
          const bend = 26 * Math.exp(-(((x - knot) / 190) ** 2)) * Math.sign(y0 - ky);
          g.lineTo(x, y0 + sin(x / 330 + p * 2 + y0 / 60) * 6 + bend);
        }
        g.stroke();
      }
      g.restore();
      g.fillStyle = 'rgba(12,5,2,.75)'; g.fillRect(0, y, 2048, 3); g.fillStyle = 'rgba(210,150,100,.14)'; g.fillRect(0, y + 3, 2048, 2);
    }
    const t = texOf(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1.5);
    const table = mesh(new THREE.PlaneGeometry(64, 44), std('#FFFFFF', { map: t, roughness: 0.42 }), 0, 0, -2, scene);
    table.rotation.x = -PI / 2; table.castShadow = false;
  }

  // ---------- tablero ----------
  mesh(roundBox(W + 0.62, 0.3, D + 0.62, 0.22), std(COBALT, { roughness: 0.25 }), 0, 0.16, 0, scene);
  mesh(roundBox(W + 0.26, 0.1, D + 0.26, 0.1), BRASS, 0, 0.28, 0, scene);
  const flat = (w, d, mat, x, y, z) => { const m = mesh(new THREE.PlaneGeometry(w, d), mat, x, y, z, scene); m.rotation.x = -PI / 2; m.castShadow = false; return m; };
  {
    const u = 150; const w = W - C * 2; const d = D - C * 2;
    const [c, g] = canvas(round(w * u), round(d * u));
    g.fillStyle = COBALT; g.fillRect(0, 0, c.width, c.height);
    // Azulejo: cuartos de círculo enfrentados, dos tonos más de cobalto
    const n = 12; const m = 8; const tw = c.width / n; const th = c.height / m;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      g.save(); g.translate(i * tw, j * th); g.beginPath(); g.rect(0, 0, tw, th); g.clip();
      g.fillStyle = '#1B4193';
      for (const [x, y] of ((i + j) % 2 ? [[0, 0], [tw, th]] : [[tw, 0], [0, th]])) { g.beginPath(); g.ellipse(x, y, tw * 0.72, th * 0.72, 0, 0, PI * 2); g.fill(); }
      g.strokeStyle = '#3C67C4'; g.lineWidth = 3;
      for (const [x, y] of ((i + j) % 2 ? [[0, 0], [tw, th]] : [[tw, 0], [0, th]])) for (const r of [0.72, 0.56]) { g.beginPath(); g.ellipse(x, y, tw * r, th * r, 0, 0, PI * 2); g.stroke(); }
      g.strokeStyle = 'rgba(8,24,66,.55)'; g.lineWidth = 3; g.strokeRect(0, 0, tw, th); g.restore();
    }
    // Cartela del nombre
    const lw = 1130; const lh = 250; const lx = (c.width - lw) / 2; const ly = c.height * 0.2;
    rr(g, lx, ly, lw, lh, 46); g.fillStyle = GLAZE; g.fill(); g.lineWidth = 10; g.strokeStyle = YELLOW; g.stroke();
    rr(g, lx + 20, ly + 20, lw - 40, lh - 40, 32); g.lineWidth = 5; g.strokeStyle = COBALT; g.stroke();
    g.font = '178px Bungee'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = COBALT;
    g.fillText('MAGNATE', c.width / 2, ly + lh / 2 + 8);
    g.strokeStyle = YELLOW; g.lineWidth = 8; g.strokeRect(22, 22, c.width - 44, c.height - 44);
    flat(w, d, std('#FFFFFF', { map: texOf(c), roughness: 0.22 }), 0, TOP - 0.012, 0);
  }

  const PX = low ? 280 : 320;
  const cells = BOARD.map((_, i) => {
    const r = cellRect(i);
    const [c, g] = canvas(round(r.w * PX), round(r.d * PX));
    const map = texOf(c);
    flat(r.w, r.d, std('#FFFFFF', { map, roughness: 0.3 }), r.x, TOP, r.z);
    return { ...r, c, g, map, key: null };
  });
  const cornerIcon = { go: 'salida', free: 'banco', gotojail: 'silbato' };
  function drawCell(i, own) {
    const cell = cells[i]; const { g } = cell; const b = BOARD[i];
    g.setTransform(PX / 320, 0, 0, PX / 320, 0, 0);
    const w = cell.w * 320; const h = cell.d * 320; const bw = BAND * 320;
    const bg = own?.mortgaged ? '#C6C8C4' : own?.owner ? mix(GLAZE, own.color, 0.3) : GLAZE;
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const vertical = cell.side === 'front' || cell.side === 'back';
    if (cell.side === 'corner') {
      if (b.type === 'jail') {
        g.fillStyle = '#F18A22'; g.fillRect(w * 0.32, 0, w * 0.68, h * 0.68);
        paint(g, ICONS.rejas, 24, w * 0.46, h * 0.07, h * 0.4, INK);
        fitText(g, 'CÁRCEL', w * 0.66, h * 0.58, w * 0.6, 1, 74, { family: 'Bungee', weight: 400 });
        fitText(g, 'Solo de visita', w * 0.5, h * 0.84, w * 0.9, 1, 78);
      } else {
        const tone = { go: YELLOW, free: '#BFE3D0', gotojail: '#F7C7B0' }[b.type];
        g.fillStyle = tone; g.beginPath(); g.arc(w / 2, h * 0.39, h * 0.31, 0, PI * 2); g.fill();
        paint(g, ICONS[cornerIcon[b.type]], 24, w / 2 - h * 0.18, h * 0.21, h * 0.36, INK);
        fitText(g, b.name.toUpperCase(), w / 2, h * 0.8, w * 0.92, 1, 92, { family: 'Bungee', weight: 400 });
        if (b.type === 'go') fitText(g, 'Cobra 200 € al pasar', w / 2, h * 0.93, w * 0.9, 1, 54);
      }
    } else {
      // Zona útil: todo menos la banda de color, que mira al centro
      let x = 0; let y = 0; let fw = w; let fh = h;
      if (b.group) {
        g.fillStyle = GROUPS[b.group].color;
        if (cell.side === 'front') { g.fillRect(0, 0, w, bw); y = bw; fh -= bw; }
        if (cell.side === 'back') { g.fillRect(0, h - bw, w, bw); fh -= bw; }
        if (cell.side === 'left') { g.fillRect(w - bw, 0, bw, h); fw -= bw; }
        if (cell.side === 'right') { g.fillRect(0, 0, bw, h); x = bw; fw -= bw; }
        const ic = b.type === 'rail' ? 'tren' : b.icon;
        if (ic) {
          const bx = { front: w / 2, back: w / 2, left: w - bw / 2, right: bw / 2 }[cell.side];
          const by = { front: bw / 2, back: h - bw / 2, left: h / 2, right: h / 2 }[cell.side];
          paint(g, ICONS[ic], 24, bx - 50, by - 50, 100, GROUPS[b.group].ink);
        }
      }
      const cx = x + fw / 2;
      if (b.type === 'card' || b.type === 'tax') {
        const col = b.type === 'tax' ? INK : b.deck === 'azar' ? '#E4572E' : '#17805A';
        const ic = b.type === 'tax' ? (b.amount === 100 ? 'lujo' : 'impuesto') : b.deck;
        if (vertical) {
          paint(g, ICONS[ic], 24, cx - 120, h * 0.12, 240, col);
          fitText(g, b.type === 'card' ? b.name.toUpperCase() : b.name, cx, h * 0.66, fw - 40, 3, b.type === 'card' ? 104 : 74, b.type === 'card' ? { family: 'Bungee', weight: 400, color: col } : {});
        } else {
          paint(g, ICONS[ic], 24, 50, h / 2 - 95, 190, col);
          fitText(g, b.type === 'card' ? b.name.toUpperCase() : b.name, 440, h / 2, 360, 2, b.type === 'card' ? 100 : 72, b.type === 'card' ? { family: 'Bungee', weight: 400, color: col } : {});
        }
        if (b.type === 'tax') fitText(g, money(b.amount), cx, h * 0.89, fw, 1, 90, { weight: 850 });
      } else {
        const foot = vertical ? 128 : 104;
        fitText(g, b.name, cx, y + (fh - foot) / 2 + 6, fw - 22, vertical ? 3 : 2, vertical ? 98 : 88);
        const fy = y + fh - foot;
        if (own?.owner) {
          g.fillStyle = own.mortgaged ? '#6C706E' : own.color; g.fillRect(x, fy, fw, foot);
          paint(g, FIGURE_PATHS[own.figure], 48, x + 18, fy + foot / 2 - 42, 84, '#FFFFFF');
          fitText(g, own.mortgaged ? 'Hipoteca' : own.rent, x + 100 + (fw - 110) / 2, fy + foot / 2 + 4, fw - 116, 1, 92, { color: '#FFFFFF', weight: 850 });
        } else fitText(g, money(b.price), cx, fy + foot / 2, fw, 1, 94, { weight: 850 });
      }
    }
    g.strokeStyle = INK; g.lineWidth = 7; g.strokeRect(0, 0, w, h);
    cell.map.needsUpdate = true;
  }

  // Lengüeta de esmalte que asoma del canto: a quién pertenece, visto desde el sofá
  const tabs = {};
  function syncTab(i, own) {
    const r = cells[i];
    if (!own?.owner) { if (tabs[i]) { scene.remove(tabs[i]); delete tabs[i]; } return; }
    if (!tabs[i]) {
      const v = r.side === 'front' || r.side === 'back';
      const t = mesh(roundBox(v ? CW - 0.2 : 0.42, 0.26, v ? 0.42 : CD - 0.16, 0.08), std('#FFFFFF', { roughness: 0.2 }), r.x, 0.4, r.z, scene);
      if (r.side === 'front') t.position.z += C / 2 + 0.17; if (r.side === 'back') t.position.z -= C / 2 + 0.17;
      if (r.side === 'left') t.position.x -= C / 2 + 0.17; if (r.side === 'right') t.position.x += C / 2 + 0.17;
      tabs[i] = t;
    }
    tabs[i].material.color.set(own.mortgaged ? '#7B7F7D' : own.color);
  }

  // ---------- edificios: casa encalada con teja, hotel con azotea ----------
  const roofGeo = (w, h, d) => {
    const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2); return g;
  };
  const M = { wall: std('#FBF7EC'), roof: std('#D0562F'), door: std('#1B4193'), glass: std('#FFD76A', { emissive: '#FFB52E', emissiveIntensity: 0.7 }), hotel: std('#2553B5', { roughness: 0.25 }) };
  const G = { wall: box(0.23, 0.2, 0.25), roof: roofGeo(0.3, 0.15, 0.3), door: box(0.07, 0.11, 0.01), chim: box(0.04, 0.1, 0.04), hw: box(0.72, 0.6, 0.32), ht: box(0.78, 0.05, 0.38), hp: box(0.3, 0.18, 0.22), win: box(0.08, 0.09, 0.01) };
  let houseM; let hotelM; // se modelan una vez y se clonan
  const house = () => (houseM ??= makeHouse()).clone(); const hotel = () => (hotelM ??= makeHotel()).clone();
  function makeHouse() {
    const o = new THREE.Group();
    mesh(G.wall, M.wall, 0, 0.1, 0, o); mesh(G.roof, M.roof, 0, 0.2, 0, o); mesh(G.door, M.door, 0, 0.055, 0.126, o); mesh(G.chim, M.wall, 0.07, 0.29, -0.05, o);
    return bake(o);
  }
  function makeHotel() {
    const o = new THREE.Group();
    mesh(G.hw, M.hotel, 0, 0.3, 0, o); mesh(G.ht, BRASS, 0, 0.62, 0, o); mesh(G.hp, M.wall, 0, 0.73, 0, o);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) mesh(G.win, M.glass, -0.255 + k * 0.17, 0.14 + r * 0.17, 0.161, o);
    return bake(o);
  }
  const builds = {};
  function syncBuild(i, level, animate) {
    const was = builds[i];
    if ((was?.level ?? 0) === level) return;
    if (was) scene.remove(was.o);
    delete builds[i];
    if (!level) return;
    const r = cells[i]; const o = new THREE.Group();
    const v = r.side === 'front' || r.side === 'back';
    const off = C / 2 - BAND / 2;
    o.position.set(r.x + ({ left: off, right: -off }[r.side] ?? 0), TOP, r.z + ({ front: -off, back: off }[r.side] ?? 0));
    if (level === 5) { const h = hotel(); if (!v) h.scale.set(0.56, 1, 1.5); o.add(h); } else {
      for (let k = 0; k < level; k++) {
        const h = house(); const p = k - (level - 1) / 2;
        if (v) { h.scale.setScalar(1.25); h.position.x = p * 0.36; } else { h.scale.setScalar(0.95); h.position.z = p * 0.245; }
        o.add(h);
      }
    }
    scene.add(o); builds[i] = { o, level };
    if (animate) tween(420, (t) => o.scale.set(1, max(0.01, 1 + 1.7 * (t - 1) ** 3 + 0.7 * (t - 1) ** 2), 1), (t) => t);
  }

  // ---------- fichas ----------
  const models = {
    globo(m) {
      const s = mesh(new THREE.SphereGeometry(0.3, 32, 24), m.a, 0, 0.78, 0); s.scale.y = 1.1;
      const parts = [s];
      for (let k = 0; k < 4; k++) { const b = mesh(new THREE.TorusGeometry(0.303, 0.016, 8, 40), m.w, 0, 0.78, 0); b.scale.y = 1.1; b.rotation.y = (k * PI) / 4; parts.push(b); }
      parts.push(mesh(cyl(0.12, 0.05, 0.14), m.a, 0, 0.46, 0), mesh(cyl(0.1, 0.08, 0.14, 16), BRASS, 0, 0.22, 0));
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) parts.push(mesh(cyl(0.008, 0.008, 0.2, 6), BRASS, x * 0.06, 0.36, z * 0.06));
      return parts;
    },
    faro(m) {
      const parts = [];
      for (let k = 0; k < 4; k++) parts.push(mesh(cyl(0.2 - (k + 1) * 0.025, 0.2 - k * 0.025, 0.16), k % 2 ? m.w : m.a, 0, 0.2 + k * 0.16, 0));
      parts.push(mesh(cyl(0.16, 0.16, 0.035), BRASS, 0, 0.78, 0), mesh(cyl(0.075, 0.075, 0.13), M.glass, 0, 0.86, 0), mesh(new THREE.ConeGeometry(0.12, 0.14, 24), m.a, 0, 0.99, 0));
      return parts;
    },
    molino(m) {
      const parts = [mesh(cyl(0.15, 0.22, 0.55), m.w, 0, 0.4, 0), mesh(new THREE.ConeGeometry(0.2, 0.22, 24), m.a, 0, 0.78, 0)];
      const s = new THREE.Group(); s.position.set(0, 0.68, 0.21); s.name = 'aspas';
      for (let k = 0; k < 4; k++) { const a = new THREE.Group(); a.rotation.z = (k * PI) / 2 + 0.4; mesh(box(0.025, 0.4, 0.02), BRASS, 0, 0.2, 0, a); mesh(box(0.12, 0.3, 0.012), m.a, 0.06, 0.25, 0, a); s.add(a); }
      mesh(cyl(0.035, 0.035, 0.08, 12), BRASS, 0, 0, 0, s).rotation.x = PI / 2;
      return [...parts, s];
    },
    tranvia(m) {
      const parts = [mesh(roundBox(0.66, 0.24, 0.32, 0.08), m.a, 0, 0.32, 0), mesh(roundBox(0.62, 0.2, 0.3, 0.08), m.w, 0, 0.52, 0), mesh(roundBox(0.7, 0.07, 0.36, 0.05), m.a, 0, 0.65, 0)];
      for (let k = 0; k < 4; k++) for (const z of [-1, 1]) parts.push(mesh(box(0.1, 0.11, 0.012), M.door, -0.21 + k * 0.14, 0.53, z * 0.152));
      for (const x of [-0.18, 0.18]) for (const z of [-1, 1]) { const w = mesh(cyl(0.065, 0.065, 0.04, 20), BRASS, x, 0.18, z * 0.13); w.rotation.x = PI / 2; parts.push(w); }
      const pole = mesh(cyl(0.01, 0.01, 0.26, 6), BRASS, 0.05, 0.78, 0); pole.rotation.z = 0.7; parts.push(pole);
      return parts;
    },
    cohete(m) {
      const pts = [[0, 1.08], [0.05, 1], [0.11, 0.86], [0.155, 0.66], [0.16, 0.46], [0.12, 0.26], [0, 0.26]].map(([x, y]) => new THREE.Vector2(x, y)).reverse();
      const parts = [mesh(new THREE.LatheGeometry(pts, 32), m.w), mesh(new THREE.ConeGeometry(0.113, 0.25, 32), m.a, 0, 0.985, 0)];
      const win = mesh(new THREE.TorusGeometry(0.05, 0.018, 10, 24), BRASS, 0, 0.66, 0.152); parts.push(win);
      const fin = new THREE.ExtrudeGeometry(new THREE.Shape([[0.1, 0.5], [0.3, 0.26], [0.3, 0.12], [0.1, 0.28]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.04, bevelEnabled: false });
      for (let k = 0; k < 3; k++) { const f = mesh(fin, m.a); f.rotation.y = (k * PI * 2) / 3 + PI / 6; parts.push(f); }
      parts.push(mesh(cyl(0.09, 0.12, 0.1), BRASS, 0, 0.22, 0));
      return parts;
    },
    abanico(m) {
      const parts = []; const n = 9;
      for (let k = 0; k < n; k++) {
        const a = new THREE.Group(); a.position.set(0, 0.2, (k % 2) * 0.02); a.rotation.z = ((k - (n - 1) / 2) * 0.96 * PI) / n;
        const s = new THREE.Shape([[-0.012, 0], [0.012, 0], [0.125, 0.66], [0, 0.7], [-0.125, 0.66]].map(([x, y]) => new THREE.Vector2(x, y)));
        const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false }); mesh(g, k % 2 ? m.w : m.a, 0, 0, 0, a);
        mesh(box(0.018, 0.68, 0.032), BRASS, 0, 0.34, 0.01, a); parts.push(a);
      }
      const pin = mesh(cyl(0.045, 0.045, 0.1, 16), BRASS, 0, 0.2, 0.02); pin.rotation.x = PI / 2; parts.push(pin);
      return parts;
    },
    guitarra(m) {
      const disc = (r, y, mat, d = 0.12, z = 0) => { const o = mesh(cyl(r, r, d), mat, 0, y, z); o.rotation.x = PI / 2; return o; };
      return [disc(0.23, 0.34, m.a), disc(0.17, 0.6, m.a), disc(0.2, 0.34, m.w, 0.13), disc(0.14, 0.6, m.w, 0.13), disc(0.065, 0.5, M.door, 0.14),
        mesh(box(0.06, 0.45, 0.05), M.door, 0, 0.88, 0.05), mesh(box(0.11, 0.13, 0.05), m.a, 0, 1.12, 0.05), mesh(box(0.14, 0.025, 0.03), BRASS, 0, 0.27, 0.07), mesh(box(0.02, 0.8, 0.005), BRASS, 0, 0.68, 0.078)];
    },
    diamante(m) {
      const gem = std(m.a.color, { roughness: 0.08, metalness: 0.35, flatShading: true });
      return [mesh(cyl(0.2, 0.34, 0.15, 8), gem, 0, 0.83, 0), mesh(cyl(0.34, 0.02, 0.46, 8), gem, 0, 0.525, 0), mesh(cyl(0.03, 0.1, 0.16, 16), BRASS, 0, 0.24, 0)];
    },
  };
  const tokens = new Map(); // id -> { o, cell }
  function buildToken(figure, color) {
    const o = new THREE.Group();
    const m = { a: std(color, { roughness: 0.22, metalness: 0.1 }), w: std('#F7F3E6', { roughness: 0.3 }) };
    mesh(cyl(0.3, 0.33, 0.09, 40), m.a, 0, 0.045, 0, o); mesh(cyl(0.26, 0.29, 0.05, 40), BRASS, 0, 0.112, 0, o);
    models[figure](m).forEach((x) => o.add(x));
    return bake(o);
  }
  // Retratos de las fichas para la interfaz, renderizados con la misma luz
  const portraits = {};
  {
    const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 20); cam.position.set(1.1, 1.35, 3); cam.lookAt(0, 0.56, 0);
    const s = new THREE.Scene(); s.environment = scene.environment;
    const l = new THREE.DirectionalLight('#FFF4E0', 2.6); l.position.set(-2, 4, 4); s.add(l);
    renderer.setSize(220, 220, false); renderer.setClearColor(0, 0);
    for (const f of FIGURES) { const o = buildToken(f.id, f.color); s.add(o); renderer.render(s, cam); portraits[f.id] = renderer.domElement.toDataURL(); s.remove(o); }
  }
  function spot(i, k, n, jailed) {
    const r = cells[i]; let { x, z, w, d } = r;
    if (jailed) { x += C * 0.16; z -= C * 0.14; w = d = C * 0.62; } else if (i === 10) { z += C * 0.34; d = C * 0.3; w = C * 0.95; } else if (BOARD[i].group) {
      if (r.side === 'front') z += BAND / 2; if (r.side === 'back') z -= BAND / 2; if (r.side === 'left') x -= BAND / 2; if (r.side === 'right') x += BAND / 2;
      if (w > d) w -= BAND; else d -= BAND;
    }
    if (n === 1) return [x, z, 1];
    const cols = w > d * 1.3 ? min(4, n) : n <= 4 ? 2 : 3; const rows = Math.ceil(n / cols);
    return [x + ((k % cols) - (cols - 1) / 2) * min(0.62, w / cols), z + (Math.floor(k / cols) - (rows - 1) / 2) * min(0.62, d / rows), n > 4 ? 0.72 : n > 2 ? 0.82 : 0.92];
  }
  function layout(animate) {
    const by = new Map();
    for (const [id, t] of tokens) { const key = `${t.cell}${t.jail ? 'j' : ''}`; if (!by.has(key)) by.set(key, []); by.get(key).push(id); }
    for (const ids of by.values()) ids.forEach((id, k) => {
      const t = tokens.get(id); const [x, z, s] = spot(t.cell, k, ids.length, t.jail);
      const from = t.o.position.clone(); const s0 = t.o.scale.x;
      if (from.distanceTo(new THREE.Vector3(x, TOP, z)) < 0.01 && s0 === s) return;
      if (!animate) { t.o.position.set(x, TOP, z); t.o.scale.setScalar(s); return; }
      tween(260, (q) => { t.o.position.set(from.x + (x - from.x) * q, TOP, from.z + (z - from.z) * q); t.o.scale.setScalar(s0 + (s - s0) * q); });
    });
  }

  // ---------- dados ----------
  const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] };
  const FACES = [[1, [0, 1, 0]], [6, [0, -1, 0]], [2, [0, 0, 1]], [5, [0, 0, -1]], [3, [1, 0, 0]], [4, [-1, 0, 0]]];
  const DS = 0.78;
  function makeDie() {
    const o = new THREE.Group(); mesh(roundBox(DS, DS, DS, 0.13), std('#FFFDF4', { roughness: 0.18 }), 0, 0, 0, o);
    const pip = new THREE.CircleGeometry(0.075, 24); const ink = std(COBALT, { roughness: 0.4 });
    for (const [n, v] of FACES) {
      const f = new THREE.Group(); f.lookAt(...v);
      for (const [a, b] of PIPS[n]) { const p = mesh(pip, ink, a * 0.2, b * 0.2, DS / 2 + 0.003, f); p.castShadow = false; }
      o.add(f);
    }
    bake(o); scene.add(o); return o;
  }
  const dice = [makeDie(), makeDie()];
  dice.forEach((d, k) => { d.position.set(-0.6 + k * 1.2, TOP + DS / 2, 1.1); d.rotation.y = 0.3 - k * 0.7; });
  const faceUp = (n, yaw) => {
    const v = new THREE.Vector3(...FACES.find((f) => f[0] === n)[1]);
    return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(new THREE.Quaternion().setFromUnitVectors(v, new THREE.Vector3(0, 1, 0)));
  };
  function rollDice(values, ms) {
    rolled = true;
    focus(0, 1.1, 0.8);
    return Promise.all(dice.map((d, k) => {
      const end = faceUp(values[k], (random() - 0.5) * 1.1);
      const axis = new THREE.Vector3(random() - 0.5, (random() - 0.5) * 0.5, -1).normalize();
      const spin = 9 + random() * 4; const x0 = 5.5 + k * 0.8; const z0 = 3.4 - k * 0.7; const x1 = -0.75 + k * 1.5; const z1 = 1.2 + (random() - 0.5) * 0.5;
      const dur = ms * (0.62 + k * 0.08); const q = new THREE.Quaternion();
      return tween(dur, (t) => {
        const e = 1 - (1 - t) ** 2.2;
        const hop = t < 0.45 ? 2.1 * (1 - (t / 0.45) ** 2) : t < 0.75 ? 0.85 * sin(((t - 0.45) / 0.3) * PI) : t < 0.92 ? 0.22 * sin(((t - 0.75) / 0.17) * PI) : 0;
        d.position.set(x0 + (x1 - x0) * e, TOP + DS / 2 + hop + 0.16 * sin(min(1, t / 0.95) * PI), z0 + (z1 - z0) * e);
        d.quaternion.copy(q.setFromAxisAngle(axis, spin * (1 - e))).multiply(end);
      }, (t) => t);
    })).then(() => wait(ms * 0.28));
  }

  // Tras recargar, los dados enseñan la última tirada
  let rolled = false;
  const restDice = (v) => { if (!rolled && v) { rolled = true; dice.forEach((d, k) => d.quaternion.copy(faceUp(v[k], 0.3 - k * 0.7))); } };

  // ---------- montones de cartas ----------
  const deckMesh = {};
  const cardBack = (deck) => {
    const [c, g] = canvas(600, 400); const col = deck === 'azar' ? '#E4572E' : '#17805A';
    g.fillStyle = GLAZE; g.fillRect(0, 0, 600, 400); rr(g, 22, 22, 556, 356, 26); g.fillStyle = col; g.fill();
    rr(g, 40, 40, 520, 320, 16); g.strokeStyle = 'rgba(255,255,255,.65)'; g.lineWidth = 5; g.stroke();
    paint(g, ICONS[deck], 24, 215, 62, 170, '#FFFFFF');
    fitText(g, deck.toUpperCase(), 300, 300, 480, 1, 92, { family: 'Bungee', weight: 400, color: '#FFFFFF' });
    return texOf(c);
  };
  for (const [deck, x, a] of [['azar', -4.6, 0.16], ['barrio', 4.6, -0.16]]) {
    const face = std('#FFFFFF', { map: cardBack(deck), roughness: 0.4 }); const edge = std('#EDE9DA');
    const mats = [edge, edge, face, edge, edge, edge];
    const pile = mesh(box(2.3, 0.42, 1.54), mats, x, TOP + 0.21, 2.35, scene); pile.rotation.y = a;
    const loose = mesh(box(2.3, 0.02, 1.54), mats, x, TOP + 0.43, 2.35, scene); loose.rotation.y = a; loose.visible = false;
    deckMesh[deck] = { pile, loose, a, x };
  }
  function drawCard(deck, ms) {
    const { loose, x, a, pile } = deckMesh[deck]; loose.visible = true;
    return tween(ms, (t) => { loose.position.set(x * (1 - t), pile.position.y + 0.22 + t * 5, 2.35 + t * 2.2); loose.rotation.set(t * 0.5, a * (1 - t), 0); loose.scale.setScalar(1 + t * 0.3); }).then(() => { loose.visible = false; });
  }

  // ---------- billetes de la banca ----------
  const NOTE_COL = { 500: '#E3B23C', 100: '#D98F4E', 50: '#7FA7D9', 20: '#7DBE94', 10: '#E6D06B', 5: '#D79AC0', 1: '#E8E6DC' };
  const noteMat = {};
  for (const n of NOTES) {
    const [c, g] = canvas(384, 192); g.fillStyle = mix(NOTE_COL[n], '#FFFFFF', 0.25); g.fillRect(0, 0, 384, 192);
    g.strokeStyle = mix(NOTE_COL[n], '#101820', 0.45); g.lineWidth = 5; g.strokeRect(12, 12, 360, 168); g.lineWidth = 2;
    for (let k = 0; k < 9; k++) { g.beginPath(); g.ellipse(192, 96, 60 + k * 15, 24 + k * 7, 0, 0, PI * 2); g.stroke(); }
    g.fillStyle = mix(NOTE_COL[n], '#FFFFFF', 0.75); g.beginPath(); g.ellipse(192, 96, 78, 58, 0, 0, PI * 2); g.fill(); g.stroke();
    fitText(g, String(n), 192, 100, 130, 1, 82, { family: 'Bungee', weight: 400 });
    noteMat[n] = std('#FFFFFF', { map: texOf(c), roughness: 0.75, side: THREE.DoubleSide });
  }
  const bankZ = -D / 2 - 1.55;
  const piles = new THREE.Group(); scene.add(piles);
  NOTES.forEach((n, k) => {
    for (let j = 0; j < 5; j++) {
      const m = mesh(box(1.6, 0.05, 0.8), noteMat[n], (k - 3) * 1.95 + (random() - 0.5) * 0.06, 0.03 + j * 0.05, bankZ + (random() - 0.5) * 0.06, piles);
      m.rotation.y = (random() - 0.5) * 0.08;
    }
  });
  bake(piles);
  const place = (id) => (id && tokens.has(id) ? tokens.get(id).o.position.clone().setY(1.2) : new THREE.Vector3(0, 0.6, bankZ));
  const noteGeo = new THREE.PlaneGeometry(1.15, 0.57);
  function flyMoney(from, to, amount, ms) {
    const bills = []; let rest = amount;
    for (const n of NOTES) while (rest >= n && bills.length < 6) { bills.push(n); rest -= n; }
    const a = place(from); const b = place(to);
    return Promise.all(bills.map((n, k) => {
      const m = mesh(noteGeo, noteMat[n], 0, -5, 0, scene); const r = random() - 0.5;
      return wait(k * 45).then(() => tween(max(200, ms - k * 45), (t) => {
        m.position.lerpVectors(a, b, t); m.position.y += sin(t * PI) * 2.4; m.position.x += r * sin(t * PI);
        m.rotation.set(-1.1 + sin(t * 9) * 0.25, r * t * 3, r); m.scale.setScalar(min(1, 4 * (1 - t) + 0.15, 6 * t + 0.2));
      })).then(() => scene.remove(m));
    }));
  }

  // ---------- movimiento ----------
  async function moveToken(ev, ms) {
    const t = tokens.get(ev.p); if (!t) return;
    const step = Math.sign(ev.steps ?? 1); const n = ev.mode === 'jail' ? 1 : Math.abs(ev.steps); const each = (ms - 250) / n;
    t.jail = false;
    for (let k = 1; k <= n; k++) {
      t.cell = ev.mode === 'jail' ? ev.to : (ev.from + step * k + 40) % 40; t.jail = ev.mode === 'jail';
      const a = t.o.position.clone(); const [x, z] = spot(t.cell, 0, 1, t.jail); const high = ev.mode === 'jail' ? 3.5 : 0.55;
      focus(x, z, ev.mode === 'jail' ? 0.85 : 0.72);
      hooks.step?.(k);
      await tween(each, (q) => t.o.position.set(a.x + (x - a.x) * q, TOP + sin(q * PI) * high, a.z + (z - a.z) * q), (q) => q);
    }
    hooks.land?.(); layout(true); await wait(250);
  }

  // ---------- partículas: confeti, monedas y polvo ----------
  const MAXP = low ? 90 : 260; const bits = []; const dummy = new THREE.Object3D();
  const swarm = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.17, 0.11), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), MAXP);
  swarm.frustumCulled = false; swarm.count = 0; scene.add(swarm);
  function burst(x, y, z, colors, n = 60, { up = 7, spread = 3.4, size = 1, life = 1.8 } = {}) {
    for (let k = 0; k < (low ? n / 3 : n) && bits.length < MAXP; k++) {
      const a = random() * PI * 2; const v = random() * spread;
      bits.push({ p: new THREE.Vector3(x, y, z), v: new THREE.Vector3(cos(a) * v, up * (0.55 + random() * 0.6), sin(a) * v), r: random() * 6, s: 4 + random() * 8, c: new THREE.Color(colors[k % colors.length]), t: 0, life: life * (0.7 + random() * 0.6), size });
    }
  }
  function flyBits(dt) {
    for (let k = bits.length - 1; k >= 0; k--) {
      const b = bits[k]; b.t += dt; if (b.t > b.life) { bits.splice(k, 1); continue; }
      b.v.y -= 9 * dt; b.v.multiplyScalar(1 - 0.9 * dt); b.p.addScaledVector(b.v, dt);
      if (b.p.y < TOP + 0.03) { b.p.y = TOP + 0.03; b.v.set(0, 0, 0); b.s = 0; }
    }
    bits.forEach((b, k) => { dummy.position.copy(b.p); dummy.rotation.set(b.r + b.t * b.s, b.r * 2, b.t * b.s * 0.7); dummy.scale.setScalar(b.size * min(1, (b.life - b.t) * 3)); dummy.updateMatrix(); swarm.setMatrixAt(k, dummy.matrix); swarm.setColorAt(k, b.c); });
    swarm.count = bits.length; swarm.instanceMatrix.needsUpdate = true; if (swarm.instanceColor) swarm.instanceColor.needsUpdate = true;
  }
  const GOLD = ['#FFC72C', '#FFE08A', '#E8A317']; const PARTY = ['#FFC72C', '#E4572E', '#17A06E', '#3C67C4', '#F5F6EF', '#C9408F'];
  const at = (id) => tokens.get(id)?.o.position ?? new THREE.Vector3();
  const fx = {
    coins(id) { const p = at(id); burst(p.x, 1, p.z, GOLD, 34, { up: 6, spread: 2.2, size: 0.95, life: 1.2 }); },
    buy(id, color) { const p = at(id); burst(p.x, 0.8, p.z, [color, '#F5F6EF'], 26, { up: 5, spread: 2.4, life: 1.1 }); },
    complete(group) { BOARD.forEach((b, i) => { if (b.group === group) burst(cells[i].x, 0.6, cells[i].z, [GROUPS[group].color, '#FFC72C', '#F5F6EF'], 40, { up: 8 }); }); },
    build(i) { const c = cells[i]; burst(c.x, 0.5, c.z, ['#E9DFC8', '#CDBFA2'], 16, { up: 2.6, spread: 2, size: 1.1, life: 0.8 }); },
    party() { for (const x of [-6, 0, 6]) burst(x, 0.6, 1, PARTY, 80, { up: 13, spread: 5, size: 1.5, life: 3.4 }); },
    // Sirena: la lámpara alterna rojo y azul
    siren(ms) { const c0 = new THREE.Color('#FFEBD0'); return tween(ms, (t) => { lamp.color.set(t >= 1 ? c0 : sin(t * PI * 12) > 0 ? '#FF4A3D' : '#4A7BFF'); }, (t) => t); },
    shake(k = 1) { quake = 0.35 * k; },
  };
  let quake = 0;

  // ---------- cámara, bucle y tamaño ----------
  const HOME = { x: 0, z: 0.15, k: 1 }; let goal = { ...HOME }; const cur = { ...HOME }; let orbit = 0; let orbiting = false;
  const focus = (x, z, k) => { goal = { x: x * 0.42, z: z * 0.42, k }; };
  const home = () => { goal = { ...HOME }; };
  function aim(dt) {
    const f = 1 - Math.exp(-dt * 3.2);
    for (const k of ['x', 'z', 'k']) cur[k] += (goal[k] - cur[k]) * f;
    const dist = 29.6 * cur.k; const el = 1.02 - (1 - cur.k) * 0.5; const az = orbit;
    camera.position.set(cur.x + sin(az) * cos(el) * dist, sin(el) * dist, cur.z + cos(az) * cos(el) * dist);
    if (quake > 0.004) { camera.position.x += (random() - 0.5) * quake; camera.position.y += (random() - 0.5) * quake; quake *= Math.exp(-dt * 7); } else quake = 0;
    camera.lookAt(cur.x, 0, cur.z);
  }
  const tweens = new Set();
  const smooth = (t) => t * t * (3 - 2 * t);
  const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
  function tween(ms, fn, ease = smooth) {
    return new Promise((ok) => {
      const o = { t0: performance.now(), ms, fn: (t) => fn(ease(t)), done: null };
      // Si la pestaña se oculta no hay fotogramas: el temporizador cierra la animación igualmente
      const timer = setTimeout(() => o.done(), ms + 250);
      o.done = () => { if (!tweens.delete(o)) return; clearTimeout(timer); o.fn(1); ok(); };
      tweens.add(o); fn(ease(0));
    });
  }
  let last = performance.now(); let activeId = null; let lost = false; let dirty = 5; let gap = 0; // en modo ligero, 30 si la gráfica no llega a más
  function frame(now) {
    requestAnimationFrame(frame);
    if (lost || (low && now - last < gap)) return;
    const dt = min(0.1, (now - last) / 1000); last = now;
    for (const o of [...tweens]) { const t = (now - o.t0) / o.ms; if (t >= 1) o.done(); else if (t >= 0) o.fn(t); }
    orbit = orbiting ? orbit + dt * 0.07 : orbit * Math.exp(-dt * 2.5);
    for (const [id, t] of tokens) {
      const s = t.o.getObjectByName('aspas'); if (s) s.rotation.z += dt * (id === activeId ? 1.6 : 0.25);
      if (id === activeId) ring.position.set(t.o.position.x, TOP + 0.02, t.o.position.z);
    }
    ring.visible = tokens.has(activeId); ring.scale.setScalar(1 + sin(now / 280) * 0.07);
    // Sombras solo cuando algo se mueve; en modo ligero, tampoco se redibuja en reposo
    if (bits.length || swarm.count) { flyBits(dt); dirty = 2; }
    const moving = tweens.size > 0 || quake > 0 || dirty > 0 || orbiting; if (dirty > 0) dirty--;
    const spinning = !low && [...tokens.values()].some((t) => t.o.getObjectByName('aspas'));
    renderer.shadowMap.needsUpdate = tweens.size > 0 || dirty > 0 || spinning;
    const x0 = cur.x + cur.z + cur.k; aim(dt);
    if (!low) return renderer.render(scene, camera);
    if (moving || Math.abs(cur.x + cur.z + cur.k - x0) > 1e-4) { if (sharp) detail(false); else if (tuned) pace(now - drawn); drawn = still = now; renderer.render(scene, camera); }
    else if (!sharp && now - still > 600) { if (!tuned) tune(); detail(true); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); }
    return undefined;
  }
  const ring = mesh(new THREE.RingGeometry(0.38, 0.5, 48), new THREE.MeshBasicMaterial({ color: YELLOW }), 0, TOP, 0, scene);
  ring.rotation.x = -PI / 2; ring.castShadow = false; ring.visible = false;
  renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  renderer.domElement.addEventListener('webglcontextrestored', () => location.reload());
  // Nitidez automática en modo ligero. La tele dice cuántos píxeles concede (native) y se mide cuánto tarda su gráfica:
  // en movimiento, la mayor anchura que aguanta 30 fps; quieto, hasta el doble de la real, que al reducirse afina las letras.
  let wide = 1920; let sharp = false; let still = 0; let drawn = 0; let native = 1920; let steps = [1280]; let fast = 1280; let best = 1920; let tuned = false; let slow = 0;
  const setWidth = (px) => renderer.setPixelRatio((px + 0.01) / wide);
  function detail(on) { sharp = on; if (low) setWidth(on ? best : fast); else renderer.setPixelRatio(min(2, devicePixelRatio)); }
  function tune() {
    tuned = true;
    const gl = renderer.getContext(); const px = new Uint8Array(4); const most = min(4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), renderer.capabilities.maxTextureSize);
    const cost = (w) => {
      setWidth(w); let t = 0;
      for (let k = 0; k < 4; k++) { if (k === 1) t = performance.now(); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
      return Math.round((performance.now() - t) / 3);
    };
    const seen = {}; steps = []; best = min(native, 1920);
    for (const w of [...new Set([1280, 1600, 1920, 2560, native, native * 2])].sort((x, y) => x - y)) {
      if (w > most || (w > native && w !== native * 2)) continue;
      const ms = seen[w] = cost(w);
      if (w <= native && (ms <= 26 || !steps.length)) steps.push(w);
      if (w >= native && ms <= 220) best = w;
      if (ms > 220) break;
    }
    if (!steps.length) steps = [native];
    fast = steps.at(-1);
    console.info(`MAGNATE nitidez: pantalla ${native}, en movimiento ${fast}, quieto ${best}, ms ${JSON.stringify(seen)}`);
  }
  // Si aun así va a tirones, baja un escalón
  function pace(ms) {
    if (ms > 400) return; // venía de estar quieto
    slow = ms > (gap ? 48 : 28) ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow < 40) return;
    if (!gap) { gap = 30; slow = 0; console.info('MAGNATE nitidez: tope de 30 por segundo'); } else if (steps.length > 1) { steps.pop(); fast = steps.at(-1); slow = 0; detail(false); console.info(`MAGNATE nitidez: baja a ${fast} en movimiento`); }
  }
  function resize(w, h) { wide = w; native = round(w * devicePixelRatio); if (!tuned) { best = native; fast = min(native, 1280); } tuned = false; detail(false); renderer.setSize(w, h, false); dirty = 5; }

  const hooks = {};
  // Pone la escena exactamente en el estado dado
  function sync(game, players) {
    dirty = 5;
    restDice(game?.dice);
    const list = game ? game.players : players.map((p) => ({ ...p, color: FIGURES.find((f) => f.id === p.figure).color, pos: 0 }));
    for (const [id, t] of tokens) if (!list.some((p) => p.id === id && !p.bankrupt)) { scene.remove(t.o); tokens.delete(id); }
    for (const p of list) {
      if (p.bankrupt) continue;
      if (!tokens.has(p.id)) { const o = buildToken(p.figure, p.color); scene.add(o); tokens.set(p.id, { o, cell: p.pos }); }
      Object.assign(tokens.get(p.id), { cell: p.pos, jail: !!p.inJail });
    }
    layout(true);
    BOARD.forEach((b, i) => {
      const s = game?.props[i]; const o = s?.owner && game.players.find((p) => p.id === s.owner);
      const rent = o && (b.type === 'util' ? `${rentFor(game, i, 1)} × dados` : money(rentFor(game, i, 7)));
      const own = o && { owner: o.id, color: o.color, figure: o.figure, mortgaged: s.mortgaged, rent };
      const key = own ? `${o.id}${s.mortgaged}${rent}` : '-';
      if (cells[i].key !== key) { cells[i].key = key; drawCell(i, own); syncTab(i, own); }
      syncBuild(i, s?.level ?? 0, true);
    });
    activeId = game && !game.order && game.phase !== 'over' ? game.turn.p : null;
  }
  renderer.shadowMap.autoUpdate = false;
  sync(null, []);
  aim(1); requestAnimationFrame(frame);
  return {
    fx, setLevel: (i, level) => syncBuild(i, level, true), sync, resize, rollDice, moveToken, drawCard, flyMoney, focus, home, wait, hooks, portraits,
    setActive(id) { activeId = id; }, setOrbit(v) { orbiting = v; if (orbit > PI) orbit -= PI * 2; },
    // Coste medio por fotograma, con la GPU terminada: para ajustar televisores lentos
    bench(n = 30) {
      const gl = renderer.getContext(); const px = new Uint8Array(4); const t = performance.now();
      for (let k = 0; k < n; k++) { renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
      return { ms: (performance.now() - t) / n, calls: renderer.info.render.calls };
    },
  };
}
