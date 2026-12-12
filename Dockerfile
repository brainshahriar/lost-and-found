# syntax=docker/dockerfile:1
#
# Production image: builds the React SPA + Express API, then ships only what
# runs (compiled output, production dependencies, sample photos).
#
#   docker build -t nsu-lost-found .
#   docker run -p 3000:3000 -e DATABASE_URL=... -e JWT_SECRET=... nsu-lost-found
#
# Railway, Render and Koyeb all build this file automatically.

# ── 1. Build ─────────────────────────────────────────────────
FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

# Vite inlines VITE_* variables into the browser bundle at BUILD time, so the
# Google Client ID must be passed as a build argument. Railway passes service
# variables to declared ARGs automatically.
ARG VITE_GOOGLE_CLIENT_ID=""
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID
RUN npm run build

# ── 2. Run ───────────────────────────────────────────────────
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --from=build /app/dist ./dist
# Real photos for the demo reports (used only when seeding an empty database).
COPY seed ./seed

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" > /dev/null || exit 1

CMD ["node", "dist/server/node-build.mjs"]
