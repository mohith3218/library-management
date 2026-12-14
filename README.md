# LibFlow 360

Digital Library Management System

LibFlow 360 uses React, Vite, React Router DOM, TypeScript and Tailwind CSS v4. Its Express API handles privileged account operations, and Axios connects those operations to the frontend. Supabase still provides browser authentication, the current PostgreSQL library functions and Realtime updates.

## Run locally

Use Node.js 22.18 or newer and Bun. From this project directory, install the exact versions in `bun.lock`.

```sh
bun install --frozen-lockfile
bun run dev
```

The dev command starts Vite and Express together. For account recovery and privileged account operations, copy `.env.example` to `.env.local` and set `SUPABASE_URL` and `LIBFLOW_SERVICE_ROLE_KEY` for the same Supabase project the browser uses. Keep the service-role key on the server. `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are optional public overrides for a different authorized project.

```sh
bun run typecheck
bun run test
bun run build
bun run preview
```

Vite proxies `/api/v1/*` to Express in development and preview. Run `bun run start:api` to start just Express. The health check is `GET /api/v1/health` on port 8787 by default. A production SPA can proxy that prefix to Express or use `VITE_API_BASE_URL` with an explicitly allowed web origin. See the [API reference](backend/README.md) for endpoints and configuration.

The MongoDB repositories and staging importer are documented in the [database guide](backend/DATABASE.md), including the separate replica-set test command. The current application data path still uses Supabase.

## Institution branding

The default identity is LibFlow 360 · Digital Library Management System. To show an institution name or logo in the web interface, set `VITE_INSTITUTION_NAME` or `VITE_INSTITUTION_LOGO_URL` in `.env.local` and rebuild. For a local logo, place the image in `public/` and use its root-relative URL. The app favicon and install manifest use the LibFlow 360 identity.

## Project structure

| Location | Purpose |
| --- | --- |
| `index.html`, `src/main.tsx` | Static HTML and the Vite React entry point |
| `src/router.tsx`, `src/route-layout.tsx`, `src/routes/` | Page URLs, authentication loader, shared layout and existing screens |
| `src/styles.css`, `src/lib/`, `src/components/` | Design tokens, shared UI and application context |
| `src/integrations/supabase/` | Browser Supabase client and Axios account API client |
| `backend/`, `shared/account-api.ts` | Express MVC workspace and shared account request and response types |
| `public/` | App icons, install manifest and offline service worker |
| `src/test/`, `backend/tests/` | Frontend routing and Express integration tests |

## Credits

Original project contributors include P. Dhunesh, P. Mohan and B. Harsha.
