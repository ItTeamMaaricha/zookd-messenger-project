import http from 'http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { SocketServer } from './sockets/socket.server.js';
import { prisma } from './database/prisma.js';
import { seedDemoAccounts } from './services/seed.service.js';
import { queueService } from './services/queue.service.js';

const startServer = async () => {
  // Ensure recently added profile privacy column exists even if tsx watch restarted without prisma db push
  await prisma
    .$executeRawUnsafe(
      `ALTER TABLE "UserProfile" ADD COLUMN IF NOT EXISTS "phoneNumberPrivacy" TEXT NOT NULL DEFAULT 'FRIENDS_ONLY';`
    )
    .catch(() => {});

  // Automatically ensure demo accounts exist in database (local or hosted)
  await seedDemoAccounts().catch((err) => {
    console.warn('⚠️ Demo account auto-seed notice:', err.message);
  });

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

  const shutdown = async () => {
    console.log('\n🛑 Graceful shutdown initiated...');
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

