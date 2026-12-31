// Consultas sobre el estado, sin efectos. El móvil las usa para saber qué ofrecer
// y el motor para validar, así que ambos aplican exactamente las mismas reglas.
import {
  BOARD, GROUPS, GROUP_CELLS, RAIL_RENT, RULES,
  isOwnable, mortgageValue, mortgageFee, unmortgageCost,
} from './board.js';

export const player = (s, id) => s.players.find((p) => p.id === id);
export const active = (s) => s.players.filter((p) => !p.bankrupt);
export const ownedBy = (s, id) => Object.keys(s.props).map(Number).filter((i) => s.props[i].owner === id);
export const groupLevels = (s, group) => GROUP_CELLS[group].map((i) => s.props[i].level);
export const ownsGroup = (s, id, group) => GROUP_CELLS[group].every((i) => s.props[i].owner === id);
export const groupHasBuildings = (s, group) => groupLevels(s, group).some((l) => l > 0);
const countKind = (s, id, group) => GROUP_CELLS[group].filter((i) => s.props[i].owner === id).length;

export function rentFor(s, i, diceTotal, mult) {
  const c = BOARD[i];
  const p = s.props[i];
  if (!p?.owner || p.mortgaged) return 0;
  if (c.type === 'rail') return RAIL_RENT[countKind(s, p.owner, c.group)] * (mult === 'double' ? 2 : 1);
  if (c.type === 'util') return diceTotal * (mult === 'x10' || countKind(s, p.owner, c.group) === 2 ? 10 : 4);
  if (p.level > 0) return c.rents[p.level];
  return c.rents[0] * (ownsGroup(s, p.owner, c.group) ? 2 : 1);
}

export function buildingsOf(s, id) {
  let houses = 0; let hotels = 0;
  for (const i of ownedBy(s, id)) {
    if (s.props[i].level === 5) hotels++; else houses += s.props[i].level;
  }
  return { houses, hotels };
}

const buildingCost = (s, id) => ownedBy(s, id)
  .reduce((t, i) => t + s.props[i].level * (GROUPS[BOARD[i].group].house ?? 0), 0);

// Dinero que puede reunir vendiendo edificios e hipotecando todo
export const liquid = (s, id) => player(s, id).cash + buildingCost(s, id) / 2
  + ownedBy(s, id).reduce((t, i) => t + (s.props[i].mortgaged ? 0 : mortgageValue(i)), 0);

// Patrimonio para la partida con límite de tiempo
export const worth = (s, id) => player(s, id).cash + buildingCost(s, id)
  + ownedBy(s, id).reduce((t, i) => t + (s.props[i].mortgaged ? mortgageValue(i) : BOARD[i].price), 0);

const plan = (s, id, levels) => {
  const idx = Object.keys(levels).map(Number);
  if (!idx.length || idx.some((i) => BOARD[i]?.type !== 'street')) return { error: 'Elige una calle.' };
  const { group } = BOARD[idx[0]];
  const cells = GROUP_CELLS[group];
  if (idx.some((i) => !cells.includes(i))) return { error: 'Edifica un solo color cada vez.' };
  const target = cells.map((i) => levels[i] ?? s.props[i].level);
  if (target.some((l) => !Number.isInteger(l) || l < 0 || l > 5)) return { error: 'Ese número de casas no existe.' };
  return { group, cells, target, now: groupLevels(s, group), cost: GROUPS[group].house };
};
const uneven = (t) => Math.max(...t) - Math.min(...t) > 1;

// levels: { casilla: nivel final }. 0 a 4 casas; 5 = hotel.
export function checkBuild(s, id, levels) {
  const p = plan(s, id, levels);
  if (p.error) return p;
  const { group, cells, target, now, cost } = p;
  if (!ownsGroup(s, id, group)) return { error: 'Necesitas todas las calles de ese color.' };
  if (cells.some((i) => s.props[i].mortgaged)) return { error: 'Hay una calle hipotecada en ese color.' };
  if (target.some((l, k) => l < now[k])) return { error: 'Para quitar edificios, véndelos.' };
  if (uneven(target)) return { error: 'Hay que edificar por igual en todo el color.' };
  let { houses, hotels } = s.bank;
  const cur = [...now];
  let newHouses = 0; let newHotels = 0;
  for (;;) {
    const pending = cur.map((l, k) => k).filter((k) => cur[k] < target[k]);
    if (!pending.length) break;
    const k = pending.reduce((a, b) => (cur[b] < cur[a] ? b : a));
    if (cur[k] < 4) {
      if (--houses < 0) return { error: 'La banca no tiene casas suficientes.' };
      newHouses++;
    } else {
      if (--hotels < 0) return { error: 'La banca no tiene hoteles suficientes.' };
      houses += 4; newHotels++;
    }
    cur[k]++;
  }
  const total = (newHouses + newHotels) * cost;
  if (!total) return { error: 'No has añadido nada.' };
  if (player(s, id).cash < total) return { error: 'No te llega el dinero.', total };
  return { total, newHouses, newHotels, target, cells };
}

export function checkSell(s, id, levels) {
  const p = plan(s, id, levels);
  if (p.error) return p;
  const { group, cells, target, now, cost } = p;
  if (!ownsGroup(s, id, group)) return { error: 'Ese color no es tuyo.' };
  if (target.some((l, k) => l > now[k])) return { error: 'Aquí solo se vende.' };
  if (uneven(target)) return { error: 'Hay que vender por igual en todo el color.' };
  const count = (ls) => ({ h: ls.reduce((t, l) => t + (l < 5 ? l : 0), 0), H: ls.filter((l) => l === 5).length });
  const a = count(now); const b = count(target);
  if (s.bank.houses + a.h - b.h < 0) return { error: 'La banca no tiene casas para deshacer el hotel: vende más.' };
  const sold = now.reduce((t, l, k) => t + l - target[k], 0);
  if (!sold) return { error: 'No has quitado nada.' };
  return { total: (sold * cost) / 2, sold, target, cells, houses: a.h - b.h, hotels: a.H - b.H };
}

// Calles donde se puede colocar una unidad suelta (subastas por escasez)
export function placeable(s, id, kind, maxCost = Infinity) {
  const out = [];
  for (const [g, cells] of Object.entries(GROUP_CELLS)) {
    const cost = GROUPS[g].house;
    if (!cost || cost > maxCost || !ownsGroup(s, id, g) || cells.some((i) => s.props[i].mortgaged)) continue;
    const min = Math.min(...groupLevels(s, g));
    for (const i of cells) {
      const l = s.props[i].level;
      if (l === min && (kind === 'hotel' ? l === 4 : l < 4)) out.push(i);
    }
  }
  return out;
}
export const unitFloor = (s, id, kind) => {
  const costs = placeable(s, id, kind).map((i) => GROUPS[BOARD[i].group].house);
  return costs.length ? Math.min(...costs) : null;
};
export function unitDemand(s, id, kind) {
  let n = 0;
  const { cash } = player(s, id);
  for (const [g, cells] of Object.entries(GROUP_CELLS)) {
    const cost = GROUPS[g].house;
    if (!cost || !ownsGroup(s, id, g) || cells.some((i) => s.props[i].mortgaged)) continue;
    const ls = groupLevels(s, g);
    const room = kind === 'hotel'
      ? (Math.min(...ls) === 4 ? ls.filter((l) => l === 4).length : 0)
      : ls.reduce((t, l) => t + Math.max(0, 4 - l), 0);
    n += Math.min(room, Math.floor(cash / cost));
  }
  return n;
}

export function checkMortgage(s, id, i) {
  const p = s.props[i];
  if (!p || p.owner !== id) return { error: 'Esa propiedad no es tuya.' };
  if (p.mortgaged) return { error: 'Ya está hipotecada.' };
  if (groupHasBuildings(s, BOARD[i].group)) return { error: 'Vende antes los edificios de ese color.' };
  return { total: mortgageValue(i) };
}
export function checkUnmortgage(s, id, i) {
  const p = s.props[i];
  if (!p || p.owner !== id) return { error: 'Esa propiedad no es tuya.' };
  if (!p.mortgaged) return { error: 'No está hipotecada.' };
  const total = unmortgageCost(i);
  return player(s, id).cash < total ? { error: 'No te llega el dinero.', total } : { total };
}

export const minBidFor = (s, id, t) => Math.max(t.high + 1, t.unit ? unitFloor(s, id, t.unit) ?? Infinity : RULES.minBid);

const cleanSide = (x) => ({ cash: x?.cash ?? 0, props: [...new Set(x?.props ?? [])], cards: x?.cards ?? 0 });
export const cleanTrade = (t) => ({ from: t.from, to: t.to, give: cleanSide(t.give), get: cleanSide(t.get) });

export function checkTrade(s, t) {
  const sides = [[t.from, t.give, t.get], [t.to, t.get, t.give]];
  if (t.from === t.to) return { error: 'Elige con quién negociar.' };
  for (const [id, out, inn] of sides) {
    const p = player(s, id);
    if (!p || p.bankrupt) return { error: 'Esa persona ya no juega.' };
    if (!Number.isInteger(out.cash) || out.cash < 0 || !Number.isInteger(out.cards) || out.cards < 0) return { error: 'Oferta no válida.' };
    if (!out.cash && !out.props.length && !out.cards) return { error: 'Cada parte tiene que poner algo.' };
    if (out.cards > p.cards.length) return { error: `${p.name} no tiene esa carta.` };
    for (const i of out.props) {
      if (!isOwnable(i) || s.props[i].owner !== id) return { error: `${p.name} ya no tiene esa propiedad.` };
      if (BOARD[i].type === 'street' && groupHasBuildings(s, BOARD[i].group)) return { error: 'Hay edificios en ese color: véndelos antes.' };
    }
    const fees = inn.props.reduce((n, i) => n + (s.props[i]?.mortgaged ? mortgageFee(i) : 0), 0);
    if (p.cash < out.cash) return { error: `A ${p.name} no le llega el dinero.` };
    if (p.cash - out.cash + inn.cash < fees) return { error: `${p.name} no puede pagar el 10 % de las hipotecas que recibe.` };
  }
  return { ok: true };
}

const FREE = ['roll', 'manage'];
export const canSpend = (s) => FREE.includes(s.phase);                       // edificar, levantar hipotecas
export const canTrade = (s) => [...FREE, 'buy', 'debt'].includes(s.phase);
export const canRaise = (s) => canTrade(s) || (s.phase === 'auction' && !s.tasks[0].unit); // vender, hipotecar

// Quién tiene que decidir ahora mismo
export function waitingOn(s) {
  if (s.phase === 'order') return s.order.pending;
  if (s.phase === 'auction') return s.tasks[0].active.filter((id) => id !== s.tasks[0].bidder);
  if (s.phase === 'claim') return s.tasks[0].waiting;
  if (s.phase === 'over') return [];
  return [s.tasks[0]?.p ?? s.turn.p];
}
