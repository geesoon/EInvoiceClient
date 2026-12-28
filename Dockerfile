FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/gateway/package.json apps/gateway/package.json
COPY apps/admin/package.json apps/admin/package.json
RUN npm ci
COPY . .
RUN npm run build --workspace=admin
RUN npm run build --workspace=@geesoon/einvoice-gateway

FROM node:22-bookworm-slim AS runtime-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/gateway/package.json apps/gateway/package.json
COPY apps/admin/package.json apps/admin/package.json
RUN npm ci --omit=dev --workspace=@geesoon/einvoice-gateway --include-workspace-root \
    && npm cache clean --force

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=runtime-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=runtime-deps --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=runtime-deps --chown=node:node /app/apps/gateway/package.json ./apps/gateway/package.json
COPY --from=runtime-deps --chown=node:node /app/apps/admin/package.json ./apps/admin/package.json
COPY --from=build --chown=node:node /app/apps/gateway/dist ./apps/gateway/dist
COPY --from=build --chown=node:node /app/apps/admin/dist/admin/browser ./apps/admin/dist/admin/browser
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["npm", "start", "--workspace=@geesoon/einvoice-gateway"]
