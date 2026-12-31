# MAGNATE

Juego de compraventa de propiedades para la tele. El tablero 3D se ve en la pantalla grande y cada jugador decide desde su móvil. De 2 a 8 jugadores, sin instalar nada en los teléfonos.

## Arrancar

```bash
./arrancar.sh
```

Construye la imagen, averigua la IP de este equipo y te da las dos direcciones. También vale `docker compose up -d --build`; entonces abre la tele con la IP, no con `localhost`.

1. En la tele o el ordenador conectado al proyector, abre `http://IP-DEL-SERVIDOR:8080/tv`.
2. Cada jugador escanea el QR (o entra en `http://IP-DEL-SERVIDOR:8080` y escribe el código de 4 letras).
3. Quien se sentó primero elige la duración y empieza la partida.

Si pasas por un proxy o quieres otra dirección en el QR: `PUBLIC_URL=http://192.168.1.50:8080 ./arrancar.sh`.

`MAGNATE_PORT` cambia el puerto. Las partidas se guardan en el volumen `partidas` y sobreviven a un reinicio; las salas se cierran solas (ver abajo).

### Salas

Una sala abandonada se cierra y se borra sola:

| Estado | Sin nadie conectado | Conectada, pero sin actividad |
| --- | --- | --- |
| Vacía | 10 minutos | 12 horas |
| Sin empezar o terminada | 2 horas | 12 horas |
| Partida en curso | 48 horas | 48 horas |

A mano: en la tele, «Salas» en la portada o «Gestionar salas» en el menú; en el móvil, quien creó la sala tiene «Cerrar la sala». Desde la tele no se puede cerrar una sala ajena mientras tenga algún móvil conectado. La lista muestra códigos y nombres a cualquiera de la red.

Está pensado para la red de casa: no hay cuentas y quien conozca el código de la sala puede ocupar un asiento desconectado. No lo publiques en internet tal cual.

### Si un móvil no carga

1. Tiene que estar en el mismo wifi que el ordenador, no en la red de invitados, y sin VPN ni datos móviles.
2. La dirección que se abre debe ser `http://`, no `https://`, y no puede ser `localhost`.
3. Con el móvil desbloqueado, espera unos segundos y recarga; si sigue igual, apaga y enciende su wifi. En redes de malla, prueba a desactivar **Fast Roaming** (802.11r) en el router: en una red Mercusys, un iPhone no conectaba con el juego hasta desactivarlo (app MERCUSYS → Más → Avanzado).
4. Mira si llega con `docker compose logs -f`: cada visita deja una línea con el tipo de aparato y la dirección usada. Si no aparece nada, lo corta la red (aislamiento entre clientes del router, VPN o cortafuegos).

### Sin cables, con Chromecast o AirPlay

Abre `/tv` en un ordenador y envíalo a la tele. Los móviles se conectan igual que siempre.

- **Chromecast o Google TV:** en Chrome, menú de los tres puntos → «Enviar» → tu tele. Envía la pestaña con su sonido.
- **AirPlay:** en el Mac, Centro de control → «Duplicar pantalla» → tu tele, y el juego a pantalla completa.

El ordenador hace el trabajo gráfico y tiene que seguir encendido. Para que un Mac no apague la pantalla a media partida, deja `caffeinate -d` abierto en una terminal.

No hay un botón de Chromecast propio porque los navegadores lo reservan a páginas HTTPS, y Safari solo envía por AirPlay vídeos, no páginas.

### Con la app para Android TV o Google TV

`./android-tv/compilar.sh` crea una app instalable que lleva el juego entero: la tele aloja la partida y no hace falta servidor. Los pasos están en [docs/ANDROID_TV.md](docs/ANDROID_TV.md).

Para instalarla en una tele, un Fire TV u otro Android, [INSTALAR_APP.md](INSTALAR_APP.md) dice qué aparatos valen y trae un prompt listo para que lo haga un agente.

### Si alguien se desconecta

- **Con el mismo móvil:** vuelve a su sitio solo, al desbloquearlo o abrir el juego de nuevo.
- **Con otro móvil:** escanea el QR (en la tele, «Menú → QR para volver a entrar») y pulsa «Soy…».
- **Mientras tanto**, la partida espera. A los 15 segundos la tele enseña el QR y se puede elegir «Seguir sin esperarle»: se saltan sus turnos y conserva todo.
- Si falta quien creó la sala, al minuto otra persona puede gestionarla hasta que vuelva. Cerrarla del todo sigue siendo cosa de quien la creó.
- Tras actualizar el servidor, tele y móviles se recargan solos y siguen donde estaban.

### En la tele

**Si la imagen no encaja o el mando no responde:** la mesa se abre sola a los 15 segundos y, desde ahí, todo se juega con los móviles. Quien creó la sala puede ajustar el tamaño desde su móvil, en «La mesa → Ajustes» o en la sala de espera. En la tele está en «Menú → Tamaño de la imagen», o con las teclas `+` y `-`. Si va a tirones, añade `?calidad=baja` a la dirección.

Intro o Escape abren el menú (normas, sonido y voz, pantalla completa, otra sala); se maneja con flechas. `/tv?calidad=baja` aligera los gráficos y se activa solo en Android.

### Sonido y voz

Los efectos se sintetizan en el navegador. El narrador usa la mejor voz española del aparato y, si no hay ninguna, la del servidor (espeak-ng). Se activan por separado efectos, narrador, cartas, tiradas y jugadas, desde el menú de la tele o el móvil de quien creó la sala. Volumen y voz se eligen en cada tele. El navegador no deja sonar nada hasta que se pulsa una tecla o se hace clic.

## Desarrollo

Node 20 o posterior.

```bash
npm install
npm run dev
npm test
npm run partida   # partidas completas por red: comprueba 154 casos
```

| Ruta | Qué hay |
| --- | --- |
| `src/engine` | Tablero, cartas, reglas y motor. JavaScript puro, sin red ni DOM. Lo comparten servidor, tele y móvil |
| `src/server` | HTTP, WebSocket, salas, relojes y guardado |
| `public/tv.*`, `public/scene.js` | Pantalla de la tele y escena 3D (three.js) |
| `public/phone.*` | Mando del móvil |
| `public/sound.js`, `public/voice.js` | Efectos y narrador |
| `public/rules-text.js` | Normas que se consultan en la tele y en el móvil |
| `test-support/full-game.js` | Partida completa por red con lista de casos |
| `test-support/showcase.js` | Encadena en la tele los grandes momentos |
| `test-support/players.js` | Sienta jugadores automáticos en una sala |
| `test-support/scenes.js` | Salas preparadas en estados difíciles para revisar el diseño |

- [Reglas aplicadas](docs/REGLAS.md)
- [App para Android TV y Google TV](docs/ANDROID_TV.md)

MAGNATE no está afiliado a Hasbro ni usa la marca, los nombres, los textos ni el arte de Monopoly. Las fuentes Bungee y Sofia Sans tienen licencia OFL; three.js, MIT.

## Licencia

Código bajo licencia [MIT](LICENSE).
