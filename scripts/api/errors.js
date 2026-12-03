import { ZodError } from '../../libs/zod.js';

/**
 * MemoraQ API error. `status` follows HTTP semantics so it is easy to handle
 * (400 invalid data, 401 key, 403 permissions, 404, 409).
 */
export class MemoraQError extends Error {
  name = 'MemoraQError';
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
  toJSON() {
    return { status: this.status, code: this.code, message: this.message, details: this.details };
  }
}

export const badRequest = (message, details) => new MemoraQError(400, 'bad_request', message, details);
export const unauthorized = (message = 'A valid API key is required') => new MemoraQError(401, 'unauthorized', message);
export const forbidden = (message, details) => new MemoraQError(403, 'forbidden', message, details);
export const notFound = (what, id) =>
  new MemoraQError(404, 'not_found', id ? `${what} "${id}" does not exist` : `${what} not found`);

/** Validates with zod and throws a 400 with the detail of each field. */
export function parse(schema, value) {
  const r = schema.safeParse(value ?? {});
  if (!r.success) throw validationError(r.error);
  return r.data;
}

export function validationError(e) {
  return new MemoraQError(
    400,
    'validation_error',
    'Invalid data: ' + e.issues.map((i) => `${i.path.join('.') || '(params)'}: ${i.message}`).join('; '),
    e.issues.map((i) => ({ path: i.path.join('.'), message: i.message, code: i.code })),
  );
}

/** Turns any error (zod, Firebase, network…) into a MemoraQError. */
export function toMemoraQError(err) {
  if (err instanceof MemoraQError) return err;
  if (err instanceof ZodError) return validationError(err);
  const e = err ?? {};
  switch (e.code) {
    case 'permission-denied':
      return forbidden('The key lacks permission for this operation, is turned off, or has expired');
    case 'unauthenticated':
      return unauthorized('The API session is not valid; connect again with your key');
    case 'not-found':
      return new MemoraQError(404, 'not_found', e.message ?? 'Not found');
    case 'resource-exhausted':
      return new MemoraQError(429, 'rate_limited', 'The Firebase quota was exceeded; try again later');
    case 'unavailable':
    case 'deadline-exceeded':
      return new MemoraQError(503, 'unavailable', 'Could not reach Firebase; check the connection');
    case 'invalid-argument':
    case 'failed-precondition':
      return badRequest(e.message ?? 'Invalid request');
  }
  if (e.code?.startsWith?.('auth/')) {
    if (e.code === 'auth/admin-restricted-operation' || e.code === 'auth/operation-not-allowed')
      return new MemoraQError(
        503,
        'api_disabled',
        'The API is not enabled in the project (turn on Anonymous sign-in in Firebase Authentication)',
      );
    return unauthorized(`Authentication error: ${e.code}`);
  }
  return new MemoraQError(500, 'internal', e.message ?? 'Internal error');
}
