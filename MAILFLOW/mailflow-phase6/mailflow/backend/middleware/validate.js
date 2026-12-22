import { validationResult } from 'express-validator';
import { ApiError } from '../utils/ApiError.js';

// Runs after a list of express-validator rules. If any rule failed, responds with
// 400 and a list of { field, message } so the frontend can show errors next to inputs.
export function validate(req, res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();

  // Keep only the first error per field.
  const seen = new Set();
  const errors = [];
  for (const err of result.array()) {
    if (seen.has(err.path)) continue;
    seen.add(err.path);
    errors.push({ field: err.path, message: err.msg });
  }
  next(ApiError.badRequest('Validation failed', errors));
}
