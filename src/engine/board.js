// Datos del tablero. Módulo puro: lo usan el servidor, la tele y el móvil.

export const GROUPS = {
  marron:   { name: 'Marrón',   color: '#8A5A3B', ink: '#FFFFFF', house: 50 },
  celeste:  { name: 'Celeste',  color: '#79C6EA', ink: '#0F2A5F', house: 50 },
  magenta:  { name: 'Magenta',  color: '#C9408F', ink: '#FFFFFF', house: 100 },
  naranja:  { name: 'Naranja',  color: '#F18A22', ink: '#0F2A5F', house: 100 },
  rojo:     { name: 'Rojo',     color: '#D5352B', ink: '#FFFFFF', house: 150 },
  amarillo: { name: 'Amarillo', color: '#F7CB1E', ink: '#0F2A5F', house: 150 },
  verde:    { name: 'Verde',    color: '#23915A', ink: '#FFFFFF', house: 200 },
  indigo:   { name: 'Índigo',   color: '#4338B8', ink: '#FFFFFF', house: 200 },
  estacion: { name: 'Estaciones', color: '#33415C', ink: '#FFFFFF' },
  servicio: { name: 'Servicios',  color: '#8FA3B5', ink: '#0F2A5F' },
};

const st = (name, group, price, ...rents) => ({ type: 'street', name, group, price, rents });
const rail = (name) => ({ type: 'rail', name, group: 'estacion', price: 200 });
const util = (name, icon) => ({ type: 'util', name, group: 'servicio', price: 150, icon });
const card = (deck) => ({ type: 'card', deck, name: deck === 'azar' ? 'Azar' : 'Barrio' });

// rents: solar, 1 casa, 2, 3, 4, hotel
export const BOARD = [
  { type: 'go', name: 'Salida' },
  st('Calle del Candil', 'marron', 60, 2, 10, 30, 90, 160, 250),
  card('barrio'),
  st('Cuesta del Carbón', 'marron', 60, 4, 20, 60, 180, 320, 450),
  { type: 'tax', name: 'Impuesto sobre la renta', amount: 200 },
  rail('Estación del Puerto'),
  st('Calle de las Redes', 'celeste', 100, 6, 30, 90, 270, 400, 550),
  card('azar'),
  st('Calle del Salitre', 'celeste', 100, 6, 30, 90, 270, 400, 550),
  st('Paseo de la Lonja', 'celeste', 120, 8, 40, 100, 300, 450, 600),
  { type: 'jail', name: 'Cárcel' },
  st('Calle del Telar', 'magenta', 140, 10, 50, 150, 450, 625, 750),
  util('Central Eléctrica', 'luz'),
  st('Calle de la Imprenta', 'magenta', 140, 10, 50, 150, 450, 625, 750),
  st('Plaza del Tinte', 'magenta', 160, 12, 60, 180, 500, 700, 900),
  rail('Estación del Valle'),
  st('Calle del Azahar', 'naranja', 180, 14, 70, 200, 550, 750, 950),
  card('barrio'),
  st('Calle del Naranjo', 'naranja', 180, 14, 70, 200, 550, 750, 950),
  st('Plaza del Mercado', 'naranja', 200, 16, 80, 220, 600, 800, 1000),
  { type: 'free', name: 'Descanso' },
  st('Calle del Teatro', 'rojo', 220, 18, 90, 250, 700, 875, 1050),
  card('azar'),
  st('Calle de la Ópera', 'rojo', 220, 18, 90, 250, 700, 875, 1050),
  st('Plaza del Casino', 'rojo', 240, 20, 100, 300, 750, 925, 1100),
  rail('Estación de la Sierra'),
  st('Avenida del Faro', 'amarillo', 260, 22, 110, 330, 800, 975, 1150),
  st('Mirador del Sol', 'amarillo', 260, 22, 110, 330, 800, 975, 1150),
  util('Depósito de Aguas', 'agua'),
  st('Paseo de las Dunas', 'amarillo', 280, 24, 120, 360, 850, 1025, 1200),
  { type: 'gotojail', name: 'A la cárcel' },
  st('Avenida de los Tilos', 'verde', 300, 26, 130, 390, 900, 1100, 1275),
  st('Paseo de los Cedros', 'verde', 300, 26, 130, 390, 900, 1100, 1275),
  card('barrio'),
  st('Jardines del Lago', 'verde', 320, 28, 150, 450, 1000, 1200, 1400),
  rail('Estación Central'),
  card('azar'),
  st('Torre del Reloj', 'indigo', 350, 35, 175, 500, 1100, 1300, 1500),
  { type: 'tax', name: 'Impuesto de lujo', amount: 100 },
  st('Avenida Magnate', 'indigo', 400, 50, 200, 600, 1400, 1700, 2000),
];

export const GROUP_CELLS = {};
BOARD.forEach((c, i) => { if (c.group) (GROUP_CELLS[c.group] ??= []).push(i); });

export const RAIL_RENT = [0, 25, 50, 100, 200];
export const RULES = {
  startCash: 1500, salary: 200, jailFine: 50, jailPos: 10,
  houses: 32, hotels: 12, minPlayers: 2, maxPlayers: 8, minBid: 10,
};

// Billetes que recibe cada jugador al empezar: suman 1.500
export const NOTES = [500, 100, 50, 20, 10, 5, 1];
export const START_NOTES = { 500: 2, 100: 2, 50: 2, 20: 6, 10: 5, 5: 5, 1: 5 };

export const FIGURES = [
  { id: 'globo',    name: 'Globo',    color: '#D9432F' },
  { id: 'faro',     name: 'Faro',     color: '#0B7FBF' },
  { id: 'molino',   name: 'Molino',   color: '#17805A' },
  { id: 'tranvia',  name: 'Tranvía',  color: '#B97700' },
  { id: 'cohete',   name: 'Cohete',   color: '#7A3DB8' },
  { id: 'abanico',  name: 'Abanico',  color: '#C22F78' },
  { id: 'guitarra', name: 'Guitarra', color: '#7B4A2A' },
  { id: 'diamante', name: 'Diamante', color: '#3D4657' },
];

export const isOwnable = (i) => !!BOARD[i]?.price;
export const mortgageValue = (i) => BOARD[i].price / 2;
export const mortgageFee = (i) => Math.ceil(mortgageValue(i) / 10);
export const unmortgageCost = (i) => Math.ceil((mortgageValue(i) * 11) / 10);
export const money = (n) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} €`;
