// Every successful response has the same shape:
//   { success: true, message?: string, data: any, meta?: { page, limit, total, ... } }
// Every error response (see middleware/errorHandler.js) has:
//   { success: false, message: string, errors?: [...] }
// A consistent shape means the frontend handles all responses the same way.
export function sendSuccess(res, { statusCode = 200, message, data = null, meta } = {}) {
  const body = { success: true };
  if (message) body.message = message;
  body.data = data;
  if (meta) body.meta = meta;
  return res.status(statusCode).json(body);
}
