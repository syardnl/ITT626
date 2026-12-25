# Apartment Maintenance and Complaint Management System

ITT626 Back-End Technology project. Laravel 12 JSON API under `/api/v1` and a React 19 + TypeScript SPA served from the same origin (see `design-document.md`, `GLOSSARY.md` and `docs/adr/`).

## Requirements

PHP 8.4 (with `pdo_mysql` and `gd`, for Complaint photos), Composer, MariaDB 11.8, Node.js current LTS (`nvm use` reads `.nvmrc`; Vite 7 will not run on old Node), and [Mailpit](https://mailpit.axllent.org/) for local email.

PHP's default upload limits (2 MB a file, 8 MB a request) are below what Complaint photos need (five photos, 10 MB each). Raise them once:

```bash
printf 'upload_max_filesize = 10M\npost_max_size = 60M\n' | sudo tee /etc/php/8.4/cli/conf.d/99-itt626-uploads.ini
```

## Setup

```bash
# create the databases once (as a MariaDB admin)
mysql -uroot -p -e "CREATE DATABASE itt626; CREATE DATABASE itt626_test;
  CREATE USER 'itt626'@'localhost' IDENTIFIED BY 'itt626';
  GRANT ALL ON itt626.* TO 'itt626'@'localhost'; GRANT ALL ON itt626_test.* TO 'itt626'@'localhost';"

composer setup   # install, .env, key, migrate + reference seed, build the SPA
composer demo    # local only: one account per role
composer dev     # server, queue worker, logs and Vite
```

Or run it all in Docker: `docker compose up -d --build` (see Part 1b of `docs/running-and-deploying.md`).

To put it online with HTTPS and your own domain: on an Ubuntu server, run `./deploy/server-setup.sh` once, fill in `.env` from `.env.production.example`, then run `./deploy/deploy.sh` (Part 3 of `docs/running-and-deploying.md`).

Email goes through the `MAIL_*` settings in `.env` (Gmail SMTP with an app password, or Mailpit). To catch email locally instead, run `mailpit` in another terminal; its inbox is at <http://127.0.0.1:8025>. Password links are sent through the queue, so `composer dev` (which runs the queue worker) must be running too. Don't switch `MAIL_MAILER` to `log`: it would write password links into `storage/logs` in plain text.

Open <http://127.0.0.1:8000>. Demo accounts (password `demo-password`): `resident@demo.test`, `manager@demo.test`, `technician@demo.test`, `administrator@demo.test`, and a second Resident in Block A, `resident2@demo.test`. The demo seed also adds three sample Complaints with photos (on a Unit, on Block A lift 1 followed by the second Resident, and at the swimming pool), one at each later workflow stage, and last month's history for the Reports page, with AI suggestions and a summary from the fake provider; re-running it adds nothing new.

`php artisan migrate:fresh --seed` rebuilds the database with reference data only (the Property and the four roles). It creates no accounts and no passwords.

## Reports and AI (Phase 5)

As the Manager, open **Reports**. It shows last month by default. PDF and Excel exports are made by the queue worker, so `composer dev` (or `php artisan queue:work`) must be running.

AI is advisory only and off by default. `AI_PROVIDER` in `.env` picks it (ADR 0007):

| `AI_PROVIDER` | What happens |
|---|---|
| `none` (default) | Suggestions and summaries show as unavailable. |
| `fake` | Keyword rules, no API key needed: good for a demo offline. |
| `gemini` | Google Gemini. Create a key in [Google AI Studio](https://aistudio.google.com) and set `GEMINI_API_KEY`. |
| `claude` | Anthropic Claude. Sign in with `ant auth login`, or set `ANTHROPIC_API_KEY`. |

To use Gemini:

```bash
# in .env (never commit a real key)
AI_PROVIDER=gemini
GEMINI_API_KEY=your-key

php artisan config:clear
php artisan ai:check     # one suggestion and one summary, printed and not saved
php artisan queue:work   # AI suggestions and summaries are made in the background
```

Gemini's free tier may use what is sent to improve Google's products, and people may read it. The app sends no names, emails, Unit numbers or photos, but a resident could type a name into a description, so use the free tier with demo data only.

The demo seed never calls a real AI service, whatever `AI_PROVIDER` says.

## Tests

```bash
composer test          # Pest feature tests against the itt626_test database
npm run typecheck      # TypeScript
```

[docs/release/acceptance-report.md](docs/release/acceptance-report.md) maps each acceptance test case (TC-01 to TC-20) to the tests that cover it and records the latest full run.

## API conventions

- Same-origin session cookies via Sanctum. Load the SPA (or `GET /sanctum/csrf-cookie`) first, then send `X-XSRF-TOKEN` on state-changing requests.
- Errors: `{"message": "...", "errors": {...}}` with 401, 403, 404, 409, 422 (`"Validation failed"`), 419 (CSRF) and 429.
- Deny by default: every signed-in route declares its allowed roles with the `role:` middleware, and a test fails if one is missing.
