import { ApiError } from './errorHandler.js';

export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const raw = source === 'body' ? (req.body ?? {}) : req[source];
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return next(
        new ApiError(
          400,
          'VALIDATION_ERROR',
          details[0]?.message || 'Invalid request input.',
          details
        )
      );
    }
    if (source === 'query') {
      // Express 5 defines req.query as a read-only getter; store validated query separately.
      req.validatedQuery = parsed.data;
    } else {
      req[source] = parsed.data;
    }
    return next();
  };
}
