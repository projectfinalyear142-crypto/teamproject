export class HttpError extends Error {
  constructor(status, message, details = undefined) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const asyncHandler = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

export function parseBody(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HttpError(400, 'Please check the highlighted information.', result.error.flatten());
  }
  return result.data;
}

export function requireConfirmation(value) {
  if (value !== true) throw new HttpError(400, 'Please confirm this sensitive change.');
}

export function idOf(value) {
  if (value === null || value === undefined) return null;
  return String(value._id ?? value.id ?? value);
}

export function sameId(a, b) {
  return idOf(a) !== null && idOf(a) === idOf(b);
}

export function dateValue(value) {
  return value ? new Date(value) : null;
}
