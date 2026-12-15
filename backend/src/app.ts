import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import zlib from 'zlib';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { prisma } from './database/prisma.js';
import { generalLimiter } from './middleware/rate-limiter.middleware.js';
import { errorHandler } from './middleware/error.middleware.js';
import { requestLogger } from './middleware/logger.middleware.js';

// Route imports
import { authRoutes } from './modules/auth/auth.routes.js';
import { userRoutes } from './modules/users/users.routes.js';
import { friendRoutes } from './modules/friends/friends.routes.js';
import { conversationRoutes } from './modules/conversations/conversations.routes.js';
import { messageRoutes } from './modules/messages/messages.routes.js';
import { groupRoutes } from './modules/groups/groups.routes.js';
import { archiveRoutes } from './modules/archive/archive.routes.js';
import { callRoutes } from './modules/calls/calls.routes.js';
import { accountDeletionRoutes } from './modules/account-deletion/account-deletion.routes.js';
import { mediaRoutes } from './modules/media/media.routes.js';
import { deviceRoutes } from './modules/devices/devices.routes.js';
import { adminRoutes } from './modules/admin/admin.routes.js';
import { subscriptionRoutes } from './modules/subscriptions/subscriptions.routes.js';
import { notificationRoutes } from './modules/notifications/notifications.routes.js';
import releaseRoutes from './modules/releases/releases.routes.js';
import { requireAuth, requireSubscription } from './middleware/auth.middleware.js';
import { metricsRegistry } from './services/metrics.service.js';
import { storageService } from './services/storage.service.js';

export const createApp = (): express.Application => {
  const app = express();
  app.set('trust proxy', 1);

  // Security Middleware
  app.use(
    helmet({
      contentSecurityPolicy: false, // Allows media loading in cross-origin development
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  // Helper function to validate CORS origins dynamically
  const isOriginAllowed = (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
    // Allow non-browser requests (mobile apps, Postman, curl)
    if (!origin) return callback(null, true);

    const allowedList = env.CORS_ORIGINS.split(',').map((o) => o.trim());

    // If wildcard or present in CORS_ORIGINS
    if (env.CORS_ORIGINS === '*' || allowedList.includes('*') || allowedList.includes(origin)) {
      return callback(null, true);
    }

    // Automatically allow any vercel.app preview/production deployment or local dev
    if (
      origin.endsWith('.vercel.app') ||
      origin.includes('localhost') ||
      origin.includes('127.0.0.1')
    ) {
      return callback(null, true);
    }

    return callback(null, false);
  };

  app.use(
    cors({
      origin: isOriginAllowed,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // HTTP Request Logging
  app.use(requestLogger);

  // Zero-dependency Gzip Compression for JSON/text responses (> 1 KB)
  app.use((req, res, next) => {
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (!acceptEncoding.includes('gzip') || req.path === '/metrics' || req.path.startsWith('/uploads')) {
      next();
      return;
    }

    const origJson = res.json.bind(res);
    res.json = ((body: any) => {
      try {
        const raw = JSON.stringify(body);
        if (raw.length < 1024) {
          return origJson(body);
        }
        const gz = zlib.gzipSync(raw);
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.send(gz);
      } catch {
        return origJson(body);
      }
    }) as any;

    next();
  });

  // Static uploads directory with cache headers + Neon Object Storage fallback
  const uploadsDir = path.resolve(process.cwd(), env.STORAGE_LOCAL_DIR);
  app.use('/uploads', express.static(uploadsDir, { maxAge: '7d', etag: true }));
  app.get('/uploads/:fileName', async (req, res) => {
    const fileName = path.basename(String(req.params.fileName || ''));
    if (!fileName || !storageService.isRemoteEnabled()) {
      res.status(404).json({ success: false, message: 'Media not found' });
      return;
    }
    const obj = await storageService.getObject(`media/${fileName}`);
    if (!obj) {
      res.status(404).json({ success: false, message: 'Media not found' });
      return;
    }
    res.setHeader('Content-Type', obj.contentType || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    res.send(obj.buffer);
  });

  // Health check (pass ?db=1 to keep pooled DB warm on free-tier monitors)
  app.get('/health', async (req, res) => {
    if (req.query.db === '1') {
      try {
        await prisma.$queryRaw`SELECT 1`;
      } catch {
        res.status(503).json({ status: 'degraded', timestamp: new Date().toISOString() });
        return;
      }
    }
    res.status(200).json({ status: 'healthy', timestamp: new Date().toISOString() });
  });

  // Prometheus Metrics Endpoint
  if (env.METRICS_ENABLED) {
    app.get('/metrics', async (_req, res) => {
      res.set('Content-Type', metricsRegistry.contentType);
      res.end(await metricsRegistry.metrics());
    });
  }

  // Swagger Documentation
  const swaggerDocument = {
    openapi: '3.0.0',
    info: {
      title: 'Zookd Messenger API',
      version: '1.0.0',
      description:
        'Production-grade RESTful API for Zookd Messenger with mandatory 100-friend limit, E2EE, and irreversible permanent account deletion.',
    },
    servers: [{ url: `${env.API_PREFIX}` }],
    paths: {
      '/auth/send-otp': {
        post: { summary: 'Send verification OTP to phone number' },
      },
      '/auth/verify-otp': {
        post: { summary: 'Verify OTP and authenticate or register' },
      },
      '/users/me': {
        get: { summary: 'Get current user profile and friend count' },
      },
      '/friends': {
        get: { summary: 'Get friends list (strictly max 100)' },
      },
      '/account-deletion/confirm': {
        post: {
          summary: 'MASTER PERMANENT ACCOUNT DELETION - Irreversibly erase all personal data',
        },
      },
    },
  };
  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(swaggerDocument, {
      customSiteTitle: 'Zookd Messenger — API Docs',
    })
  );

  // Apply general rate limiter to API routes
  app.use(env.API_PREFIX, generalLimiter);

  // Mount Feature Modules
  app.use(`${env.API_PREFIX}/auth`, authRoutes);
  app.use(`${env.API_PREFIX}/users`, userRoutes);
  app.use(`${env.API_PREFIX}/subscriptions`, subscriptionRoutes);
  app.use(`${env.API_PREFIX}/friends`, requireAuth, requireSubscription, friendRoutes);
  app.use(`${env.API_PREFIX}/conversations`, requireAuth, requireSubscription, conversationRoutes);
  app.use(`${env.API_PREFIX}/messages`, requireAuth, requireSubscription, messageRoutes);
  app.use(`${env.API_PREFIX}/groups`, requireAuth, requireSubscription, groupRoutes);
  app.use(`${env.API_PREFIX}/archive`, requireAuth, requireSubscription, archiveRoutes);
  app.use(`${env.API_PREFIX}/calls`, requireAuth, requireSubscription, callRoutes);
  app.use(`${env.API_PREFIX}/notifications`, notificationRoutes);
  app.use(`${env.API_PREFIX}/account-deletion`, accountDeletionRoutes);
  app.use(`${env.API_PREFIX}/media`, requireAuth, requireSubscription, mediaRoutes);
  app.use(`${env.API_PREFIX}/devices`, requireAuth, requireSubscription, deviceRoutes);
  app.use(`${env.API_PREFIX}/admin`, adminRoutes);
  app.use(`${env.API_PREFIX}/releases`, releaseRoutes);

  // 404 Handler
  app.use((_req, res) => {
    res.status(404).json({ success: false, message: 'Resource not found' });
  });

  // Central Error Handler
  app.use(errorHandler);

  return app;
};

