# Multi-stage production Dockerfile for Zookd Messenger Backend (Monorepo Root)
FROM node:20-alpine AS base
RUN apk add --no-cache openssl libc6-compat
RUN npm install -g pnpm@12.19.0
WORKDIR /app

# Dependencies Stage
FROM base AS dependencies
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc* ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/api-client/package.json ./packages/api-client/
COPY backend/package.json ./backend/

RUN pnpm approve-builds --all || true
RUN pnpm install

# Build Stage
FROM dependencies AS builder
COPY tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY packages/api-client ./packages/api-client
COPY backend ./backend

RUN pnpm --filter @messenger/shared build
RUN pnpm --filter @messenger/api-client build
RUN pnpm --filter @messenger/backend exec prisma generate
RUN pnpm --filter @messenger/backend build

# Production Runner Stage
FROM node:20-alpine AS runner
RUN apk add --no-cache openssl libc6-compat
WORKDIR /app
ENV NODE_ENV=production
RUN npm install -g pnpm@12.19.0

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/pnpm-workspace.yaml ./pnpm-workspace.yaml
COPY --from=builder /app/pnpm-lock.yaml ./pnpm-lock.yaml
COPY --from=builder /app/packages/shared ./packages/shared
COPY --from=builder /app/packages/api-client ./packages/api-client
COPY --from=builder /app/backend/package.json ./backend/package.json
COPY --from=builder /app/backend/dist ./backend/dist
COPY --from=builder /app/backend/prisma ./backend/prisma
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/backend/node_modules ./backend/node_modules

WORKDIR /app/backend
EXPOSE 4000

CMD ["sh", "-c", "if [ \"$SKIP_DB_PUSH_ON_BOOT\" != \"true\" ]; then npx prisma db push --skip-generate; fi && exec node dist/server.js"]
