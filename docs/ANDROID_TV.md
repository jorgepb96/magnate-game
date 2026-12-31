# App para Android TV y Google TV

La app está en `android-tv/`. Es independiente: la tele aloja la partida y los móviles se conectan a ella por el wifi. No hace falta servidor, Docker ni internet.

## Compilar

Solo hace falta Docker (y Node, si faltan las dependencias). La app lleva dentro el juego completo:

```bash
./android-tv/compilar.sh
```

El resultado es `android-tv/out/magnate-tv.apk`. Al lado queda `firma.jks`, la clave que lo firma: guárdala, porque sin ella hay que desinstalar la app para poder actualizarla. Ninguno de los dos se sube a git.

## Instalar

1. En la tele, activa las opciones de desarrollador: Ajustes → Sistema → Información → pulsa siete veces «Compilación del SO de Android TV».
2. En las opciones de desarrollador, activa la depuración por red o por USB.
3. Desde un equipo con `adb`: `adb connect IP-DE-LA-TELE:5555`, acepta el aviso en la tele y `adb install -r android-tv/out/magnate-tv.apk`.

Cuando termines, puedes volver a desactivar la depuración.

## Uso

- Los móviles escanean el QR de la tele. La dirección es la de la propia tele, normalmente en el puerto 8383. Tienen que estar en el mismo wifi.
- Atrás abre y cierra el menú; en la portada, sale de la app.
- Las salas se guardan en la tele. Si se cierra la app o se apaga la tele, la partida se corta y se recupera al volver a abrirla.
- Las salas de la app y las del servidor Docker son distintas: no se pasan de un sitio a otro.
- Para recibir mejoras del juego hay que recompilar e instalar encima; las partidas se conservan.

## Lo que ya está preparado

- Lienzo de 1920×1080 que se escala entero, con márgenes para el recorte de los bordes.
- Todo se maneja con flechas, Intro y Atrás (`GoBack`/`Escape`).
- Modo ligero automático en Android: texturas y sombras menores, tope de 30 fps si la gráfica no da para más y sin redibujar en reposo.
- Fuentes, sonidos y three.js van dentro de la app.
- La tele recupera la sala si se cierra o se corta la red.

## Nitidez y fluidez

Probada en un Google TV 4K con Android 14 y gráfica Mali-G52: unas 47 imágenes por segundo jugando.

La nitidez se ajusta sola. Al arrancar se mide la resolución que concede la tele y lo que tarda su gráfica: el tablero se dibuja más ligero mientras algo se mueve y, al quedarse quieto, hasta al doble de la resolución real para afinar las letras. Muchas teles 4K, como esa, dibujan todas las apps a 1920×1080.

`adb logcat -s MAGNATE` muestra lo elegido, y `DEPURAR=1 ./android-tv/compilar.sh` crea una versión que se puede inspeccionar desde Chrome.

## Sin servidor aparte

`src/engine`, `src/server/rooms.js` y `src/server/protocol.js` son los mismos en Docker y en la app. Solo cambia lo que los rodea:

| Pieza | Docker | App |
| --- | --- | --- |
| Azar y guardado | `src/server/platform.js` | `android-tv/web/platform.js` y `Host.java` |
| Web y WebSocket | `src/server/index.js` | `Server.java` |
| Dónde corren las reglas | Node | Un WebView oculto (`android-tv/web/host.js`) |

`node android-tv/prueba/probar.mjs` prueba ese servidor sin tele: juega por red con cuatro jugadores, cortes de conexión y mensajes defectuosos.

## Voz

La app lee con la voz de Android de la propia tele (`Voice.java`), y se puede elegir otra en Sonido y voz. Los navegadores de tele sin voces usan la de reserva del servidor Docker (espeak-ng).
