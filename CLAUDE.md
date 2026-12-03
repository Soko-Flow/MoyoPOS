# SokoFlow – Claude Code instructions

@AGENTS.md

The rules in AGENTS.md come first. In short: this repo is **read-only for Claude**. Put proposed code in chat, with the target file path above each block. Never edit, commit or push.

## Repo layout

- `server/` – the API (Node 24, CommonJS, Express 5). All app code lives here.
- `server/postman/` – collection and environment for manual testing (sign-up, sign-in, Google, passkeys, two-factor, sessions, passwords).
- `.github/` – CI (`ci.yml`: lint, format:check, test with Postgres and Redis), the shared `actions/setup-node` action, the dev→main merge rule, issue and PR templates.
- `rulesets/`, `setup-rulesets.ps1` – GitHub branch protection.
- Outside this repo: the passkey page lives in `C:\Users\Bakekage Gael\Documents\swiftgoma-site` and is deployed to Cloudflare (see Passkeys).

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
- Validation: `validate(schema)` from `src/middleware/validate.js` parses `{ body, query, params, headers }` and puts the result on `req.valid`. Schemas are `z.object({ body: z.object({...}).strict() })`. Build fields from the shared validators in `src/utils/validators.js` (`text`, `email`, `password`, `phone`, `money`, `pagination`, …) and don't redefine them per module. Exception: WebAuthn `response` objects use `z.looseObject`, because browsers add fields the library needs.
- Controllers read `req.valid.*`, call a service, and reply through `src/utils/response.js` (`ok`, `created`, `accepted`, `noContent`, `paginated`). Responses have the shape `{ data, meta? }`; errors have the shape `{ error: { code, message, requestId, details? } }`.
- Errors: throw classes from `src/errors` (`BadRequestError`, `NotFoundError`, `ConflictError`, `ExternalServiceError`, …) or `AppError` with a specific `code`. `src/middleware/errorHandler.js` turns ZodError, Prisma errors, Postgres 23505/23503 and body-parser errors into the standard shape and reports 5xx errors to Sentry.
- Prisma errors are mapped in `src/lib/prismaErrors.js`: P2002 → 409, P2003 → 409, P2025 → 404. Use `isUniqueViolation(err, "field")` to handle a specific duplicate in a service. With the pg adapter the field may be in `meta.driverAdapterError.cause.constraint.fields` rather than `meta.target`; the helper checks both.
- Express 5 forwards rejected promises from async handlers and middleware to the error handler, so they need no wrapper. Keep functions that can throw before their first `await` `async` (use `return await`), so callers get a rejected promise; ESLint's `require-await` is on.
- Avoid circular `require`s between services. Today: `session.service.js` requires `auth.service.js`; `password.service.js` and `mfa.service.js` require both; `passkey.service.js` requires `session.service.js`; `google.service.js` requires none. Nothing requires `password`, `mfa`, `passkey` or `google` services back. Compose flows in the controller (for example `checkCredentials` → `signIn`, or `completeMfaLogin` → `startSession`) instead of making services call each other.
- Config comes only from `src/config/env.js`. Never read `process.env` elsewhere. Optional values treat `""` as unset. Auth settings and keys are read through `src/modules/auth/auth.config.js`; add a getter there when you add an `AUTH_*` variable, or services see `undefined`.
- Wrap third-party auth libraries in `src/lib/` (`google.js`, `webauthn.js`) and call them through the module object (`webauthn.verifyRegistration(...)`), so tests can replace them with `mock.method`.
- Sensitive actions (refunds, price or stock changes, role changes) must write to the audit log (see CONTRIBUTING.md).

## Data (Prisma)

- Prisma 7 with the pg adapter (`src/lib/database.js`, `prisma/schema.prisma`, `prisma7.config.cjs`). Use `getPrisma()`; the client is created on first use.
- Every model has `@@map("snake_case_plural")` (`users`, `auth_sessions`, `oauth_accounts`, `webauthn_challenges`, `mfa_logins`, …). Columns stay camelCase. Code still uses `prisma.user`, `tx.authSession`, `tx.oAuthAccount`, `tx.webAuthnChallenge`, `tx.mfaLogin`, etc.
- Add `@@index` for every foreign key and for columns the cleanup job filters on; Postgres doesn't index foreign keys automatically. A composite `@@unique`/`@@index` covers its first column.
- After a schema change: `prisma:migrate`, then `prisma:generate`, then restart **both** the API and the worker. `migrate dev` does not regenerate the client, and nodemon doesn't reload `node_modules`. A stale client shows up as `tx.<model>` being undefined or "Unknown argument".
- `prisma:migrate` only updates the database in `.env`. Apply new migrations to the test database too, or the database suites fail with "column … does not exist": `$env:DATABASE_URL = $env:TEST_DATABASE_URL; npm run prisma:deploy; Remove-Item Env:DATABASE_URL`.
- Renaming a model or a `@@map` makes Prisma drop and recreate the table. To keep data, use `--create-only` and write `ALTER TABLE … RENAME` SQL by hand.

## Infrastructure

- Libs in `src/lib/`: `logger.js` (Pino; pino-pretty prints UTC times), `redis.js`, `storage.js` (R2 via the S3 SDK), `mailer.js` (Nodemailer), `turnstile.js`, `geoip.js` (MaxMind GeoLite2, loaded from `GEOIP_DB_PATH` at startup; returns nulls when unset or for private IPs), `google.js` (OAuth code exchange), `webauthn.js` (wraps `@simplewebauthn/server`).
- Queues: `src/queues/`, workers: `src/workers/`, job handlers: `src/jobs/`. Emails are rendered in the **worker**, so restart it after changing templates.
- Email templates live in `src/emails/templates/`: `auth-code` (purposes `REGISTER`, `LOGIN`, `EMAIL_MFA`, `RESET_PASSWORD`), `new-device`, `password-changed`, `passkey-changed` (`added`/`removed`), `mfa-changed` (`app-enabled`, `app-disabled`, `email-enabled`, `email-disabled`, `codes-regenerated`, `code-used`). Register new ones in `src/emails/index.js`. All use `renderLayout` from `src/emails/layout.js` (logo header, footer links to sokoflows.com terms/privacy/support), and their plain-text version ends with the `LINKS` list. Escape every variable with `escapeHtml`.
- `/ready` checks the database and Redis. Each check reports `disabled` when its URL isn't set, and the app returns 503 only when a configured service is `down`.
- `req.ip` is only the real client IP when `TRUST_PROXY` matches the deployment; sessions and new-device emails depend on it.
- Rate limiters (`src/middleware/security.js`): `globalLimiter`; `userLimiter` (per user); `authLimiter` (per IP + email, counts failures only); `registerLimiter` (per IP, counts everything); `passwordChangeLimiter` and `mfaLimiter` (per user, failures only).

## Current state (check the code before relying on this)

### Auth (`src/modules/auth`)

| Endpoint                                                                                                      | Protection                               | Notes                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /auth/register`                                                                                         | `registerLimiter` + Turnstile            | Always 202. Re-registering a `PENDING_EMAIL` account replaces name and password.                                                                                                                                                                                                                     |
| `POST /auth/resend-code`                                                                                      | `registerLimiter` + Turnstile            | Always 202.                                                                                                                                                                                                                                                                                          |
| `POST /auth/verify-email`                                                                                     | `authLimiter`                            | `{ email, code, device }`. Activates the account and signs in directly (a new account has no 2FA).                                                                                                                                                                                                   |
| `POST /auth/login`                                                                                            | `authLimiter`                            | `{ email, password, device }`. Wrong password or unknown email → 401 `INVALID_CREDENTIALS`. Unverified → 403 `EMAIL_NOT_VERIFIED` (and a new code is sent). Suspended → 403 `ACCOUNT_SUSPENDED`. With 2FA on → 200 `{ mfaRequired, mfaToken, methods, emailCodeSent, expiresAt }` instead of tokens. |
| `POST /auth/google`                                                                                           | `authLimiter`                            | `{ code, codeVerifier, redirectUri, device }`. Creates or links the account. Login response plus `isNewUser`, or the 2FA response plus `isNewUser`.                                                                                                                                                  |
| `POST /auth/refresh`                                                                                          | global limiter                           | Rotates the refresh token. A used token sent again revokes the session. Never asks for 2FA.                                                                                                                                                                                                          |
| `POST /auth/logout`                                                                                           | –                                        | By refresh token, so it works after the access token expired.                                                                                                                                                                                                                                        |
| `POST /auth/forgot-password`                                                                                  | `registerLimiter` + Turnstile            | Always 202. Only `ACTIVE` accounts get a reset code.                                                                                                                                                                                                                                                 |
| `POST /auth/reset-password`                                                                                   | `authLimiter`                            | Sets the password and revokes **all** sessions. No automatic sign-in. Leaves 2FA and passkeys in place.                                                                                                                                                                                              |
| `GET /auth/me`, `GET/DELETE /auth/sessions`, `DELETE /auth/sessions/:id`                                      | `authenticate` + `userLimiter`           |                                                                                                                                                                                                                                                                                                      |
| `POST /auth/change-password`                                                                                  | `authenticate` + `passwordChangeLimiter` | Revokes the **other** sessions. Wrong current password → 400 `INVALID_PASSWORD` (not 401, which the client treats as "session gone").                                                                                                                                                                |
| `POST /auth/passkeys/login/options`, `/login/verify`                                                          | `authLimiter`                            | Usernameless passkey sign-in. Verify takes `{ challengeId, response, device }` and returns the login response. Skips 2FA.                                                                                                                                                                            |
| `GET /auth/passkeys`, `POST /auth/passkeys/register/options`, `/register/verify`, `DELETE /auth/passkeys/:id` | `authenticate` + `userLimiter`           | Add, list and remove passkeys. See Passkeys.                                                                                                                                                                                                                                                         |
| `POST /auth/mfa/challenge/email`                                                                              | `registerLimiter`                        | `{ mfaToken }`. Sends the 2FA email code during sign-in → 202 `{ sent }`.                                                                                                                                                                                                                            |
| `POST /auth/mfa/challenge/verify`                                                                             | `authLimiter`                            | `{ mfaToken, method, code, device }`. Finishes a 2FA sign-in → login response (+ `recoveryCodesRemaining` after a backup code).                                                                                                                                                                      |
| `GET /auth/mfa`, `POST /auth/mfa/authenticator/setup`, `POST /auth/mfa/email/code`                            | `authenticate` + `userLimiter`           | Status; new authenticator secret (`{ secret, otpauthUrl }`); send an email code (to turn email 2FA on, or as step-up proof).                                                                                                                                                                         |
| `POST /auth/mfa/authenticator/enable`, `/mfa/email/enable`                                                    | `authenticate` + `mfaLimiter`            | `{ code }`. Turns the method on. The first method returns 10 backup codes (once); later ones return `recoveryCodes: null`.                                                                                                                                                                           |
| `POST /auth/mfa/authenticator/disable`, `/mfa/email/disable`, `/mfa/recovery-codes`                           | `authenticate` + `mfaLimiter`            | Step-up proof `{ method, code }` from any enabled method or a backup code. Turning off the last method deletes the backup codes.                                                                                                                                                                     |

- Codes: 6 digits, HMAC-hashed (`utils/otp.js`), 5 minutes, 5 attempts, 60 s resend cooldown, one `INVALID_CODE` error for every failure. The shared helpers in `auth.service.js` (`issueChallenge`, `checkChallengeCode`, `consumeChallenge`, `queueCodeEmail`) take a purpose: `EMAIL_VERIFICATION`, `PASSWORD_RESET` or `LOGIN_MFA` (mapped to the `auth-code` purposes in `EMAIL_PURPOSE`).
- Tokens: access token is an HS256 JWT (10 min, carries `sid`); refresh token is 32 random bytes, stored only as a SHA-256 hash. Token responses set `Cache-Control: no-store`.
- Sessions (`session.service.js`): one per device (`UserDevice`, keyed on a hash of the client's `device.id`), at most `AUTH_MAX_SESSIONS` (10), at most `AUTH_SESSION_MAX_DAYS` (90). `startSession(user, device, { ip, userAgent }, authMethod = "PASSWORD", { mfaVerified = false } = {})` is shared by every sign-in; it stores `authMethod` (`PASSWORD`, `GOOGLE`, `PASSKEY`) and sets `mfaVerifiedAt` after 2FA. `revokeSessions(db, where, reason)` revokes sessions and their refresh tokens and records `revokeReason`.
- Password sign-in: `checkCredentials({ email, password })` only checks the password and returns `{ id, name, email, status }`. The controller's `signIn()` then calls `mfaService.startMfaLogin` and either returns the 2FA response or starts the session. Google uses the same `signIn()`.
- `authenticate` (`src/middleware/authenticate.js`) checks the JWT and then loads the session on every request, so revocation is immediate. It sets `req.user = { id, sessionId }` and only accepts `ACTIVE` users.
- New-device email: in production and tests, only for a device the account hasn't used before, never for its first device. In development (`NODE_ENV=development`) it's sent on every sign-in. It goes out when the session starts, so after 2FA when 2FA is on.
- Passwords: argon2id; the 15–128 character rule applies when setting a password, not at login. `checkPassword` always runs one argon2 verify, even for unknown emails or a null hash.
- The daily maintenance job deletes expired/used codes, unverified users idle for `AUTH_PENDING_USER_TTL_DAYS`, expired refresh tokens and sessions, sessions revoked more than 30 days ago, expired WebAuthn challenges and old `mfa_logins`.
- Client: Electron + Next.js. Tokens travel in the JSON body (no cookies). The refresh token stays in the Electron main process (`safeStorage`); refreshes must be serialised. The client must handle `mfaRequired` from login and Google.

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

### Passkeys

- Library: `@simplewebauthn/server` 14 (CommonJS `require` works), wrapped in `src/lib/webauthn.js`. Passkeys are discoverable (`residentKey: "required"`) and every ceremony requires user verification. Attestation is `none`.
- Config: `PASSKEY_RP_ID` (now `swiftgoma.com`), `PASSKEY_ORIGINS` (now `https://swiftgoma.com`), `PASSKEY_RP_NAME`, `PASSKEY_CHALLENGE_TTL_SECONDS` (300), `AUTH_MAX_PASSKEYS` (10). Unset RP ID or origins → 503 `PASSKEYS_NOT_CONFIGURED`. A passkey is tied to its RP ID for good: moving to `sokoflows.com` orphans every existing passkey, so switch before real users add any.
- Challenges: stored in `webauthn_challenges` (not Redis), returned as `challengeId` because the client has no cookies, deleted on first use even when the check fails, bound to the user for registration.
- Users: `User.webauthnUserId` (32 random bytes, base64url) is the WebAuthn user handle. Sign-in finds the passkey by credential id and, when the browser sends a user handle, it must match. The counter is updated after each sign-in; a counter that stays at 0 is normal for synced passkeys.
- Errors: `PASSKEY_REGISTRATION_FAILED` (400), `PASSKEY_EXISTS` (409), `PASSKEY_LIMIT` (409), `PASSKEY_AUTH_FAILED` (401, one error for every sign-in failure), `ACCOUNT_SUSPENDED` (403, only after the signature checks out). Adding or removing a passkey sends `passkey-changed`.
- Client flow (system browser, like Google): Electron gets `{ challengeId, options }`, opens `https://swiftgoma.com/passkey/#<base64url JSON { mode: "get"|"create", options, port, state }>`, and listens on `127.0.0.1:<port>`. The page runs `navigator.credentials.get/create` after a Continue click and does a top-level form POST to `http://127.0.0.1:<port>/passkey` with `state` and `result` (`{"ok":true,"response":…}` or `{"ok":false,"error":"cancelled"|"exists"|"failed"}`). Electron checks `state` and sends the response to the API. The page never calls the API, so `CORS_ORIGINS` doesn't include it.
- The page: static files in `swiftgoma-site` (`_headers`, `passkey/index.html`, `passkey.js`, `passkey.css`), deployed as the Cloudflare Worker `flat-hat-b03d` with static assets, custom domain `swiftgoma.com`. `_headers` sets a CSP with `form-action http://127.0.0.1:*` and `frame-ancestors 'none'`, plus `no-referrer`, `nosniff`, `noindex`. Update it with **New deployment** and the whole folder. Keep third-party scripts off that origin.

### Two-factor (2FA)

- Methods (`UserMfaMethod`, `@@unique([userId, type])`): `AUTHENTICATOR_APP` and `EMAIL_OTP`, plus `RECOVERY_CODE` (backup codes in `RecoveryCode`). A method is on when `verifiedAt` is set and `disabledAt` is null.
- When it's asked: after a correct password or a Google sign-in, if any method is on. Passkey sign-in, refresh and verify-email never ask. There is no "trust this device".
- Pending sign-in (`MfaLogin`): `mfaToken` is 32 random bytes, stored as SHA-256, valid `AUTH_MFA_LOGIN_TTL_SECONDS` (300), at most `AUTH_OTP_MAX_ATTEMPTS` (5) tries, single use. Failures → 400 `INVALID_CODE`; expired, used or locked token → 401 `MFA_TOKEN_INVALID` (sign in again). The email code is sent automatically only when email is the only method besides backup codes.
- Authenticator: RFC 6238 TOTP in `utils/totp.js` with `node:crypto` (SHA-1, 6 digits, 30 s, ±1 step), no package. `lastUsedStep` blocks reusing a code. The secret is encrypted with AES-256-GCM in `utils/secretBox.js`, using `AUTH_MFA_ENCRYPTION_KEY` (base64, exactly 32 bytes) with the user id as additional data. Losing or changing the key makes every authenticator setup unreadable. `otpauthUrl` uses issuer `AUTH_MFA_ISSUER` (`SokoFlow`); the client draws the QR code.
- Email: `LOGIN_MFA` codes through the shared challenge helpers (`auth-code` purpose `EMAIL_MFA`).
- Backup codes (`utils/recoveryCodes.js`): 10 codes like `K7MPQ-2WXRT` (no I/L/O/U/0/1), shown once, stored as HMAC-SHA256 of `recovery:<userId>:<code>` with `AUTH_OTP_PEPPER`, case and dashes ignored, each usable once (`usedAt`). Created when the first method is turned on, replaced by `/mfa/recovery-codes`, deleted when the last method is turned off.
- Step-up: turning a method off or making new backup codes needs `{ method, code }` from any enabled method or a backup code (works for Google-only users).
- Other errors: `MFA_ALREADY_ENABLED` (409), `MFA_SETUP_REQUIRED` (400), `MFA_METHOD_NOT_ENABLED` (400), `MFA_NOT_ENABLED` (400). Every change, and every backup code used at sign-in, sends `mfa-changed`.
- A password reset only proves the email inbox, so 2FA stays on after it. A user who loses the authenticator and all backup codes without email 2FA needs support to turn 2FA off by hand.

### Not built yet

- Companies/tenancy and company context on `req.user`. Don't propose code that depends on a `Company` model unless the user asks for that work.
- `/files` is deliberately **not mounted** in `v1.js` until company context exists. The module and `src/lib/storage.js` stay in place (storage keys are `companies/<companyId>/…`).
- The Electron client side of Google, passkeys (loopback listener, opening the page) and 2FA screens.
- Open decisions and follow-ups:
  - Should a password reset also remove passkeys? Today it doesn't.
  - Unlinking Google, an email when Google is linked to an existing account, and a "set password" endpoint for Google-only users.
  - Telling the browser to forget a passkey the server deleted (otherwise Windows still offers it and sign-in returns 401).
  - A support/admin way to reset 2FA.

## Tests

- Every test file starts with `require("./helpers/setup")`, which empties external services (`DATABASE_URL`, `REDIS_URL`, R2, Turnstile, Sentry). Override env vars after that line and before requiring app code, because `env.js` is parsed once per process (for example `AUTH_ACCESS_TOKEN_SECRET`, `AUTH_MFA_ENCRYPTION_KEY`, `PASSKEY_*`). dotenv doesn't overwrite variables that are already set, so setting one to `""` in a test keeps a value from `.env` out.
- `node --test` runs each file in its own process, so env overrides and mocks don't leak between files.
- Stub external clients with `node:test`'s `mock.method`, not new packages, and set mocks before requiring `app` (several services destructure `enqueue` at load). Examples: `tests/jobs.test.js` mocks `nodemailer.createTransport` with fake `SMTP_*` values; `tests/google.test.js` stubs global `fetch`; the database suites mock `queues.enqueue` (and read codes from it), `google.exchangeCode`, and `webauthn.verifyRegistration` / `verifyAuthentication`.
- Without a database: route tests cover validation (422), `authenticate` rejections (401) and `PASSKEYS_NOT_CONFIGURED` (`passkey-routes.test.js`). `webauthn.test.js` runs the real library on options and forged responses. `mfa-utils.test.js` checks TOTP against the RFC 6238 test vectors, base32 against RFC 4648, the secret box and backup codes. Templates are tested by calling `renderEmail` directly.
- Database suites run only when `TEST_DATABASE_URL` is set (they copy it into `DATABASE_URL`): `auth-db.test.js` (register, verify, login, refresh and reuse, sessions, reset and change password), `auth-google-db.test.js` (create, repeat, `sub` lookup, linking, pending takeover, suspended), `auth-passkey-db.test.js` (options, add, list, sign-in, challenge reuse, wrong handle, unknown credential, suspended, removal) and `mfa-db.test.js` (authenticator, replay, backup codes, token lockout, email codes, step-up, turning off). They delete their own test users by email; point them at a migrated, throwaway database. Tests inside a suite run in order and build on each other.
- `tests/queues.test.js` and `tests/redis.test.js` run only when `TEST_REDIS_URL` is set. `queues.test.js` and `scripts/enqueue-demo.js` use the `auth-code` payload.
- CI's Test job starts Postgres 17 and Redis 7, sets both `TEST_*` URLs, runs `prisma:generate` and `prisma:deploy`, then `npm test`, so nothing is skipped there.
- The `ExperimentalWarning` lines about Web Crypto `supports` and ML-DSA-44 come from `@simplewebauthn/server` checking Node 24 for post-quantum algorithms. They're harmless.
- Still manual (Postman): a real Google sign-in, real passkeys (through the swiftgoma.com page and DevTools), and authenticator codes from a phone. Postman's "TOTP – Generate Code" computes valid codes from `mfaSecret`.

## Git flow (for suggestions only)

Work goes `feature/*`, `fix/*` or `chore/*` → PR into `dev` → PR into `main`. Commits use Conventional Commits.
