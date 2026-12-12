# ==========================================
# Stage 1: Build the Frontend (Web)
# ==========================================
FROM node:24.21.0-alpine AS web-builder
WORKDIR /app
# 1. Copy ROOT config first
COPY package.json package-lock.json ./
# 2. Copy CHILD configs (so npm ci knows about workspaces)
COPY web/package.json web/
COPY api/package.json api/
# 3. Install ALL dependencies at root (hoisting)
RUN npm ci

# 4. Copy Web Source and Build
COPY web/ ./web/
WORKDIR /app/web
RUN npm run build
# Vite copies public/ with the build machine's file modes; nginx (unprivileged) must read every file.
RUN chmod -R a+rX /app/web/dist

# ==========================================
# Stage 2: Build the Backend (API)
# ==========================================
FROM node:24.21.0-alpine AS api-builder
WORKDIR /app
# 1. Copy ROOT config
COPY package.json package-lock.json ./
# 2. Copy CHILD configs
COPY web/package.json web/
COPY api/package.json api/
# 3. Install dependencies
RUN npm ci

# 4. Copy API Source
COPY api/ ./api/
WORKDIR /app/api
# 5. Generate Prisma Client (Critical for your API)
RUN npx prisma generate
# COPY keeps the build machine's file modes; owner-only files would be unreadable to the `node` user.
RUN chmod -R a+rX /app/api

# ==========================================
# Stage 3: Final Production Image
# ==========================================
FROM node:24.21.0-alpine

# Install Nginx and Supervisor
RUN apk add --no-cache nginx supervisor

WORKDIR /app

# --- Setup App & Dependencies ---
# Copy the entire node_modules from builder (simplest for monorepo)
# This includes the root node_modules where everything is installed
COPY --from=api-builder /app/node_modules /app/node_modules
COPY --from=api-builder /app/package.json /app/package.json

# Copy API Source Code
COPY --from=api-builder /app/api /app/api

# --- Setup Web Static Files ---
COPY --from=web-builder /app/web/dist /usr/share/nginx/html

# --- Configuration ---
COPY docker/nginx.conf /etc/nginx/http.d/default.conf
COPY docker/supervisord.conf /etc/supervisord.conf

# Entrypoint setup
COPY docker/inject-env.mjs /docker/inject-env.mjs
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod 755 /entrypoint.sh \
    && chmod 644 /docker/inject-env.mjs /etc/nginx/http.d/default.conf /etc/supervisord.conf

# --- Run as the unprivileged `node` user (uid 1000, from the base image) ---
# Only what is written at runtime is handed over: nginx's pid/temp/log folders, the uploads folder
# (a fresh named volume copies this ownership; an existing one must be chowned once, see docs/DEPLOY.md),
# and the env-config.js file alone, so a compromised process can't rewrite the rest of the frontend.
# Port 80 still works: Docker 20.10+ lets unprivileged processes bind low ports inside the container.
# Alpine's nginx.conf sets `user nginx;`, which only applies to a root master; drop it to silence the warning.
RUN sed -i '/^user /d' /etc/nginx/nginx.conf \
    && mkdir -p /app/api/uploads/assets \
    && touch /usr/share/nginx/html/env-config.js \
    && chown -R node:node /run/nginx /var/lib/nginx /var/log/nginx /app/api/uploads \
    && chown node:node /usr/share/nginx/html/env-config.js
USER node

# Environment
ENV NODE_ENV=production
ENV PORT=3000

# Start
EXPOSE 80
ENTRYPOINT ["/entrypoint.sh"]
