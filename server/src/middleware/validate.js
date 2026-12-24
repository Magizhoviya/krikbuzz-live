import { ApiError } from './errorHandler.js';

export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req[source]);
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
    req[source] = parsed.data;
    return next();
  };
}
