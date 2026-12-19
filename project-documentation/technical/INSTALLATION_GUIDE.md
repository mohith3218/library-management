# Installation guide

Requirements are Node 22.18+ in the 22 series or Node 24+, npm and an isolated MongoDB replica set. A standalone MongoDB server cannot support the transaction-based circulation.

From the root in PowerShell:

    npm ci
    if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
    if (!(Test-Path backend/.env.local)) { Copy-Item backend/.env.example backend/.env.local }
    npm run dev

Use the environment templates and approved test settings. Vite defaults to 5173, Express to 8787. Separate commands are npm run dev:web and npm run dev:api. Production commands are npm run build and npm run start.

Validation commands are npm run lint, npm run test:frontend, npm run test:backend, npm run test:mongo and npm test. The Mongo suite uses an ephemeral replica set. Phase 9 npm ci failed with EPERM on workspace links, although a dry run passed. Bun files remain. Source: README.md, package.json, backend/src/config/mongo.js.
