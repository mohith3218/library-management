# Start here - LibFlow 360 (Windows)

This archive contains the LibFlow 360 MERN source. The packaged Git revision is recorded in MANIFEST.txt. It needs Node.js, npm and your own MongoDB replica set. It contains no database records or preconfigured account credentials.

## 1. Install Node.js

Install Node.js 24.x (recommended) from https://nodejs.org/en/download. The project also supports Node 22.18 or newer in the 22.x series, or Node 24 and newer. npm is included.

Open PowerShell and check:

    node --version
    npm --version

Extract the ZIP and open the LibFlow_360_MERN folder in VS Code. Open a terminal in that folder (the one containing package.json).

## 2. Install the project

    npm ci

The root npm workspace installs both frontend and backend dependencies. Internet access to the npm registry is needed. Do not copy another project's node_modules.

## 3. Prepare your database and local environment

Use your own MongoDB Atlas deployment or a local MongoDB replica set. The application requires replica-set or sharded MongoDB support for transactions and change streams. A standalone MongoDB server is insufficient. Use a new isolated database for a student demonstration. See the official Atlas documentation at https://www.mongodb.com/docs/atlas/tutorial/deploy-free-tier-cluster/ for the hosted option.

Create local environment files from the supplied examples if they do not already exist:

    if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
    if (!(Test-Path backend/.env.local)) { Copy-Item backend/.env.example backend/.env.local }

In backend/.env.local, supply the application-specific values required by the example, including your own MongoDB connection URI, explicit database name and JWT signing secret. The archive deliberately leaves these values blank. Keep the local development address and port specified in the template unless you have a reason to change them. The frontend template normally needs no additional values. Mail preview and MongoDB cover storage are the defaults. SMTP and Cloudinary are optional and require separate configuration.

## 4. Start the application

    npm run dev

Open http://localhost:5173 in your browser. Express uses http://127.0.0.1:8787 by default. From a second terminal you can check the API:

    Invoke-RestMethod http://127.0.0.1:8787/api/v1/health/live
    Invoke-RestMethod http://127.0.0.1:8787/api/v1/health/ready

To stop both development servers, press Ctrl+C in the terminal. You can also double-click START_LIBFLOW.bat from the project folder after completing setup. For separate terminals, use npm run dev:web and npm run dev:api.

## 5. Chief Librarian account

The public registration screen offers Student, Teacher and Co-Librarian accounts. Set `LIBFLOW_AUTH_ACTIVATION_MODE=password` in the private backend environment for normal email-and-password login without email delivery. Existing and new self-registered accounts with a stored password can sign in when their roles and account status allow it; Co-Librarians still need Chief approval. Email addresses in password mode have not been verified. If SMTP is unavailable, email recovery and administrator actions that require an emailed setup or reset link are unavailable.

To enroll the initial Chief Librarian, an authorized maintainer can set `LIBFLOW_BOOTSTRAP_CHIEF=true`, `LIBFLOW_BOOTSTRAP_CHIEF_EMAIL` (an unused address), and `LIBFLOW_BOOTSTRAP_CHIEF_NAME`. For password mode, also set `LIBFLOW_BOOTSTRAP_CHIEF_PASSWORD` to a unique strong password of at least 15 characters and at most 72 UTF-8 bytes, then start the server. For email mode, the Chief must instead complete the emailed setup link; production email-mode enrollment requires SMTP. Existing Chief accounts and previously completed enrollment cause the setup to be skipped. An email already belonging to another account cannot be promoted. After successful setup, remove the initial Chief enrollment variables, including the private password. No default password is supplied.

## 6. Additional commands

    npm run build
    npm run lint
    npm test

Build creates frontend/dist. Once the required backend configuration exists, npm run start serves that build from Express. The MongoDB integration tests use their own temporary replica set and may need to download a MongoDB test executable.

## Verification and known limitations

See docs/PHASE_11_PROGRESS.md for current deployment and authentication verification. The full local regression suite passed 137 tests across the frontend, backend and isolated MongoDB databases, including password-only enrollment and sign-in. The production build passed and lint reported zero errors and one existing Fast Refresh warning. The earlier public MERN deployment was verified for API connectivity and registration acknowledgements; the updated password-only deployment and initial Chief enrollment require live verification. This package can be used for local development and evaluation.

Original contributors: P. Dhunesh, P. Mohan and B. Harsha.

For the full Windows checklist see INSTALL_WINDOWS.md and TROUBLESHOOTING.md. Run CHECK_REQUIREMENTS.bat before launching.
