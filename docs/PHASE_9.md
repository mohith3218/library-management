# LibFlow 360 Phase 9

## Scope and status

Phase 9 prepares a standalone MERN application, npm workspaces and a same-origin hosting configuration. The current work is not fully verified. See PHASE_9_PROGRESS.md for the checklist and actual results.

The active application uses the Express and MongoDB implementation. The Phase 8 source and the Supabase rollback source were archived outside the repository. The old PostgreSQL migration tools remain available for explicitly authorized work. No production records were moved or deleted.

## Project layout

    libflow-360/
      frontend/          React, Vite, styles, assets and PWA
      backend/           Express, Mongoose, services, jobs and tests
      shared/            Shared API and realtime constants
      docs/              Migration records and deployment notes
      package.json       npm workspace scripts
      package-lock.json  npm lockfile
      render.yaml        Render blueprint
      README.md          Local setup

## Changes

- The server starts the MongoDB-backed application and can serve the built React application from frontend/dist.
- Liveness is available at /api/v1/health/live and readiness at /api/v1/health/ready.
- The frontend uses the existing API and Socket.IO paths. React page routes have a server fallback.
- Unused frontend scaffolding and direct dependencies were removed after checking the import graph. The full list is in PHASE_9_REMOVED_FILES.md. PHASE_9_FILES.md lists all changed files.
- Generic date and display helpers were separated from React components. Issue-date display and return fine rendering were corrected.
- The npm lockfile was generated using the existing dependency metadata. A dry run passed, but a real clean installation remains unverified.

## Local commands

Run these from the project root in PowerShell.

    npm ci
    if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
    if (!(Test-Path backend/.env.local)) { Copy-Item backend/.env.example backend/.env.local }
    npm run dev

Set the application values in the backend environment file for your own isolated MongoDB replica set. Use the templates as the reference for supported settings.

    npm run build
    npm run lint
    npm test

Separate processes can be started with npm run dev:web and npm run dev:api. The production server can be started with npm run start after building the frontend.

## Render preparation

The root render.yaml describes one Node web service. It builds the React assets, starts Express and uses the readiness endpoint for service health. Automatic deploys are disabled. The file has not been deployed or tested on Render.

1. Verify the npm installation and application tests locally using an isolated database.
2. In Render, review the blueprint or create a Node web service from the intended repository and branch. Creating a service or deploying it requires separate approval.
3. Use the root directory. The build command is npm ci --include=dev && npm run build. The start command is npm run start.
4. Configure the application environment values from backend/.env.example in the hosting environment. Use a MongoDB Atlas replica set for transactions and change streams. Render supplies the service port.
5. Review the readiness path /api/v1/health/ready and the same-origin application URL. Verify page refreshes, API responses, Socket.IO connections and scheduled jobs in an approved staging environment.
6. MongoDB-backed book covers persist with the database. Optional mail and Cloudinary integrations require their own external service configuration and verification.

The service is intended to use the provider's HTTPS endpoint. No public deployment, Atlas provisioning, SMTP connection or Cloudinary connection was performed.

Render reference material is available in the [Blueprint specification](https://render.com/docs/blueprint-spec) and [Node.js version guide](https://render.com/docs/node-version).

## Separate frontend hosting

The preferred configuration serves the frontend and API from the same Express origin. A separate Vercel frontend requires an equivalent proxy for /api/v1 and Socket.IO, including WebSocket upgrades, plus React Router fallback. This arrangement has not been verified. The Vercel [Vite documentation](https://vercel.com/docs/frameworks/frontend/vite) describes its build settings.

## Limitations

- A real clean npm installation was blocked by local permissions and unavailable registry access. Bun files remain until it succeeds.
- The complete post-change test suite, browser walkthrough and standalone feature parity are still unverified.
- Security-specific hardening and verification remain incomplete.
- Real SMTP and Cloudinary connectivity, hosting behavior and production cutover remain unverified.
- The current lint result contains one Fast Refresh warning.
- Phase 10 has not started. No push, merge or public deployment was performed.
