import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env.js';
import { logBufferService } from '../services/log-buffer.service.js';

export const errorHandler = (
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  const statusCode = err.statusCode || 500;
  const message = err.message || 'Internal server error';

  if (env.NODE_ENV !== 'test') {
    console.error('Unhandled Server Error:', {
      message: err.message,
      stack: env.NODE_ENV === 'development' ? err.stack : undefined,
    });
    logBufferService.push({
      level: 'error',
      category: 'SYSTEM',
      message: `Unhandled Error: ${message}`,
      statusCode,
      metadata: { stack: err.stack?.split('\n').slice(0, 6).join('\n') },
    });
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(env.NODE_ENV === 'development' && { stack: err.stack }),
  });
};

