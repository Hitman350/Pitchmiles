# syntax=docker/dockerfile:1
# One image, two entry points: the API (default) and the job runner (node server/src/worker.ts).
# The server needs no build step: Node strips the TypeScript types at run time.

# --- Production dependencies for the server and shared workspaces only ---
FROM node:26-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --omit=dev -w @pitchmiles/server -w @pitchmiles/shared --ignore-scripts

# --- Client build (static files) ---
FROM node:26-alpine AS client-build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci -w @pitchmiles/client -w @pitchmiles/shared
COPY shared shared
COPY client client
# Empty by default: the compose client proxies /api to the API on the same origin.
ARG VITE_API_URL=""
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build -w @pitchmiles/client

# --- Client served by nginx (docker-compose only; production uses Vercel) ---
FROM nginx:stable-alpine AS client
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=client-build /app/client/dist /usr/share/nginx/html

# --- API / job runner (default target) ---
FROM node:26-alpine AS api
ENV NODE_ENV=production PORT=4000
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node shared shared
COPY --chown=node:node server/package.json server/
COPY --chown=node:node server/src server/src
COPY --chown=node:node data data
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" >/dev/null || exit 1
# Exec form, so SIGTERM reaches Node and the runner can requeue its job.
CMD ["node", "server/src/server.ts"]
