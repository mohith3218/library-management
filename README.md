# LibFlow 360

LibFlow 360 is a digital library management system. The frontend uses React, JSX, Vite, React Router, and Tailwind CSS. The backend uses JavaScript, Node.js, Express, MongoDB, Mongoose, JWT, and bcrypt. Axios connects the two workspaces. Supabase remains available as a rollback mode.

## Install and configure on Windows

Use Node.js 22.18+ in the 22 series or Node.js 24+, and Bun for the pinned dependency install. Open PowerShell in the directory containing this README.

```powershell
bun install --frozen-lockfile
if (!(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env.local }
if (!(Test-Path backend/.env.local)) { Copy-Item backend/.env.example backend/.env.local }
```

- For isolated MERN staging, set `VITE_AUTH_MODE=jwt` in `frontend/.env.local` and `LIBFLOW_AUTH_MODE=jwt` in `backend/.env.local`. Set `LIBFLOW_AUTH_ORIGIN=http://localhost:5173` and configure an isolated MongoDB replica set. The default preview mail mode saves local `.eml` files and book covers use MongoDB. [MERN staging guide](docs/LIBRARY_PHASE_5.md) · [Phase 8 configuration](docs/PHASE_8.md)
- For Supabase rollback, set both mode switches to `supabase`. Set the authorized Supabase URL and service-role key in `backend/.env.local`. Set the matching public browser overrides in `frontend/.env.local` when using a different project than the frontend default. [Rollback API guide](backend/README.md)

The backend loads `backend/.env` followed by `backend/.env.local`. Keep database credentials, JWT secrets, SMTP credentials, and service-role keys there or inject them into the backend process. If upgrading an existing checkout, move your local Vite settings from the root env file to `frontend/.env.local`.

## Run locally

```powershell
node --run dev
```

With npm available, `npm run dev` runs the same script after installation. To use separate terminals, run `node --run dev:web` and `node --run dev:api` from the project root. For Express without watch mode, run `node --run start:api`.

Open `http://localhost:5173`. Vite proxies `/api/v1` to Express on `127.0.0.1:8787`. For a different Express port, set `LIBFLOW_API_PROXY_TARGET` in `frontend/.env.local`. Open the exact browser origin configured for JWT mode.

In MERN mode the same proxy handles `/socket.io` WebSocket upgrades. Live updates use MongoDB change streams and JWT-authenticated connections. [Phase 7 event and proxy documentation](docs/PHASE_7.md)

```powershell
Invoke-RestMethod http://127.0.0.1:8787/api/v1/health
node --run lint
node --run test
node --run build
Push-Location backend
node --run test:mongo
Pop-Location
```

`node --run build` emits the frontend to `frontend/dist/`. Use `node --run preview` to run the build with Express. For local JWT preview, match `LIBFLOW_AUTH_ORIGIN` to the preview URL, usually `http://localhost:4173`. [MongoDB testing and migration guide](docs/DATABASE.md)

## Project structure

| Location | Purpose |
| --- | --- |
| `frontend/src/`, `frontend/public/` | React entry point, pages, components, hooks, styling, and PWA assets |
| `frontend/vite.config.js`, `frontend/vitest.config.js` | Frontend build and repository regression test configuration |
| `backend/src/server.js`, `backend/src/` | Native Node.js entry point, Express routes, services, authentication, and Mongoose repositories |
| `backend/scripts/`, `backend/tests/` | Database tools and integration tests |
| `shared/account-api.js` | Shared public API prefix |
| `docs/` | Migration reports, setup guides, and Phase 6 file inventory |

## Branding

The default identity is LibFlow 360. The existing optional institution settings use `VITE_INSTITUTION_NAME` and `VITE_INSTITUTION_LOGO_URL` in `frontend/.env.local`. Local images can be placed in `frontend/public/` and referenced by a root-relative URL.

## Credits

Original project contributors include P. Dhunesh, P. Mohan and B. Harsha.
