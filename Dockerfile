# Wordroom 2 — one image: Fastify API + the built web app (web/dist).
#   docker build -t wordroom .
#   docker compose up -d          (see docker-compose.yml and server/README.md)

# ---- 1. Build the web app ---------------------------------------------------
FROM node:26-alpine AS web
WORKDIR /app
# Workspace manifests first, so `npm ci` is cached until dependencies change.
COPY package.json package-lock.json ./
COPY web/package.json web/
COPY server/package.json server/
COPY pipeline/package.json pipeline/
RUN npm ci --workspace=web --no-audit --no-fund
COPY web/ web/
RUN npm run build -w web

# ---- 2. Production dependencies of the server only ---------------------------
FROM node:26-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY web/package.json web/
COPY server/package.json server/
COPY pipeline/package.json pipeline/
RUN npm ci --omit=dev --workspace=server --no-audit --no-fund --ignore-scripts

# ---- 3. Runtime -------------------------------------------------------------
FROM node:26-alpine
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    MIGRATE_ON_START=true
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY server/package.json server/
COPY server/src server/src
COPY server/scripts server/scripts
COPY server/migrations server/migrations
COPY --from=web /app/web/dist web/dist
# The seed file is mounted at runtime (docker-compose.yml: ./pipeline/out -> /app/pipeline/out).
RUN mkdir -p pipeline/out && chown node:node pipeline/out
USER node
WORKDIR /app/server
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# Apply pending migrations (idempotent, guarded by an advisory lock), then start the server.
CMD ["sh", "-c", "if [ \"$MIGRATE_ON_START\" = \"true\" ]; then node scripts/migrate.js || exit 1; fi; exec node src/index.js"]
