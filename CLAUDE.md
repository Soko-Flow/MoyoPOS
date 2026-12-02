# SokoFlow – Claude Code instructions

@AGENTS.md

The rules in AGENTS.md come first. In short: this repo is **read-only for Claude**. Put proposed code in chat, with the target file path above each block. Never edit, commit or push.

## Repo layout

- `server/` – the API (Node, CommonJS, Express 5). All app code lives here.
- `.github/` – CI (`ci.yml`: lint, format:check, test), the dev→main merge rule, issue and PR templates.
- `rulesets/`, `setup-rulesets.ps1` – GitHub branch protection.

## Commands (run from `server/`)

- `npm run dev` / `npm run dev:worker` – API / BullMQ worker with nodemon
- `npm test` – `node --test "tests/**/*.test.js"` (node:test + supertest; env comes from `tests/helpers/setup.js`)
- `npm run lint`, `npm run format:check` – read-only checks that CI runs
- `npm run prisma:generate | prisma:migrate | prisma:deploy | prisma:studio` – Prisma CLI with `--config prisma7.config.cjs` (the config name is non-standard, so always pass it)
- Do not run `lint:fix`, `format`, `npm install` or any `prisma:*` script: they change project state.
- On Windows the working copy is CRLF and git stores LF (`.gitattributes`), so check formatting locally with `npx prettier --check --end-of-line auto .`.

## Server conventions

- Feature modules live in `src/modules/<name>/`: `<name>.schema.js` (Zod), `routes/`, `controllers/`, `services/`, `utils/`. Small modules keep these flat (`files.routes.js`, `files.controller.js`).
- Routers are mounted in `src/routes/v1.js` under `/api/v1`.
- Validation: `validate(schema)` from `src/middleware/validate.js` parses `{ body, query, params, headers }` and puts the result on `req.valid`. Schemas are `z.object({ body: z.object({...}).strict() })`. Build fields from the shared validators in `src/utils/validators.js` (`text`, `email`, `password`, `phone`, `money`, `pagination`, …) and don't redefine them per module.
- Controllers read `req.valid.*`, call a service, and reply through `src/utils/response.js` (`ok`, `created`, `accepted`, `noContent`, `paginated`). Responses have the shape `{ data, meta? }`; errors have the shape `{ error: { code, message, requestId, details? } }`.
- Errors: throw classes from `src/errors` (`BadRequestError`, `NotFoundError`, `ConflictError`, …). `src/middleware/errorHandler.js` turns ZodError, Prisma errors, Postgres 23505/23503 and body-parser errors into the standard shape and reports 5xx errors to Sentry.
- Prisma errors are mapped in `src/lib/prismaErrors.js`: P2002 → 409, P2003 → 409, P2025 → 404. Use `isUniqueViolation(err, "field")` to handle a specific duplicate in a service. With the pg adapter the field may be in `meta.driverAdapterError.cause.constraint.fields` rather than `meta.target`; the helper checks both.
- Express 5 forwards rejected promises from async handlers and middleware to the error handler, so they need no wrapper.
- Data: Prisma 7 with the pg adapter (`src/lib/database.js`, `prisma/schema.prisma`, `prisma7.config.cjs`). Use `getPrisma()`; the client is created on first use.
- `/ready` checks the database and Redis. Each check reports `disabled` when its URL isn't set, and the app returns 503 only when a configured service is `down`.
- Infra libs: `src/lib/logger.js` (Pino), `redis.js`, `storage.js` (R2 via the S3 SDK), `mailer.js` (Nodemailer), `turnstile.js`. Queues: `src/queues/`, workers: `src/workers/`, job handlers: `src/jobs/`, email templates: `src/emails/templates/` (currently only `auth-code`).
- Config comes only from `src/config/env.js`. Never read `process.env` elsewhere. Optional values treat `""` as unset.
- Sensitive actions (refunds, price or stock changes, role changes) must write to the audit log (see CONTRIBUTING.md).

## Current state (check the code before relying on this)

- Auth: only `POST /api/v1/auth/register` exists. It runs `registerLimiter` → `requireTurnstile` → `validate`, always returns the same 202, and queues the code email after the transaction. If queueing fails, it logs the error and still returns 202. Registering again with an email that is still `PENDING_EMAIL` replaces the name and password and sends a new code.
- Not built yet: login/sessions, the `authenticate` middleware, and companies/tenancy. Don't propose code that depends on `req.user` or a `Company` model unless the user asks for that work.
- `/files` is deliberately **not mounted** in `v1.js` until auth and company context exist. The module and `src/lib/storage.js` stay in place (storage keys are `companies/<companyId>/…`).

## Tests

- Every test file starts with `require("./helpers/setup")`, which empties external services (`DATABASE_URL`, `REDIS_URL`, R2, Turnstile, Sentry). Override env vars after that line and before requiring app code, because `env.js` is parsed once per process.
- `node --test` runs each file in its own process, so env overrides and mocks don't leak between files.
- Stub external clients with `node:test`'s `mock.method`, not new packages. Example: `tests/jobs.test.js` mocks `nodemailer.createTransport` and sets fake `SMTP_*` values.
- `tests/queues.test.js` only runs when `TEST_REDIS_URL` is set. It still uses the old `verify-email` payload, as does `scripts/enqueue-demo.js`.

## Git flow (for suggestions only)

Work goes `feature/*`, `fix/*` or `chore/*` → PR into `dev` → PR into `main`. Commits use Conventional Commits.