// Normas para consultar durante la partida, en la tele y en el móvil. Las cifras salen del propio juego.
import { NOTES, RAIL_RENT, RULES, START_NOTES, money } from '/engine/board.js';

const m = money;
export const SECTIONS = [
  { icon: 'salida', title: 'El objetivo', items: [
    'Compra propiedades, cobra renta y edifica hasta dejar a los demás sin dinero.',
    'Gana la última persona en pie. Con límite de tiempo, quien reúna más patrimonio.',
    `Cada jugador empieza con ${m(RULES.startCash)}: ${NOTES.map((n) => `${START_NOTES[n]} de ${n}`).join(', ')}.`,
    'La banca lleva las cuentas sola: paga, cobra y guarda casas y hoteles.'] },
  { icon: 'dado', title: 'Tu turno', items: [
    'Empieza quien saque más con los dos dados.',
    `Tira, avanza y resuelve la casilla. Al pasar por la Salida cobras ${m(RULES.salary)}.`,
    'Si sacas dobles, repites. Al tercer doble seguido vas a la cárcel.',
    'Antes de terminar puedes edificar, hipotecar y negociar. También fuera de tu turno, salvo mientras se resuelve una jugada.',
    'Quien creó la sala puede activar que el turno pase solo a los 3, 5 o 10 segundos.',
    'Si alguien se desconecta, la partida le espera. También se puede seguir saltando sus turnos: conserva todo y vuelve cuando quiera.'] },
  { icon: 'casa', title: 'Comprar y pujar', items: [
    'Si caes en una propiedad libre, puedes comprarla por su precio.',
    `Si no la quieres, sale a subasta desde ${m(RULES.minBid)}. Puja cualquiera, también tú.`,
    'La subasta se cierra cuando pasan 15 segundos sin pujas nuevas.',
    'Si nadie puja, la propiedad sigue libre.'] },
  { icon: 'trato', title: 'Las rentas', items: [
    'Quien cae en una propiedad con dueño le paga la renta de la escritura.',
    'Con todas las calles de un color, los solares sin edificar cobran el doble.',
    `Estaciones: ${RAIL_RENT.slice(1).map(m).join(', ')} según cuántas tenga el dueño.`,
    'Servicios: 4 veces los dados con uno, 10 veces con los dos.',
    'Una propiedad hipotecada no cobra renta.'] },
  { icon: 'hotel', title: 'Casas y hoteles', items: [
    'Necesitas todas las calles del color y ninguna hipotecada.',
    'Edifica por igual: ninguna calle puede sacar más de una casa a otra.',
    'Con 4 casas puedes pasar a hotel. Las 4 casas vuelven a la banca.',
    'Se venden a mitad de precio, también por igual.',
    `Solo hay ${RULES.houses} casas y ${RULES.hotels} hoteles. Si no llegan para todos, se subastan.`] },
  { icon: 'azar', title: 'Azar y Barrio', items: [
    'Hay dos montones de 16 cartas. Al caer en su casilla, robas una y la cumples.',
    'Unas dan dinero y otras lo quitan, te mueven o te llevan a la cárcel.',
    'La carta para salir de la cárcel se guarda. Puedes usarla o negociar con ella.',
    'En Descanso no pasa nada. Los impuestos van a la banca.'] },
  { icon: 'rejas', title: 'La cárcel', items: [
    'Entras por la casilla «A la cárcel», por una carta o por tres dobles seguidos. No cobras la Salida.',
    `Sales pagando ${m(RULES.jailFine)}, con una carta o sacando dobles.`,
    'Tienes tres intentos. Si fallas el tercero, pagas y avanzas.',
    'Dentro sigues cobrando rentas, pujando y negociando.',
    'Si caes en la casilla con los dados, solo estás de visita.'] },
  { icon: 'banco', title: 'Hipotecas y tratos', items: [
    'Hipotecar da la mitad del precio. Antes hay que vender los edificios del color.',
    'Levantar la hipoteca cuesta esa mitad más un 10 %.',
    'Puedes cambiar propiedades, dinero y cartas de la cárcel. Cada parte tiene que poner algo.',
    'Si recibes algo hipotecado, levantas la hipoteca o pagas el 10 % y la mantienes.'] },
  { icon: 'impuesto', title: 'La quiebra', items: [
    'Si no puedes pagar, vende edificios, hipoteca o negocia.',
    'Si ni así llegas, te declaras en quiebra y quedas fuera.',
    'Si debías a otro jugador, se queda con todo. Si debías a la banca, tus propiedades se subastan.',
    'El patrimonio suma dinero, propiedades (la mitad si están hipotecadas) y edificios a su coste.'] },
];
