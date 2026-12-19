# LibFlow 360 · MongoDB database and migration

> Historical Phase 3 record. The transitional runtime described below has been superseded by the Phase 9 configuration. See [Phase 9](PHASE_9.md) for current setup and verification status.

Phase 3 supplies the MongoDB data layer alongside the existing Supabase application. Express still defaults to the Supabase repository, and the React screens still use their existing data calls. The Mongoose repositories can run in an isolated database and the Express app accepts an injected account repository for verification. Production switching requires a verified data export, a reconciled staging run, and approval.

## Database relationships

```mermaid
erDiagram
  CATEGORIES ||--o{ BRANCHES : groups
  CATEGORIES ||--o{ ACADEMIC_YEARS : groups
  CATEGORIES o|--o{ USERS : classifies
  BRANCHES o|--o{ USERS : classifies
  ACADEMIC_YEARS o|--o{ USERS : classifies
  USERS ||--o| RECOVERY_CREDENTIALS : enrolls
  USERS ||--o{ TRANSACTIONS : borrows
  BOOKS ||--o{ TRANSACTIONS : circulates
  TRANSACTIONS ||--o| FINES : incurs
  USERS o|--o{ ANNOUNCEMENTS : posts
  USERS o|--o{ NOTIFICATIONS : receives
  USERS ||--o{ NOTIFICATION_READS : marks
  NOTIFICATIONS ||--o{ NOTIFICATION_READS : records
  USERS o|--o{ AUDIT_LOGS : acts
```

| PostgreSQL source | MongoDB storage and identity |
| --- | --- |
| `profiles` and `user_roles` | `users` combines the profile and current role. Its string `_id` is the existing Supabase Auth UUID. The requested role and account status remain separate. Email and non-null institutional IDs have case-insensitive unique indexes. |
| `books` | `books` keeps the original numeric ID as `_id`, title, author, category label and stock. Book category is a text field in the checked-in source. The academic categories are separate. Archiving keeps loan references intact. |
| `categories`, `branches`, `academic_years` | Same collection names and numeric IDs. Branches and years reference their academic category. |
| `transactions`, `v_transactions` | `transactions` preserves numeric IDs and references the book, borrower and issuing staff member. Repository queries obtain display fields through MongoDB references and lookups. Calendar dates are ISO `YYYY-MM-DD` strings. |
| `fines` | `fines` keeps the numeric ID and unique loan link, an exact integer amount in paise, and the existing payment fields. |
| `announcements`, `notifications`, `audit_log` | `announcements`, `notifications`, `audit_logs` keep existing IDs and optional user references. Broadcasts have a null recipient. New read marks use `notification_reads`, keyed by notification and user. The import preserves any existing read flag. |
| `settings` | A `library_settings` singleton converts seven known key/value rows to typed settings. Its initial rules are 15 student days, 30 teacher days, up to three books per borrower, ₹2 per overdue day and one renewal. |
| Supabase Auth and recovery RPCs | Supabase Auth continues to own identity credentials. The migration excludes passwords, sessions and legacy recovery secrets. Mongoose supports fresh recovery enrollment in a separate collection using salted scrypt verification. That enrollment is available through the repository for staging tests. |

Counters allocate new numeric IDs above the imported maximum. The import ledger records the source file digest for repeatability. Imported timestamps keep the original text alongside the queryable MongoDB Date, preserving PostgreSQL sub-millisecond precision. A partial unique index prevents duplicate open loans for a member and book. Issue operations write the borrower record and update stock in a transaction, so concurrent requests cannot independently pass the same borrower limit. Returns, renewals and fine collection group their related updates and audit entries in transactions. The optional issue request UUID also protects a repeated issue request.

The inspected source lacks PostgreSQL DDL, RPC bodies, triggers, RLS policies, and an authorized export. The repositories use the stated rules and the visible contracts. For new renewals, the repository extends the previous due date by the current role’s borrowing period. Confirm legacy renewal eligibility, overdue behavior, RLS, triggers and the historical data before activating the new path.

## Connect Atlas or a local replica set

Run the install once from the application root. The commands below use the backend workspace.

```sh
bun install --frozen-lockfile
cd backend
node --run mongo:check
node --run test:mongo
```

In Atlas, create or select a non-production cluster, create a database user limited to the intended database, allow the backend or test machine’s network address, and copy the **Drivers** connection string. Use `MONGODB_URI` and `MONGODB_DB_NAME` in a server environment or the ignored `backend/.env.local` file. The connection check uses an explicit database name, checks transaction-capable topology, and pings the database without altering documents. Local testing also supports a single-node replica set. [Atlas driver connections](https://www.mongodb.com/docs/atlas/driver-connection/) · [Mongoose connections](https://mongoosejs.com/docs/connections.html) · [MongoDB transactions](https://www.mongodb.com/docs/manual/core/transactions/)

The isolated tests start an official `mongod` replica set on loopback and create temporary databases. The test runner downloads its pinned MongoDB binary on first use. Set `MONGOMS_DOWNLOAD_DIR` for a reusable cache or `MONGOMS_SYSTEM_BINARY` for an existing compatible binary. The normal `node --run test` suite does not need MongoDB. [MongoDB Memory Server quick start](https://typegoose.github.io/mongodb-memory-server/docs/guides/quick-start-guide/)

## Authorized snapshot import

The importer accepts a JSON object with arrays named `profiles`, `user_roles`, `categories`, `branches`, `academic_years`, `books`, `transactions`, `fines`, `announcements`, `notifications`, `audit_log` and `settings`. Use the field names validated by `backend/src/migration/postgres-snapshot.js`. Include every array, even when empty. Use ISO timestamps with explicit offsets, date-only loan dates, and exact decimal rupee amounts. The existing Reports JSON omits required tables and IDs, so it cannot serve as this snapshot. Exporting real records and resolving orphan references require authorized source access. The importer never connects to PostgreSQL.

```sh
node --run mongo:migrate -- 'C:\path\to\authorized-export.json' --dry-run
node --run mongo:migrate -- 'C:\path\to\authorized-export.json' --apply
```

Dry-run opens no database connection. It validates fields, relationships, duplicate IDs and active loans, stock, payment links and the approved library settings. It prints counts without record contents. The initial apply requires the separate server-only `MONGODB_MIGRATION_URI` and `MONGODB_MIGRATION_DB_NAME` and an empty staging target distinct from the application database. An identical snapshot rerun verifies every mapped record and count. Different files, changed targets, existing data and failed validation cause the import to stop. The initial import uses one transaction, so a large export that exceeds cluster limits needs a staged batch design before use. Verify the staging reports and all signed-in workflows before proposing a production cutover. [Mongoose transaction handling](https://mongoosejs.com/docs/transactions.html)
