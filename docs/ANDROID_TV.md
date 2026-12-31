# De la web a Android TV

La tele es solo un cliente, así que la app puede empezar como una actividad con un WebView a pantalla completa que abra `/tv`.

## Lo que ya está preparado

- Lienzo de 1920×1080 que se escala entero, con márgenes para el recorte de los bordes.
- Todo se maneja con flechas, Intro y Atrás (`GoBack`/`Escape`).
- Modo ligero automático en Android: texturas y sombras menores, 30 fps y sin redibujar en reposo.
- Fuentes, sonidos y three.js salen del servidor: no hace falta internet.
- La tele recupera la sala si se cierra o se corta la red.

## Lo que falta

1. Actividad con `LEANBACK_LAUNCHER`, banner de 320×180 y `FLAG_KEEP_SCREEN_ON`.
2. Pantalla para escribir la dirección del servidor, o descubrirlo por mDNS.
3. Permitir HTTP en la red local (`network_security_config`) y desactivar `mediaPlaybackRequiresUserGesture`.
4. Reenviar el botón Atrás a la página como `Escape`.
5. Probar en un dispositivo modesto. `magnate.scene.bench()` en la consola da el coste por fotograma.

## Sin servidor aparte

`src/engine` no depende de Node. Si más adelante la tele debe alojar la partida, basta con reescribir `src/server` (salas y WebSocket) en Kotlin o con un Node embebido, y conservar motor, tele y mando.

## Voz y sonido

- El WebView de Android no siempre ofrece `speechSynthesis`. Sin voces, la tele pide `/voz.wav` al servidor, que habla con espeak-ng.
- La app debe activar `setMediaPlaybackRequiresUserGesture(false)` para que suene sin pulsar nada antes.
