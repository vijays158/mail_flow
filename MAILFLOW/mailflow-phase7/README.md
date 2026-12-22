# MailFlow

MailFlow is a web-based email campaign and newsletter management platform built with the MERN stack (MongoDB, Express, React, Node.js). Users manage contacts, write personalized email templates, send campaigns to many recipients, and track delivery.

> **Status:** Phases 1-7 of 10 (project setup, authentication, contacts, templates, campaigns with sending, delivery logs with open tracking and unsubscribe links, scheduling) are complete. This README grows with each phase; the full version (architecture, schema, API docs, screenshots) is written in Phase 10.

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

## Email (Ethereal)

MailFlow sends through any SMTP server; for development it uses [Ethereal](https://ethereal.email), a fake SMTP service that **accepts emails but never delivers them to real inboxes**. Each sent message gets a private Ethereal web link, stored in the delivery log and shown only to the campaign owner.

- Leave `SMTP_USER`/`SMTP_PASS` empty and a temporary Ethereal account is created when the backend starts (its login is printed in the terminal), or
- create one at https://ethereal.email/create and put its user/pass in `backend/.env` to keep the same inbox across restarts.

MailFlow keeps three things separate:

| Status | What it really means |
| ------ | -------------------- |
| **Sent** | The SMTP server *accepted* the email. It does not prove it reached an inbox (Ethereal never delivers). |
| **Opened** | Accepted, **and** the recipient's email client loaded a 1x1 tracking image. Missed when images are blocked; can be triggered early by privacy features that preload images. |
| **Failed** | Not accepted after the allowed retries. The SMTP server's reason is stored. |

Every email has a personal **Unsubscribe** link (and `List-Unsubscribe` headers). Links use signed tokens, so they can't be guessed or altered. `API_PUBLIC_URL` and `APP_PUBLIC_URL` in `backend/.env` decide the addresses used in these links; the defaults work locally. When you view an email on Ethereal from the same computer, the tracking image loads from `localhost:5000`, so the open is recorded.

### Sending real emails

Ethereal is only a setting. Any SMTP server works; for example Gmail (free, about 500 emails a day):

1. Turn on 2-Step Verification for your Google account, then create an **App Password** (Google Account → Security → App passwords).
2. In `backend/.env`:
   ```
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=yourname@gmail.com
   SMTP_PASS=<the 16-character app password>
   EMAIL_FROM="MailFlow <yourname@gmail.com>"
   ```
3. Restart the backend. It prints `SMTP connection verified (smtp.gmail.com)`.

Only email people who agreed to receive it. With a real server there is no "View on Ethereal" link, and "Sent" still means *accepted by Gmail's server*: if an address doesn't exist, Gmail accepts the message and emails you a bounce later, which MailFlow can't see.

### Checking that addresses are real

When a contact is added, edited or imported, MailFlow looks up the email's domain in DNS (MX records) and rejects domains that can't receive email: typos like `gmial.com`, made-up domains, and domains such as `example.com` that publish a "null MX" to refuse all mail. It **cannot** check whether a particular mailbox exists (providers hide that to stop spammers). If DNS isn't reachable, addresses are allowed rather than blocked. Turn the check off with `EMAIL_DOMAIN_CHECK=false`.

## Scheduling

Choose **Schedule** in the campaign builder and pick a date and time (shown in your own time zone, stored in UTC). A scheduled campaign can have its time changed or be cancelled until it starts; a cancelled campaign can be edited and sent or scheduled again.

The schedule is stored in MongoDB, not in timers. A node-cron job (`SCHEDULER_CRON`, every 15 seconds by default) asks the database for due campaigns and claims each one with an atomic `findOneAndUpdate({ status: 'scheduled' } → 'sending')`, so a campaign is sent once even with several server instances, and campaigns that became due while the server was off are sent when it starts again.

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
│   ├── models/        Mongoose schemas (User, Contact, Template, Campaign, EmailLog)
│   ├── routes/        Express routers, all mounted under /api
│   ├── services/      business logic: CSV import, template rendering, audience, email (Nodemailer), campaign sender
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
| GET    | `/api/contacts` | List contacts. Query: `page`, `limit` (max 100), `search`, `tag`, `status` (`all`/`subscribed`/`unsubscribed`). Returns `meta` with pagination. |
| GET    | `/api/contacts/tags` | All tags of the user with contact counts |
| GET    | `/api/contacts/:id` | One contact |
| POST   | `/api/contacts` | Create `{ name, email, tags? }`. `201`, `400`, `409` duplicate |
| PUT    | `/api/contacts/:id` | Update `{ name, email, tags?, isUnsubscribed? }`. `200`, `400`, `404`, `409` |
| DELETE | `/api/contacts/:id` | Delete. `200`, `404` |
| PATCH  | `/api/contacts/:id/unsubscribe` | Mark unsubscribed (excluded from campaigns) |
| PATCH  | `/api/contacts/:id/resubscribe` | Undo unsubscribe |
| POST   | `/api/contacts/import` | `multipart/form-data` field `file` (.csv, max 1 MB / 5,000 rows). Returns an import report. |

| GET    | `/api/templates` | List templates (newest first). Query: `search` |
| GET    | `/api/templates/placeholders` | Supported placeholders with descriptions |
| POST   | `/api/templates` | Create `{ name, subject, body }`. `201`, `400` (incl. bad placeholders), `409` duplicate name |
| GET    | `/api/templates/:id` | One template |
| PUT    | `/api/templates/:id` | Update `{ name, subject, body }` |
| DELETE | `/api/templates/:id` | Delete |
| POST   | `/api/templates/preview` | Render `{ subject, body, contactId? }` for a sample or real contact. Returns `{ preview: { subject, html, text, to }, errors }` |

| GET    | `/api/campaigns` | List campaigns. Query: `status`, `search`, `page`, `limit` |
| POST   | `/api/campaigns` | Create a draft `{ name, templateId, audienceType: all/tags/contacts, tags?, contactIds? }` |
| POST   | `/api/campaigns/audience/preview` | Count recipients for an audience (unsubscribed excluded) |
| GET    | `/api/campaigns/:id` | One campaign with statistics |
| PUT    | `/api/campaigns/:id` | Update a draft or cancelled campaign (a cancelled one becomes a draft again) |
| DELETE | `/api/campaigns/:id` | Delete a draft or cancelled campaign |
| POST   | `/api/campaigns/:id/schedule` | `{ scheduledAt }` (ISO 8601, 1 minute to 1 year ahead). Schedules a draft or changes the time |
| POST   | `/api/campaigns/:id/cancel` | Scheduled → cancelled. `409` if it has already started sending |
| POST   | `/api/campaigns/:id/send` | Start sending now. `202` immediately; `409` if already sending/sent; `400` if no eligible recipients |
| GET    | `/api/email-logs` | Delivery logs across all campaigns, one entry per recipient. Query: `campaignId`, `status`, `search` (name or email), `page`, `limit` |
| GET    | `/api/email-logs/summary` | Count per status for the same `campaignId`/`search` filters |
| GET    | `/api/email-logs/:id` | One log entry |

**Public (no login, used from inside emails; protected by signed tokens):**

| Method | Path | Description |
| ------ | ---- | ----------- |
| GET    | `/api/public/open/:token.gif` | Tracking image. Records the first open; always returns a 1x1 GIF |
| GET    | `/api/public/unsubscribe/:token` | Info for the unsubscribe page (masked email, sender name). Changes nothing |
| POST   | `/api/public/unsubscribe/:token` | Unsubscribes the contact. Also used by email clients' one-click unsubscribe |

All contact, template, campaign and log routes require login and only ever touch the logged-in user's contacts (another user's contact id returns `404`).

### Template syntax

Placeholders: `{{name}}`, `{{firstName}}`, `{{email}}` (unknown or unclosed placeholders are rejected when saving).
Formatting: `**bold**`, `*italic*`, `[link text](https://...)`, blank line = new paragraph. Any HTML typed into a template is escaped and shown as text.

### CSV import format

```csv
name,email,tags
Priya Sharma,priya@example.com,volunteers;newsletter
Rahul Verma,rahul@example.com,students
```

Header names are case-insensitive. Tags are optional; separate several with `;`. Invalid rows (missing name or email, bad email) and duplicates (already a contact, or repeated in the file) are skipped and listed in the report with their row numbers.

All responses use one shape: `{ "success": true, "data": ... }` or `{ "success": false, "message": "...", "errors": [...] }`.

## Development notes

- [Phase 1 notes](docs/phase-1.md): architecture, dependencies, and how the pieces connect.
- [Phase 2 notes](docs/phase-2.md): authentication with JWT in HTTP-only cookies.
- [Phase 3 notes](docs/phase-3.md): contact management, CSV import, user data isolation.
- [Phase 4 notes](docs/phase-4.md): templates, safe rendering, live preview.
- [Phase 5 notes](docs/phase-5.md): campaigns, sending pipeline, duplicate-send protection, retries.
- [Phase 6 notes](docs/phase-6.md): delivery logs, open tracking, unsubscribe links, SMTP failure handling.
- [Phase 7 notes](docs/phase-7.md): scheduling, real SMTP, email domain checks.
- [Code0 development log](docs/code0-log.md): an honest record of where the Code0 VS Code extension was used.
