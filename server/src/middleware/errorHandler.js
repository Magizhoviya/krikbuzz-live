import { logger } from '../utils/logger.js';

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function notFoundHandler(req, _res, next) {
  next(new ApiError(404, 'NOT_FOUND', `Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
  }

  // Mongoose duplicate key error
  if (err?.code === 11000) {
    return res.status(409).json({
      error: {
        code: 'DUPLICATE_RESOURCE',
        message: 'A record with those unique details already exists.',
        details: err.keyPattern ? Object.keys(err.keyPattern) : null,
      },
    });
  }

  // Mongoose invalid ObjectId cast
  if (err?.name === 'CastError') {
    return res.status(400).json({
      error: {
        code: 'INVALID_ID',
        message: 'Invalid identifier format.',
        details: null,
      },
    });
  }

  // Express malformed JSON body
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Request body contains invalid JSON.',
        details: null,
      },
    });
  }

  logger.error('Unhandled request error', {
    method: req.method,
    path: req.originalUrl,
    err: err?.message,
    stack: process.env.NODE_ENV === 'production' ? undefined : err?.stack,
  });

  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong on our side. Please try again.',
      details: null,
    },
  });
}
