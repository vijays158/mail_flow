import mongoose from 'mongoose';
import multer from 'multer';
import { env } from '../config/env.js';

// Centralized error handler. Express 5 forwards errors thrown in async route
// handlers here automatically, so controllers do not need try/catch blocks.
// It also translates common Mongoose/MongoDB errors into proper HTTP responses.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || 'Internal server error';
  let errors = err.errors;

  if (err instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    message = 'Validation failed';
    errors = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
  } else if (err instanceof mongoose.Error.CastError) {
    // e.g. GET /api/contacts/not-an-object-id
    statusCode = 400;
    message = `Invalid ${err.path}: ${err.value}`;
    errors = undefined;
  } else if (err.code === 11000) {
    // Unique index violation (e.g. duplicate email)
    statusCode = 409;
    const fields = Object.keys(err.keyValue || {}).join(', ');
    message = fields ? `Duplicate value for: ${fields}` : 'Duplicate value';
    errors = undefined;
  } else if (err instanceof multer.MulterError) {
    // File upload problems (too large, too many files, wrong field name)
    statusCode = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (maximum 1 MB)' : `Upload error: ${err.message}`;
    errors = undefined;
  } else if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Malformed JSON in request body';
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Request body is too large';
  }

  // Never leak internal error details (stack traces, driver messages) for 500s in production.
  if (statusCode >= 500) {
    if (!env.isTest) console.error('[error]', err);
    if (env.isProduction) message = 'Internal server error';
  }

  const body = { success: false, message };
  if (Array.isArray(errors) && errors.length > 0) body.errors = errors;
  if (!env.isProduction && statusCode >= 500) body.stack = err.stack;

  res.status(statusCode).json(body);
}
