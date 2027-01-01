# ==============================================================================
# SỢI STORE — Multi-Stage Production Dockerfile (Node 22 Alpine, Non-Root)
# ==============================================================================

# ─── Stage 1: Build Frontend (Vite) & Server Bundle (esbuild) ─────────────────
FROM node:22-alpine AS builder
WORKDIR /app

# Install all dependencies (including devDependencies needed for build)
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install --no-audit --no-fund; fi

# Copy application source and compile client + server
COPY . .
RUN npm run build

# ─── Stage 2: Production Dependencies Only ────────────────────────────────────
FROM node:22-alpine AS deps
WORKDIR /app

COPY package.json package-lock.json* ./
RUN (if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev --no-audit --no-fund; fi) && npm cache clean --force

# ─── Stage 3: Minimal Non-Root Runtime Image ──────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000

# Copy production node_modules, compiled assets, and static config needed at runtime
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/firebase-applet-config.json ./firebase-applet-config.json

# Ensure runtime writable directories belong to non-root node user
RUN mkdir -p /app/data /app/uploads && chown -R node:node /app/data /app/uploads
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/server.mjs"]
