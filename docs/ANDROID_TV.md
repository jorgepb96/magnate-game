# App para Android TV y Google TV

La app está en `android-tv/`. Abre `/tv` a pantalla completa y necesita el servidor en marcha: la partida sigue alojada en él.

## Compilar

Solo hace falta Docker (y Node, si faltan las dependencias). Se le pasa la dirección del servidor, que queda guardada en la app:

```bash
./android-tv/compilar.sh http://192.168.1.50:8080
```

El resultado es `android-tv/out/magnate-tv.apk`. Al lado queda `firma.jks`, la clave que lo firma: guárdala, porque sin ella hay que desinstalar la app para poder actualizarla. Ninguno de los dos se sube a git.

## Instalar

1. En la tele, activa las opciones de desarrollador: Ajustes → Sistema → Información → pulsa siete veces «Compilación del SO de Android TV».
2. En las opciones de desarrollador, activa la depuración por red o por USB.
3. Desde un equipo con `adb`: `adb connect IP-DE-LA-TELE:5555`, acepta el aviso en la tele y `adb install -r android-tv/out/magnate-tv.apk`.

Cuando termines, puedes volver a desactivar la depuración.

## Uso

- Atrás abre y cierra el menú; en la portada, sale de la app.
- Mantener Atrás pulsado permite cambiar la dirección del servidor.
- Si el servidor no responde, lo dice y reintenta cada 5 segundos.
- La pantalla no se apaga durante la partida y el sonido no espera a la primera pulsación.
- El juego se actualiza en el servidor: solo hay que recompilar la app si cambia ella misma.

Probada en un Google TV con Android 14 y gráfica Mali-G52: 30 imágenes por segundo con el modo ligero, que se activa solo. `magnate.scene.bench()` da el coste por fotograma.

## Lo que ya está preparado

- Lienzo de 1920×1080 que se escala entero, con márgenes para el recorte de los bordes.
- Todo se maneja con flechas, Intro y Atrás (`GoBack`/`Escape`).
- Modo ligero automático en Android: texturas y sombras menores, 30 fps y sin redibujar en reposo.
- Fuentes, sonidos y three.js salen del servidor: no hace falta internet.
- La tele recupera la sala si se cierra o se corta la red.

## Sin servidor aparte

`src/engine` no depende de Node. Si más adelante la tele debe alojar la partida, basta con reescribir `src/server` (salas y WebSocket) en Kotlin o con un Node embebido, y conservar motor, tele y mando.

## Voz

La app lee con la voz de Android de la propia tele (`Voice.java`), y se puede elegir otra en Sonido y voz. En un navegador de tele sin voces se usa la de reserva:

El WebView de Android no siempre ofrece `speechSynthesis`. Sin voces, la tele pide `/voz.wav` al servidor, que habla con espeak-ng.
