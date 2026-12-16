# Routes

React Router DOM maps each URL explicitly in [router.jsx](../router.jsx). The route components in this directory keep their existing filenames. The `/app` parent loader checks the configured JWT or Supabase session, and the app shell checks the member's profile, role and password-change status before rendering the nested page.

- Public pages use `/`, `/login`, `/register` and `/forgot`.
- The dashboard is the index page of the `/app` layout. The rest of the library screens preserve their `/app/*` paths.
- The router supplies per-page titles and descriptions to the shared root layout.
