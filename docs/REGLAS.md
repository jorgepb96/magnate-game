# Reglas de MAGNATE

Mismas mecánicas y cifras que la edición clásica, con nombres y textos propios.

## Componentes

| Elemento | Cantidad |
| --- | --- |
| Casillas | 40: 22 calles, 4 estaciones, 2 servicios, 6 de carta, 2 impuestos, 4 esquinas |
| Jugadores y figuras | De 2 a 8; 8 figuras |
| Cartas | 2 montones (Azar y Barrio) de 16 |
| Edificios | 32 casas y 12 hoteles |
| Escrituras | 28 |
| Dinero inicial | 1.500 €: 2×500, 2×100, 2×50, 6×20, 5×10, 5×5, 5×1 |

Precios, rentas y coste de edificar: [`board.js`](../src/engine/board.js). Cartas: [`cards.js`](../src/engine/cards.js).

## Turno

- Empieza quien saque más; los empates se repiten.
- Pasar por la Salida o caer en ella da 200 €.
- Los dobles dan otra tirada. El tercer doble seguido lleva a la cárcel.
- Casilla libre: se compra o sale a subasta. Quien la rechaza también puede pujar. Puja mínima, 10 €. Sin pujas, sigue libre.
- Impuestos: 200 € y 100 €. En Descanso no pasa nada: no hay bote.

## Rentas

- Con todo el color y sin edificios, la calle cobra el doble, aunque otra del grupo esté hipotecada.
- Estaciones: 25, 50, 100 o 200 € según cuántas tenga el dueño.
- Servicios: 4 veces los dados, o 10 si tiene los dos.
- Una propiedad hipotecada no cobra. En la cárcel sí se cobra.

## Cárcel

Se entra por la casilla, por una carta o por tres dobles. Se sale pagando 50 €, con una carta o sacando dobles (en ese caso se avanza, pero no se repite tirada). Al tercer intento fallido se pagan 50 € y se avanza.

## Edificar

- Hace falta el color completo y sin hipotecas, y se edifica y vende por igual (diferencia máxima de un nivel).
- El hotel sustituye a 4 casas, que vuelven a la banca.
- Se vende a mitad de precio. Si no quedan 4 casas para deshacer un hotel, hay que bajar más.
- Si la banca va justa y otra persona también puede edificar, se le pregunta; si quiere, las unidades se subastan.

## Hipotecas y tratos

- La hipoteca da la mitad del precio y se levanta con un 10 % más. Antes hay que vender los edificios del color.
- Se negocian propiedades, dinero y cartas de la cárcel. No se ceden calles de un color con edificios, ni hay regalos o préstamos.
- Quien recibe una propiedad hipotecada la levanta al momento o paga el 10 % y la mantiene.

## Quiebra

- Solo si no se llega ni vendiendo e hipotecando todo.
- Ante otro jugador, este recibe todo (los edificios, ya vendidos a la banca).
- Ante la banca, las propiedades quedan sin hipoteca y se subastan una a una.
- Gana la última persona en pie. Con límite de tiempo, quien tenga más patrimonio: dinero, propiedades a su precio (la mitad si están hipotecadas) y edificios a su coste.

## Decisiones de la versión digital

- La renta se cobra sola; en la mesa hay que reclamarla antes de la siguiente tirada.
- La subasta se cierra tras 15 segundos sin pujas nuevas. Tele y móvil comparan cada puja con el precio original.
- Si alguien se desconecta, la partida le espera. Quien creó la sala puede seguir sin esperarle: se saltan sus turnos sin tirar, no compra (la propiedad sale a subasta), acepta las cartas y mantiene las hipotecas que reciba. No se le vende nada; si tiene una deuda que no cubre, hay que esperar. Al volver, juega con normalidad.
- El turno termina a mano. Quien creó la sala puede activar que pase solo a los 3, 5 o 10 segundos de no hacer nada; la cuenta solo corre cuando ya no queda nada obligatorio por decidir.
- Se puede edificar, hipotecar o negociar fuera del turno, salvo mientras se resuelve una jugada.
- «La banca va justa» significa que tras la compra quedarían menos de 4 unidades y los demás podrían querer más.
- En subastas de edificios, la puja mínima es el coste de edificar en la calle más barata de quien puja.
- La banca no se queda sin dinero.
- Quien abandona devuelve todo a la banca, o a quien le debiera en ese momento.

## Fuentes

Reglas y rentas contrastadas con [Wikibooks](https://en.wikibooks.org/wiki/Monopoly/Official_Rules) y la [tabla de rentas de J. D. Wiseman](https://jdawiseman.com/papers/trivia/monopoly-rents.html). El manual de Hasbro no se pudo consultar directamente. Los efectos de las 32 cartas siguen la edición clásica, pero no se han cotejado con una lista oficial.
