# SokoFlow – Claude Code instructions

@AGENTS.md

The rules in AGENTS.md come first. In short: this repo is **read-only for Claude**. Put proposed code in chat, with the target file path above each block. Never edit, commit or push.

## Repo layout

- `server/` – the API (Node 24, CommonJS, Express 5). All app code lives here.
- `server/postman/` – collection and environment for manual testing (sign-up, sign-in, Google, sessions, passwords).
- `.github/` – CI (`ci.yml`: lint, format:check, test with Postgres and Redis), the shared `actions/setup-node` action, the dev→main merge rule, issue and PR templates.
- `rulesets/`, `setup-rulesets.ps1` – GitHub branch protection.

## Commands (run from `server/`)

- `npm run dev` / `npm run dev:worker` – API / BullMQ worker with nodemon
- `npm test` – `node --test "tests/**/*.test.js"` (node:test + supertest; env comes from `tests/helpers/setup.js`)
- `npm run lint`, `npm run format:check` – read-only checks that CI runs
- `npm run prisma:generate | prisma:migrate | prisma:deploy | prisma:studio` – Prisma CLI with `--config prisma7.config.cjs` (the config name is non-standard, so always pass it)
- Do not run `lint:fix`, `format`, `npm install` or any `prisma:*` script: they change project state.
- On Windows the working copy is CRLF and git stores LF (`.gitattributes`), so check formatting locally with `npx prettier --check --end-of-line auto .`.
- Deploy order: `npm ci` → `prisma:generate` → `prisma:deploy` → start the API and the worker.

## Server conventions

- Feature modules live in `src/modules/<name>/`: `<name>.schema.js` (Zod), `routes/`, `controllers/`, `services/`, `utils/`. Small modules keep these flat (`files.routes.js`, `files.controller.js`).
- Routers are mounted in `src/routes/v1.js` under `/api/v1`.
- Validation: `validate(schema)` from `src/middleware/validate.js` parses `{ body, query, params, headers }` and puts the result on `req.valid`. Schemas are `z.object({ body: z.object({...}).strict() })`. Build fields from the shared validators in `src/utils/validators.js` (`text`, `email`, `password`, `phone`, `money`, `pagination`, …) and don't redefine them per module.
- Controllers read `req.valid.*`, call a service, and reply through `src/utils/response.js` (`ok`, `created`, `accepted`, `noContent`, `paginated`). Responses have the shape `{ data, meta? }`; errors have the shape `{ error: { code, message, requestId, details? } }`.
- Errors: throw classes from `src/errors` (`BadRequestError`, `NotFoundError`, `ConflictError`, `ExternalServiceError`, …) or `AppError` with a specific `code`. `src/middleware/errorHandler.js` turns ZodError, Prisma errors, Postgres 23505/23503 and body-parser errors into the standard shape and reports 5xx errors to Sentry.
- Prisma errors are mapped in `src/lib/prismaErrors.js`: P2002 → 409, P2003 → 409, P2025 → 404. Use `isUniqueViolation(err, "field")` to handle a specific duplicate in a service. With the pg adapter the field may be in `meta.driverAdapterError.cause.constraint.fields` rather than `meta.target`; the helper checks both.
- Express 5 forwards rejected promises from async handlers and middleware to the error handler, so they need no wrapper. Keep functions that can throw before their first `await` `async` (use `return await`), so callers get a rejected promise; ESLint's `require-await` is on.
- Avoid circular `require`s between services: `session.service.js` requires `auth.service.js`, and `password.service.js` requires both. `google.service.js` requires neither. Compose flows in the controller (for example `verifyEmail` or `signInWithGoogle`, then `startSession`) instead of making services call each other.
- Config comes only from `src/config/env.js`. Never read `process.env` elsewhere. Optional values treat `""` as unset.
- Sensitive actions (refunds, price or stock changes, role changes) must write to the audit log (see CONTRIBUTING.md).

## Data (Prisma)

- Prisma 7 with the pg adapter (`src/lib/database.js`, `prisma/schema.prisma`, `prisma7.config.cjs`). Use `getPrisma()`; the client is created on first use.
- Every model has `@@map("snake_case_plural")` (`users`, `auth_sessions`, `oauth_accounts`, …). Columns stay camelCase. Code still uses `prisma.user`, `tx.authSession`, `tx.oAuthAccount`, etc.
- Add `@@index` for every foreign key and for columns the cleanup job filters on; Postgres doesn't index foreign keys automatically. A composite `@@unique`/`@@index` covers its first column.
- After a schema change: `prisma:migrate`, then `prisma:generate`, then restart **both** the API and the worker. `migrate dev` does not regenerate the client, and nodemon doesn't reload `node_modules`. A stale client shows up as `tx.<model>` being undefined or "Unknown argument".
- Renaming a model or a `@@map` makes Prisma drop and recreate the table. To keep data, use `--create-only` and write `ALTER TABLE … RENAME` SQL by hand.

## Infrastructure

- Libs in `src/lib/`: `logger.js` (Pino; pino-pretty prints UTC times), `redis.js`, `storage.js` (R2 via the S3 SDK), `mailer.js` (Nodemailer), `turnstile.js`, `geoip.js` (MaxMind GeoLite2, loaded from `GEOIP_DB_PATH` at startup; returns nulls when unset or for private IPs), `google.js` (OAuth code exchange, see Auth).
- Queues: `src/queues/`, workers: `src/workers/`, job handlers: `src/jobs/`. Emails are rendered in the **worker**, so restart it after changing templates.
- Email templates live in `src/emails/templates/`: `auth-code` (purposes `REGISTER`, `LOGIN`, `EMAIL_MFA`, `RESET_PASSWORD`), `new-device`, `password-changed`. Register new ones in `src/emails/index.js`. All use `renderLayout` from `src/emails/layout.js` (logo header, footer links to sokoflows.com terms/privacy/support), and their plain-text version ends with the `LINKS` list. Escape every variable with `escapeHtml`.
- `/ready` checks the database and Redis. Each check reports `disabled` when its URL isn't set, and the app returns 503 only when a configured service is `down`.
- `req.ip` is only the real client IP when `TRUST_PROXY` matches the deployment; sessions and new-device emails depend on it.

## Current state (check the code before relying on this)

### Auth (`src/modules/auth`)

| Endpoint                                                                 | Protection                               | Notes                                                                                                                                                                                            |
| ------------------------------------------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /auth/register`                                                    | `registerLimiter` + Turnstile            | Always 202. Re-registering a `PENDING_EMAIL` account replaces name and password.                                                                                                                 |
| `POST /auth/resend-code`                                                 | `registerLimiter` + Turnstile            | Always 202.                                                                                                                                                                                      |
| `POST /auth/verify-email`                                                | `authLimiter`                            | Takes `{ email, code, device }`. Activates the account and signs in (same response as login).                                                                                                    |
| `POST /auth/login`                                                       | `authLimiter`                            | `{ email, password, device }`. Wrong password or unknown email → 401 `INVALID_CREDENTIALS`. Unverified → 403 `EMAIL_NOT_VERIFIED` (and a new code is sent). Suspended → 403 `ACCOUNT_SUSPENDED`. |
| `POST /auth/google`                                                      | `authLimiter`                            | `{ code, codeVerifier, redirectUri, device }`. Creates or links the account and signs in (login response plus `isNewUser`). See Google sign-in below.                                            |
| `POST /auth/refresh`                                                     | global limiter                           | Rotates the refresh token. A used token sent again revokes the session.                                                                                                                          |
| `POST /auth/logout`                                                      | –                                        | By refresh token, so it works after the access token expired.                                                                                                                                    |
| `POST /auth/forgot-password`                                             | `registerLimiter` + Turnstile            | Always 202. Only `ACTIVE` accounts get a reset code.                                                                                                                                             |
| `POST /auth/reset-password`                                              | `authLimiter`                            | Sets the password and revokes **all** sessions. No automatic sign-in.                                                                                                                            |
| `GET /auth/me`, `GET/DELETE /auth/sessions`, `DELETE /auth/sessions/:id` | `authenticate` + `userLimiter`           |                                                                                                                                                                                                  |
| `POST /auth/change-password`                                             | `authenticate` + `passwordChangeLimiter` | Revokes the **other** sessions. Wrong current password → 400 `INVALID_PASSWORD` (not 401, which the client treats as "session gone").                                                            |

- Codes: 6 digits, HMAC-hashed (`utils/otp.js`), 5 minutes, 5 attempts, 60 s resend cooldown, one `INVALID_CODE` error for every failure. The shared helpers in `auth.service.js` (`issueChallenge`, `checkChallengeCode`, `consumeChallenge`, `queueCodeEmail`) take a purpose: `EMAIL_VERIFICATION` or `PASSWORD_RESET`.
- Tokens: access token is an HS256 JWT (10 min, carries `sid`); refresh token is 32 random bytes, stored only as a SHA-256 hash. Token responses set `Cache-Control: no-store`.
- Sessions (`session.service.js`): one per device (`UserDevice`, keyed on a hash of the client's `device.id`), at most `AUTH_MAX_SESSIONS` (10), at most `AUTH_SESSION_MAX_DAYS` (90). `startSession(user, device, { ip, userAgent }, authMethod = "PASSWORD")` is shared by login, verify-email and Google (`"GOOGLE"`); it stores `authMethod` on the session. `revokeSessions(db, where, reason)` revokes sessions and their refresh tokens and records `revokeReason`.
- `authenticate` (`src/middleware/authenticate.js`) checks the JWT and then loads the session on every request, so revocation is immediate. It sets `req.user = { id, sessionId }` and only accepts `ACTIVE` users.
- New-device email: in production and tests, only for a device the account hasn't used before, never for its first device. In development (`NODE_ENV=development`) it's sent on every sign-in. Google sign-ins follow the same rule.
- Passwords: argon2id; the 15–128 character rule applies when setting a password, not at login. `checkPassword` always runs one argon2 verify, even for unknown emails or a null hash.
- The daily maintenance job deletes expired/used codes, unverified users idle for `AUTH_PENDING_USER_TTL_DAYS`, expired refresh tokens and sessions, and sessions revoked more than 30 days ago.
- Client: Electron + Next.js. Tokens travel in the JSON body (no cookies). The refresh token stays in the Electron main process (`safeStorage`); refreshes must be serialised.

### Google sign-in

- Flow: Desktop-app OAuth client. Electron opens the system browser with PKCE (S256) and a loopback redirect `http://127.0.0.1:<random port>/…`, then sends `{ code, codeVerifier, redirectUri }` to `POST /auth/google`. The schema only accepts `127.0.0.1` loopback redirect URIs.
- `src/lib/google.js` exchanges the code at `https://oauth2.googleapis.com/token` with `fetch` (5 s timeout, no Google SDK) using `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. It decodes the ID token and checks `iss`, `aud` (= client ID), `exp`, `sub` and `email_verified`. The signature isn't verified because the token comes straight from Google's token endpoint over TLS.
- Errors: `GOOGLE_NOT_CONFIGURED` (503, env vars unset), `GOOGLE_AUTH_FAILED` (401, bad/used code or bad claims), `GOOGLE_EMAIL_NOT_VERIFIED` (403), unreachable Google → `ExternalServiceError`.
- Account rules (`google.service.js`, `findOrCreateUser`, in one transaction; retried once on a unique violation from a concurrent first sign-in):
  - Linked accounts are found by Google `sub` (`OAuthAccount`, provider `GOOGLE`), so a later change of Gmail address doesn't matter.
  - No account with that email → a new `ACTIVE` user with no password (`isNewUser: true`).
  - An `ACTIVE` account with that email → Google is linked to it; the password keeps working.
  - A `PENDING_EMAIL` account with that email → activated, its password removed and its verification codes deleted (whoever registered it never proved they own the address).
  - A suspended account → 403 `ACCOUNT_SUSPENDED`.
- Google-only users have no password: password login returns 401 `INVALID_CREDENTIALS` and change-password returns 400 `INVALID_PASSWORD`. They can set one through forgot/reset password.

### Not built yet

- Companies/tenancy and company context on `req.user`. Don't propose code that depends on a `Company` model unless the user asks for that work.
- `/files` is deliberately **not mounted** in `v1.js` until company context exists. The module and `src/lib/storage.js` stay in place (storage keys are `companies/<companyId>/…`).
- MFA and passkeys (tables and enums exist, no endpoints).
- Google follow-ups: unlinking Google, an email when Google is linked to an existing account, and a dedicated "set password" endpoint for Google-only users.

## Tests

- Every test file starts with `require("./helpers/setup")`, which empties external services (`DATABASE_URL`, `REDIS_URL`, R2, Turnstile, Sentry). Override env vars after that line and before requiring app code, because `env.js` is parsed once per process (for example `AUTH_ACCESS_TOKEN_SECRET` in the auth route tests).
- `node --test` runs each file in its own process, so env overrides and mocks don't leak between files.
- Stub external clients with `node:test`'s `mock.method`, not new packages. Examples: `tests/jobs.test.js` mocks `nodemailer.createTransport` with fake `SMTP_*` values; `tests/google.test.js` stubs global `fetch`; the database suites mock `queues.enqueue` (and read codes from it) and `google.exchangeCode`.
- Without a database, route tests can only cover validation (422) and `authenticate` rejections (401). Templates are tested by calling `renderEmail` directly.
- Database suites run only when `TEST_DATABASE_URL` is set (they copy it into `DATABASE_URL`): `auth-db.test.js` (register, verify, login, refresh and reuse, sessions, reset and change password) and `auth-google-db.test.js` (create, repeat, `sub` lookup, linking, pending takeover, suspended). They delete their own test users by email; point them at a migrated, throwaway database.
- `tests/queues.test.js` runs only when `TEST_REDIS_URL` is set. It and `scripts/enqueue-demo.js` use the `auth-code` payload.
- CI's Test job starts Postgres 17 and Redis 7, sets both `TEST_*` URLs, runs `prisma:generate` and `prisma:deploy`, then `npm test`, so nothing is skipped there.
- Still manual (Postman): a real Google sign-in, since the tests stub Google's token exchange.

## Git flow (for suggestions only)

Work goes `feature/*`, `fix/*` or `chore/*` → PR into `dev` → PR into `main`. Commits use Conventional Commits.
