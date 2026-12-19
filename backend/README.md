# LibFlow 360 Backend

The Express 5 backend is the only active application API. It uses MongoDB and Mongoose, JWT access tokens, rotating HttpOnly refresh cookies, bcrypt, express-validator, Socket.IO, Nodemailer, node-cron, and bounded cover uploads. Supabase clients and routes are not loaded by the running server. Historical migration notes are identified in docs/PHASE_9.md.

## Install and run

Install dependencies from the repository root:

    npm ci

Copy backend/.env.example to backend/.env.local and set the application values for the local environment. SMTP and Cloudinary are optional. Preview mail and MongoDB cover storage are the defaults.

From the repository root:

    npm run dev:api
    npm run start

The first command watches the backend. The second starts the production server without watch mode. In production, build the React application first using npm run build. Express then serves frontend/dist and the API on the same origin. See the root README and docs/PHASE_9.md for complete PowerShell setup and hosting steps.

## API overview

All REST routes use the /api/v1 prefix and JSON error responses shaped as { ok: false, code, message }. Request bodies and query inputs are validated before services run.

| Resource              | Routes                                                                                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Health                | GET /health/live, GET /health/ready, GET /health                                                                                             |
| Authentication        | POST /auth/jwt/register, /login, /refresh, /logout, /recovery, /reset, /password                                                             |
| Identity              | GET /auth/jwt/me, GET /auth/jwt/profiles/:id, GET /auth/jwt/academics                                                                        |
| Co-Librarian approval | GET /auth/jwt/approvals, POST /auth/jwt/approvals/:id                                                                                        |
| Library               | /library/profile, /books, /categories, /members, /approvals, /loans, /fines, /settings, /dashboard, /announcements, /notifications, /reports |
| Covers                | GET, PUT and DELETE /library/books/:id/cover                                                                                                 |

Authentication and account routes are grouped under /auth/jwt. Library resources are grouped under /library.

## Environment and health

The backend loads backend/.env and then backend/.env.local when run by its npm scripts. MongoDB must be a replica set or sharded cluster for transaction support. The browser origin must match the application URL. The Vite development proxy forwards API and Socket.IO traffic.

- /api/v1/health/live indicates the process can answer requests.
- /api/v1/health/ready and /api/v1/health indicate MongoDB readiness.

## Architecture

| Directory        | Responsibility                                                                         |
| ---------------- | -------------------------------------------------------------------------------------- |
| src/config/      | Environment parsing and MongoDB connection                                             |
| src/models/      | Mongoose schemas, indexes and repositories                                             |
| src/auth/        | JWT session and password logic                                                         |
| src/controllers/ | Request input selection and response handling                                          |
| src/routes/      | Authentication and library REST endpoints                                              |
| src/middleware/  | Role/session checks, origin and CSRF, upload validation, request validation and errors |
| src/services/    | Library use cases, email, covers and storage                                           |
| src/realtime/    | Authenticated Socket.IO change streams                                                 |
| src/jobs/        | Reminder and email delivery schedules                                                  |
| scripts/         | MongoDB checks and explicit data migration tools                                       |
| tests/           | API, auth and isolated MongoDB tests                                                   |

The Phase 3 PostgreSQL snapshot importer remains a separate opt-in tool for authorized snapshots. It is not part of application startup and does not connect to Supabase. Phase 9 did not migrate live records or perform a production database cutover.
