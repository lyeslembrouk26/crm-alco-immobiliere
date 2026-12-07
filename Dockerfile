# ─────────────────────────────────────────────────────────────────────────────
# CRM promoteurs — image de production (voir DEPLOIEMENT.md)
# Construite sur le serveur par « docker compose up -d --build » : aucune donnée
# ni secret n'est inclus dans l'image (.env et uploads/ sont exclus).
# ─────────────────────────────────────────────────────────────────────────────
FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    UPLOAD_DIR=/data/uploads \
    TZ=Africa/Algiers
# Dossier des pièces justificatives (monté sur un volume persistant)
RUN mkdir -p /data/uploads && chown -R node:node /data
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Au démarrage : migrations de la base → données de base → serveur
ENTRYPOINT ["sh", "/app/deploy/docker-entrypoint.sh"]
