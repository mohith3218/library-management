# LibFlow 360 Phase 5

This records the Phase 5 implementation and test results. See [Phase 6](PHASE_6.md) for the JavaScript workspaces and file paths.

The MERN staging app serves all 18 existing page URLs in the existing desktop and mobile layout. Axios sends same-origin authenticated requests to Express. The normal Supabase configuration remains available as the rollback path.

## Run MERN staging

Use Node.js 22.18 or 24+, Bun, and an isolated replica-set MongoDB database. Run these commands from the application directory.

```powershell
bun install --frozen-lockfile
if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
if (!(Test-Path backend/.env.local)) { Copy-Item backend/.env.example backend/.env.local }
```

Set `VITE_AUTH_MODE=jwt` in `frontend/.env.local`. In `backend/.env.local`, set `LIBFLOW_AUTH_MODE=jwt`, `LIBFLOW_AUTH_ORIGIN=http://localhost:5173`, and the server-only `MONGODB_URI`, `MONGODB_DB_NAME`, and `LIBFLOW_JWT_SECRET`. Open the exact configured origin. Vite forwards `/api/v1` to Express. The default preview transport works without SMTP credentials. [Authentication guide](AUTH_PHASE_4.md) · [Mail configuration](PHASE_8.md)

```powershell
node --run dev
```

Populate the isolated database with a Phase 3 fixture or an explicitly authorized snapshot. Categories need an associated active branch and academic year for student self-registration. Follow the [database guide](DATABASE.md) for schema checks and the snapshot importer. An authorized Chief Librarian must already exist in staging and complete recovery before approving other accounts. Set both mode switches to `supabase` and rebuild to run the rollback configuration.

## Architecture and business rules

The React Router shell uses the existing authentication context. `frontend/src/integrations/library-api.js` reuses the Phase 4 Axios session transport for its REST requests. Express verifies the JWT and resolves the live MongoDB session and profile. Routes validate request bodies, query parameters and resource IDs. Controllers call `libraryService`, the MongoDB repositories and the JWT account service.

```mermaid
flowchart LR
  UI["React pages and AuthContext"] --> Axios["Axios, same-origin /api/v1"]
  Axios --> Auth["Express JWT and account routes"]
  Axios --> Library["Express library routes"]
  Library --> Services["Library and circulation services"]
  Auth --> Mongo["MongoDB replica set"]
  Services --> Mongo
  Rollback["Explicit Supabase mode"] --> Legacy["Legacy Auth, PostgREST, RPC, and Realtime"]
```

| Original PostgreSQL operation | Replacement |
| --- | --- |
| `issue_book` | `POST /loans` invokes the circulation repository. It locks issuance against the member record, checks the member’s role and status, prevents duplicate open loans, and updates stock and creates the loan and audit row in one transaction. |
| `return_book` | `POST /loans/:id/return` returns stock and records the fine with the loan update. A same-date retry returns the recorded result. |
| `renew_book` | `POST /loans/:id/renew` checks the active loan and borrower before extending the due date once. |
| `collect_fine` | `POST /fines/:id/collect` atomically records payment mode and staff identity. Retrying the same payment mode is idempotent. |
| `dashboard_stats` | `GET /dashboard` returns aggregate totals, recent loans and overdue loans for staff. Members use endpoints scoped to the authenticated account. |

New student loans last 15 days and teacher loans last 30 days. Each member can have at most three active loans. A return charges ₹2 per overdue calendar day using integer paise, and a loan can be renewed once. Dates use Asia/Kolkata. The server rejects future issue and return dates, unavailable stock, duplicate issues, and borrowing by restricted accounts. An issue requires a UUID request ID. The client reuses that ID when retrying the same pending issue. Imported due dates, paid amounts and recorded fines remain historical values.

The settings screen lets staff change the due-soon warning threshold. The requested loan periods, limits, fine rate and renewal limit are enforced as fixed values in MERN mode. Academic categories are managed from Settings. Book classification is still edited on each book. Categories linked to profiles, branches or academic years cannot be deleted.

## REST endpoints

Library paths are relative to `/api/v1/library`. Every endpoint requires a JWT bearer access token for an active account. Every mutation requires the exact configured browser `Origin` and `X-LibFlow-CSRF: 1`. Send JSON with `Content-Type: application/json` when a body is listed. Read endpoints and the two circulation commands that return data respond with 200. Other successful mutations respond with 204. Errors contain `ok`, `code` and `message`.

| Method and path | Access | Inputs or result |
| --- | --- | --- |
| GET `/profile` | Own account | Signed-in profile and role |
| PUT `/profile` | Own account | `name`, nullable `phone` and HTTP(S) `avatar`, `pictureVisibility`, nullable `monthlyReadingGoal` |
| POST `/profile/close` | Own account, except Chief Librarian | `password`. Revokes access and archives the account after outstanding books are returned. |
| GET `/books` | All active roles | Optional `q`, `page` (zero-based), `pageSize` (up to 200). Returns results and total. |
| POST `/books`, PUT `/books/:id` | Staff | `title`, `author`, nullable `category`, integer `totalCopies` |
| DELETE `/books/:id` | Staff | Archives the title when all copies have been returned. |
| GET `/books/:id/cover` | All active roles | Reads the current normalized WebP cover. |
| PUT `/books/:id/cover` | Staff | Uploads or replaces the cover from one multipart `cover` image. |
| DELETE `/books/:id/cover` | Staff | Removes the current cover and queues asset cleanup. |
| GET `/academics` | All active roles | Categories, branches and academic years |
| POST `/categories`, PUT `/categories/:id` | Staff | `name` |
| DELETE `/categories/:id` | Staff | Removes an unreferenced academic category. |
| GET `/members` | Staff | Optional `q` and `status`. Member directory, capped at 200. |
| POST `/members` | Staff | `name`, `email`, `phone`, `role` (student or teacher), optional `rollNumber` and `department`. Requests email enrollment. |
| PUT `/members/:id/status` | Staff, subject to account protections | `status` of `active` or `suspended`. Revokes sessions. |
| DELETE `/members/:id` | Staff, subject to account protections | Archives the account and revokes credentials and sessions. |
| POST `/members/:id/reset` | Chief Librarian | Revokes the current password and sessions and requests a recovery email. |
| GET `/approvals` | Chief Librarian | Pending Co-Librarian profiles |
| GET `/loans` | Staff | Optional `q` and `overdue=true`. Active loans, capped at 200. |
| POST `/loans` | Staff | `bookId`, `memberId`, `issueDate` (YYYY-MM-DD), `requestId` (UUID) |
| POST `/loans/:id/return` | Staff | JSON object with optional `date`. Defaults to today. Returns the loan and fine amount. |
| POST `/loans/:id/renew` | Staff | Renews an eligible loan. |
| GET `/me/loans`, GET `/me/fines` | Own account | Authenticated account’s records |
| GET `/fines` | Staff | Recent fine rows and related loans, capped at 500. |
| POST `/fines/:id/collect` | Staff | `mode` of `cash`, `upi` or `online` |
| GET `/dashboard` | Staff | Statistics, five recent loans and up to 20 overdue loans |
| GET `/announcements` | All active roles | Latest announcements |
| POST `/announcements`, DELETE `/announcements/:id` | Staff | Create with `title`, `body`, `priority` of `NORMAL` or `IMPORTANT`, or remove by ID. |
| GET `/notifications`, GET `/notifications/unread` | All active roles | Own and broadcast notifications, or unread count |
| POST `/notifications/read` | All active roles | `ids` array, up to 200. Only accessible IDs receive a per-account read receipt. |
| POST `/notifications` | Staff | `userId` (UUID or null for broadcast), `title`, `message` |
| GET `/settings` | All active roles | Effective lending rules |
| PUT `/settings` | Staff | Integer `warningDaysBeforeDue` from 0 to 365 |
| GET `/reports/audit` | Staff | Latest 200 audit rows |
| GET `/reports/backup` | Chief Librarian | Consistent operational JSON export of books, member data, loans, fines, settings and announcements |

Staff means Chief Librarian or Co-Librarian. A Co-Librarian cannot reset or manage another Co-Librarian or a pending Co-Librarian request. No participant can deactivate, archive or reset the Chief Librarian through member management. The Chief Librarian approves and rejects Co-Librarian requests via `POST /api/v1/auth/jwt/approvals/:id` with `approve` set to a boolean. Authentication endpoints and cookie handling are documented in the [Phase 4 guide](AUTH_PHASE_4.md). The operational export contains member data and excludes credentials and sessions. It is an export, with full restore still using the separately documented importer format.

## Dependencies and scope

- Existing Supabase Auth, PostgREST queries and RPCs, and Supabase Realtime are guarded rollback code. Vite excludes the Supabase client from the JWT bundle. The staging Node entry point loads the standalone Express app without loading the legacy account adapter. `src/integrations/supabase/`, the guarded frontend calls, `backend/src/app.ts`, `backend/src/config/supabase.ts`, `backend/src/services/supabase-identity.ts`, and the Supabase account repository remain available in rollback mode. Both workspace packages retain the SDK dependency for that mode.
- JWT mode refreshes list data on mutations, tab focus and every 30 seconds while the tab is visible. The notification badge also refreshes immediately after marking a notification read. Socket.IO remains deferred.
- Express supports notification creation and per-account read receipts. Existing reminders supplied in a database snapshot remain visible. The workspace contained no PostgreSQL scheduler definition to migrate. Automated reminder scheduling and operational email delivery remain unverified.
- Body validation and role and ownership checks run on the server. Database credentials, tokens and hashes are excluded from client responses and JSON exports except for the access token issued to its authenticated client. SMTP credentials and JWT secrets stay server-side.
- Book reservations, public catalogue, CSV/PDF exports, JavaScript conversion and production deployment remain outside this phase. Production data has not been modified.

## Modified files in the Phase 5 baseline

- Server routing and business logic are in `backend/src/controllers/library-controller.ts`, `backend/src/routes/library-routes.ts`, `backend/src/services/library-service.ts`, `backend/src/middleware/jwt-session.ts`, `backend/src/routes/jwt-routes.ts`, `backend/src/app-base.ts`, and `backend/src/server.ts`. Account lifecycle changes are in `backend/src/auth/jwt-service.ts`. The MongoDB schema, shared guards, and catalogue, circulation and library repositories were updated.
- Browser changes cover `src/integrations/library-api.ts`, `src/integrations/jwt-auth.ts`, the legacy Supabase adapter, `vite.config.ts`, `src/router.tsx`, `src/lib/ui.tsx`, the existing authenticated routes and the new Academic categories panel in Settings. The Phase 4 staging-only shell is replaced by the existing application shell.
- Test changes cover `backend/tests/mongo/library-http.test.ts`, `backend/tests/account-api.test.ts`, `src/test/jwt-routing.test.tsx`, `src/test/setup.ts`, and `vitest.config.ts`. Phase 5 uses the existing dependencies.
- The verified Phase 4 source archive contains 150 files. SHA-256 is `c92e2c485768709626056accbcfa0e219c0e13cdc4d177b1b673cfbd1e1360d2`.

## Current verification commands

```powershell
node --run lint
node --run test
node --run build
Push-Location backend
node --run test:mongo
Pop-Location
```

The real browser smoke test used Chrome at 1280×800 and 390×844, a same-origin Vite proxy, Express, and an isolated MongoDB replica set. A desktop Chief Librarian signed in, created a title, and issued it. A mobile Student signed in, saw the issued title, and opened the mobile menu. The Chief Librarian then renewed and returned the loan. The test observed no Supabase requests.

| Check | Result |
| --- | --- |
| TypeScript and Git diff checks | Passed |
| Frontend and API regression suite | 44 passed, including route resolution for all 18 URLs and dashboard integration for all four roles |
| MongoDB 8.0.18 isolated integration suite | 24 passed, including 6 Phase 5 REST scenarios plus the Phase 3 and 4 regression suites |
| Node server entry point | Started with isolated MongoDB and no Supabase credentials. Health and academic lookup returned 200, the unauthenticated dashboard returned 401, and the legacy recovery route returned 404. |
| Production-mode frontend builds | Both modes passed. The MERN bundle excluded the Supabase SDK. Vite reported a main-chunk size warning for the rollback build. |
| Desktop and mobile browser smoke | Passed against the real Express API and isolated MongoDB |

The final test runs used `--maxWorkers=1`. The MongoDB run also used `--testTimeout=45000` after the existing migration CLI test timed out under parallel load. Integration email links were captured in memory for synthetic recipients.
