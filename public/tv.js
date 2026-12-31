import { BOARD, FIGURES, GROUPS, GROUP_CELLS, money } from '/engine/board.js';
import { cardMood, findCard } from '/engine/cards.js';
import { unitFloor, waitingOn, worth } from '/engine/rules.js';
import { eventMs } from '/engine/timing.js';
import { esc, figureSvg, icon } from './icons.js';
import { deed, gcard, prizes, socket, store, versus } from './pieces.js';
import { SECTIONS } from './rules-text.js';
import * as sound from './sound.js';
import * as voice from './voice.js';

const isLocal = (u) => /^(localhost|127\.|\[::1\])/.test(new URL(u).hostname);
const { play } = sound;
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
// Muchas teles se anuncian como «Linux» a secas: la gráfica las delata
function weak() {
  if (/Android|SMART-TV|SmartTV|Web0S|Tizen|AFT|BRAVIA/i.test(navigator.userAgent)) return true;
  const gl = document.createElement('canvas').getContext('webgl2'); const x = gl?.getExtension('WEBGL_debug_renderer_info');
  const gpu = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : ''; gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return /Mali|Adreno|PowerVR|Vivante|VideoCore/i.test(gpu);
}
const low = params.get('calidad') === 'baja' || (params.get('calidad') !== 'alta' && weak());
document.body.classList.toggle('low', low);
let scene = null; let net; let code = params.get('sala') ?? store.get('magnate-tv');
let shown = null; let joinUrl = ''; let ready = false; const queue = []; let running = false;

// innerWidth no es de fiar en las teles: puede incluir lo que se sale de la pantalla. Vale la medida más pequeña.
let zoom = store.get('magnate-zoom') ?? 100; let size = '';
function fit() {
  const d = document.documentElement; const v = window.visualViewport;
  const least = (...x) => Math.min(...x.filter((n) => n > 0));
  const w = least(innerWidth, d.clientWidth, v?.width); const h = least(innerHeight, d.clientHeight, v?.height);
  const k = Math.min(w / 1920, h / 1080) * (zoom / 100);
  $('stage').style.transform = `translate(${(w - 1920 * k) / 2}px, ${(h - 1080 * k) / 2}px) scale(${k})`;
  const now = `${Math.round(1920 * k)}x${Math.round(1080 * k)}`;
  if (scene && now !== size) { size = now; scene.resize(...now.split('x').map(Number)); }
}
// 0 vuelve al ajuste automático
function setZoom(d) { zoom = d ? Math.min(120, Math.max(40, zoom + d)) : 100; store.set('magnate-zoom', zoom === 100 ? null : zoom); fit(); }
addEventListener('resize', fit); addEventListener('load', fit); window.visualViewport?.addEventListener('resize', fit); fit();
for (const ms of [500, 2000, 5000]) setTimeout(fit, ms); // hay navegadores que esconden sus barras sin avisar

const colorOf = (f) => FIGURES.find((x) => x.id === f).color;
const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`);
const P = (g, id) => g.players.find((p) => p.id === id);
const chip = (p, cls = '') => `<span class="chip ${cls}" style="--c:${p.color}">${figureSvg(p.figure)}${esc(p.name)}</span>`;

// ---------- voz, rótulos y efectos ----------
let prefs = { sfx: true, voice: true, cards: true, dice: true, plays: true }; // los de la sala
const audio = { volume: 0.8, voiceVolume: 1, voice: '', ...store.get('magnate-audio') }; // los de este aparato
function applyAudio() { sound.setVolume(audio.volume); sound.setEnabled(prefs.sfx); Object.assign(voice.opts, { on: prefs.voice, volume: audio.voiceVolume, voice: audio.voice }); if (!prefs.voice) voice.stop(); store.set('magnate-audio', audio); }
const tell = (kind, text, p = 1) => { if (prefs[kind]) voice.say(text, p); };
let bannerTimer;
function banner(text, cls, sub = '', ms = 1700) {
  $('banner').innerHTML = `<div class="${cls}" style="--ms:${ms}ms">${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => { $('banner').innerHTML = ''; }, ms);
}
const react = (id, cls) => { const el = $(`s-${id}`); if (!el) return; el.classList.remove(cls); el.getBoundingClientRect(); el.classList.add(cls); };

// ---------- marcadores de jugador ----------
function seats(room) {
  const g = room.game; const wait = g ? waitingOn(g) : [];
  const n = g?.players.length ?? 0;
  const rich = g && g.turn.n > n ? g.players.filter((p) => !p.bankrupt).map((p) => [p.id, worth(g, p.id)]).sort((a, b) => b[1] - a[1]) : [];
  const leader = rich.length > 1 && rich[0][1] > rich[1][1] ? rich[0][0] : null;
  const html = (p) => {
    const online = room.players.find((x) => x.id === p.id)?.online;
    const tag = p.bankrupt ? 'Fuera' : !online ? 'Sin conexión' : p.inJail ? 'En la cárcel' : wait.includes(p.id) && wait.length < g.players.length ? 'Decide' : '';
    const own = Object.entries(GROUP_CELLS).map(([k, c]) => {
      const m = c.filter((i) => g.props[i].owner === p.id).length;
      return `<i class="${m === c.length ? 'full' : ''}" style="--n:${c.length};--g:${GROUPS[k].color}">${'<u></u>'.repeat(m)}</i>`;
    }).join('');
    return `<article class="seat ${p.bankrupt ? 'out' : ''} ${!g.order && g.turn.p === p.id && g.phase !== 'over' ? 'on' : ''}" id="s-${p.id}" style="--c:${p.color}">
      ${tag ? `<span class="tag">${tag}</span>` : ''}${p.id === leader ? icon('corona', 'crown') : ''}<div class="who"><img src="${scene.portraits[p.figure]}" alt=""><div><div class="name">${esc(p.name)}</div><div class="cash num" data-v="${p.cash}">${money(p.cash)}</div></div></div><div class="own">${own}</div></article>`;
  };
  // Sentados alrededor de la mesa en el sentido del juego: baja por la derecha y sube por la izquierda
  const ps = (g?.players ?? []).map(html); const r = Math.floor(n / 2);
  fill($('right'), ps.slice(1, 1 + r)); fill($('left'), n ? [ps[0], ...ps.slice(1 + r).reverse()] : []);
}
// Solo se rehace el marcador que cambia: rehacerlos todos era un tirón en las teles modestas
function fill(box, list) {
  if (box.children.length !== list.length) box.innerHTML = list.join('');
  list.forEach((h, k) => {
    if (box.children[k].made === h) return;
    const t = document.createElement('template'); t.innerHTML = h; t.content.firstElementChild.made = h; box.children[k].replaceWith(t.content);
  });
}
function bump(id, delta) {
  const el = $(`s-${id}`); if (!el) return;
  const c = el.querySelector('.cash'); const v = Number(c.dataset.v) + delta;
  c.dataset.v = v; c.textContent = money(v);
  const d = document.createElement('span'); d.className = `delta num ${delta > 0 ? 'up' : ''}`; d.textContent = `${delta > 0 ? '+' : '−'}${money(Math.abs(delta))}`;
  el.append(d); setTimeout(() => d.remove(), 1500);
}

// ---------- panel central ----------
let panelKey = '';
let ticks = [];
function panel(html, cls = '') {
  if (html === panelKey) return false; panelKey = html; ticks.forEach(clearTimeout); ticks = [];
  $('panel').innerHTML = html ? `<div class="pop ${cls}">${html}</div>` : '';
  return true;
}
const clock = '<div class="clock"><i></i></div>';
const side = (g, id, s) => `<div class="half"><b>${esc(P(g, id).name)} da</b><ul>${[
  ...s.props.map((i) => `<li><span class="dot" style="--g:${GROUPS[BOARD[i].group].color}"></span>${BOARD[i].name}${g.props[i].mortgaged ? ' (hipotecada)' : ''}</li>`),
  s.cash ? `<li>${money(s.cash)}</li>` : '', s.cards ? `<li>${s.cards > 1 ? `${s.cards} cartas` : 'Carta'} para salir de la cárcel</li>` : ''].join('')}</ul></div>`;

let toldKey = '';
const tellOnce = (key, kind, text, p) => { if (toldKey === key) return; toldKey = key; tell(kind, text, p); };

// Quien falta y tiene la partida parada, pasados unos segundos: bloquear el móvil un momento no cuenta
let awayTimer;
function absent(room) {
  clearTimeout(awayTimer); const g = room.game;
  if (['auction', 'claim', 'over'].includes(g.phase)) return null;
  const p = waitingOn(g).map((id) => room.players.find((x) => x.id === id)).find((x) => x && !x.online);
  if (!p) return null;
  const left = 15000 - p.awayMs - (performance.now() - room.at);
  if (left > 0) { awayTimer = setTimeout(() => { if (shown === room && !running) showPhase(room); }, left + 50); return null; }
  return p;
}
const backUrl = () => `${joinUrl}/?sala=${code}`;
const qr = () => (isLocal(joinUrl) ? '' : `<img class="qr" src="/qr.svg?t=${encodeURIComponent(backUrl())}" alt="Código QR para volver">`);
function showPhase(room) {
  const lost = absent(room);
  if (lost) {
    tellOnce(`away${room.game.turn.n}${lost.id}`, 'plays', `${lost.name} se ha desconectado. La partida le espera.`);
    return panel(`${qr()}<div class="side"><h2>Falta ${esc(lost.name)}</h2><p>Su dinero y sus propiedades están a salvo. Para volver, escanea el código o abre el juego en el móvil. Sala <b>${room.code}</b>.</p></div>`);
  }
  const g = room.game; const t = g.tasks[0]; const who = t?.p && P(g, t.p); const name = who && esc(who.name);
  if (g.phase === 'over') {
    const won = prizes(g);
    return panel(`<div><h2>Gana ${esc(P(g, g.result.winner).name)}</h2><p>${g.result.reason === 'time' ? 'Se acabó el tiempo. Gana quien reúne más patrimonio.' : 'Nadie más queda en pie.'}</p><div class="final"><ol class="rank">${g.result.ranking.map((r) => {
      const p = P(g, r.id); return `<li style="--c:${p.color}"><img src="${scene.portraits[p.figure]}" alt="">${esc(p.name)}<span class="num">${p.bankrupt ? 'Sin fondos' : money(r.worth)}</span></li>`;
    }).join('')}</ol>${won.length ? `<div class="prizes">${won.map((w) => `<div class="prize" style="--c:${w.player.color}"><b>${w.title}</b><span>${esc(w.player.name)}: ${w.text}</span></div>`).join('')}</div>` : ''}</div></div>`);
  }
  if (g.phase === 'order') {
    return panel(`<div class="side"><h2>¿Quién empieza?</h2><p>Cada jugador tira desde su móvil. Sale quien saque más.</p><div class="chips">${g.players.map((p) => {
      const r = g.order.rolls[p.id]; const inn = r || g.order.pending.includes(p.id);
      return `<span class="chip ${inn ? (r ? 'top' : '') : 'off'}" style="--c:${p.color}">${figureSvg(p.figure)}${esc(p.name)}${r ? ` · ${r}` : ''}</span>`;
    }).join('')}</div></div>`);
  }
  if (g.phase === 'buy') {
    const c = BOARD[t.prop];
    tellOnce(`buy${g.turn.n}-${t.prop}`, 'plays', `${c.name} está libre. Cuesta ${money(c.price)}.`);
    return panel(`${deed(t.prop, g)}<div class="side"><h2>${c.name} está libre</h2><div class="big num">${money(c.price)}</div><p>${name} decide si la compra o la saca a subasta.</p></div>`);
  }
  if (g.phase === 'auction') {
    const top = t.bidder && P(g, t.bidder);
    const price = t.unit ? Math.min(...t.active.map((id) => unitFloor(g, id, t.unit) ?? Infinity)) : BOARD[t.prop].price; const v = t.high && !t.unit ? versus(t.high, price) : null;
    panel(`${t.unit ? '' : deed(t.prop, g)}<div class="side"><h2>${t.unit ? `Subasta: 1 ${t.unit}` : 'Subasta'}</h2><div class="big num">${t.high ? money(t.high) : '—'}</div><p>${top ? `Gana ${esc(top.name)}. ¿Alguien da más?` : 'Todavía no hay pujas.'}</p><p class="ref">${t.unit ? `En la banca cuesta desde ${money(price)}.` : `Precio original: <b>${money(price)}</b>`}</p>${v ? `<p class="ref"><span class="vs ${v.cls}">${v.long}</span></p>` : ''}
      <div class="chips">${g.players.filter((p) => !p.bankrupt).map((p) => chip(p, t.active.includes(p.id) ? (p.id === t.bidder ? 'top' : '') : 'off')).join('')}</div>${clock}</div>`);
    return runClock(room.timerMs, 15000);
  }
  if (g.phase === 'card') {
    const c = findCard(t.deck, t.id);
    if (panel(gcard(t.deck, t.id), 'bare')) {
      setTimeout(() => play(cardMood(c)), 380);
      tellOnce(`card${g.turn.n}${t.id}${who.pos}`, 'cards', c.text, 2);
    }
    return undefined;
  }
  if (g.phase === 'debt') tellOnce(`debt${g.turn.n}${t.p}${t.amount}`, 'plays', `${who.name} debe ${money(t.amount)} y no le llega.`);
  if (g.phase === 'debt') return panel(`<div class="side"><h2>${name} debe ${money(t.amount)}</h2><p>${esc(t.why)}. Tiene ${money(who.cash)}: puede vender edificios, hipotecar o negociar.</p></div>`);
  if (g.phase === 'claim') {
    panel(`<div class="side"><h2>La banca va justa</h2><p>${name} quiere edificar y quedan ${g.bank.houses} casas y ${g.bank.hotels} hoteles. Si alguien más quiere, se subasta.</p><div class="chips">${t.waiting.map((id) => chip(P(g, id))).join('')}</div>${clock}</div>`);
    return runClock(room.timerMs, 20000);
  }
  if (g.phase === 'place') return panel(`<div class="side"><h2>${name} elige dónde edificar</h2></div>`);
  if (g.phase === 'transfer') return panel(`${deed(t.prop, g)}<div class="side"><h2>Llega hipotecada</h2><p>${name} decide si levanta la hipoteca ahora o paga el 10 % y la mantiene.</p></div>`);
  const o = g.trades.at(-1);
  if (o) return panel(`<div><h2>${esc(P(g, o.from).name)} propone un trato a ${esc(P(g, o.to).name)}</h2><div class="halves">${side(g, o.from, o.give)}${side(g, o.to, o.get)}</div></div>`);
  return panel('');
}
function runClock(ms, total) {
  const i = $('panel').querySelector('.clock i'); if (!i || ms === null) return;
  i.style.transition = 'none'; i.style.transform = `scaleX(${Math.min(1, ms / total)})`; i.getBoundingClientRect();
  i.style.transition = `transform ${ms}ms linear`; i.style.transform = 'scaleX(0)';
  ticks.forEach(clearTimeout);
  ticks = [5, 4, 3, 2, 1].filter((k) => ms > k * 1000).map((k) => setTimeout(() => { play('tick', k === 1); $('panel').querySelector('.clock')?.classList.add('hurry'); }, ms - k * 1000));
}
function idleCaption(g, auto) {
  if (g.phase === 'over') return 'Quien creó la sala puede empezar otra desde su móvil.';
  const names = waitingOn(g).map((id) => P(g, id).name); const n = list(names);
  if (g.phase === 'roll') return `Turno de ${n}: ${P(g, g.turn.p).inJail ? 'decide cómo salir de la cárcel' : g.turn.doubles ? 'dobles, tira otra vez' : 'tira los dados'}.`;
  if (g.phase === 'manage') return auto ? `${n} puede edificar o negociar. El turno pasa solo en ${auto} segundos.` : `${n} puede edificar, negociar o terminar el turno.`;
  return `${names.length > 1 ? 'Deciden' : 'Decide'}: ${n}.`;
}

// ---------- reproducción de eventos ----------
let bids = 0; let lastBuild = 0;
const LOUD = 400; // a partir de aquí una renta es un golpe
function moneyFx(ev, name) {
  const { tag, amount } = ev;
  if (tag === 'salary') { play('salary'); scene.fx.coins(ev.to); banner(`+${money(amount)}`, 'gold', `${name(ev.to)} pasa por la Salida`, 1500); return tell('plays', `${name(ev.to)} cobra ${money(amount)} por pasar por la Salida.`); }
  if (tag === 'rent') {
    play('rent', amount); if (ev.to) scene.fx.coins(ev.to);
    if (amount >= LOUD) { scene.fx.shake(); banner(money(amount), 'red', `${name(ev.from)} paga la renta a ${name(ev.to)}`, 1700); }
    return tell('plays', `${name(ev.from)} paga ${money(amount)} a ${name(ev.to)}.`);
  }
  if (tag === 'tax') { play('tax'); return tell('plays', `${name(ev.from)} paga ${money(amount)} de impuestos.`); }
  if (tag === 'mortgage' || tag === 'unmortgage') { play(tag); return tell('plays', ev.msg); }
  if (tag === 'build') return undefined; // suena la obra
  if (tag === 'buy') return play('loss', 0);
  return play(ev.to && (!ev.from || tag === 'card') ? 'gain' : 'loss', amount);
}
async function perform(ev, g) {
  const ms = eventMs(ev); const name = (id) => P(g, id)?.name ?? 'la banca';
  if (ev.msg && ev.type !== 'move') $('caption').textContent = ev.msg;
  if (['dice', 'move', 'turn', 'money', 'buy', 'trade', 'bankrupt', 'complete', 'over'].includes(ev.type)) panel('');
  switch (ev.type) {
    case 'dice': {
      const total = ev.dice[0] + ev.dice[1];
      play('dice', ms);
      setTimeout(() => {
        if (ev.double) { play('doubles'); banner('¡Dobles!', 'gold', '', 1200); }
        tell('dice', !shown.game?.order ? (ev.double ? `¡Dobles! ${total}.` : `${total}.`) : `${name(ev.p)}, ${total}.`);
      }, ms * 0.72);
      return scene.rollDice(ev.dice, ms);
    }
    case 'move':
      if (ev.mode === 'jail') { voice.stop(); play('jail'); scene.fx.siren(ms); banner('¡A la cárcel!', 'red', name(ev.p), 2100); tell('plays', `¡${name(ev.p)} va a la cárcel!`, 2); }
      await scene.moveToken(ev, ms); $('caption').textContent = ev.msg;
      if (ev.to === 10 && ev.mode !== 'jail') tell('plays', `${name(ev.p)}, solo de visita.`, 0);
      if (ev.to === 20) tell('plays', 'Descanso.', 0);
      return undefined;
    case 'money':
      if (ev.from) bump(ev.from, -ev.amount);
      if (ev.to) bump(ev.to, ev.amount);
      if (ev.from && ev.amount >= LOUD) react(ev.from, 'hit');
      moneyFx(ev, name);
      return Promise.all([scene.flyMoney(ev.from, ev.to, ev.amount, Math.min(ms, 750)), scene.wait(ms)]);
    case 'card': play('card'); return scene.drawCard(ev.deck, ms);
    case 'buy': play('buy'); scene.fx.buy(ev.p, P(g, ev.p).color); tell('plays', `${name(ev.p)} compra ${BOARD[ev.prop].name}.`); return scene.wait(ms);
    case 'complete': play('complete'); scene.fx.complete(ev.group); react(ev.p, 'win'); banner('¡Completo!', 'gold', ev.msg.replace(/\.$/, ''), ms); tell('plays', `¡${ev.msg.replace(/\.$/, '')}!`, 2); return scene.wait(ms);
    case 'build': {
      play(ev.down ? 'demolish' : ev.level === 5 ? 'hotel' : 'house'); scene.fx.build(ev.prop); scene.setLevel(ev.prop, ev.level);
      if (!ev.down && ev.level === 5) { banner('¡Hotel!', 'gold', BOARD[ev.prop].name, ms); tell('plays', `¡Hotel en ${BOARD[ev.prop].name}!`); } else if (performance.now() - lastBuild > 2500) tell('plays', ev.down ? `${name(ev.p)} vende edificios.` : `${name(ev.p)} edifica.`);
      lastBuild = performance.now(); return scene.wait(ms);
    }
    case 'free': play('free'); banner('¡Libre!', 'green', name(ev.p), 1300); tell('plays', ev.msg); return scene.wait(ms);
    case 'turn': play('turn', P(g, ev.p).figure); scene.setActive(ev.p); scene.home(); tell('plays', ev.msg); return scene.wait(ms);
    case 'bid': play('bid', bids++); return tell('plays', money(ev.amount), 0);
    case 'pass': return play('pass');
    case 'auction': bids = 0; play('gavel'); tell('plays', ev.msg); return scene.wait(ms);
    case 'auction_end': play(ev.winner ? 'sold' : 'unsold'); if (ev.winner && ev.prop !== undefined) scene.fx.buy(ev.winner, P(g, ev.winner).color); tell('plays', ev.msg); return scene.wait(ms);
    case 'offer': play('offer'); return tell('plays', ev.msg);
    case 'trade': play('deal'); banner('¡Trato hecho!', 'green', `${name(ev.from)} y ${name(ev.to)}`, ms); react(ev.from, 'win'); react(ev.to, 'win'); tell('plays', ev.msg); return scene.wait(ms);
    case 'bankrupt': play('bankrupt'); scene.fx.shake(1.5); banner('¡Quiebra!', 'red', ev.msg.replace(/\.$/, ''), ms); tell('plays', ev.msg, 2); return scene.wait(ms);
    case 'over': play('win'); scene.home(); banner(`¡Gana ${name(ev.winner)}!`, 'gold', '', 3600); tell('plays', `¡${name(ev.winner)} gana la partida! ¡Enhorabuena!`, 2); for (const k of [0, 900, 1900, 3200]) setTimeout(() => scene.fx.party(), k); return scene.wait(3600);
    case 'note': if (ev.msg) tell('plays', ev.msg, 0); return scene.wait(ms);
    default: return ms ? scene.wait(ms) : undefined;
  }
}
async function pump() {
  if (running || !ready) return; running = true;
  while (queue.length) {
    const { room, events, at } = queue.shift();
    if (room.timerMs !== null) room.timerMs = Math.max(0, room.timerMs - (performance.now() - at));
    const t0 = performance.now();
    if (shown?.game?.phase === 'card' && room.game?.phase !== 'card') voice.stop(); // ya la han aceptado
    if (shown && !shown.game && room.game && !document.hidden) { $('lobby').hidden = true; play('start'); banner('¡Empieza!', 'gold', 'Suerte a todos', 2200); tell('plays', '¡Empieza la partida! ¡Suerte a todos!', 2); await scene.wait(1500); }
    if (shown && !shown.game && !room.game && room.players.length > shown.players.length) { play('sit'); tell('plays', `${room.players.at(-1).name} se sienta a la mesa.`); }
    // Con la pestaña oculta o si vamos muy atrasados, se salta al estado final
    if (shown?.game && room.game && !document.hidden && queue.length < 6) {
      for (const ev of events) { try { await perform(ev, room.game); } catch (e) { console.error(e); } }
    }
    if (room.timerMs !== null) room.timerMs = Math.max(0, room.timerMs - (performance.now() - t0));
    render(room);
  }
  running = false;
}
function render(room) {
  room.at ??= performance.now(); shown = room; const g = room.game;
  scene.sync(g, room.players); scene.setOrbit(!g); scene.home();
  $('lobby').hidden = !!g; $('bar').hidden = !g; $('panel').hidden = !g;
  if (!g) { $('left').innerHTML = $('right').innerHTML = ''; panel(''); return lobby(room); }
  seats(room); showPhase(room);
  $('caption').textContent = idleCaption(g, room.autoEnd);
  $('room').innerHTML = `Sala <b>${room.code}</b>`;
  $('stock').innerHTML = `${icon('casa')}${g.bank.houses}${icon('hotel')}${g.bank.hotels}`;
}
function lobby(room) {
  const local = isLocal(joinUrl);
  const url = `${joinUrl}/?sala=${room.code}`;
  const host = room.players.find((p) => p.id === room.host);
  const lead = !room.players.length ? 'Escanea el código con el móvil y elige tu figura.' : room.players.length === 1 ? 'Falta al menos una persona más para empezar.' : `Cuando estéis todos, ${esc(host.name)} empieza la partida desde su móvil.`;
  $('lobby').innerHTML = `<div><h1 class="logo">MAGNATE</h1><p class="lead">${lead}</p><div class="places">${Array.from({ length: 8 }, (_, k) => {
    const p = room.players[k]; return p ? `<div class="place on" style="--c:${colorOf(p.figure)}"><img src="${scene.portraits[p.figure]}" alt="">${esc(p.name)}</div>` : '<div class="place"><span>Libre</span></div>';
  }).join('')}</div></div><aside class="join">${local ? '' : `<img src="/qr.svg?t=${encodeURIComponent(url)}" alt="Código QR para unirse"><p>${esc(joinUrl.replace(/^https?:\/\//, ''))}</p>`}<div class="num">${room.code}</div>${local ? '<p class="warn">Los móviles no pueden entrar por «localhost». Cierra esto, ejecuta ./arrancar.sh y abre la dirección que te dé.</p>' : '<p class="help">¿No carga? El móvil tiene que estar en el mismo wifi, no en la red de invitados, y sin datos ni VPN.</p>'}</aside>`;
}

// ---------- menús, pensados para el mando a distancia ----------
// El elegido se marca con una clase: el foco del navegador se pierde al usar un puntero
function pick(b) { document.querySelectorAll('#stage .cur').forEach((x) => x.classList.remove('cur')); b.classList.add('cur'); b.focus(); }
function buttons(nav, items) {
  nav.replaceChildren(...items.map(([label, fn]) => { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { pick(b); fn(b); }; b.onpointerenter = () => pick(b); return b; }));
  // Con muchas opciones, dos columnas: así caben todas a la vez
  nav.classList.toggle('grid', nav.id === 'menunav' && items.length > 6); nav.classList.toggle('many', items.length > 15);
  pick(nav.firstChild);
}
// La opción más próxima en la dirección de la flecha; al llegar al borde, la siguiente o la anterior
function toward(list, from, k) {
  const at = (b) => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const [x, y] = at(from); const flat = k === 'Left' || k === 'Right'; const sign = k === 'Right' || k === 'Down' ? 1 : -1;
  let best = null; let least = Infinity;
  for (const b of list) {
    if (b === from) continue;
    const [bx, by] = at(b); const ahead = (flat ? bx - x : by - y) * sign; const aside = Math.abs(flat ? by - y : bx - x);
    if (ahead < 2 || (flat && aside > from.offsetHeight / 3)) continue;
    const far = ahead * 3 + aside; if (far < least - 1) { least = far; best = b; }
  }
  return best ?? list[(list.indexOf(from) + sign + list.length) % list.length];
}
const enter = (c) => { stopAuto(); if (!history.state) history.pushState({ magnate: 1 }, ''); sound.unlock(); $('intro').hidden = true; code = c; net.send({ t: 'tv', code: c ?? undefined }); };
const fresh = () => { queue.length = 0; shown = null; voice.stop(); store.set('magnate-tv', null); $('menu').hidden = true; enter(null); };
const closeMenu = () => { $('menu').hidden = true; };
function menu() {
  stopAuto();
  if (!$('menu').hidden) return wantRooms ? leaveRooms() : closeMenu();
  if (!$('intro').hidden || !$('rules').hidden) return;
  sound.unlock();
  play('tap'); mainMenu();
}
function mainMenu() {
  $('menu').hidden = false; $('menutitle').textContent = 'Pausa';
  buttons($('menunav'), [
    ['Seguir jugando', closeMenu], ['Normas', () => { closeMenu(); rules(0); }], ['Sonido y voz', soundMenu],
    ...(/MagnateTV/.test(navigator.userAgent) ? [] : [['Pantalla completa', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); closeMenu(); }]]),
    ['QR para volver a entrar', () => { closeMenu(); backHelp(); }], ['Tamaño de la imagen', sizeMenu], ...(low ? [] : [['Enviar a la tele', () => { closeMenu(); castHelp(); }]]), ['Abrir otra sala', fresh], ['Gestionar salas', askRooms], [`Cerrar la sala ${code}`, () => confirmClose(code, mainMenu)],
  ]);
}
function sizeMenu() {
  const title = () => { $('menutitle').textContent = `Imagen al ${zoom} %`; }; title();
  buttons($('menunav'), [['Más pequeña', () => { setZoom(-5); title(); }], ['Más grande', () => { setZoom(5); title(); }], ['Ajuste automático', () => { setZoom(0); title(); }], ['Volver', mainMenu]]);
}
// ---------- salas guardadas ----------
let wantRooms = false;
const askRooms = () => { wantRooms = true; net.send({ t: 'rooms' }); };
const ago = (ms) => (ms < 60e3 ? 'ahora mismo' : ms < 3600e3 ? `hace ${Math.floor(ms / 60e3)} min` : `hace ${Math.floor(ms / 3600e3)} h`);
const STAGE = { empty: 'Vacía', lobby: 'Sin empezar', playing: 'En juego', over: 'Terminada' };
function roomsMenu(list) {
  $('menu').hidden = false; $('menutitle').textContent = list.length ? 'Salas abiertas' : 'No hay salas abiertas';
  buttons($('menunav'), [...list.map((r) => [`${r.code} · ${STAGE[r.stage]}${r.players.length ? ` · ${r.players.slice(0, 3).join(', ')}${r.players.length > 3 ? ` y ${r.players.length - 3} más` : ''}` : ''} · ${ago(r.idleMs)}`, () => roomMenu(r)]), ['Volver', leaveRooms]]);
}
function leaveRooms() { wantRooms = false; if ($('intro').hidden) return mainMenu(); closeMenu(); intro(); }
function roomMenu(r) {
  $('menutitle').textContent = `Sala ${r.code}`;
  const h = Math.ceil(r.closesMs / 3600e3); const here = r.code === code && $('intro').hidden;
  buttons($('menunav'), [
    ...(here ? [] : [['Abrir en esta tele', () => { wantRooms = false; queue.length = 0; shown = null; voice.stop(); closeMenu(); enter(r.code); }]]),
    ...(r.online && !here ? [] : [['Cerrar la sala', () => confirmClose(r.code, () => roomMenu(r))]]),
    [r.online && !here ? 'Volver (hay gente jugando)' : `Volver (se cierra sola en ${h > 1 ? `${h} h` : 'menos de 1 h'})`, askRooms],
  ]);
}
function confirmClose(c, back) {
  $('menutitle').textContent = `¿Cerrar la sala ${c}?`;
  buttons($('menunav'), [['No, volver', back], ['Sí, cerrar y borrar la partida', () => { net.send({ t: 'close', code: c }); }]]);
}
function roomClosed(m) {
  queue.length = 0; shown = null; code = null; panel(''); voice.stop(); store.set('magnate-tv', null);
  $('lobby').hidden = true; $('intro').hidden = false; if (!wantRooms) closeMenu(); intro(); $('hello').textContent = m.msg;
}
const LEVELS = [0.25, 0.5, 0.8, 1]; const nextOf = (l, v) => l[(l.indexOf(v) + 1) % l.length]; const pct = (v) => `${Math.round(v * 100)} %`;
function soundMenu() {
  $('menutitle').textContent = 'Sonido y voz';
  const flag = (key, label) => { const text = () => `${label}: ${prefs[key] ? 'sí' : 'no'}`; return [text(), (b) => { const on = !prefs[key]; prefs = { ...prefs, [key]: on }; applyAudio(); net.send({ t: 'lobby', a: { type: 'sound', key, on } }); b.textContent = text(); play('tap'); }]; };
  const vname = () => `Voz: ${voice.current()?.name.slice(0, 24) ?? 'la del servidor'}`;
  buttons($('menunav'), [
    flag('sfx', 'Efectos de sonido'), [`Volumen de efectos: ${pct(audio.volume)}`, (b) => { audio.volume = nextOf(LEVELS, audio.volume); applyAudio(); b.textContent = `Volumen de efectos: ${pct(audio.volume)}`; play('gain'); }],
    flag('voice', 'Narrador'), flag('cards', 'Leer las cartas'), flag('dice', 'Cantar las tiradas'), flag('plays', 'Contar las jugadas'),
    [`Volumen de voz: ${pct(audio.voiceVolume)}`, (b) => { audio.voiceVolume = nextOf(LEVELS, audio.voiceVolume); applyAudio(); b.textContent = `Volumen de voz: ${pct(audio.voiceVolume)}`; voice.say('Probando la voz.', 2); }],
    [vname(), (b) => { const v = voice.voices(); if (v.length) { audio.voice = v[(v.indexOf(voice.current()) + 1) % v.length].voiceURI; applyAudio(); b.textContent = vname(); } voice.say('Bienvenidos a Magnate.', 2); }],
    ['Volver', mainMenu],
  ]);
}
let page = 0;
function rules(k) {
  page = (k + SECTIONS.length) % SECTIONS.length; const x = SECTIONS[page];
  $('rules').hidden = false;
  $('rules').innerHTML = `<div class="rulepage"><header>${icon(x.icon)}<h2>${x.title}</h2><span>${page + 1} de ${SECTIONS.length}</span></header><ul>${x.items.map((t) => `<li>${t}</li>`).join('')}</ul><nav id="rulenav"></nav></div>`;
  buttons($('rulenav'), [['Anterior', () => turnPage(-1)], ['Cerrar', closeRules], ['Siguiente', () => turnPage(1)]]);
}
// Sin HTTPS el navegador no deja poner un botón propio de Chromecast, y AirPlay desde una web solo envía vídeos
function castHelp() {
  $('rules').hidden = false;
  $('rules').innerHTML = `<div class="rulepage"><header>${icon('lista')}<h2>Enviar a la tele</h2><span>Sin cables</span></header><ul>
    <li><b>Chromecast o Google TV:</b> en Chrome, abre el menú de los tres puntos, elige «Enviar» y después tu tele. Se envía esta pestaña, con su sonido.</li>
    <li><b>AirPlay desde un Mac:</b> abre el Centro de control, pulsa «Duplicar pantalla» y elige tu tele. Después, pon el juego a pantalla completa.</li>
    <li><b>AirPlay desde un iPad:</b> abre aquí esta misma dirección, ponlo en horizontal y usa «Duplicar pantalla».</li>
    <li>El ordenador o el iPad tiene que seguir encendido, enchufado y en el mismo wifi que la tele.</li></ul><nav id="rulenav"></nav></div>`;
  buttons($('rulenav'), [['Pantalla completa', () => { document.documentElement.requestFullscreen?.(); closeRules(); }], ['Cerrar', closeRules]]);
}
function backHelp() {
  $('rules').hidden = false;
  $('rules').innerHTML = `<div class="rulepage back"><header>${icon('lista')}<h2>Volver a la partida</h2><span>Sala ${esc(code)}</span></header><div>${qr()}<ul><li>Escanea el código o abre el juego en el mismo móvil: vuelves a tu sitio directamente.</li><li>Con otro móvil, escanea el código y pulsa «Soy…» con tu nombre.</li><li>Si tu nombre no sale todavía, espera unos segundos.</li></ul></div><nav id="rulenav"></nav></div>`;
  buttons($('rulenav'), [['Cerrar', closeRules]]);
}
function turnPage(d) { play('card'); rules(page + d); pick($('rulenav').children[d > 0 ? 2 : 0]); }
function closeRules() { $('rules').hidden = true; if (!$('intro').hidden) pick($('start').firstChild); }
// Cada tele nombra a su manera las teclas del mando; las más viejas solo dan el código
const CODES = { 4: 'Back', 13: 'Enter', 23: 'Enter', 27: 'Back', 37: 'Left', 38: 'Up', 39: 'Right', 40: 'Down', 166: 'Back', 461: 'Back', 10009: 'Back' };
const NAMES = { Enter: 'Enter', Select: 'Enter', Accept: 'Enter', Escape: 'Back', GoBack: 'Back', BrowserBack: 'Back', XF86Back: 'Back', Backspace: 'Back' };
const keyOf = (e) => NAMES[e.key] ?? CODES[e.keyCode] ?? '';
const openNav = () => (!$('rules').hidden ? $('rulenav') : !$('menu').hidden ? $('menunav') : !$('intro').hidden ? $('start') : null);
const back = () => ($('rules').hidden ? menu() : closeRules());
let backAt = 0;
addEventListener('keydown', (e) => {
  stopAuto();
  if (e.key === '+' || e.key === '-') return setZoom(e.key === '+' ? 5 : -5);
  const k = keyOf(e); if (!k) return undefined;
  e.preventDefault(); const nav = openNav();
  if (k === 'Back') { backAt = performance.now(); return e.repeat ? undefined : back(); }
  if (k === 'Enter') { if (e.repeat) return undefined; return nav ? (nav.querySelector('.cur') ?? nav.firstChild)?.click() : menu(); }
  if (!nav?.children.length) return undefined;
  return pick(toward([...nav.children], nav.querySelector('.cur') ?? nav.firstChild, k));
});
// En muchos navegadores Atrás no llega como tecla, sino que abandona la página
addEventListener('popstate', () => {
  if (!$('intro').hidden && $('menu').hidden && $('rules').hidden) return;
  history.pushState({ magnate: 1 }, ''); if (performance.now() - backAt > 400) back();
});
// Si nadie toca nada, la mesa se abre sola: así se puede jugar aunque el mando no responda
let autoTimer = null;
function stopAuto() { clearInterval(autoTimer); autoTimer = null; $('auto').textContent = ''; }
function startAuto() {
  let left = 15; stopAuto();
  const tick = () => { if (!$('rules').hidden || !$('menu').hidden) return stopAuto(); if (!left) return enter(code); $('auto').textContent = `La mesa se abre sola en ${left--} s`; return undefined; };
  autoTimer = setInterval(tick, 1000); tick();
}
addEventListener('pointerdown', stopAuto);
$('gl').onclick = $('shade').onclick = $('open').onclick = menu;

// Los navegadores no dejan sonar nada hasta el primer toque
for (const t of ['pointerdown', 'keydown']) addEventListener(t, sound.unlock, { once: true });
function intro() {
  const cast = low ? [] : [['Enviar a la tele', castHelp]]; // en la propia tele no hace falta
  $('hello').textContent = 'Compra la ciudad entera antes de que lo hagan los demás.';
  buttons($('start'), code ? [[`Seguir en la sala ${code}`, () => enter(code)], ['Nueva sala', () => enter(null)], ['Salas', askRooms], ['Normas', () => rules(0)], ...cast] : [['Abrir la mesa', () => enter(null)], ['Salas', askRooms], ['Normas', () => rules(0)], ...cast]);
}
async function boot() {
  // PUBLIC_URL manda. Si no, la dirección con la que se abrió la tele; y si es localhost, la IP que averiguó arrancar.sh
  const conf = await fetch('/config').then((r) => r.json()).catch(() => ({}));
  joinUrl = (conf.publicUrl || (isLocal(location.origin) && conf.lanUrl) || location.origin).replace(/\/$/, '');
  try { const { createScene } = await import('./scene.js'); scene = await createScene($('gl'), { low }); } catch (e) {
    console.error(e); $('hello').textContent = 'Este navegador no puede mostrar gráficos 3D (WebGL 2). Prueba con otro.'; return;
  }
  scene.hooks.step = (k) => play('step', k); scene.hooks.land = () => play('land'); voice.init(); applyAudio(); window.magnate = { scene }; fit(); ready = true;
  let first = true;
  net = socket({
    onStatus: (ok) => { $('offline').hidden = ok || first; },
    onOpen: () => {
      if (!first) return $('intro').hidden && code && net.send({ t: 'tv', code });
      first = false; if (params.has('sala')) enter(code); else { intro(); startAuto(); }
    },
    onMessage: (m) => {
      if (m.t === 'room') { code = m.room.code; if (JSON.stringify(m.room.sound) !== JSON.stringify(prefs)) { prefs = m.room.sound; applyAudio(); } store.set('magnate-tv', code); m.room.at = performance.now(); queue.push({ ...m, at: m.room.at }); pump(); } else if (m.t === 'rooms') { if (wantRooms) roomsMenu(m.list); } else if (m.t === 'closed') { if (m.code === code) roomClosed(m); } else if (m.t === 'error' && m.re === 'close') { $('menutitle').textContent = m.msg; } else if (m.t === 'error' && m.re === 'tv') { code = null; store.set('magnate-tv', null); $('intro').hidden = false; intro(); $('hello').textContent = m.msg; startAuto(); } else if (m.t === 'screen') setZoom(m.d);
    },
  });
}
boot();
