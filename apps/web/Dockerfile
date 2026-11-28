# Multi-stage production Dockerfile for Zookd Messenger Web App
FROM node:20-alpine AS base
RUN npm install -g pnpm@12.19.0
WORKDIR /app

# Dependencies Stage
FROM base AS dependencies
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/api-client/package.json ./packages/api-client/
COPY apps/web/package.json ./apps/web/

RUN pnpm install --frozen-lockfile

# Build Stage
FROM dependencies AS builder
COPY packages/shared ./packages/shared
COPY packages/api-client ./packages/api-client
COPY apps/web ./apps/web

RUN pnpm --filter @messenger/shared build
RUN pnpm --filter @messenger/api-client build
RUN pnpm --filter @messenger/web build

# Production Nginx Server
FROM nginx:alpine AS runner
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html
COPY infrastructure/docker/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
