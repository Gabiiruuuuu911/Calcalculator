# CalCalculator

Grade calculator, GWA tracker, study planner and goal tracker. Vanilla JS front end, Express back end, database-ready.

## Setup

```bash
pnpm install
cp .env.example .env     # optional in development
pnpm start               # http://localhost:3000
```

With no `.env` the app runs on the JSON-file driver, uses a temporary dev `JWT_SECRET` (sessions reset on restart), and logs emails to the server console.

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `NODE_ENV` | `development` | `production` makes cookies `Secure` and requires `JWT_SECRET` |
| `APP_URL` | `http://localhost:PORT` | Base URL used in password-reset links |
| `JWT_SECRET` | random (dev only) | Signs the session cookie. **Required in production** |
| `DB_DRIVER` | `json` | `json` (file) or `mysql` (MySQL / MariaDB) |
| `DB_HOST` `DB_PORT` `DB_USER` `DB_PASSWORD` `DB_NAME` | | Used when `DB_DRIVER=mysql` |
| `SMTP_HOST` `SMTP_PORT` `SMTP_SECURE` `SMTP_USER` `SMTP_PASS` `SMTP_FROM` | | Real email. Empty `SMTP_HOST` = console transport |

## API

All under `/api`. Errors are `{ "error": "message" }`. Everything except `health` and `auth/*` requires the session cookie and is scoped to the signed-in user (other users' ids return 404).

| Method & path | Purpose |
|---|---|
| `POST /auth/signup` `/auth/login` `/auth/logout`, `GET /auth/me` | Session (httpOnly JWT cookie, 7 days) |
| `POST /auth/forgot-password` `{email}` | Always 200; emails a 30-minute single-use link `APP_URL/#reset=<token>` |
| `POST /auth/reset-password` `{token, password}` | Consumes the token once |
| `GET /bootstrap` | `{subjects, tasks, goals}` in one call |
| `GET POST /subjects`, `PUT DELETE /subjects/:id` | Subjects and assessments |
| `GET POST /tasks`, `PUT DELETE /tasks/:id`, `PATCH /tasks/:id/toggle` | Study planner |
| `GET POST /goals`, `PUT DELETE /goals/:id` | Goal tracker (one goal per subject) |
| `POST /import` | Imports an old localStorage payload `{subjects, tasks, goals}` |
| `GET /analytics/summary` | Server-side GWA, standing, per-subject risk (uses `js/calculations.js`) |
| `GET /reports/grades.csv` | CSV export (formula-injection safe) |
| `GET /health` | `{status, uptime, db, mailer}` |

## Architecture

```
Browser (js/views -> js/state.js -> js/storage.js -> js/api.js)
   |  fetch + httpOnly cookie
   v
Express (server/index.js: helmet, morgan, rate limit, explicit static mounts)
   |  routes/*  ->  middleware (requireAuth, validate, errorHandler)
   |  shared code: js/validators.js, js/calculations.js (imported by the server, never copied)
   v
repositories/index.js  --DB_DRIVER-->  jsonRepository | mysqlRepository
   |
services/mailer.js (Nodemailer: SMTP or console)   services/analytics.js   services/csv.js
```

Only `/`, `/css`, `/js` and `/public` are served; the project root, `server/`, `.env` and `.git` are not reachable.

## Connecting MySQL / MariaDB

The MySQL driver is included (`server/repositories/mysqlRepository.js`). Switching is configuration only:

1. Create an empty database and a user (MySQL Workbench: open a SQL tab and run):
   ```sql
   CREATE DATABASE calcalculator CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'calc'@'localhost' IDENTIFIED BY 'choose-a-password';
   GRANT ALL PRIVILEGES ON calcalculator.* TO 'calc'@'localhost';
   ```
2. In `.env` set `DB_DRIVER=mysql`, `DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_USER=calc`, `DB_PASSWORD=...`, `DB_NAME=calcalculator`, and a real `JWT_SECRET`.
3. Create the tables: `pnpm db:schema` (or open `server/db/schema.sql` in Workbench and run it).
4. `pnpm start`. The log should read `db=mysql`, and `GET /api/health` should report `"driver": "mysql"`.

If the app cannot connect it stops at startup with a message naming the host, port and user. Data already stored in `server/data/db.json` is not copied over automatically.

## Upgrading from the localStorage version

On first sign-in with the same email, the app offers to import any old browser data into your account, then removes it from the browser. Declining keeps it untouched.
