# LibFlow 360 Phase 4

This records the Phase 4 baseline. See [Phase 5](LIBRARY_PHASE_5.md) for the staging library APIs and [Phase 6](PHASE_6.md) for the JavaScript workspaces.

JWT and bcrypt authentication is available in an isolated staging mode. The default application continues to use Supabase Auth and PostgreSQL policies. A JWT staging API accepts only its own session credentials and does not mount the Supabase-backed account API. The staging frontend covers registration, sign-in, sign-out, recovery, password change and Chief Librarian approval. Library screens still depend on Supabase and remain available in the default deployment.

## Run locally

Install with Node.js 22.18 or 24+ and the workspace’s Bun lockfile.

```powershell
bun install --frozen-lockfile
if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
if (!(Test-Path backend/.env.local)) { Copy-Item backend/.env.example backend/.env.local }
```

Set `VITE_AUTH_MODE=jwt` in `frontend/.env.local`. In `backend/.env.local`, set `LIBFLOW_AUTH_MODE=jwt`, `LIBFLOW_AUTH_ORIGIN=http://localhost:5173`, and enter your isolated replica-set MongoDB URI and database name in `MONGODB_URI` and `MONGODB_DB_NAME`. Use a new staging-specific 32-byte random JWT secret encoded as hex and set `LIBFLOW_SMTP_URL` and `LIBFLOW_MAIL_FROM` for an isolated mail sink supporting STARTTLS or implicit TLS.

```powershell
node --run dev
```

Open the configured browser origin exactly. Vite proxies `/api/v1` to Express. For HTTPS staging, serve the UI and proxy `/api/v1` on the same HTTPS origin. Configure `LIBFLOW_TRUST_PROXY_HOPS` only for a verified proxy topology. Run separate app origins and separate databases for Supabase and JWT staging. Build with `VITE_AUTH_MODE=jwt` only for the JWT staging deployment.

## Endpoint reference

Paths are relative to `/api/v1/auth/jwt`. All POST requests require the configured `Origin` and an `X-LibFlow-CSRF: 1` header. JSON bodies require `Content-Type: application/json`. Protected endpoints require `Authorization: Bearer <access token>`. The client handles token storage and refresh automatically.

| Method | Path | Body or behavior | Success |
| --- | --- | --- | --- |
| GET | `/academics` | Categories, active branches and academic years for registration | 200 |
| POST | `/register` | `email`, `password`, `name`, `phone`, `rollNumber`, `programRole`. Student registration also requires valid `categoryId`, `branchId` and `yearId`. `session` is optional. | 202 |
| POST | `/login` | `email` and `password`. Returns an access token and sets the refresh cookie. | 200 |
| POST | `/refresh` | Rotates the refresh cookie and returns a fresh access token. | 200 |
| POST | `/logout` | Deletes the current session and clears the refresh cookie. | 204 |
| POST | `/recovery` | `email`. Returns the same response whether the address is eligible or unknown. | 202 |
| POST | `/reset` | `token` and `password`. Confirms email or resets a password and revokes all sessions for the account. | 204 |
| GET | `/me` | Minimal profile for the signed-in account | 200 |
| GET | `/profiles/:id` | Minimal profile for that account’s owner | 200 |
| POST | `/password` | `oldPassword` and `password`. Requires the current password and revokes all sessions for the account. | 204 |
| GET | `/approvals` | Chief Librarian lists pending Co-Librarian requests. | 200 |
| POST | `/approvals/:id` | Chief Librarian approves or rejects via a boolean `approve`. | 204 |

The shared health endpoint is `GET /api/v1/health`. Errors use `{ ok, code, message }` and include 400 for malformed or invalid requests, 401 for invalid credentials or sessions, 403 for denied roles or ownership, 409 for an unavailable approval and 429 for throttling.

## Phase 4 permissions

| Permission | Chief Librarian | Co-Librarian | Teacher | Student |
| --- | --- | --- | --- | --- |
| Sign in with an active account and verified email | Yes | Yes, once approved | Yes | Yes |
| Read own minimal profile and change own password | Yes | Yes | Yes | Yes |
| Read another user’s private profile | No | No | No | No |
| List and review pending Co-Librarian requests | Yes | No | No | No |
| Grant the Chief Librarian role or change an existing user’s role through the public API | No | No | No | No |

Public registration accepts Student, Teacher and Co-Librarian. A Co-Librarian starts pending with no active role. Pending and suspended accounts cannot use authenticated routes. Chief Librarian approval is checked both at the route and by the MongoDB repository. A valid JWT alone cannot confer a role. Express checks the account and session in MongoDB with each protected request.

Access JWTs expire after five minutes and stay in browser memory. A random, hashed and rotating refresh credential has a seven-day absolute lifetime. HTTPS uses the host-bound, HttpOnly, Secure, SameSite=Strict cookie. Development loopback uses a separate cookie. Passwords use bcrypt at cost 12 in staging and accept 15 characters minimum and at most 72 UTF-8 bytes. Recovery links expire after 20 minutes, are stored as digests and are consumed in a transaction. Requests are throttled per IP and reset delivery is throttled per eligible account. [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) · [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

## Imported accounts

Phase 3’s UUID becomes the key of the related password credential. Imported accounts start with no JWT credentials. For each explicitly authorized staging account, confirm the UUID and verify the email against the existing identity first. Then run the following from `backend` against staging.

```powershell
node --run auth:enable-recovery -- <existing-uuid> --verified-email-and-authorized-staging
```

The operator command is idempotent. It adds an empty password credential for the existing UUID. The user then sets a password using the staging recovery form. Use this process to enroll an authorized staging Chief Librarian imported with that role. Existing password hashes, recovery PINs and security answers are excluded from this process.

## Verification and rollout boundaries

```powershell
node --run lint
node --run test
node --run build
Push-Location backend
node --run test:mongo
Pop-Location
```

The database suite starts an isolated local MongoDB replica set and the JWT HTTP tests capture mail in memory using synthetic recipients. They do not connect to production data or deliver mail via an SMTP provider. An operational SMTP and HTTPS deployment test remains before rollout. The staging rate limiter uses process memory, so a shared store is required for consistent per-IP limits across multiple replicas.

| Check | Result |
| --- | --- |
| TypeScript | Passed |
| Frontend and API regression suite | 39 passed, including 6 JWT staging UI tests with a mocked client |
| Isolated MongoDB 8.0.18 replica set | 18 passed, including 8 JWT and authorization HTTP tests |
| Express startup over the staging configuration | Health and academic lookup returned 200, unsigned profile returned 401, and the legacy recovery route returned 404 |
| Vite builds for both modes | Passed. Vite reported its bundle size warning for the main chunk. |

Library circulation, reports, announcements, notifications, Supabase Realtime, library profile settings, and staff provisioning, deletion and administrative resets still use the existing deployment. The JWT account preview blocks the legacy library routes so a Supabase session, JWT or MongoDB identity cannot be silently substituted for another. PostgreSQL RLS and Supabase Auth are still required by those flows. The PWA service worker continues to exclude API requests from its cache. Production integration requires replacements for those dependencies and separate approval.

## Changed files in the Phase 4 baseline

| Area | Files |
| --- | --- |
| Server JWT implementation | `backend/src/auth/jwt-config.ts`, `backend/src/auth/jwt-models.ts`, `backend/src/auth/jwt-service.ts`, `backend/src/routes/jwt-routes.ts` |
| Server entry and opt-in enrollment | `backend/src/app.ts`, `backend/src/server.ts`, `backend/scripts/enable-jwt-recovery.ts` |
| Browser integration | `src/integrations/jwt-auth.ts`, `src/integrations/supabase/client.ts`, `src/lib/auth-context.tsx`, `src/lib/auth-ui.tsx`, `src/router.tsx` |
| Browser screens | `src/routes/index.tsx`, `src/routes/login.tsx`, `src/routes/register.tsx`, `src/routes/forgot.tsx`, `src/routes/jwt-account.tsx` |
| Test coverage | `backend/tests/mongo/jwt.test.ts`, `src/test/jwt-routing.test.tsx` |
| Configuration and package changes | `.env.example`, `backend/.env.example`, `backend/package.json`, `bun.lock` |

The archived Phase 4 lockfile resolved bcrypt 6.0.0, jsonwebtoken 9.0.3 and Nodemailer 8.0.11 with their TypeScript declarations.

The verified Phase 3 source backup contains 140 tracked files. Archive SHA-256 is `2d69ef4fea0cb7ec9e18a990445df059dcdca95d18b213a66023baf3ff23ff58`.
