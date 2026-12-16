# LibFlow 360 Phase 7

MERN mode now uses Socket.IO for live updates. The React app uses one connection per signed-in tab, and the Express API shares its HTTP server with Socket.IO. The server publishes refresh signals from committed MongoDB change-stream records. Pages fetch the current, authorized data from the existing REST endpoints.

Supabase Realtime remains in the Supabase rollback integration. Before this phase, the rollback hook subscribed to `books`, `transactions`, `fines`, `announcements`, and `notifications`. MERN mode used periodic refreshes for those pages. MERN builds now exclude the Supabase client and Realtime adapter.

## Local setup on Windows

Use Node.js 22.18+ in the 22 series or Node.js 24+. Install the versions in the Bun workspace lockfile and configure the isolated MERN environment. [Setup and environment guide](../README.md)

```powershell
bun install --frozen-lockfile
npm run dev
```

Set `VITE_AUTH_MODE=jwt` in `frontend/.env.local` and `LIBFLOW_AUTH_MODE=jwt` in `backend/.env.local`. Set `LIBFLOW_AUTH_ORIGIN=http://localhost:5173` for the default development URL. Configure the backend with an isolated MongoDB replica set and the existing staging auth settings. This phase adds no environment secrets.

```powershell
npm run test -- --maxWorkers=1
npm run lint
npm run build
npm --workspace @libflow/backend run test:mongo -- --maxWorkers=1 --testTimeout=45000
```

Where npm is unavailable, use `node --run dev`, `node --run test`, `node --run lint`, and `node --run build` from the root. Run `node --run test:mongo` from `backend/`. Vite development and preview proxy `/socket.io` to the same backend as `/api/v1`. A separate reverse proxy must forward that path and WebSocket upgrades when used. Set the existing JWT origin to the exact preview URL if using preview. [Socket.IO reverse proxy guide](https://socket.io/docs/v4/reverse-proxy/)

## Socket contract

- Path `/socket.io`, default namespace. The client supplies the existing access token through the handshake `auth.token` field. Browser origins are checked at transport admission. Native connections without an Origin header still require a valid JWT and active session. [Socket.IO middleware](https://socket.io/docs/v4/middlewares/) · [Socket.IO CORS](https://socket.io/docs/v4/handling-cors/)
- The server reads the member ID and current role from the existing JWT session and MongoDB. It assigns library, staff, Chief Librarian, individual member, and session rooms as appropriate.
- The server sends `library:changed` with a payload such as `{ "topics": ["books"] }`. The payload contains topic names only. Application events received from clients disconnect the sender. Writes and reads go through REST.
- The server revalidates authorization before delivering a signal. JWT expiry closes the connection. Session deletion and account suspension invalidate matching sockets through the change stream. A 30-second sweep covers authorization changes with no relevant stream event.
- The browser reconnects after a transport failure, can refresh an expired access token through the existing JWT flow, and reloads active data once connected. Focus refresh and a 30-second fallback remain available while the live connection is down. The PWA service worker bypasses socket traffic.

| Topic | Trigger | Recipients |
| --- | --- | --- |
| `books` | Catalogue and stock changes, including issue and return | Signed-in library users |
| `transactions` | Issue, renewal, return | Staff and the affected borrower |
| `fines` | Fine creation and payment | Staff and the affected borrower |
| `notifications` | Notification or read receipt | Intended recipient, or signed-in users for broadcast notifications |
| `announcements` | Published, changed, or deleted announcements | Signed-in library users |
| `members` | Account or profile change | Staff |
| `approvals` | Account change affecting the approval view | Chief Librarian |
| `profile` | Own account or profile change | Affected account while authorized |
| `audit` | Administrative audit changes | Staff |
| `settings`, `academics` | Library rules and academic categories or lookups | Signed-in library users |

Dashboard refreshes use the catalogue, transaction, fine, member, and announcement topics as applicable.

## Source and backup

The backend runs the Socket.IO server and change stream under `backend/src/realtime/`. The existing JWT service and native Node entry point now supply socket identity and lifecycle. The frontend transport lives in `frontend/src/integrations/library-socket.js`, with shared subscription handling in `frontend/src/lib/ui.jsx`. The shell, dashboards, approvals, members, reports, notifications, and academic screens use the authorized subscriptions. The Supabase rollback adapter lives in `frontend/src/integrations/supabase/realtime.js`.

Other changes cover `shared/realtime.js`, frontend Vite and PWA configuration, the two workspace manifests and Bun lockfile, the frontend JWT route fixture, and `backend/tests/mongo/realtime.test.js`. Socket.IO and Socket.IO Client are locked at 4.8.4.

The verified Phase 6 source archive includes 161 files. It is stored one directory above the application as `libflow360-phase7-source-baseline.zip`. Each entry matched its source file. SHA-256 is `af800d9090ebf0d820a8554c1308fdf5d832457027585be5d9f9877ab661cca2`.

## Verification

| Check | Result |
| --- | --- |
| Existing frontend and API tests | 46 passed |
| Isolated MongoDB suite | 29 passed on MongoDB 8.0.18, including 24 existing tests and 5 Socket.IO tests |
| Socket.IO security and delivery | Covered unauthorized origins and tokens, client event rejection, role and individual routing, committed updates, rollback, expiry, revocation, suspension, and reconnect |
| Production builds | MERN and Supabase rollback passed. The MERN bundle excluded the Supabase SDK and Realtime adapter. |
| Browser sessions | Separate Chrome contexts at 1280×800 and 390×844 received book and stock changes without reloading. After a backend restart, the mobile session reconnected, fetched a missed update, and displayed its own loan. The PWA was active. |
| ESLint | Zero errors and 14 Fast Refresh warnings |

The browser used a local production build, WebSocket proxy, and synthetic records. No Supabase requests were observed. The rollback build retained a Vite chunk-size warning. The host had Node.js and Bun but no npm executable, so verification used the equivalent `node --run` commands.

## Operational limits

Live updates require a MongoDB replica set or sharded deployment with change-stream access. This phase uses one stream per backend instance and process-local socket rooms. Load-balanced rollout and hosted proxy topology were outside isolated verification. Reconnects reconcile from REST snapshots because these refresh signals have no durable per-client replay. Existing live SMTP delivery and reminder scheduling remain unverified. Production records and deployment were outside this phase.
