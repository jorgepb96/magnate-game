// Dos montones de 16 cartas. Efectos clásicos, textos propios.
// Efectos: goto(pos) | nearest(kind) | back(n) | jail | keep | cash(n) | each(n) | repairs(casa, hotel)

export const DECKS = {
  azar: [
    { id: 'a1',  text: 'Te esperan en la inauguración más comentada de la ciudad. Ve a Avenida Magnate.', goto: 39 },
    { id: 'a2',  text: 'Empieza una vuelta nueva. Ve a la Salida.', goto: 0 },
    { id: 'a3',  text: 'Esta noche hay partida. Ve a Plaza del Casino.', goto: 24 },
    { id: 'a4',  text: 'Tu sastre tiene listo el encargo. Ve a Calle del Telar.', goto: 11 },
    { id: 'a5',  text: 'Pierdes el enlace. Ve a la estación más cercana: si tiene dueño, le pagas el doble.', nearest: 'rail' },
    { id: 'a6',  text: 'Billete de última hora. Ve a la estación más cercana: si tiene dueño, le pagas el doble.', nearest: 'rail' },
    { id: 'a7',  text: 'Avería en casa. Ve al servicio más cercano: si tiene dueño, le pagas 10 veces una nueva tirada.', nearest: 'util' },
    { id: 'a8',  text: 'Tus acciones reparten beneficios. Cobra 50 €.', cash: 50 },
    { id: 'a9',  text: 'Conoces a la persona adecuada. Guarda esta carta para salir gratis de la cárcel.', keep: true },
    { id: 'a10', text: 'Te has dejado el paraguas. Retrocede 3 casillas.', back: 3 },
    { id: 'a11', text: 'Inspección sorpresa. Ve a la cárcel sin pasar por la Salida.', jail: true },
    { id: 'a12', text: 'Toca pintar fachadas. Paga 25 € por casa y 100 € por hotel.', repairs: [25, 100] },
    { id: 'a13', text: 'Aparcaste en doble fila. Paga 15 €.', cash: -15 },
    { id: 'a14', text: 'Escapada a la costa. Ve a Estación del Puerto.', goto: 5 },
    { id: 'a15', text: 'Presides el gremio y te toca invitar. Paga 50 € a cada jugador.', each: -50 },
    { id: 'a16', text: 'Vence un depósito que habías olvidado. Cobra 150 €.', cash: 150 },
  ],
  barrio: [
    { id: 'b1',  text: 'El barrio te saca a hombros. Ve a la Salida.', goto: 0 },
    { id: 'b2',  text: 'El banco sumó mal, y a tu favor. Cobra 200 €.', cash: 200 },
    { id: 'b3',  text: 'Revisión médica. Paga 50 €.', cash: -50 },
    { id: 'b4',  text: 'Vendes tu parte de la panadería. Cobra 50 €.', cash: 50 },
    { id: 'b5',  text: 'Una vecina abogada te debe un favor. Guarda esta carta para salir gratis de la cárcel.', keep: true },
    { id: 'b6',  text: 'Han encontrado tu contabilidad B. Ve a la cárcel sin pasar por la Salida.', jail: true },
    { id: 'b7',  text: 'Se reparte el bote de las vacaciones. Cobra 100 €.', cash: 100 },
    { id: 'b8',  text: 'Hacienda te devuelve un pico. Cobra 20 €.', cash: 20 },
    { id: 'b9',  text: 'Hoy cumples años. Cobra 10 € de cada jugador.', each: 10 },
    { id: 'b10', text: 'Rescatas un seguro antiguo. Cobra 100 €.', cash: 100 },
    { id: 'b11', text: 'Te quedas dos noches en observación. Paga 100 €.', cash: -100 },
    { id: 'b12', text: 'Matrícula, libros y uniforme. Paga 50 €.', cash: -50 },
    { id: 'b13', text: 'Asesoras al mercado de abastos. Cobra 25 €.', cash: 25 },
    { id: 'b14', text: 'Derrama para arreglar la calle. Paga 40 € por casa y 115 € por hotel.', repairs: [40, 115] },
    { id: 'b15', text: 'Segundo premio en el concurso de paellas. Cobra 10 €.', cash: 10 },
    { id: 'b16', text: 'Una tía lejana se acordó de ti. Heredas 100 €.', cash: 100 },
  ],
};
export const DECK_NAMES = { azar: 'Azar', barrio: 'Barrio' };
export const findCard = (deck, id) => DECKS[deck].find((c) => c.id === id);
// Cómo sienta la carta a quien la roba: decide su sonido y su efecto
export const cardMood = (c) => {
  if (c.jail || c.cash < 0 || c.each < 0 || c.repairs) return 'bad';
  if (c.keep || c.cash > 0 || c.each > 0 || c.goto === 0) return 'good';
  return 'neutral';
};
