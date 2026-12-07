# syntax=docker/dockerfile:1
# ---- deps ----------------------------------------------------------------
# Install packages inside Linux so npm picks the Linux (musl) native
# binaries, e.g. @rolldown/binding-linux-x64-musl.
FROM node:22-alpine AS deps
WORKDIR /app
# Optional mirror for servers that reach registry.npmjs.org slowly, e.g.
#   NPM_REGISTRY=https://registry.npmmirror.com
ARG NPM_REGISTRY=
COPY package.json package-lock.json ./
COPY docker/ensure-native-bindings.sh /usr/local/bin/ensure-native-bindings
RUN if [ -n "$NPM_REGISTRY" ]; then npm config set registry "$NPM_REGISTRY"; fi \
 && npm ci --no-audit --no-fund \
 && sh /usr/local/bin/ensure-native-bindings

# ---- build ---------------------------------------------------------------
FROM node:22-alpine AS build
WORKDIR /app
COPY . .
# If the build context carries a node_modules folder from the host (macOS or
# Windows, e.g. when .dockerignore was not copied to the server), it holds the
# wrong native binaries. Drop it and use the Linux one from the deps stage.
RUN rm -rf node_modules dist
COPY --from=deps /app/node_modules ./node_modules
# Same origin as the page: nginx forwards /api and /ws to the backend.
ARG VITE_BASE_URL=/api
ARG VITE_MESSAGE_URL=/ws
ARG VITE_APP_DEV_MODE=false
ENV VITE_BASE_URL=$VITE_BASE_URL \
    VITE_MESSAGE_URL=$VITE_MESSAGE_URL \
    VITE_APP_DEV_MODE=$VITE_APP_DEV_MODE
RUN npm run build-only

# ---- runtime -------------------------------------------------------------
FROM nginx:1.27-alpine
ENV BACKEND_UPSTREAM=backend:8080
# nginx's entrypoint fills ${BACKEND_UPSTREAM} into the template at start.
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=5s --retries=5 CMD wget -qO /dev/null http://127.0.0.1/ || exit 1
