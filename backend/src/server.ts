import http from 'http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { SocketServer } from './sockets/socket.server.js';
import { prisma } from './database/prisma.js';
import { seedDemoAccounts } from './services/seed.service.js';
import { queueService } from './services/queue.service.js';
import { startExpireRingingCallsJob } from './modules/calls/jobs/expire-ringing-calls.job.js';

const startServer = async () => {
  const app = createApp();
  const server = http.createServer(app);

  // Initialize Socket.IO server
  new SocketServer(server);

  server.listen(env.PORT, env.HOST, () => {
    console.log(`\n======================================================`);
    console.log(`🚀 Messenger Backend Server Running`);
    console.log(`📡 URL: http://${env.HOST}:${env.PORT}`);
    console.log(`📖 API Docs: http://${env.HOST}:${env.PORT}/api-docs`);
    console.log(`🩺 Health: http://${env.HOST}:${env.PORT}/health`);
    console.log(`⚡ Environment: ${env.NODE_ENV}`);
    console.log(`🔒 Max Friends Limit: ${env.MAX_FRIENDS_LIMIT}`);
    console.log(`======================================================\n`);
  });

  // Run schema safety guard & optional demo seeding non-blocking so /health & requests bind immediately
  void (async () => {
    await prisma
      .$executeRawUnsafe(
        `ALTER TABLE "UserProfile" ADD COLUMN IF NOT EXISTS "phoneNumberPrivacy" TEXT NOT NULL DEFAULT 'FRIENDS_ONLY';`
      )
      .catch(() => {});

    if (env.AUTO_SEED_DEMO) {
      await seedDemoAccounts().catch((err) => {
        console.warn('⚠️ Demo account auto-seed notice:', err.message);
      });
    }
  })();

  let keepAliveTimer: NodeJS.Timeout | null = null;
  if (env.KEEP_ALIVE_ENABLED) {
    const rawTarget = (env.KEEP_ALIVE_URL || process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, '');
    if (rawTarget) {
      const intervalMs = Math.max(60_000, env.KEEP_ALIVE_INTERVAL_MS);
      const pingUrl = `${rawTarget}/health?db=1`;
      keepAliveTimer = setInterval(() => {
        fetch(pingUrl, { signal: AbortSignal.timeout(10_000) }).catch(() => {});
      }, intervalMs);
      keepAliveTimer.unref?.();
      console.log(`💓 Keep-alive enabled: pinging ${pingUrl} every ${Math.round(intervalMs / 1000)}s`);
    }
  }

  const expireRingingTimer = startExpireRingingCallsJob(15_000);

  const shutdown = async () => {
    console.log('\n🛑 Graceful shutdown initiated...');
    clearInterval(expireRingingTimer);
    if (keepAliveTimer) clearInterval(keepAliveTimer);
    await queueService.close().catch(() => {});
    server.close(async () => {
      await prisma.$disconnect();
      console.log('✅ Server and database connections closed safely.');
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
};

startServer().catch((err) => {
  console.error('Fatal error starting server:', err);
  process.exit(1);
});

