#!/bin/sh
# Crea android-tv/out/magnate-tv.apk. Uso: ./android-tv/compilar.sh http://IP-DEL-SERVIDOR:PUERTO
set -eu
cd "$(dirname "$0")/.."
[ -d node_modules/@fontsource/bungee ] || npm ci
docker build -q -t magnate-apk android-tv >/dev/null
docker run --rm -v "$PWD:/app" -e SERVER="${1:-}" magnate-apk
