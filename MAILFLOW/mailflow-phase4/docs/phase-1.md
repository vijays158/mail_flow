# Phase 1: Project initialization

## 1. Architecture

```
Browser (React + Vite, :5173)
   │  axios → /api/...   (withCredentials: true)
   ▼
Vite dev proxy  ──────────►  Express API (:5000)
                               helmet → cors → json/cookie parsers → sanitize
                               → morgan → rate limit → routes → 404 → error handler
                                  │
                                  ▼
                               Mongoose  ──►  MongoDB (mailflow database)
```

Later phases add, inside the backend:
`routes → controllers → services → models`, plus a node-cron scheduler started by `server.js`
that polls MongoDB for due campaigns, and an email service that wraps Nodemailer.

### Key decisions

| Decision | Why |
|---|---|
| **Separate `app.js` and `server.js`** | `app.js` only builds the Express app; `server.js` connects to MongoDB and listens. Tests import `app` and call it with Supertest without opening a port. |
| **ES modules (`import`) in the backend** | Same syntax as the React code, so the whole project reads the same way. |
| **Vitest instead of Jest** | Jest needs extra flags for ES modules; Vitest supports them out of the box and is the same tool the Vite ecosystem uses. Supertest works the same with both. |
| **Express 5** | Errors thrown inside `async` route handlers are forwarded to the error handler automatically, so controllers don't need `try/catch` or an `asyncHandler` wrapper. |
| **Vite proxy for `/api` in development** | The browser talks to one origin (`localhost:5173`), so the HTTP-only auth cookie in Phase 2 is a normal first-party cookie. CORS is still configured with `credentials: true` for deployments where frontend and backend live on different domains. |
| **Consistent JSON envelope** | `{ success, message?, data, meta? }` on success and `{ success: false, message, errors? }` on failure, so the frontend handles every response the same way. |
| **Central `ApiError` + error handler** | Controllers `throw ApiError.notFound(...)`; one place converts errors (including Mongoose validation, invalid ObjectId, duplicate key `11000`) into the right status code. 500 details are hidden in production. |
| **Env validation at startup (`config/env.js`)** | The server refuses to start without `MONGODB_URI` and `JWT_SECRET`, with a clear message, instead of failing later in a confusing way. |
| **Own sanitize middleware instead of `express-mongo-sanitize`** | That package is not compatible with Express 5 (it reassigns `req.query`). Ours is 20 lines: it removes keys starting with `$` or containing `.` from `req.body` and `req.params`. |
| **Separate test database** | Tests use `mailflow_test` and drop it afterwards, so they never touch development data. |

## 2. Dependencies

### Backend (`backend/package.json`)
| Package | Purpose | Used from |
|---|---|---|
| express | HTTP server and routing | Phase 1 |
| mongoose | MongoDB models, validation, queries | Phase 1 |
| dotenv | Loads `backend/.env` into `process.env` | Phase 1 |
| cors | Allows the frontend origin to call the API with cookies | Phase 1 |
| helmet | Security headers | Phase 1 |
| cookie-parser | Reads the auth cookie into `req.cookies` | Phase 1 (used in 2) |
| express-rate-limit | Limits requests per IP | Phase 1 (stricter on auth in 2) |
| morgan | Request logging in development | Phase 1 |
| jsonwebtoken | Sign and verify JWTs | Phase 2 |
| bcryptjs | Password hashing | Phase 2 |
| nodemailer | Sending email over SMTP (Ethereal) | Phase 6 |
| node-cron | Periodic scheduler for campaigns | Phase 7 |
| nodemon *(dev)* | Restarts the server on file changes | Phase 1 |
| vitest, supertest *(dev)* | Test runner and HTTP assertions | Phase 1 |

Planned later, only when needed: `express-validator` (request validation), `multer` + `csv-parse` (CSV import), a chart library for analytics.

### Frontend (`frontend/package.json`)
| Package | Purpose |
|---|---|
| react, react-dom | UI library |
| vite, @vitejs/plugin-react | Dev server and build tool |
| tailwindcss, @tailwindcss/vite | Utility CSS (Tailwind v4, configured in CSS with `@theme`) |
| react-router-dom | Client-side routing and protected routes |
| axios | HTTP client (one shared instance in `services/api.js`) |
| react-hook-form | Forms and validation (Phase 2 onwards) |
| oxlint *(dev)* | Fast linter that came with the Vite template |

## 3. Files created

### Backend
| File | Purpose |
|---|---|
| `config/env.js` | Reads and validates environment variables; exports a frozen `env` object. |
| `config/db.js` | `connectDB`, `disconnectDB`, `getDBStatus`. Sets `strictQuery` and a 5 s server-selection timeout. |
| `app.js` | Express app with the middleware chain in order: helmet, CORS, parsers, sanitizer, logger, rate limit, routes, 404, error handler. |
| `server.js` | Connects to MongoDB, starts listening, graceful shutdown on SIGINT/SIGTERM. Exits with a helpful message if MongoDB is unreachable. |
| `routes/index.js` | Mounts feature routers under `/api`. |
| `routes/health.routes.js`, `controllers/health.controller.js` | `GET /api/health`. |
| `middleware/errorHandler.js` | Converts all errors to the JSON error shape and correct status code. |
| `middleware/notFound.js` | JSON 404 for unknown routes. |
| `middleware/sanitize.js` | NoSQL-injection protection. |
| `utils/ApiError.js` | Error class with an HTTP status code and helpers (`badRequest`, `notFound`, ...). |
| `utils/apiResponse.js` | `sendSuccess(res, { data, message, meta })`. |
| `tests/health.test.js` | Tests without a database: health shape, JSON 404, malformed JSON, Helmet headers, CORS allow/block, sanitizer. |
| `tests/database.test.js`, `tests/helpers/db.js` | Tests against a real MongoDB test database. |
| `.env.example`, `nodemon.json`, `vitest.config.js` | Config. |

### Frontend
| File | Purpose |
|---|---|
| `vite.config.js` | React + Tailwind plugins, `/api` proxy to the backend. |
| `src/index.css` | Tailwind import and the design tokens (brand colours, neutrals, Inter font). |
| `src/main.jsx`, `src/App.jsx` | App entry, `BrowserRouter`, route table. |
| `src/services/api.js` | Shared Axios instance: base URL from `VITE_API_URL`, `withCredentials`, and an interceptor that turns every failure into an `Error` with a readable message. |
| `src/services/health.service.js`, `src/hooks/useHealth.js` | Fetch API health; the hook handles loading, error, refresh, and ignores stale responses. |
| `src/layouts/PublicLayout.jsx` | Header and footer around public pages. |
| `src/components/Logo.jsx`, `StatusBadge.jsx`, `Spinner.jsx` | First reusable components of the design system. |
| `src/pages/SystemStatusPage.jsx` | Temporary home page proving frontend → API → MongoDB works. Replaced by the landing page later. |
| `src/pages/NotFoundPage.jsx` | 404 page. |
| `.env.example` | Public frontend settings (`VITE_` variables are bundled into the browser, so never secrets). |

### Root
`.gitignore` (ignores `node_modules`, `.env`, `dist`), `package.json` (convenience scripts), `README.md`, `docs/`.

## 4. API created

`GET /api/health`

```json
200 { "success": true, "message": "MailFlow API is running",
      "data": { "status": "ok", "database": "connected", "uptimeSeconds": 6, "timestamp": "..." } }
503 { "success": true, "message": "MailFlow API is running, but the database is not connected",
      "data": { "status": "degraded", "database": "disconnected", ... } }
```

## 5. How to test

1. Start MongoDB, then `npm run dev:backend` and `npm run dev:frontend`.
2. Browser: open http://localhost:5173 and check the System Status card.
3. Postman: `GET http://localhost:5000/api/health` should return 200. `GET http://localhost:5000/api/nope` should return a JSON 404.
4. Stop MongoDB: the health check returns 503 and the card shows MongoDB as disconnected. Start it again: Mongoose reconnects by itself within about 10 seconds.
5. `npm test`: 8 tests should pass.

Verified in this phase: all 8 tests pass, the frontend builds and lints cleanly, the health check works directly and through the Vite proxy, and the API reconnects after MongoDB restarts.

## 6. Known gaps (by design, handled in later phases)

- No authentication or data models yet (Phase 2+).
- The home page is a temporary status page; the marketing landing page comes later.
- Request validation with `express-validator` is added per route as features are built.

## 7. Interview questions you should be able to answer

1. Why are `app.js` and `server.js` separate files?
2. Walk through the order of the Express middleware. Why must the error handler be registered last, and why does it have four parameters?
3. What does Helmet do? Name two headers it sets.
4. What is CORS, why does the backend need `credentials: true`, and why can't the allowed origin be `*` when cookies are used?
5. Why does the frontend call `/api` through the Vite proxy in development?
6. What is a NoSQL injection? Show an example payload and explain how the sanitize middleware stops it.
7. How does Express 5 handle errors thrown inside `async` handlers, compared to Express 4?
8. What happens if MongoDB is down when the server starts? What if it goes down while the server is running?
9. Why are `.env` files ignored by Git, and why is everything in the frontend `.env` public?
10. Why do tests use a separate database?
11. What does the `ignore` flag in `useHealth` protect against?
12. What is the difference between a 400, 401, 403, 404, 409 and 503 response? Where would MailFlow use each?
