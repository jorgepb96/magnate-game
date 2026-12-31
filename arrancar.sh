#!/bin/sh
# Arranca MAGNATE y pone en el QR la IP de este equipo en la red local.
set -eu
cd "$(dirname "$0")"
PORT="${MAGNATE_PORT:-8080}"
if [ -z "${PUBLIC_URL:-}" ]; then
  if [ "$(uname)" = Darwin ]; then
    IP=$(ipconfig getifaddr "$(route -n get default | awk '/interface:/{print $2}')" || true)
  else
    IP=$(ip route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p')
  fi
  [ -n "$IP" ] || { echo "No encuentro la IP de este equipo. Indícala: PUBLIC_URL=http://IP:$PORT ./arrancar.sh"; exit 1; }
  LAN_URL="http://$IP:$PORT"
fi
BASE="${PUBLIC_URL:-$LAN_URL}"
export LAN_URL="${LAN_URL:-}" MAGNATE_PORT="$PORT"
docker compose up -d --build
echo
echo "Tele:    $BASE/tv"
echo "Móviles: $BASE"
echo "Si un móvil no carga, mira si llega: docker compose logs -f"
