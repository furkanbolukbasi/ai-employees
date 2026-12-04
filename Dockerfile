# Ajans sunucusu (dashboard + API + zamanlayıcı). Bağımlılık yok; ARM64 ve x86'da çalışır.
FROM node:22-alpine
WORKDIR /app
COPY package.json hr-agency.config.json server.js ./
COPY agency ./agency
COPY dashboard ./dashboard
ENV NODE_ENV=production DATA_DIR=/app/data PORT=3000
VOLUME /app/data
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/api/ping || exit 1
CMD ["node", "server.js"]
