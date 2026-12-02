import pino from 'pino';
import client from 'prom-client';
import { env } from '../config/env.js';

// Structured logger that strictly redacts secrets, tokens, keys, and message payloads
export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'password',
      'newPassword',
      'token',
      'accessToken',
      'refreshToken',
      'otp',
      'privateKey',
      'identityDhPrivateKey',
      'signedPreKeyPrivate',
      'ciphertext',
      'envelopes',
      'mediaKey',
    ],
    censor: '[REDACTED]',
  },
});

export const metricsRegistry = new client.Registry();

if (env.METRICS_ENABLED) {
  client.collectDefaultMetrics({ register: metricsRegistry, prefix: 'zookd_' });
}

export const httpRequestDurationSeconds = new client.Histogram({
  name: 'zookd_http_request_duration_seconds',
  help: 'HTTP request latency in seconds',
  labelNames: ['method', 'route', 'status_code'] as const,
  buckets: [0.005, 0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [metricsRegistry],
});

export const socketActiveConnections = new client.Gauge({
  name: 'zookd_socket_active_connections',
  help: 'Currently connected Socket.IO client count',
  registers: [metricsRegistry],
});

export const socketConnectionFailuresTotal = new client.Counter({
  name: 'zookd_socket_connection_failures_total',
  help: 'Total Socket.IO authentication/connection failures',
  registers: [metricsRegistry],
});

export const messagesDispatchedTotal = new client.Counter({
  name: 'zookd_messages_dispatched_total',
  help: 'Total messages persisted and routed',
  labelNames: ['type', 'encrypted'] as const,
  registers: [metricsRegistry],
});

export const callsInitiatedTotal = new client.Counter({
  name: 'zookd_calls_initiated_total',
  help: 'Total audio calls initiated',
  labelNames: ['mode'] as const,
  registers: [metricsRegistry],
});

export const callsEscalatedTotal = new client.Counter({
  name: 'zookd_calls_escalated_total',
  help: 'Total 1-on-1 P2P calls escalated to SFU group calls',
  registers: [metricsRegistry],
});

export const mediaUploadsTotal = new client.Counter({
  name: 'zookd_media_uploads_total',
  help: 'Total encrypted/media uploads',
  labelNames: ['driver', 'encrypted'] as const,
  registers: [metricsRegistry],
});

export const mediaUploadFailuresTotal = new client.Counter({
  name: 'zookd_media_upload_failures_total',
  help: 'Total failed media uploads',
  registers: [metricsRegistry],
});

export const preKeysConsumedTotal = new client.Counter({
  name: 'zookd_e2ee_prekeys_consumed_total',
  help: 'Total X3DH one-time prekeys consumed',
  registers: [metricsRegistry],
});
