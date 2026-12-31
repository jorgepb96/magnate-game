import { BOARD, FIGURES, GROUPS, GROUP_CELLS, NOTES, RULES, money, mortgageFee, unmortgageCost } from '/engine/board.js';
import * as R from '/engine/rules.js';
import { totalMs } from '/engine/timing.js';
import { esc, figureSvg, icon } from './icons.js';
import { deed, gcard, houses, prizes, socket, store } from './pieces.js';
import { SECTIONS } from './rules-text.js';

const app = document.getElementById('app');
const KEY = 'magnate-seat';
let seat = store.get(KEY); let room = null; let online = false; let busy = false; let animating = false;
let lastMsg = ''; let deadline = null; let pending = null; let applyAt = 0; let timer = null;
const emptySide = () => ({ cash: 0, props: [], cards: 0 });
const ui = { tab: 'play', code: new URLSearchParams(location.search).get('sala')?.toUpperCase() ?? '', peek: null, name: store.get('magnate-name') ?? '', figure: null, sheet: null, plan: {}, trade: null, bid: '', confirm: null, rules: false, delta: null };
if (seat && ui.code && seat.code !== ui.code) seat = null;

// ---------- red ----------
const net = socket({
  onStatus(ok) { online = ok; render(); },
  onOpen() { if (seat) net.send({ t: 'join', ...seat }); else if (ui.code.length === 4) net.send({ t: 'peek', code: ui.code }); },
  onMessage(m) {
    if (m.t === 'room') return receive(m);
    busy = false;
    if (m.t === 'joined') { seat = { code: m.code, id: m.id, secret: m.secret }; store.set(KEY, seat); } else if (m.t === 'peek') { ui.peek = m.room; ui.figure = null; } else if (m.t === 'left') { forget(); } else if (m.t === 'closed') { ui.code = ''; seat = null; room = null; ui.peek = null; pending = null; animating = false; clearTimeout(timer); store.set(KEY, null); toast(m.msg); } else if (m.t === 'error') {
      if (m.re === 'join' && seat && !room) forget();
      if (m.re === 'join' && ui.code) net.send({ t: 'peek', code: ui.code });
      toast(m.msg);
    }
    render();
  },
});
function forget() { ui.code = seat?.code ?? ui.code; seat = null; room = null; ui.peek = null; store.set(KEY, null); if (ui.code) net.send({ t: 'peek', code: ui.code }); }
// El móvil espera a que la tele acabe la animación: así no destripa la tirada
function receive(m) {
  busy = false; const now = performance.now();
  const ms = m.room.tv && room?.game && m.room.game ? totalMs(m.events) : 0;
  applyAt = Math.max(applyAt, now) + ms; pending = { room: m.room, at: now };
  clearTimeout(timer);
  if (applyAt - now < 60) return settle();
  animating = true; lastMsg = m.events.findLast((e) => e.type === 'dice')?.msg ?? lastMsg; render();
  timer = setTimeout(settle, applyAt - now);
}
function settle() {
  animating = false; const before = room && mine(); const was = room?.game ? me().cash : null; room = pending.room;
  deadline = room.timerMs === null ? null : pending.at + room.timerMs;
  const g = room.game;
  if (g && was !== null && me().cash !== was) { const d = me().cash - was; ui.delta = { d, at: performance.now() }; setTimeout(render, 2100); buzz(d > 0 ? [35, 40, 35] : 90); }
  if (!g) Object.assign(ui, { tab: 'play', sheet: null, trade: null });
  if (g && mine() && !before) { buzz([120, 60, 120]); if (g.phase !== 'manage') ui.tab = 'play'; }
  if (ui.sheet !== null && g) ui.plan = Object.fromEntries(Object.entries(ui.plan).filter(([i]) => g.props[i].owner === seat.id));
  render();
}
const buzz = (p) => { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(p); };
const mine = () => !!(room?.game && seat && R.waitingOn(room.game).includes(seat.id));
const act = (type, extra) => { if (busy || animating) return; busy = net.send({ t: 'act', a: { type, ...extra } }); if (!busy) toast('Sin conexión. Reintentando…'); };
const lobby = (type, extra) => net.send({ t: 'lobby', a: { type, ...extra } });
let toastTimer;
function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3500); }

// ---------- plantillas ----------
const P = (id) => R.player(room.game, id);
const me = () => P(seat.id);
const color = (f) => FIGURES.find((x) => x.id === f).color;
const attrs = (a) => Object.entries(a).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
const btn = (label, a, cls = '', off = false) => `<button class="btn ${cls}"${attrs(a)} ${off ? 'disabled' : ''}>${label}</button>`;
const hero = (title, text = '', inner = '') => `<section class="hero"><h2>${title}</h2>${text ? `<p>${text}</p>` : ''}${inner}</section>`;
const stack = (...x) => `<div class="stack">${x.filter(Boolean).join('')}</div>`;
const ownTag = (p) => `<span class="own" style="--c:${p.color}">${figureSvg(p.figure)}${esc(p.name)}</span>`;
const pips = (l) => (l ? `<span class="pips">${l === 5 ? icon('hotel') : icon('casa').repeat(l)}</span>` : '');

function home() {
  const r = ui.peek;
  if (!r) return `<main class="home"><h1>MAGNATE</h1><div class="stack"><label>Código que aparece en la tele<input class="code" id="code" type="text" maxlength="4" autocomplete="off" autocapitalize="characters" placeholder="ABCD" value="${esc(ui.code)}"></label>${btn('Entrar', { do: 'peek' }, 'main')}<p>¿Aún no hay mesa? Abre <a href="/tv">/tv</a> en la tele o el proyector.</p>${btn('Normas', { do: 'rules' })}</div></main>`;
  if (r.game || r.players.length >= RULES.maxPlayers) {
    const free = r.players.filter((p) => !p.online);
    return `<main class="home"><h1>MAGNATE</h1><div class="stack"><h2>Sala ${r.code}</h2><p>${free.length ? 'La partida está en marcha. Si ya jugabas, recupera tu sitio.' : 'La partida está en marcha y todos los sitios están ocupados.'}</p>${free.map((p) => btn(`Soy ${esc(p.name)}`, { do: 'claimseat', id: p.id })).join('')}${btn('Usar otro código', { do: 'back' })}</div></main>`;
  }
  const used = r.players.map((p) => p.figure);
  return `<main class="home"><h1>MAGNATE</h1><div class="stack"><label>Tu nombre<input id="name" type="text" maxlength="12" autocomplete="nickname" value="${esc(ui.name)}"></label><h3>Tu figura</h3><div class="figs">${FIGURES.map((f) => `<button data-do="figure" data-id="${f.id}" style="--c:${f.color}" aria-pressed="${ui.figure === f.id}" ${used.includes(f.id) ? 'disabled' : ''}>${figureSvg(f.id)}${f.name}</button>`).join('')}</div>${btn('Sentarme a la mesa', { do: 'join' }, 'main')}${btn('Usar otro código', { do: 'back' })}</div></main>`;
}
function waiting() {
  const host = room.host === seat.id; const h = room.players.find((p) => p.id === room.host);
  return `<main class="home"><h1>MAGNATE</h1><div class="stack"><h2>Sala ${room.code}</h2>
    <div class="group">${room.players.map((p) => `<div class="line" style="--c:${color(p.figure)};color:var(--ink)">${figureSvg(p.figure)}${esc(p.name)}${p.id === seat.id ? ' (tú)' : ''}${p.online ? '' : ' · sin conexión'}${host && p.id !== seat.id ? `<button class="r" data-do="remove" data-id="${p.id}">Quitar</button>` : ''}</div>`).join('')}</div>
    ${host ? `<h3>Duración</h3><div class="segs" style="color:var(--ink)">${[0, 60, 90, 120].map((m) => `<button data-do="limit" data-m="${m}" aria-pressed="${room.limit === m}">${m ? `${m} min` : 'Sin límite'}</button>`).join('')}</div>
    <p>${room.limit ? 'Al acabar el tiempo gana quien reúna más patrimonio.' : 'Gana la última persona que no se arruine.'}</p>${btn(room.players.length < 2 ? 'Falta otra persona' : 'Empezar la partida', { do: 'start' }, 'main', room.players.length < 2)}` : `<p>${esc(h?.name ?? '')} empieza la partida cuando estéis todos.</p>`}
    ${soundBox()}${btn('Normas', { do: 'rules' })}${btn('Salir de la sala', { do: 'leave' })}${closeBox()}</div></main>`;
}

function playTab() {
  const g = room.game; const t = g.tasks[0]; const m = me(); let top;
  const canBuild = R.canSpend(g) && Object.keys(GROUP_CELLS).some((k) => GROUPS[k].house && R.ownsGroup(g, m.id, k) && !GROUP_CELLS[k].some((i) => g.props[i].mortgaged) && R.groupLevels(g, k).some((l) => l < 5));
  const buildBtn = canBuild ? btn('Construir', { do: 'tab', tab: 'props' }) : '';
  if (animating) top = `<section class="hero watch">${icon('dado')}<h2>Mira la tele</h2><p>${esc(lastMsg)}</p></section>`;
  else if (g.phase === 'over') {
    const w = P(g.result.winner);
    top = hero(w.id === m.id ? '¡Has ganado!' : `Gana ${esc(w.name)}`, `Tu patrimonio: ${money(g.result.ranking.find((r) => r.id === m.id).worth)}.`, room.host === m.id ? stack(btn('Jugar otra', { do: 'again' }, 'main')) : '<p>Quien creó la sala puede empezar otra.</p>') + prizes(g).map((x) => `<section class="prize" style="--c:${x.player.color}"><b>${x.title}</b> ${esc(x.player.name)}, ${x.text}</section>`).join('');
  } else if (m.bankrupt) top = hero('Estás fuera', 'Tus propiedades ya tienen otro dueño. Puedes seguir la partida en la tele.');
  else if (!mine()) {
    const names = R.waitingOn(g).map((id) => esc(P(id).name));
    const what = { order: 'por tirar', roll: 'va a tirar', buy: 'decide si compra', auction: 'puede pujar', card: 'lee su carta', debt: 'reúne dinero', manage: 'termina su turno', claim: 'decide si edifica', place: 'elige calle', transfer: 'decide sobre una hipoteca' }[g.phase];
    if (g.phase === 'auction') top = auction(g, t, m);
    else top = hero(names.length > 1 ? 'Esperando a varios' : `Le toca a ${names[0]}`, names.length > 1 ? names.join(', ') : `${names[0]} ${what}. Mientras, puedes negociar.`, buildBtn ? stack(buildBtn) : '');
  } else if (g.phase === 'order') top = hero('¿Quién empieza?', 'Sale quien saque más.', stack(rollBtn('Tirar')));
  else if (g.phase === 'roll' && m.inJail) {
    top = hero('Estás en la cárcel', `Intento ${m.jailTurns + 1} de 3. Si a la tercera no sacas dobles, pagas ${money(RULES.jailFine)} y sales.`, stack(rollBtn('Tirar a dobles'),
      btn(`Pagar ${money(RULES.jailFine)} y tirar`, { act: 'payJail' }, '', m.cash < RULES.jailFine), m.cards.length ? btn('Usar mi carta y tirar', { act: 'useCard' }) : ''));
  } else if (g.phase === 'roll') top = hero(g.turn.doubles ? 'Dobles: tira otra vez' : 'Te toca', g.turn.doubles === 2 ? 'Cuidado: un tercer doble te lleva a la cárcel.' : `Estás en ${BOARD[m.pos].name}.`, stack(rollBtn('Tirar'), buildBtn));
  else if (g.phase === 'manage') top = hero('¿Algo más?', `Estás en ${BOARD[m.pos].name}.`, stack(btn('Terminar turno', { act: 'endTurn' }, 'main'), buildBtn, btn('Proponer un trato', { do: 'tab', tab: 'trade' })));
  else if (g.phase === 'buy') {
    const { price, name } = BOARD[t.prop]; const short = price - m.cash;
    top = hero(`¿Compras ${name}?`, short > 0 ? `Te faltan ${money(short)}. Puedes hipotecar o vender en Propiedades.` : `Te quedarían ${money(-short)}.`, `${deed(t.prop, g)}${stack(btn(`Comprar por ${money(price)}`, { act: 'buy' }, 'main', short > 0), btn('No, a subasta<small>Tú también podrás pujar</small>', { act: 'decline' }))}`);
  } else if (g.phase === 'card') top = hero('Tu carta', '', gcard(t.deck, t.id) + stack(btn('Aceptar', { act: 'ack' }, 'main')));
  else if (g.phase === 'auction') top = auction(g, t, m);
  else if (g.phase === 'claim') top = hero('¿Quieres edificar?', `${esc(P(t.p).name)} va a edificar y la banca va justa: ${g.bank.houses} casas y ${g.bank.hotels} hoteles. Si tú también quieres, se subasta.`, `${bar(20000)}${stack(btn('Sí, quiero pujar', { act: 'claim', want: true }, 'main'), btn('No', { act: 'claim', want: false }))}`);
  else if (g.phase === 'place') top = hero('¿Dónde edificas?', '', stack(...R.placeable(g, m.id, t.unit, t.paid).map((i) => btn(BOARD[i].name, { act: 'place', prop: i }))));
  else if (g.phase === 'transfer') top = hero('Recibes una hipoteca', `${BOARD[t.prop].name} está hipotecada. Decide qué hacer.`, stack(btn(`Levantarla por ${money(unmortgageCost(t.prop))}`, { act: 'transfer', lift: true }, 'main', m.cash < unmortgageCost(t.prop)), btn(`Mantenerla y pagar ${money(mortgageFee(t.prop))}`, { act: 'transfer', lift: false })));
  else if (g.phase === 'debt') {
    const can = R.liquid(g, m.id) >= t.amount;
    top = hero(`Debes ${money(t.amount)}`, `${esc(t.why)}, a favor de ${t.to ? esc(P(t.to).name) : 'la banca'}. Te faltan ${money(t.amount - m.cash)}.${can ? ' En cuanto los reúnas se paga solo.' : ' Ni vendiendo e hipotecando todo llegas: solo te salva un trato.'}`,
      stack(btn('Vender o hipotecar', { do: 'tab', tab: 'props' }, 'main'), btn('Proponer un trato', { do: 'tab', tab: 'trade' }), can ? '' : confirmBtn('Declararme en quiebra', 'bankrupt')));
  }
  let rest = m.cash; const NC = { 500: '#F0CF7C', 100: '#EDB888', 50: '#B4CBEA', 20: '#AEDBBD', 10: '#F2E6A6', 5: '#EBC4DB', 1: '#F1EFE7' };
  const notes = NOTES.map((n) => { const k = Math.floor(rest / n); rest -= k * n; return k ? `<span class="note" style="--n:${NC[n]}">${n} <em>× ${k}</em></span>` : ''; }).join('');
  return `${top}${m.bankrupt ? '' : `<h3>Tu cartera</h3><div class="notes">${notes || 'Sin efectivo'}${m.cards.length ? `<span class="note" style="--n:#fff">Salir de la cárcel × ${m.cards.length}</span>` : ''}</div>`}<h3>Últimas jugadas</h3><ul class="log">${g.log.slice(-6).reverse().map((l) => `<li>${esc(l.msg)}</li>`).join('')}</ul>`;
}
const rollBtn = (label) => `<button class="btn main roll" data-act="roll">${icon('dado')}${label}${icon('dado')}</button>`;
const confirmBtn = (label, a) => (ui.confirm === a ? `<div class="stack"><p>No se puede deshacer. ¿Seguro?</p>${btn('Sí, dejo la partida', { act: a }, 'warn')}${btn('No', { do: 'noconfirm' })}</div>` : btn(label, { do: 'confirm', a }));
const bar = (total) => { const ms = Math.max(0, (deadline ?? 0) - performance.now()); return `<div class="bar"><i data-ms="${ms}" data-total="${total}"></i></div>`; };
function auction(g, t, m) {
  const what = t.unit ? `1 ${t.unit}` : BOARD[t.prop].name; const top = t.bidder && P(t.bidder);
  const body = `<div class="big num">${t.high ? money(t.high) : 'Sin pujas'}</div>${bar(15000)}`;
  if (t.bidder === m.id) return hero(`Subasta: ${what}`, 'Tu puja es la más alta.', body);
  if (!t.active.includes(m.id)) return hero(`Subasta: ${what}`, top ? `Gana ${esc(top.name)}. Tú ya no pujas.` : 'No participas.', body);
  const min = R.minBidFor(g, m.id, t); const opts = [min, min + 10, min + 50];
  return hero(`Subasta: ${what}`, `${top ? `Gana ${esc(top.name)}.` : 'Nadie ha pujado aún.'} Tienes ${money(m.cash)}.`, `${body}<div class="stack"><div class="bids">${opts.map((v) => btn(money(v), { act: 'bid', amount: v }, 'main', v > m.cash)).join('')}</div>
    <div class="row"><input id="bid" type="number" inputmode="numeric" min="${min}" aria-label="Otra cantidad" placeholder="Otra" value="${esc(ui.bid)}">${btn('Pujar', { do: 'bid' })}</div>${btn('Retirarme', { act: 'pass' })}${t.unit ? '' : deed(t.prop, g)}</div>`);
}

function propsTab() {
  const g = room.game; const m = me(); const ids = R.ownedBy(g, m.id);
  const groups = Object.entries(GROUP_CELLS).filter(([, c]) => c.some((i) => ids.includes(i)));
  if (!groups.length) return '<h2>Tus propiedades</h2><p style="margin-top:12px">Todavía no tienes ninguna. Cae en una casilla libre para comprarla.</p>';
  return `<h2>Tus propiedades</h2><p class="mute" style="margin-top:8px">Toca un color para edificar, vender o hipotecar.</p>${groups.map(([k, cells]) => {
    const n = cells.filter((i) => ids.includes(i)).length;
    return `<section class="group" style="--g:${GROUPS[k].color};--gi:${GROUPS[k].ink}"><header><span>${GROUPS[k].name}</span><span>${n === cells.length ? 'Completo' : `${n} de ${cells.length}`}</span></header>${cells.filter((i) => ids.includes(i)).map((i) => {
      const s = g.props[i]; return `<button class="line ${s.mortgaged ? 'off' : ''}" data-do="sheet" data-id="${k}">${BOARD[i].name} ${pips(s.level)}<span class="r">${s.mortgaged ? 'Hipotecada' : BOARD[i].type === 'util' ? `${R.rentFor(g, i, 1)} × dados` : money(R.rentFor(g, i, 7))}</span></button>`;
    }).join('')}</section>`;
  }).join('')}`;
}
function groupSheet() {
  const g = room.game; const m = me(); const k = ui.sheet; const cells = GROUP_CELLS[k]; const own = cells.filter((i) => g.props[i].owner === m.id);
  if (!own.length) return '';
  let planner = '';
  if (GROUPS[k].house && R.ownsGroup(g, m.id, k)) {
    const lv = (i) => ui.plan[i] ?? g.props[i].level; const diff = cells.reduce((t, i) => t + lv(i) - g.props[i].level, 0); const changed = cells.some((i) => lv(i) !== g.props[i].level);
    const levels = Object.fromEntries(cells.map((i) => [i, lv(i)])); const sell = diff < 0; const r = changed ? (sell ? R.checkSell : R.checkBuild)(g, m.id, levels) : null;
    const allowed = sell ? R.canRaise(g) : R.canSpend(g);
    planner = `<h3>Edificios</h3><p class="mute">${money(GROUPS[k].house)} cada uno; se venden a mitad. Quedan ${g.bank.houses} casas y ${g.bank.hotels} hoteles.</p>
      ${cells.map((i) => `<div class="step"><b>${BOARD[i].name}</b><button class="sq" data-do="lvl" data-id="${i}" data-d="-1" aria-label="Quitar en ${BOARD[i].name}" ${lv(i) ? '' : 'disabled'}>−</button><output>${lv(i) ? houses(lv(i)) : 'Solar'}</output><button class="sq" data-do="lvl" data-id="${i}" data-d="1" aria-label="Añadir en ${BOARD[i].name}" ${lv(i) < 5 ? '' : 'disabled'}>+</button></div>`).join('')}
      <div class="stack">${cells.some((i) => lv(i) < 5) ? btn('Añadir uno en cada calle', { do: 'all' }) : ''}
      ${r?.error ? `<p class="err">${esc(r.error)}</p>` : changed ? (allowed ? btn(`${sell ? 'Vender y cobrar' : 'Edificar por'} ${money(r.total)}`, { act: sell ? 'sell' : 'build', levels: JSON.stringify(levels) }, 'main') : '<p class="err">Espera a que se resuelva la jugada.</p>') : ''}</div>`;
  } else if (GROUPS[k].house) planner = `<p class="mute">Te faltan para edificar: ${cells.filter((i) => !own.includes(i)).map((i) => { const o = g.props[i].owner; return `${BOARD[i].name} (${o ? esc(P(o).name) : 'libre'})`; }).join(', ')}.</p>`;
  const built = R.groupHasBuildings(g, k);
  const loans = built ? '<p class="mute">Para hipotecar, vende antes todos los edificios de este color.</p>' : own.map((i) => {
    const up = g.props[i].mortgaged; const r = up ? R.checkUnmortgage(g, m.id, i) : R.checkMortgage(g, m.id, i); const ok = up ? R.canSpend(g) : R.canRaise(g);
    return btn(`${up ? 'Levantar la de' : 'Hipotecar'} ${BOARD[i].name}<small>${r.error ?? (up ? `Pagas ${money(r.total)}` : `Cobras ${money(r.total)} y deja de dar renta`)}</small>`, { act: up ? 'unmortgage' : 'mortgage', prop: i }, '', !!r.error || !ok);
  }).join('');
  return `<div class="sheet" data-do="close"><div data-do="stay" role="dialog" aria-label="${GROUPS[k].name}"><header style="--g:${GROUPS[k].color};--gi:${GROUPS[k].ink}"><b>${GROUPS[k].name}</b><button data-do="close">Cerrar</button></header><div class="stack">${planner}<h3>Hipotecas</h3>${loans}${own.map((i) => deed(i, g)).join('')}</div></div></div>`;
}

const sideText = (g, s) => [...s.props.map((i) => BOARD[i].name + (g.props[i].mortgaged ? ' (hipotecada)' : '')), s.cash ? money(s.cash) : '', s.cards ? `${s.cards} carta${s.cards > 1 ? 's' : ''} de la cárcel` : ''].filter(Boolean).join(', ');
function tradeTab() {
  const g = room.game; const m = me(); const t = ui.trade;
  if (t) {
    const o = P(t.to);
    if (!o || o.bankrupt) { ui.trade = null; return tradeTab(); }
    const half = (p, key, title) => {
      const s = t[key]; const props = R.ownedBy(g, p.id).filter((i) => !R.groupHasBuildings(g, BOARD[i].group));
      return `<h3>${title}</h3><section class="group">${props.map((i) => `<button class="line" data-do="tprop" data-side="${key}" data-id="${i}" aria-pressed="${s.props.includes(i)}"><span class="check"></span><span style="width:14px;height:26px;border-radius:4px;background:${GROUPS[BOARD[i].group].color}"></span>${BOARD[i].name}<span class="r">${g.props[i].mortgaged ? 'Hipoteca' : money(BOARD[i].price)}</span></button>`).join('') || '<div class="line">Sin propiedades que se puedan ceder</div>'}
        ${p.cards.length ? `<button class="line" data-do="tcard" data-side="${key}" aria-pressed="${s.cards > 0}"><span class="check"></span>Carta para salir de la cárcel</button>` : ''}</section>
        <label>Dinero (tiene ${money(p.cash)})<input id="cash-${key}" data-cash="${key}" type="number" inputmode="numeric" min="0" max="${p.cash}" value="${s.cash || ''}" placeholder="0"></label>`;
    };
    const r = R.checkTrade(g, R.cleanTrade({ ...t, from: m.id }));
    return `<div class="stack"><h2>Trato con ${esc(o.name)}</h2>${half(m, 'give', 'Tú das')}${half(o, 'get', `${esc(o.name)} da`)}${r.error ? `<p class="err">${esc(r.error)}</p>` : ''}${btn('Proponer', { do: 'offer' }, 'main', !!r.error || !R.canTrade(g))}${btn('Cancelar', { do: 'notrade' })}</div>`;
  }
  const inn = g.trades.filter((x) => x.to === m.id); const out = g.trades.filter((x) => x.from === m.id);
  return `<div class="stack"><h2>Tratos</h2>${inn.map((x) => hero(`${esc(P(x.from).name)} te propone`, `<b>Recibes:</b> ${esc(sideText(g, x.give))}<br><b>Das:</b> ${esc(sideText(g, x.get))}`, stack(btn('Aceptar', { act: 'accept', trade: x.id }, 'main', !R.canTrade(g)), `<div class="row">${btn('Contraoferta', { do: 'counter', id: x.id })}${btn('Rechazar', { act: 'reject', trade: x.id })}</div>`))).join('')}
    ${out.map((x) => `<section class="group"><div class="line"><span>A ${esc(P(x.to).name)}: das ${esc(sideText(g, x.give))} por ${esc(sideText(g, x.get))}</span></div><button class="line" data-act="reject" data-trade="${x.id}"><b>Retirar la oferta</b></button></section>`).join('')}
    ${m.bankrupt ? '' : `<h3>¿Con quién quieres negociar?</h3>${R.active(g).filter((p) => p.id !== m.id).map((p) => btn(`${esc(p.name)}<small>${R.ownedBy(g, p.id).length} propiedades, ${money(p.cash)}</small>`, { do: 'trade', id: p.id })).join('')}`}</div>`;
}
function tableTab() {
  const g = room.game; const free = Object.values(g.props).filter((p) => !p.owner).length; const m = me();
  return `<h2>La mesa</h2><div style="margin:14px 0 4px">${btn('Consultar las normas', { do: 'rules' })}</div><section class="group">${g.players.map((p) => { const on = room.players.find((x) => x.id === p.id)?.online; return `<div class="line ${p.bankrupt ? 'off' : ''}" style="--c:${p.color}">${figureSvg(p.figure)}<span>${esc(p.name)}<br><small class="mute">${p.bankrupt ? 'Fuera de la partida' : `${on ? '' : 'Sin conexión · '}${p.inJail ? 'En la cárcel' : BOARD[p.pos].name}`}</small></span><span class="r">${p.bankrupt ? '' : money(p.cash)}${!on && !p.bankrupt && room.host === m.id && g.phase !== 'over' ? `<br>${ui.confirm === p.id ? `<button data-do="kick" data-id="${p.id}"><u>Sí, retirar</u></button>` : `<button data-do="confirm" data-a="${p.id}"><u>Retirar</u></button>`}` : ''}</span></div>`; }).join('')}</section>
    <p style="margin:18px 0 4px"><b>Banca:</b> ${g.bank.houses} casas, ${g.bank.hotels} hoteles y ${free} propiedades libres.</p>
    ${Object.entries(GROUP_CELLS).map(([k, cells]) => `<section class="group" style="--g:${GROUPS[k].color};--gi:${GROUPS[k].ink}"><header>${GROUPS[k].name}</header>${cells.map((i) => { const s = g.props[i]; return `<div class="line">${BOARD[i].name} ${pips(s.level)}${s.owner ? ownTag(P(s.owner)) : `<span class="r">Libre · ${money(BOARD[i].price)}</span>`}</div>`; }).join('')}</section>`).join('')}
    ${soundBox()}
    ${m.bankrupt || g.phase === 'over' ? '' : `<div style="margin-top:28px">${confirmBtn('Abandonar la partida', 'resign')}</div>`}<div style="margin-top:14px">${closeBox()}</div>`;
}
function game() {
  const g = room.game; const m = me(); const n = g.trades.filter((t) => t.to === m.id).length;
  const tab = { play: playTab, props: propsTab, trade: tradeTab, table: tableTab }[ui.tab];
  const nav = [['play', 'dado', 'Jugar', mine() && ui.tab !== 'play' ? '!' : ''], ['props', 'casa', 'Propiedades'], ['trade', 'trato', 'Tratos', n || ''], ['table', 'lista', 'La mesa']];
  return `<header class="top" style="--c:${m.color}">${figureSvg(m.figure)}<div><b>${esc(m.name)}</b><span>${m.bankrupt ? 'Fuera' : m.inJail ? 'En la cárcel' : BOARD[m.pos].name}</span></div><div class="num">${money(m.cash)}</div>${ui.delta && performance.now() - ui.delta.at < 2000 ? `<i class="delta ${ui.delta.d > 0 ? 'up' : ''}">${ui.delta.d > 0 ? '+' : '−'}${money(Math.abs(ui.delta.d))}</i>` : ''}</header>
    <main class="body">${tab()}</main><nav class="tabs"><div role="tablist">${nav.map(([id, ic, label, badge]) => `<button role="tab" aria-selected="${ui.tab === id}" data-do="tab" data-tab="${id}">${icon(ic)}${label}${badge ? `<i>${badge}</i>` : ''}</button>`).join('')}</div></nav>${ui.sheet ? groupSheet() : ''}`;
}

const rulesSheet = () => `<div class="sheet" data-do="norules"><div data-do="stay" role="dialog" aria-label="Normas"><header style="--g:var(--cobalt);--gi:#fff"><b>Normas</b><button data-do="norules">Cerrar</button></header>${SECTIONS.map((x) => `<details class="rule"><summary>${icon(x.icon)}${x.title}</summary><ul>${x.items.map((t) => `<li>${t}</li>`).join('')}</ul></details>`).join('')}</div></div>`;
const closeBox = () => (room.host !== seat.id ? '' : ui.confirm === 'close' ? `<div class="stack"><p>Se cierra para todos y se borra la partida. ¿Seguro?</p>${btn('Sí, cerrar la sala', { do: 'closeroom' }, 'warn')}${btn('No', { do: 'noconfirm' })}</div>` : btn('Cerrar la sala', { do: 'confirm', a: 'close' }));
const soundBox = () => (room.host !== seat.id ? '' : `<h3 style="margin-top:26px">Sonido en la tele</h3><section class="group">${[['sfx', 'Efectos de sonido'], ['voice', 'Narrador'], ['cards', 'Leer las cartas'], ['dice', 'Cantar las tiradas'], ['plays', 'Contar las jugadas']].map(([k, t]) => { const on = room.sound[k]; const off = !room.sound.voice && !['sfx', 'voice'].includes(k); return `<button class="line" role="switch" aria-checked="${on}" data-do="sound" data-key="${k}" ${off ? 'disabled' : ''}>${t}<span class="switch"></span></button>`; }).join('')}</section>`);

function render() {
  const f = document.activeElement; const id = f?.id; const sel = f?.type === 'text' ? [f.selectionStart, f.selectionEnd] : null; const open = [...app.querySelectorAll('.rule')].map((d) => d.open); const sheetTop = app.querySelector('.sheet > div')?.scrollTop;
  const top = online ? '' : '<div class="offline">Conectando…</div>';
  app.innerHTML = top + (!seat ? home() : !room ? '<main class="home"><h1>MAGNATE</h1><p>Volviendo a tu sitio…</p></main>' : room.game ? game() : waiting()) + (ui.rules ? rulesSheet() : '');
  if (id) { const n = document.getElementById(id); n?.focus({ preventScroll: true }); if (sel) n?.setSelectionRange(...sel); }
  app.querySelectorAll('.rule').forEach((d, k) => { d.open = !!open[k]; });
  if (sheetTop) { const s = app.querySelector('.sheet > div'); if (s) s.scrollTop = sheetTop; }
  app.querySelectorAll('.bar i').forEach((i) => { const ms = Number(i.dataset.ms); i.style.transform = `scaleX(${Math.min(1, ms / i.dataset.total)})`; i.getBoundingClientRect(); i.style.transition = `transform ${ms}ms linear`; i.style.transform = 'scaleX(0)'; });
}

// ---------- interacción ----------
const DO = {
  peek() { ui.code = ui.code.trim().toUpperCase(); if (ui.code.length !== 4) return toast('El código tiene 4 letras.'); net.send({ t: 'peek', code: ui.code }); },
  back() { ui.peek = null; ui.code = ''; },
  figure(d) { ui.figure = d.id; },
  join() { if (!ui.name.trim()) return toast('Escribe tu nombre.'); if (!ui.figure) return toast('Elige una figura.'); store.set('magnate-name', ui.name.trim()); net.send({ t: 'join', code: ui.peek.code, name: ui.name, figure: ui.figure }); },
  claimseat(d) { net.send({ t: 'join', code: ui.peek.code, id: d.id, claim: true }); },
  leave: () => lobby('leave'), start: () => lobby('start'), again: () => lobby('again'), remove: (d) => lobby('remove', { id: d.id }), kick(d) { ui.confirm = null; lobby('kick', { id: d.id }); }, limit: (d) => lobby('limit', { minutes: Number(d.m) }),
  tab(d) { ui.tab = d.tab; ui.confirm = null; scrollTo(0, 0); },
  sheet(d) { ui.sheet = d.id; ui.plan = {}; }, close() { ui.sheet = null; ui.plan = {}; }, stay() {},
  lvl(d) { ui.plan[d.id] = (ui.plan[d.id] ?? room.game.props[d.id].level) + Number(d.d); },
  all() { for (const i of GROUP_CELLS[ui.sheet]) ui.plan[i] = Math.min(5, (ui.plan[i] ?? room.game.props[i].level) + 1); },
  rules() { ui.rules = true; }, norules() { ui.rules = false; }, sound(d) { lobby('sound', { key: d.key, on: !room.sound[d.key] }); },
  closeroom() { ui.confirm = null; net.send({ t: 'close', code: seat.code }); },
  confirm(d) { ui.confirm = d.a; }, noconfirm() { ui.confirm = null; },
  bid() { const amount = Number(ui.bid); if (!Number.isInteger(amount) || amount <= 0) return toast('Escribe una cantidad entera.'); act('bid', { amount }); ui.bid = ''; },
  trade(d) { ui.trade = { to: d.id, give: emptySide(), get: emptySide(), reply: null }; scrollTo(0, 0); }, notrade() { ui.trade = null; },
  tprop(d) { const s = ui.trade[d.side]; const i = Number(d.id); s.props = s.props.includes(i) ? s.props.filter((x) => x !== i) : [...s.props, i]; },
  tcard(d) { const s = ui.trade[d.side]; s.cards = s.cards ? 0 : 1; },
  counter(d) { const t = room.game.trades.find((x) => x.id === Number(d.id)); ui.trade = { to: t.from, give: structuredClone(t.get), get: structuredClone(t.give), reply: t.id }; scrollTo(0, 0); },
  offer() { const { to, give, get, reply } = ui.trade; if (busy || animating) return; if (reply && room.game.trades.some((x) => x.id === reply)) net.send({ t: 'act', a: { type: 'reject', trade: reply } }); act('offer', { to, give, get }); ui.trade = null; },
};
app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act],[data-do]'); if (!b || b.disabled) return;
  const { act: type, do: name, ...d } = b.dataset;
  if (type) {
    const extra = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, JSON.parse(v)]));
    act(type, extra); ui.confirm = null; if (type === 'build' || type === 'sell') ui.plan = {};
    return;
  }
  DO[name](d); if (name !== 'stay') render();
});
app.addEventListener('input', (e) => {
  const { id, value, dataset } = e.target;
  if (id === 'code') { ui.code = value.toUpperCase(); if (ui.code.length === 4) DO.peek(); } else if (id === 'name') ui.name = value; else if (id === 'bid') ui.bid = value; else if (dataset.cash) { ui.trade[dataset.cash].cash = Math.max(0, Math.trunc(Number(value) || 0)); render(); }
});
app.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'name') DO.join(); if (e.key === 'Enter' && e.target.id === 'bid') DO.bid(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
render();
