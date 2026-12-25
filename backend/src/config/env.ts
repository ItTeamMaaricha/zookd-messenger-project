import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';

dotenv.config();
for (const candidate of [
  path.resolve(process.cwd(), '.env.local'),
  path.resolve(process.cwd(), '../.env'),
  path.resolve(process.cwd(), '../.env.local'),
]) {
  if (fs.existsSync(candidate)) {
    dotenv.config({ path: candidate, override: false });
  }
}

const booleanEnv = (defaultValue: boolean) =>
  z.preprocess((val) => {
    if (typeof val === 'string') {
      const lower = val.trim().toLowerCase();
      if (lower === 'true' || lower === '1') return true;
      if (lower === 'false' || lower === '0') return false;
    }
    if (typeof val === 'boolean') return val;
    return defaultValue;
  }, z.boolean().default(defaultValue));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  HOST: z.string().default('0.0.0.0'),
  API_PREFIX: z.string().default('/api/v1'),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:8081,http://localhost:5173'),

  // Database
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DATABASE_URL_UNPOOLED: z.string().optional(),

  // Redis
  REDIS_URL: z.string().default('redis://localhost:6379'),
  REDIS_ENABLED: booleanEnv(false),

  // JWT
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRY: z.string().default('15m'),
  JWT_REFRESH_EXPIRY: z.string().default('30d'),

  // SMS & OTP
  SMS_PROVIDER: z.enum(['mock', 'twilio', 'aws_sns', 'custom_http']).default('mock'),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_PHONE_NUMBER: z.string().optional(),
  TWILIO_MESSAGING_SERVICE_SID: z.string().optional(),

  // AWS SNS
  AWS_REGION: z.string().default('us-east-1'),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),

  // Custom HTTP SMS Gateway (MSG91, Textlocal, Fast2SMS, Vonage, etc.)
  SMS_GATEWAY_URL: z.string().optional(),
  SMS_GATEWAY_API_KEY: z.string().optional(),
  SMS_GATEWAY_METHOD: z.enum(['GET', 'POST']).default('POST'),
  SMS_GATEWAY_HEADERS: z.string().optional(),
  SMS_GATEWAY_BODY_TEMPLATE: z.string().optional(),
  SMS_SENDER_ID: z.string().default('ZOOKD'),

  ALLOW_DEV_MOCK_OTP: booleanEnv(true),
  OTP_EXPIRY_SECONDS: z.coerce.number().default(300),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().default(60),
  MAX_OTP_ATTEMPTS: z.coerce.number().default(5),

  // Firebase
  FIREBASE_PROJECT_ID: z.string().default('zookd-messenger'),
  FIREBASE_API_KEY: z.string().default('AIzaSyAvq8OoqFWBZ8jMl6AcT3cEPoPetCxl5VY'),

  // Limits
  MAX_FRIENDS_LIMIT: z.coerce.number().default(100),
  MAX_GROUP_MEMBERS_LIMIT: z.coerce.number().default(200),
  MESSAGE_EDIT_WINDOW_MINUTES: z.coerce.number().default(15),
  MESSAGE_DELETE_EVERYONE_WINDOW_HOURS: z.coerce.number().default(24),

  // WebRTC & TURN
  STUN_SERVERS: z
    .string()
    .default(
      'stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302,stun:stun2.l.google.com:19302,stun:stun.cloudflare.com:3478'
    ),
  TURN_SERVER_URL: z.string().optional(),
  TURN_SERVER_USERNAME: z.string().optional(),
  TURN_SERVER_CREDENTIAL: z.string().optional(),
  METERED_TURN_DOMAIN: z.string().optional(),
  METERED_TURN_API_KEY: z.string().optional(),
  CLOUDFLARE_TURN_TOKEN_ID: z.string().optional(),
  CLOUDFLARE_TURN_API_TOKEN: z.string().optional(),
  ICE_SERVERS_JSON: z.string().optional(),

  // LiveKit SFU & Call Lifecycle
  LIVEKIT_URL: z.string().optional(),
  LIVEKIT_API_KEY: z.string().optional(),
  LIVEKIT_API_SECRET: z.string().optional(),
  LIVEKIT_DEFAULT_MAX_PARTICIPANTS: z.coerce.number().int().min(2).max(50).default(8),
  LIVEKIT_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  CALL_RING_TIMEOUT_SECONDS: z.coerce.number().int().min(15).max(180).default(45),

  // Storage (Neon Object Storage / S3 / MinIO / R2 / Local)
  STORAGE_DRIVER: z.enum(['local', 's3', 'minio', 'r2', 'neon']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./uploads'),
  AWS_ENDPOINT_URL_S3: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  S3_BUCKET: z.string().default('uploads'),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_REGION: z.string().default('ap-southeast-1'),
  MEDIA_RETENTION_DAYS: z.coerce.number().default(0), // 0 = no automatic expiry

  // Push Notifications & Observability
  EXPO_ACCESS_TOKEN: z.string().optional(),
  FCM_SERVICE_ACCOUNT_JSON: z.string().optional(),
  FCM_SERVER_KEY: z.string().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  METRICS_ENABLED: booleanEnv(true),
  SKIP_DB_PUSH_ON_BOOT: booleanEnv(false),
  AUTO_SEED_DEMO: booleanEnv(true),
  KEEP_ALIVE_ENABLED: booleanEnv(false),
  KEEP_ALIVE_URL: z.string().optional(),
  KEEP_ALIVE_INTERVAL_MS: z.coerce.number().default(240000),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment variables:', parsed.error.format());
  throw new Error('Environment variable configuration error');
}

export const env = parsed.data;

