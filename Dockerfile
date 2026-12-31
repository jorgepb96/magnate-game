FROM node:22-alpine
# Voz española de reserva para las teles que no traen ninguna
RUN apk add --no-cache espeak-ng
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY public ./public
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO- "http://127.0.0.1:$PORT/health" || exit 1
CMD ["node", "src/server/index.js"]
