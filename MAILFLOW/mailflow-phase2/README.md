# MailFlow

MailFlow is a web-based email campaign and newsletter management platform built with the MERN stack (MongoDB, Express, React, Node.js). Users manage contacts, write personalized email templates, send campaigns to many recipients, and track delivery.

> **Status:** Phases 1-2 of 10 (project setup, authentication) are complete. This README grows with each phase; the full version (architecture, schema, API docs, screenshots) is written in Phase 10.

## Tech stack

| Layer    | Technology |
|----------|------------|
| Frontend | React 19, Vite, JavaScript, Tailwind CSS v4, React Router, Axios, React Hook Form |
| Backend  | Node.js, Express 5, REST, JWT (HTTP-only cookies), bcryptjs, Nodemailer, node-cron |
| Database | MongoDB with Mongoose |
| Email    | Nodemailer + Ethereal Email (SMTP test inbox) |
| Testing  | Vitest + Supertest |

## Prerequisites

- Node.js 20 or newer
- MongoDB 6+ running locally, **or** a free MongoDB Atlas cluster
  - Local with Docker: `docker run -d --name mongo -p 27017:27017 mongo:7`

## Getting started

```bash
# 1. Install dependencies for both apps
npm run install:all

# 2. Create environment files from the examples
cp backend/.env.example backend/.env      # then set JWT_SECRET (and MONGODB_URI if not local)
cp frontend/.env.example frontend/.env

# 3. Start the backend (terminal 1) -> http://localhost:5000
npm run dev:backend

# 4. Start the frontend (terminal 2) -> http://localhost:5173
npm run dev:frontend
```

Open http://localhost:5173, click **Get started** and create an account. The footer's **System status** link (http://localhost:5173/status) shows whether the API and MongoDB are connected.

## Testing

```bash
npm test          # runs the backend test suite (needs MongoDB running; uses the mailflow_test database)
```

## Project structure

```
mailflow/
├── backend/
│   ├── config/        env.js (validated env vars), db.js (MongoDB connection)
│   ├── controllers/   request handlers
│   ├── middleware/    auth guard, validation, rate limiters, sanitizer, errors
│   ├── models/        Mongoose schemas (User)
│   ├── routes/        Express routers, all mounted under /api
│   ├── services/      business logic: email sending, scheduling (later phases)
│   ├── validators/    express-validator rules per feature
│   ├── utils/         ApiError, JSON response helper, auth cookie helpers
│   ├── tests/         Vitest + Supertest tests
│   ├── app.js         builds the Express app (no network, testable)
│   └── server.js      connects MongoDB and starts listening
├── frontend/
│   └── src/
│       ├── components/  reusable UI (Logo, StatusBadge, Spinner, ...)
│       ├── pages/       one component per route
│       ├── layouts/     public, auth (centered card) and dashboard (sidebar) layouts
│       ├── context/     auth and toast providers
│       ├── hooks/       reusable data hooks
│       ├── services/    Axios API client and per-feature API calls
│       └── utils/
├── docs/              phase notes and development log
└── screenshots/
```

## API (so far)

| Method | Endpoint      | Description |
|--------|---------------|-------------|
| GET    | `/api/health` | API and database status. `200` when MongoDB is connected, `503` when it is not. |
| POST   | `/api/auth/register` | Create an account `{ name, email, password }`. Sets the auth cookie. `201`, `400`, `409` |
| POST   | `/api/auth/login` | Log in `{ email, password }`. Sets the auth cookie. `200`, `400`, `401` |
| POST   | `/api/auth/logout` | Clears the auth cookie. `200` |
| GET    | `/api/auth/me` | Current user (requires the cookie). `200`, `401` |

All responses use one shape: `{ "success": true, "data": ... }` or `{ "success": false, "message": "...", "errors": [...] }`.

## Development notes

- [Phase 1 notes](docs/phase-1.md): architecture, dependencies, and how the pieces connect.
- [Phase 2 notes](docs/phase-2.md): authentication with JWT in HTTP-only cookies.
- [Code0 development log](docs/code0-log.md): an honest record of where the Code0 VS Code extension was used.
