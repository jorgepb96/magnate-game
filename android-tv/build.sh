#!/bin/sh
# Se ejecuta dentro del contenedor (lo lanza compilar.sh)
set -eu
OUT=/app/android-tv/out; W=/tmp/w; JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
[ -f "$JAR" ] || JAR=$(find / -name 'android.jar' -path '*23*' 2>/dev/null | head -1)
rm -rf "$W"; mkdir -p "$W/gen" "$W/cls" "$W/res" "$OUT" /usr/share/fonts/magnate
cp -r android-tv/res/. "$W/res"; mkdir -p "$W/res/drawable-xhdpi"
python3 -c "
from fontTools.ttLib import TTFont
f=TTFont('node_modules/@fontsource/bungee/files/bungee-latin-400-normal.woff2'); f.flavor=None; f.save('/usr/share/fonts/magnate/bungee.ttf')"
fc-cache -f
rsvg-convert -w 640 -h 360 android-tv/banner.svg -o "$W/res/drawable-xhdpi/banner.png"
rsvg-convert -w 192 -h 192 public/favicon.svg -o "$W/res/drawable-xhdpi/icon.png"
case "${SERVER:-}" in ''|http://*|https://*) ;; *) echo 'SERVER debe empezar por http://'; exit 1;; esac
printf '<?xml version="1.0" encoding="utf-8"?>\n<resources><string name="server" translatable="false">%s</string></resources>\n' "${SERVER:-}" > "$W/res/values/server.xml"
aapt package -f -m -J "$W/gen" -S "$W/res" -M android-tv/AndroidManifest.xml -I "$JAR" -F "$W/base.apk"
javac -nowarn -Xlint:-options -encoding UTF-8 -source 8 -target 8 -bootclasspath "$JAR" -d "$W/cls" $(find android-tv/src "$W/gen" -name '*.java')
dalvik-exchange --dex --output="$W/classes.dex" "$W/cls"
(cd "$W" && aapt add base.apk classes.dex >/dev/null)
zipalign -f 4 "$W/base.apk" "$W/aligned.apk"
# La misma clave firma siempre: si se pierde, hay que desinstalar la app antes de actualizarla
[ -f "$OUT/firma.jks" ] || keytool -genkeypair -keystore "$OUT/firma.jks" -storepass magnate -keypass magnate -alias magnate -keyalg RSA -keysize 2048 -validity 20000 -dname 'CN=MAGNATE' 2>/dev/null
apksigner sign --ks "$OUT/firma.jks" --ks-pass pass:magnate --out "$OUT/magnate-tv.apk" "$W/aligned.apk"
apksigner verify --verbose --min-sdk-version 23 "$OUT/magnate-tv.apk" | grep -E 'Verifies|scheme v[123] '
aapt dump badging "$OUT/magnate-tv.apk" | grep -E '^package|sdkVersion|targetSdk|leanback|application-label:'
cp "$W/res/drawable-xhdpi/banner.png" "$OUT/banner.png"
ls -l "$OUT/magnate-tv.apk"
