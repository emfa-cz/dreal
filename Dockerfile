# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Build stage — compiles the API (tsc) and the web client (Vite)
# ---------------------------------------------------------------------------
FROM node:24-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tsconfig.server.json vite.config.ts index.html ./
COPY server ./server
COPY src ./src
COPY public ./public
COPY tests ./tests

RUN npm run build

# ---------------------------------------------------------------------------
# Runtime stage — production dependencies and compiled output only
# ---------------------------------------------------------------------------
FROM node:24-alpine AS runtime

ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    DB_PATH=/data/dreal.db \
    CLIENT_DIR=/app/dist/client

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist

# The SQLite database lives on a mounted volume so dreams survive upgrades.
RUN mkdir -p /data && chown -R node:node /data

USER node

EXPOSE 3000
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/server/index.js"]
