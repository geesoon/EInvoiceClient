FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps apps
COPY packages packages
RUN npm ci
RUN npm run build --workspace=admin
RUN npm run build --workspace=@geesoon/einvoice-gateway

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app /app
EXPOSE 3000
CMD ["npm", "start", "--workspace=@geesoon/einvoice-gateway"]
