# Instalar MAGNATE en una tele, un Fire TV u otro aparato Android

La app lleva el juego entero: la tele aloja la partida y los móviles se conectan a ella por el wifi. No hace falta servidor.

## Qué necesitas

- **Un aparato compatible** (tabla de abajo) y su mando.
- **Un ordenador en la misma red wifi**, con Docker, Node 20 o posterior y git. Mac, Linux o Windows con WSL.
- **Unos minutos delante de la tele**, para activar la depuración y aceptar un aviso.

| Aparato | ¿Funciona? |
| --- | --- |
| Android TV o Google TV con Android 6 o posterior | Sí. Probado en un Google TV con Android 14 |
| Fire TV con Fire OS 6, 7 u 8 | Debería: es Android por dentro. Sin probar |
| Fire TV con Fire OS 5 | No: su Android es demasiado antiguo |
| Fire TV con **Vega OS** (Stick 4K Select y los modelos más nuevos) | **No**: ya no es Android |
| Móvil o tableta Android | Debería, en horizontal. Sin probar |
| Samsung, LG, Roku, Apple TV | No. Usa la versión Docker del README y abre `/tv` en el navegador, o envíala desde un ordenador. |

**Antes de comprar un Fire TV Stick, comprueba que el modelo lleva Fire OS y no Vega OS.** En uno que ya tengas, míralo en Ajustes → Mi Fire TV → Acerca de: si la versión empieza por «1.», es Vega OS.

## Prompt para el agente

Abre un agente con acceso a la terminal (por ejemplo, Claude Code) en ese ordenador y pégale esto:

````text
Instala la app MAGNATE (https://github.com/jorgepb96/magnate-game) en mi aparato Android: tele, Fire TV, móvil o tableta. Trabaja paso a paso, comprueba cada resultado antes de seguir y háblame en español sencillo. Yo tengo el mando: dime exactamente qué pulsar y espera a que te confirme.

REGLAS
- No desinstales nada ni borres datos sin preguntarme antes: las partidas guardadas están dentro de la app y se perderían.
- No abras apps en la pantalla si se está usando para otra cosa. Míralo antes con: dumpsys window | grep mCurrentFocus
- No simules pulsaciones del mando a ciegas: si la app se cierra, acaban en otra app.
- No publiques ni subas a git el archivo firma.jks, el APK, la IP de mi casa ni ningún otro dato mío.
- Si algo no cuadra con estas instrucciones, para y cuéntamelo. No des por hecho que ha funcionado.

1. COMPATIBILIDAD
Pregúntame qué aparato es, con marca y modelo.
- Fire TV: pídeme la versión de Ajustes → Mi Fire TV → Acerca de. Si empieza por «1.» es Vega OS: no es Android y no se puede instalar. Dímelo y para.
- Samsung, LG, Roku o Apple TV: tampoco se puede. Usa la versión Docker del README y abre `/tv` en el navegador, o envíala desde un ordenador.

2. PREPARAR EL ORDENADOR
- Comprueba git, Node 20 o posterior y que Docker esté en marcha. Si falta algo, dime qué es y pregunta antes de instalarlo.
- Si no estás ya en el repositorio: git clone https://github.com/jorgepb96/magnate-game.git, y entra en la carpeta.

3. COMPILAR
- Si ya existe android-tv/out/firma.jks, consérvalo: es la clave con la que se firmó la app. Si la app ya está instalada en el aparato y yo tengo una copia de esa clave, pídemela antes de compilar y ponla ahí.
- Ejecuta: ./android-tv/compilar.sh
- Tiene que salir «Verifies» y existir android-tv/out/magnate-tv.apk

4. ACTIVAR LA DEPURACIÓN (lo hago yo con el mando; guíame)
- Android TV o Google TV: Ajustes → Sistema → Información → pulsar siete veces sobre la compilación del sistema. Después, en Opciones para desarrolladores, activar la depuración por USB y, si aparece, la depuración por red o inalámbrica. Los nombres cambian según la marca.
- Fire TV: Ajustes → Mi Fire TV → Opciones para desarrolladores → activar Depuración ADB y, si aparece, Apps de origen desconocido. Si no se ve ese menú, prueba a entrar en Acerca de y pulsar siete veces sobre el nombre del aparato.
- Móvil o tableta: Ajustes → Información del teléfono → pulsar siete veces Número de compilación. Después, Opciones para desarrolladores → Depuración por USB, y conectarlo por cable.
- Pídeme la IP del aparato. En Fire TV: Acerca de → Red. En Android TV: Ajustes → Red.

5. CONECTAR
Si el ordenador tiene adb, úsalo. Si no, usa el que lleva la imagen de Docker que creó el paso 3, desde la carpeta del repositorio:

  docker run -d --rm --name tele-adb -v tele-adb:/root/.android -v "$PWD/android-tv/out:/apk:ro" magnate-apk sh -c 'adb start-server; sleep 7200'
  docker exec tele-adb adb connect IP_DEL_APARATO:5555

A partir de aquí, «adb …» significa «docker exec tele-adb adb …» si usas Docker, y el APK está en /apk/magnate-tv.apk.
- Avísame de que acepte en la pantalla «¿Permitir depuración?», marcando «Permitir siempre». Repite adb connect y comprueba que adb devices dice «device», no «unauthorized» ni «offline».
- Si el puerto 5555 no responde y el aparato tiene «Depuración inalámbrica» con código, hace falta adb 30 o posterior en el ordenador (el de Docker es más antiguo): adb pair IP:PUERTO_DE_EMPAREJAR con el código que te dé, y luego adb connect IP:PUERTO, que es otro puerto distinto.
- Si no conecta: comprueba que los dos están en la misma red, que no es la de invitados y que no hay VPN.
- Un móvil por cable no se ve desde Docker en Mac ni en Windows: ahí hace falta adb en el ordenador.

6. COMPROBAR EL APARATO
- adb shell getprop ro.build.version.sdk debe dar 23 o más. Si da menos, no se puede instalar: dímelo y para.
- adb shell dumpsys webviewupdate, para ver la versión de WebView. Si es anterior a la 105, avísame de que puede fallar y de que conviene actualizar «Android System WebView» en la tienda del aparato. En Fire TV puede no salir: sigue adelante.
- adb shell pm list packages com.magnate.tv, para saber si ya estaba instalada.

7. INSTALAR
- Mira si se está usando la pantalla y, si es así, pregúntame.
- adb install -r RUTA_DEL_APK. Lee la respuesta completa: tiene que decir «Success», y el error puede salir antes de la última línea.
- Confírmalo con: adb shell dumpsys package com.magnate.tv | grep lastUpdateTime
- INSTALL_FAILED_UPDATE_INCOMPATIBLE: la instalada se firmó con otra clave. Busca conmigo la firma.jks original. Si no aparece, explícame qué se pierde y pregúntame antes de desinstalar.
- INSTALL_FAILED_INSUFFICIENT_STORAGE: dime qué puedo borrar yo; no borres nada tú.

8. ABRIR Y COMPROBAR
- adb logcat -c, y después: adb shell am start -n com.magnate.tv/.MainActivity
- A los 10 segundos, haz una captura con adb exec-out screencap -p > captura.png y mírala. Debe verse la portada de MAGNATE, entera y sin recortes.
- adb logcat -d | grep -E "FATAL|AndroidRuntime" no debe mostrar errores de com.magnate.tv.
- Desde el ordenador, abre http://IP_DEL_APARATO:8383/config: debe responder con la dirección de la propia tele. Si no, prueba los puertos 8384 a 8392.
- Pídeme que pulse «Abrir la mesa» y escanee el QR con un móvil conectado al mismo wifi. Si el móvil no carga, revisa que no esté en la red de invitados, que no tenga VPN y que el router no aísle los aparatos entre sí. Con algunos routers en malla hay que desactivar «Fast Roaming».
- adb logcat -d -s MAGNATE muestra la calidad de imagen elegida. Cuéntamela.
- Pídeme que pruebe con el mando las flechas, OK y Atrás, y que confirme que se oye el sonido y la voz. Eso no puedes comprobarlo tú.

9. TERMINAR
- Dime cómo se abre: aparece entre las apps con el nombre «MAGNATE». En Fire TV, en «Mis apps» o al final de la lista.
- Si usaste Docker: docker stop tele-adb
- Recuérdame que desactive la depuración en el aparato.
- Recuérdame que guarde una copia de android-tv/out/firma.jks fuera del repositorio: sin ella no se podrá actualizar la app sin desinstalarla.
- Resume qué has instalado, qué has comprobado y qué queda por probar.
````

## Para actualizarla

Descarga los cambios con `git pull` y pega el mismo prompt en el mismo ordenador. Con la misma `firma.jks`, se instala encima y se conservan las partidas.
