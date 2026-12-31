#!/bin/sh
# Crea android-tv/out/magnate-tv.apk
set -eu
cd "$(dirname "$0")/.."
[ -d node_modules/@fontsource/bungee ] || npm ci
docker build -q -t magnate-apk android-tv >/dev/null
docker run --rm -e DEPURAR -v "$PWD:/app" magnate-apk
