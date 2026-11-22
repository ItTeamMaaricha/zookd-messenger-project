#!/usr/bin/env bash

# ==============================================================================
# All-In-One Local Development Launcher
# ==============================================================================

set -e

echo ""
echo "🚀 ======================================================="
echo "    Starting Messenger Development Environment"
echo "=========================================================="
echo ""

# 1. Ensure .env file exists
if [ ! -f .env ]; then
  echo "📄 Creating .env from .env.example..."
  cp .env.example .env
fi

# 2. Ensure shared packages are compiled
echo "📦 Building shared packages..."
pnpm --filter @messenger/shared build
pnpm --filter @messenger/api-client build

# 3. Verify Prisma Client
echo "🗄️ Generating Prisma database client..."
pnpm --filter @messenger/backend db:generate

# 4. Optional: Push database schema if database is reachable
echo "🔍 Checking database connection..."
if npx prisma db push --schema=backend/prisma/schema.prisma --skip-generate > /dev/null 2>&1; then
  echo "✅ Database schema is up to date!"
else
  echo "⚠️ Note: PostgreSQL is not reachable yet at DATABASE_URL."
  echo "   Update DATABASE_URL in .env when your database is running."
fi

echo ""
echo "🌐 Launching services:"
echo "   - Backend API & WebSockets: http://localhost:4000"
echo "   - Web Client:               http://localhost:5173"
echo "   - Mobile (Expo):            http://localhost:8081"
echo ""
echo "=========================================================="
echo ""

# 5. Start backend, web, and mobile concurrently
exec pnpm turbo run dev
