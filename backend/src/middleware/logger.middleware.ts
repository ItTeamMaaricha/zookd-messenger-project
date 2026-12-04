import { Request, Response, NextFunction } from 'express';
import { httpRequestDurationSeconds } from '../services/metrics.service.js';
import { logBufferService } from '../services/log-buffer.service.js';

// ANSI escape codes for terminal color formatting
const colors = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  magenta: '\x1b[35m',
  blue: '\x1b[34m',
  gray: '\x1b[90m',
};

const methodColor = (method: string): string => {
  switch (method.toUpperCase()) {
    case 'GET':
      return colors.cyan;
    case 'POST':
      return colors.green;
    case 'PUT':
    case 'PATCH':
      return colors.yellow;
    case 'DELETE':
      return colors.red;
    default:
      return colors.magenta;
  }
};

const statusColor = (status: number): string => {
  if (status >= 500) return colors.red;
  if (status >= 400) return colors.yellow;
  if (status >= 300) return colors.cyan;
  if (status >= 200) return colors.green;
  return colors.reset;
};

export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
  const start = Date.now();
  const timeStr = new Date().toLocaleTimeString('en-US', { hour12: false });

  // Capture response message on error for instant console visibility
  let responseBody: any = null;
  const originalJson = res.json.bind(res);
  res.json = (body: any) => {
    responseBody = body;
    return originalJson(body);
  };

  res.on('finish', () => {
    const duration = Date.now() - start;
    const routePath = req.route?.path ? `${req.baseUrl}${req.route.path}` : req.path;
    httpRequestDurationSeconds.observe(
      { method: req.method, route: routePath || '/', status_code: String(res.statusCode) },
      duration / 1000
    );

    const mColor = methodColor(req.method);
    const sColor = statusColor(res.statusCode);

    let extra = '';
    if (req.body?.phoneNumber) {
      extra += ` ${colors.gray}[phone: ${req.body.phoneNumber}]${colors.reset}`;
    }
    if ((req as any).user?.phoneNumber) {
      extra += ` ${colors.gray}[user: ${(req as any).user.phoneNumber}]${colors.reset}`;
    }
    if (res.statusCode >= 400 && responseBody?.message) {
      extra += ` ${colors.red}⚠️  "${responseBody.message}"${colors.reset}`;
    }

    const logLine = `${colors.gray}[${timeStr}]${colors.reset} ${mColor}${colors.bold}${req.method.padEnd(6)}${colors.reset} ${req.originalUrl || req.url} ${sColor}${res.statusCode}${colors.reset} ${colors.dim}(${duration}ms)${colors.reset}${extra}`;

    console.log(logLine);

    const url = req.originalUrl || req.url;
    // Avoid recursive noise when admin UI polls /admin/logs
    if (!url.includes('/admin/logs')) {
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      const category = url.includes('/calls')
        ? 'CALL'
        : url.includes('/devices')
        ? 'E2EE'
        : url.includes('/media')
        ? 'MEDIA'
        : url.includes('/auth')
        ? 'AUTH'
        : url.includes('/admin')
        ? 'ADMIN'
        : 'HTTP';

      logBufferService.push({
        level,
        category,
        method: req.method,
        url,
        statusCode: res.statusCode,
        durationMs: duration,
        userContext: (req as any).user?.phoneNumber || (req as any).admin?.email || req.body?.phoneNumber,
        message:
          res.statusCode >= 400 && responseBody?.message
            ? `${req.method} ${url} -> ${res.statusCode} (${responseBody.message})`
            : `${req.method} ${url} -> ${res.statusCode} (${duration}ms)`,
      });
    }
  });

  next();
};
