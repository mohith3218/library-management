# Install LibFlow 360 on Windows

1. Install Node.js 24.x from [nodejs.org](https://nodejs.org/en/download). Node 22.18+ in the 22.x series and Node 24+ satisfy the package engine.
2. Extract the source ZIP. Open the LibFlow_360_MERN directory in VS Code. Its root contains package.json and package-lock.json.
3. Run CHECK_REQUIREMENTS.bat or open PowerShell in the root and run node --version and npm --version.
4. Install dependencies from the root using npm ci. It installs both workspaces.
5. Follow START_HERE.md to configure your own approved MongoDB replica set and local environment. A standalone MongoDB server is insufficient for transactions and change streams.
6. Copy the examples only if the files are missing.

    if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
    if (!(Test-Path backend/.env.local)) { Copy-Item backend/.env.example backend/.env.local }

The backend needs its own configured database and application environment values. Keep actual credentials outside source control. Mail preview and MongoDB book-cover storage are the defaults. SMTP and Cloudinary are optional.

7. Double-click START_LIBFLOW.bat or run npm run dev. Open http://localhost:5173. Press Ctrl+C to stop.

Other commands from the root:

    npm run dev:web
    npm run dev:api
    npm run build
    npm run lint
    npm test

Express defaults to http://127.0.0.1:8787. Liveness is /api/v1/health/live and readiness is /api/v1/health/ready. The npm test command includes the isolated Mongo integration suite, which may need to download the MongoDB test binary.

A new empty database does not ship with an administrator. An authorized maintainer must handle initial Chief Librarian provisioning, which has not been independently verified. Student, Teacher and Co-Librarian registration screens exist. Public deployment remains pending its quality checks.
