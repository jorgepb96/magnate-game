# Compila el APK con las herramientas libres de Debian: sin Android Studio ni SDK en el equipo
# Debian 11 es la última que incluye dalvik-exchange y la plataforma 23
FROM debian:bullseye-slim
# Su repositorio de seguridad ya está retirado; el principal basta para compilar
RUN echo 'deb http://deb.debian.org/debian bullseye main' > /etc/apt/sources.list && mkdir -p /usr/share/man/man1 && apt-get update && apt-get install -y --no-install-recommends \
  aapt apksigner zipalign dalvik-exchange libandroid-23-java default-jdk-headless librsvg2-bin python3-fonttools python3-brotli fontconfig adb \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
CMD ["sh", "android-tv/build.sh"]
