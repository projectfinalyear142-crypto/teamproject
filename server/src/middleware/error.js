import { HttpError } from '../utils/http.js';

export function notFound(req, res, next) {
  next(new HttpError(404, 'That route does not exist.'));
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const status = error.status || (error.type === 'entity.too.large' ? 413 : error.code === 11000 ? 409 : 500);
  const message = error.type === 'entity.too.large' ? 'Uploaded image must be 5 MB or smaller.' : error.message;
  if (status >= 500) console.error(`[HelpGrid] ${req.method} ${req.path} failed: ${error.message}`);
  res.status(status).json({
    error: status >= 500 ? 'Something went wrong. Please try again.' : message,
    ...(error.details ? { details: error.details } : {}),
  });
}
