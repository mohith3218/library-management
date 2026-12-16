# LibFlow 360 API

For the Phase 3 MongoDB models, Atlas setup, isolated test suite and staging importer, see the [database guide](../docs/DATABASE.md).

This JavaScript workspace runs Express 5. JWT mode provides scheduled loan reminders, a persistent email outbox, and authenticated book-cover endpoints. The account endpoints below apply to Supabase rollback mode. [MERN staging guide](../docs/LIBRARY_PHASE_5.md) · [Phase 8 supporting services and API](../docs/PHASE_8.md)

## Run

Install from the application root with `bun install --frozen-lockfile`. Use Node.js 22.18+ in the 22 series or Node.js 24+. Copy `backend/.env.example` to `backend/.env.local` for local backend settings. The backend commands load `backend/.env` followed by `backend/.env.local`. For Supabase rollback, set `SUPABASE_URL` and `LIBFLOW_SERVICE_ROLE_KEY` for the authorized project. Optionally set `SUPABASE_PUBLISHABLE_KEY` for password confirmation.

Run these commands from the application root to start Express directly.

```powershell
Set-Location backend
node --run dev
```

Use `node --run start` from `backend/` to run without file watching. From the project root, `node --run dev` starts both servers and `node --run start:api` starts Express alone. Express listens on loopback port 8787 by default. Vite proxies `/api/v1/*` to Express in dev and preview. For a separate-origin Supabase rollback deployment, set the frontend `VITE_API_BASE_URL` to the absolute API URL including `/api/v1` and add the frontend origin to the backend `LIBFLOW_ALLOWED_ORIGINS`. JWT uses a same-origin proxy.

Set `LIBFLOW_API_PROXY_TARGET` in the frontend env file if the API listens on a different origin. The backend reads `LIBFLOW_API_HOST` and `PORT`. Set `LIBFLOW_TRUST_PROXY_HOPS` only when the backend is reachable exclusively through that many trusted proxies. Recovery rate limiting uses in-process state. Configure a shared store before scaling multiple API instances.

## Endpoints

All paths are relative to `/api/v1`. Protected requests send `Authorization: Bearer <Supabase access token>`. Requests with a body use `Content-Type: application/json`. The server validates and only uses declared fields. Passwords, recovery data and access tokens are excluded from application logs.

| Method and path | Access | Input | Successful response |
| --- | --- | --- | --- |
| `GET /health` | Public | None | `200` with `status` and `service`. Checks the API process and does not make an upstream request. |
| `POST /auth/recovery/question` | Public, rate-limited | `identifier` (email or legacy member identifier) | `200` with `question`, which may be null |
| `POST /auth/recovery/reset` | Public, rate-limited | `identifier`, `pin`, `answer`, `phone`, `branch`, `newPassword` | `200` with `ok: true` |
| `POST /members` | Active staff | `name`, `email`, `phone`, `password`, `role` (student or teacher). Optional `roll_number`, `department`, `category_id`, `branch_id`, `year_id`, `session`. | `201` with `ok: true` and `userId` |
| `DELETE /members/:memberId` | Active staff | Supabase user UUID in the path | `200` with `ok: true` |
| `POST /members/:memberId/password-reset` | Active staff | Supabase user UUID in the path | `200` with `ok: true` and a temporary password. The response is marked `no-store`. |
| `POST /account/deletion` | Active signed-in member or eligible staff member | Current `password` | `200` with `ok: true` |

The two recovery endpoints share a limit of 10 requests per client IP in 15 minutes. Staff means Chief Librarian or an active Co-Librarian. Pending and suspended profiles or profiles with a forced password change cannot perform protected actions. Staff member actions protect the Chief Librarian account and prevent staff from targeting themselves. Self-deletion reconfirms both the password and the authenticated user ID.

Errors use `{ "ok": false, "code": "...", "message": "..." }`. Common statuses are `400` for invalid data, `401` for missing or invalid authentication, `403` for access restrictions, `404` for an unknown route, `409` for a duplicate member, `413` for an oversized request, `415` for an unsupported payload, `422` for a rejected recovery or account operation, `429` for a rate limit and `503` for an unavailable dependency.

## Code layout and database boundary

| Directory | Responsibility |
| --- | --- |
| `src/config/` | Environment parsing and server-side Supabase client initialization |
| `src/models/` | Mongoose models and repository implementations, including the Supabase rollback adapter |
| `src/controllers/` | HTTP response handling and selection of validated inputs |
| `src/routes/` | REST resource and action routes |
| `src/middleware/` | Authentication, roles, origin handling, validation and errors |
| `src/services/` | Account use cases and the separate Supabase Auth identity adapter |
| `src/utils/` | Safe public error type |
| `tests/` | Integration tests that run Express and a local Supabase HTTP fixture |

The account repository has both Supabase and Mongoose implementations. Supabase Auth identity methods live in a separate service. Rollback mode uses the Supabase repository and the existing PostgreSQL recovery functions.

Writing a Supabase Auth password and updating its PostgreSQL profile are separate requests. Staff resets set the forced-change flag first, so a failed flag write leaves the password alone. If the later password update fails, the forced-change flag can remain set.
