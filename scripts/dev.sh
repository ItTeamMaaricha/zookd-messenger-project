#!/usr/bin/env bash

# ==============================================================================
# One-Command Local Development Launcher for Messenger
# ==============================================================================

set -e
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

echo ""
echo "🚀 ======================================================="
echo "    Launching Messenger Full-Stack Development System"
echo "=========================================================="
echo ""

# 1. Auto-detect and configure Android SDK
if [ -z "$ANDROID_HOME" ]; then
  if [ -d "$HOME/Android/Sdk" ]; then
    export ANDROID_HOME="$HOME/Android/Sdk"
  elif [ -d "$HOME/Android/sdk" ]; then
    export ANDROID_HOME="$HOME/Android/sdk"
  fi
fi
if [ -n "$ANDROID_HOME" ]; then
  export ANDROID_SDK_ROOT="$ANDROID_HOME"
  export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
fi

# 2. Ensure root and backend .env files exist
if [ ! -f .env ]; then
  echo "📄 Creating .env from .env.example..."
  cp .env.example .env
fi
cp -f .env backend/.env

# 3. Check and start local PostgreSQL service if not already running
bash "$REPO_ROOT/scripts/ensure-db.sh"

# 3. Compile shared packages and generate Prisma Client
echo "📦 Building shared contracts and API SDK..."
pnpm --filter @messenger/shared build
pnpm --filter @messenger/api-client build
pnpm --filter @messenger/backend db:generate

# 4. Sync Database Schema and Seed Data
echo "🗄️ Syncing database schema & test records..."
(cd backend && npx prisma db push --skip-generate > /dev/null 2>&1)
(cd backend && pnpm run db:seed > /dev/null 2>&1)
echo "✅ Database ready & seeded with Alice, Bob, and Charlie accounts!"

echo ""
echo "🌐 Launching Application Services:"
echo "   🟢 Backend API & WebSockets: http://localhost:4000"
echo "   📖 Swagger Documentation:   http://localhost:4000/api-docs"
echo "   💻 Web Application:          http://localhost:5173"
echo "   🛡️  Admin Panel (Next.js):    http://localhost:3001"
echo "   📱 Mobile (Expo Metro):      http://localhost:8081"
echo ""
echo "=========================================================="
echo ""

# 5. Launch all services concurrently with Turborepo
exec pnpm turbo run dev
