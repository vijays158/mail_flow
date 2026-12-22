// Builds and configures the Express application.
// app.js does NOT start the server or connect to MongoDB; server.js does that.
// Keeping them separate lets tests import the app and call it with Supertest
// without opening a real network port.
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { rateLimit } from 'express-rate-limit';

import { env } from './config/env.js';
import apiRoutes from './routes/index.js';
import { sanitizeRequest } from './middleware/sanitize.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

const app = express();

// Behind a reverse proxy (Render, Railway, Nginx) this makes req.ip and secure cookies work.
if (env.isProduction) app.set('trust proxy', 1);

// 1. Security headers (X-Content-Type-Options, Content-Security-Policy, etc.)
app.use(helmet());

// 2. CORS: only our frontend origin(s) may call the API, and `credentials: true`
//    lets the browser send the HTTP-only auth cookie on cross-origin requests.
app.use(
  cors({
    origin(origin, callback) {
      // Requests with no Origin header (Postman, curl, same-origin) are allowed.
      if (!origin || env.CLIENT_URLS.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
  })
);

// 3. Body and cookie parsing, with a size limit to stop huge payloads.
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(cookieParser());

// 4. Strip MongoDB operators from user input.
app.use(sanitizeRequest);

// 5. Request logging (skipped in tests to keep output clean).
if (!env.isTest) app.use(morgan(env.isProduction ? 'combined' : 'dev'));

// 6. General rate limit for the whole API: 300 requests per 15 minutes per IP.
//    Stricter limits for login/register are added in Phase 2.
app.use(
  '/api',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => env.isTest,
    message: { success: false, message: 'Too many requests, please try again later' },
  })
);

// 7. Feature routes
app.use('/api', apiRoutes);

// 8. 404 + central error handler (must be registered last)
app.use(notFound);
app.use(errorHandler);

export default app;
