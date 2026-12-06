# Moyo Admin

The system admin dashboard: a Next.js 16 web app, separate from the Electron
client but built from the same UI components, theme, fonts and logo. It is a
static export (`output: "export"`): every page runs in the browser and calls the
Moyo API directly, so any static host can serve it.

It covers every route under `/api/v1/admin`:

| Page             | Routes                                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview         | counts from the routes below                                                                                                                |
| Users            | `GET /admin/users`, `GET /admin/users/:id`, `…/events`, `…/suspend`, `…/reactivate`, `DELETE …/sessions`, `…/mfa/reset`, `…/role`, `DELETE` |
| Security log     | `GET /admin/security-events`, `GET /admin/security-events/verify`                                                                           |
| Campaigns        | list, create, show, edit, delete, preview, test, send/schedule, unschedule, cancel                                                          |
| Announcements    | `GET`/`POST /admin/announcements`                                                                                                           |
| Plans            | list, `GET /admin/plans/limits`, create, show, edit (price changes go through an approval), archive, restore, delete                        |
| Exchange rates   | `GET /admin/exchange-rates`, `PUT /admin/exchange-rates/:country` (approval); countries come from `GET /companies/options`                   |
| Payments         | `GET /admin/payments`, `GET /admin/payments/:id`, `POST /admin/payments/:id/check`                                                          |
| Platform account | `GET /admin/payments/ledger`, `/wallet-balances`, `/callback-urls`                                                                          |

## Run it

```powershell
cd admin
Copy-Item .env.example .env.local   # then set NEXT_PUBLIC_API_URL
npm install
npm run dev                          # http://localhost:3100
```

- `npm run build` – static site in `out/`
- `npm run start` – serves `out/` on port 3100 (for a local check)
- `npm run lint`, `npm run typecheck`

## Environment

| Variable              | Meaning                                                                                       |
| --------------------- | --------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL` | The API origin, without `/api/v1`. Default `http://localhost:4000`. Must be `https://` except on localhost. |

It is read at build time (it ends up in the static files), so build once per
environment.

## Server settings

- **CORS**: add the dashboard's origin to the API's `CORS_ORIGINS` (comma
  separated), for example `CORS_ORIGINS=http://localhost:3000,http://localhost:3100`
  in development and `https://admin.moyopos.com` in production. Nothing else on
  the server changes: the CORS middleware already allows `Authorization` and
  `X-Request-Id`.
- **Passkeys** only work when the dashboard's origin belongs to `PASSKEY_RP_ID`
  and is listed in `PASSKEY_ORIGINS` (for example RP ID `moyopos.com` and origin
  `https://admin.moyopos.com`). On localhost or another domain the passkey
  buttons are hidden or fail; use the authenticator app instead.

## Signing in

1. Email and password (or a passkey), then the 2FA step if it's on.
2. The dashboard probes `GET /admin/plans/limits`. `FORBIDDEN` shows "Not a
   system admin". `STRONG_AUTH_REQUIRED` (signed in without a passkey or 2FA, or
   with an email code only) shows a step-up through `POST /auth/reauth` with a
   passkey, an authenticator code or a backup code.
3. Every change goes through one guard (`components/admin/guard.tsx`):
   - 403 `REAUTH_REQUIRED` → "Confirm it's you" with the methods the server
     lists, then the call is repeated;
   - 403 `STRONG_AUTH_REQUIRED` → the same with the strong methods only;
   - 202 `{ approvalRequired, approval }` → the approval dialog shows the
     summary and approves with a passkey or an authenticator code
     (`/auth/approvals/:id/approve`), then the call is repeated with
     `approvalId`.

An admin needs a passkey or an authenticator app on the account (set up in the
Moyo app). Approvals don't accept passwords, email codes or backup codes.

## Tokens

The API returns tokens in the JSON body; there are no cookies.

- **Access token** (10 minutes): kept only in memory.
- **Refresh token**: kept in `localStorage`, so every tab of the browser shares
  one session. The server keeps one session per device (a stable device id in
  `localStorage`, platform `web`), so per-tab sessions would replace each other.
- **Refresh** is serialised across tabs with the Web Locks API and re-reads the
  token inside the lock, so two tabs never send the same refresh token (the
  server would treat that as theft and revoke the session). Tabs follow each
  other's sign-in and sign-out through the `storage` event.
- **Idle sign-out**: after 60 minutes without activity the dashboard signs out
  and revokes the refresh token (`POST /auth/logout`).
- **Why not a cookie**: an `httpOnly` cookie would keep the refresh token away
  from scripts, but needs a backend-for-frontend or API changes. Until then the
  defence against XSS is to load nothing from third parties. Serve the site
  with a strict CSP; with a static export Next needs inline scripts, so use for
  example:

  ```
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://api.moyopos.com; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  ```

  `connect-src` limited to the API keeps an injected script from sending tokens
  elsewhere. Campaign previews render in a sandboxed `srcdoc` iframe (no scripts).

## Layout

- `app/` – routes. `(admin)/` pages sit behind `AdminGate` and the guard; detail
  pages use `?id=` (`/users/view/?id=…`) because a static export has no dynamic
  segments.
- `components/ui/` – copied from `client/components/ui` (shadcn/base-ui, square
  corners). Keep them in step with the client.
- `components/admin/` – shell, gate, guard, re-auth and approval dialogs, shared
  page parts (`Page`, `Section`, `Row`, `Details`, `Pager`, …), forms.
- `components/pages/` – one component per page.
- `lib/api/` – axios client, token session, passkeys, endpoint wrappers, types.
- `lib/messages.ts` – error code → message (codes it doesn't know show the
  server's message).
