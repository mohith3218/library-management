# LibFlow 360

LibFlow 360 is a digital library management system built with React, Vite, Express, MongoDB, Mongoose, JWT, bcrypt, Axios and Socket.IO. The active application uses MongoDB as its source of truth and does not load Supabase services at runtime. Its dark red and black theme, 18 routes, PWA support and four library roles are preserved.

## Requirements

- Node.js 22.18 or newer in the 22.x line, or Node.js 24 or newer
- npm, included with Node.js
- MongoDB Atlas or another MongoDB replica set. Circulation operations require transactions.

## Install and configure (Windows PowerShell)

Run these commands from the directory containing this README:

    npm ci
    if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
    if (!(Test-Path backend/.env.local)) { Copy-Item backend/.env.example backend/.env.local }

Set the application values described in backend/.env.example in backend/.env.local. The database must be a replica set. Mail defaults to preview mode and writes .eml files locally. SMTP and Cloudinary are optional integrations.

For a database that has never had a Chief Librarian, an authorized maintainer can use the one-time server-only enrollment described in [START_HERE.md](START_HERE.md#5-chief-librarian-account). Email setup remains required in email mode, and the existing approval rules apply in both modes.
For environments without an email provider, `LIBFLOW_AUTH_ACTIVATION_MODE=password` enables normal password registration and sign-in while preserving account status and Chief Librarian approval rules. Configure the initial Chief password privately and remove the setup variables after enrollment. Email verification remains available in the default email mode.

## Run locally

    npm run dev

This starts Vite at http://localhost:5173 and Express at http://127.0.0.1:8787. Vite proxies REST API and Socket.IO requests to Express. To use separate terminals, run npm run dev:web and npm run dev:api from the root.

Check process liveness and MongoDB readiness:

    Invoke-RestMethod http://127.0.0.1:8787/api/v1/health/live
    Invoke-RestMethod http://127.0.0.1:8787/api/v1/health/ready

## Build and run the production server

Express serves the built React application, API and Socket.IO from one origin.

    npm run build
    $env:LIBFLOW_API_HOST = "0.0.0.0"
    npm run start

Set the application environment values on the hosting provider. See docs/PHASE_9.md for deployment and operations. A separate Vercel frontend and Render API need a same-origin reverse proxy that forwards /api/v1 and Socket.IO upgrades. That deployment arrangement has not been verified.

## Test, lint and build

    npm test
    npm run test:frontend
    npm run test:backend
    npm run test:mongo
    npm run lint
    npm run build

npm test runs the frontend, backend and isolated MongoDB integration suites. Mongo tests use an ephemeral local replica set and require the MongoDB test binary to be available or downloadable. They never use the configured application database. Do not use production credentials for tests.

## Project structure

| Location         | Purpose                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------ |
| frontend/        | React pages, components, styling, PWA assets, Axios and Socket.IO clients                  |
| backend/src/     | Express server, JWT auth, authorization, routes, services, repositories, Mongoose and jobs |
| backend/scripts/ | MongoDB checks, explicitly authorized snapshot migration and account setup tools           |
| backend/tests/   | API, authentication and isolated MongoDB integration tests                                 |
| shared/          | Small shared API constants                                                                 |
| docs/            | Migration records, database guide and Phase 9 deployment notes                             |

## Data and migration

Existing MongoDB records remain in place. The PostgreSQL snapshot importer is an explicit migration tool and only writes when passed --apply with a separately configured, authorized migration destination. No production database cutover or live student/teacher record migration was performed as part of Phase 9. See docs/DATABASE.md.

## Credits

Original project contributors include P. Dhunesh, P. Mohan and B. Harsha.

## Academic project documentation

The Phase 10 handover includes the 57-page report, code appendix, viva guide, 15-slide presentation, diagrams, screenshots and technical guides. See the [documentation folder](project-documentation/) or download the [complete handover ZIP](docs/LibFlow_360_Phase_10_Documentation.zip).

The [handover completion record](project-documentation/PHASE_10_COMPLETION.md) identifies the original verification scope. The [subsequent verification record](docs/PHASE_10_VERIFICATION.md) contains the latest checks and remaining limitations.

## Windows launch helpers

Read [START_HERE.md](START_HERE.md) and [INSTALL_WINDOWS.md](INSTALL_WINDOWS.md). CHECK_REQUIREMENTS.bat verifies the required Node version, npm and key files in the current project directory. After installing dependencies and completing the local configuration, START_LIBFLOW.bat starts the existing npm development command. See [TROUBLESHOOTING.md](TROUBLESHOOTING.md) for common setup problems.
