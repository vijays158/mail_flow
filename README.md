MailFlow

An email campaign and newsletter management platform built with the MERN stack. Manage contacts, write personalised templates, send or schedule campaigns, and track what happened to every email.

Features
Authentication: register and log in with JWT stored in HTTP-only cookies and bcrypt password hashing
Contacts: search, tags, pagination, CSV import with a row-by-row report, and email domain (MX) checks
Templates: {{name}}, {{firstName}} and {{email}} placeholders, simple formatting and live preview
Campaigns: target all contacts, tags or selected people; send in batches with retries
Scheduling: schedule, reschedule or cancel; schedules are stored in MongoDB and survive restarts
Tracking: per-recipient delivery logs, open tracking and signed one-click unsubscribe links
Duplicate-send protection: atomic status changes and a unique index per campaign and contact
Screenshots
Landing page	Contacts
Landing page	Contacts
Template editor	Campaign builder
Template editor	Campaign builder
Campaign report	Delivery logs
Campaign report	Delivery logs
Tech stack
Layer	Technology
Frontend	React 19, Vite, Tailwind CSS v4, React Router, Axios, React Hook Form
Backend	Node.js, Express 5, Nodemailer, node-cron, JWT
Database	MongoDB with Mongoose
Testing	Vitest, Supertest
Getting started
Prerequisites
Node.js 20 or newer (check that your version also satisfies the installed Vite and Vitest releases)
MongoDB 6+ locally or on MongoDB Atlas. With Docker: docker run -d --name mongo -p 27017:27017 mongo:7
Installation
bash
git clone https://github.com/vijays158/mailflow.git
cd mailflow
npm run install:all

cp backend/.env.example backend/.env    # set JWT_SECRET (and MONGODB_URI if not local)
cp frontend/.env.example frontend/.env

Run the two apps in separate terminals:

bash
npm run dev:backend     # http://localhost:5000
npm run dev:frontend    # http://localhost:5173

Open http://localhost:5173 and create an account. API and database status is shown at /status.

Email setup

By default MailFlow uses Ethereal, a test SMTP service that accepts emails but never delivers them. Leave SMTP_USER and SMTP_PASS empty and a temporary account is created when the backend starts.

To send real emails through Gmail, create an App Password and set:

env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=yourname@gmail.com
SMTP_PASS=your-app-password
EMAIL_FROM="MailFlow <yourname@gmail.com>"

Only email people who agreed to receive your messages.

Sent means the SMTP server accepted the email, not that it reached an inbox. Opened relies on a tracking image, so it can miss or over-count opens.

Testing
bash
npm test    # backend tests; MongoDB must be running
Project structure
├── backend/       Express API: config, controllers, middleware, models,
│                  routes, services, validators, utils, tests
├── frontend/      React app: components, pages, layouts, context, hooks, services
├── docs/          Notes for each development phase
└── screenshots/
API overview

All routes are under /api. Contacts, templates, campaigns and email logs require login.

Area	Endpoints
Auth	POST /auth/register, /auth/login, /auth/logout; GET /auth/me
Contacts	CRUD on /contacts; /contacts/import, /contacts/tags, unsubscribe and resubscribe
Templates	CRUD on /templates; /templates/preview, /templates/placeholders
Campaigns	CRUD on /campaigns; send, schedule, cancel, audience preview
Logs	GET /email-logs, /email-logs/summary, /email-logs/:id
Public	/public/open/:token.gif, /public/unsubscribe/:token
Health	GET /health
