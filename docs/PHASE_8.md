# LibFlow 360 Phase 8

Phase 7 already had Nodemailer recovery mail, private MongoDB notifications, a per-user Socket.IO refresh signal, staff-guarded book routes, and transaction-based circulation and fine calculations. Phase 8 adds a shared mail transport, persistent delivery tracking, scheduled reminders, and book covers through the existing Axios client and Books screen. It keeps the original registration and recovery messages.

The verified Phase 7 backup contains 168 source files. Each archived entry matched its source before changes. It is stored one directory above the application as `libflow360-phase8-source-baseline.zip` with SHA-256 `893ee62351ffb49c2584e721eda069e42f4a24c198dc6221ae460c983577fbd7`.

## Mail and scheduling

Issue, return, and fine payment queue durable email records within their existing circulation transactions. Return confirmations include the fine when one was assessed. The reminder scan uses `warningDaysBeforeDue` and the application’s Asia/Kolkata date. It creates one upcoming and one overdue reminder per loan and due-date revision. A warning window of zero includes books due today. Renewing a book changes its due-date key. The scan locks the loan before writing the reminder, and the reminder and email record commit together. The existing notification change stream refreshes the recipient’s socket. Fines continue to be created upon return by the existing circulation rules.

The scheduler runs an initial scan and checks hourly. It processes pending mail every minute and obsolete covers every five minutes. Mail claims are atomic and expire after five minutes. Failed deliveries retry with exponential delays up to five attempts. A stable message ID accompanies retries. SMTP acceptance and a subsequent process crash can still result in a duplicate email because SMTP and MongoDB do not share a transaction.

| MongoDB location | Phase 8 additions |
| --- | --- |
| `transactions` | Internal `reminderRevision` used to serialize reminder evaluation with circulation changes |
| `email_deliveries` | Deterministic primary key, event kind, borrower and loan references, date and monetary snapshots, status, attempt count, retry or lease deadline, claim UUID, and completion timestamp. Indexed by status and deadline. |
| `books` | Optional `coverAssetId` |
| `book_cover_assets` | Random asset identifier, storage provider, lifecycle state, cleanup deadline, and normalized bytes for MongoDB-backed covers. Indexed by state and cleanup deadline. |

## Book cover API

MERN routes are relative to `/api/v1/library`. Reads require an active JWT session. Mutations additionally require staff permissions and the existing origin and CSRF checks.

| Method and path | Request and result |
| --- | --- |
| `GET /books/:id/cover` | Returns `200` with WebP image data, or `404` for an absent cover. |
| `PUT /books/:id/cover` | Uploads or replaces one multipart field named `cover`. Accepts actual JPEG, PNG, or WebP up to 2 MiB. Returns `200` with the new `coverAssetId`, `400` for malformed multipart/image, `413` for oversized files, or `415` for the wrong request type. |
| `DELETE /books/:id/cover` | Returns `204` and schedules asset cleanup. Repeating the request for a book without a cover returns `204`. |

Multer bounds request files and bytes. Sharp checks and decodes the image, limits pixels, resizes it and re-encodes it as WebP. The backend chooses the asset ID. MongoDB serves as the default cover store whenever Cloudinary settings are blank. Configured Cloudinary assets use authenticated delivery. Replacement and deletion switch the book pointer and retire obsolete assets in one database transaction. Failed or interrupted uploads are recoverable through asset cleanup. Book IDs, stock, loan references, and prior covers during failed replacement are preserved. Existing JSON library exports contain the cover identifier and omit image bytes.

The JWT Books screen displays covers and offers preview, upload, replace, and remove controls for saved books. A new title must be saved before attaching a cover.

## Environment and commands

Use an isolated MongoDB replica set. The existing Vite JWT and backend auth mode settings are unchanged. Put all supporting-service settings in `backend/.env.local`.

| Variable | Purpose |
| --- | --- |
| `LIBFLOW_MAIL_MODE` | `preview` by default. Writes private `.eml` files under the ignored `backend/mail-preview/` directory. Set `smtp` only when real delivery is authorized. |
| `LIBFLOW_SMTP_URL` | Existing SMTP or SMTPS connection string. Required in SMTP mode. |
| `LIBFLOW_MAIL_FROM` | Existing sender address. Required in SMTP mode. |
| `LIBFLOW_CLOUDINARY_CLOUD_NAME`, `LIBFLOW_CLOUDINARY_API_KEY`, `LIBFLOW_CLOUDINARY_API_SECRET` | Optional Cloudinary account credentials. Leave all three blank for MongoDB cover storage. |

## Verification and limits

- Frontend and API regression suite: 50 tests passed.
- Backend authentication and mail unit suite: 15 tests passed.
- MongoDB integration suite on a local isolated replica set: 35 tests passed, including all 6 supporting-service integration tests.
- ESLint completed with no errors and 14 existing React Fast Refresh warnings.
- Vite production build completed. Vite reports the existing main JavaScript bundle exceeds 500 kB after minification.
- Browser smoke checks previously verified cover upload, replacement, mobile refresh and removal against an isolated MongoDB instance. This does not verify an external Cloudinary account or production deployment.

Real SMTP delivery and Cloudinary storage remain unverified until server-side credentials are configured in an authorized staging environment. The default mail mode creates private preview files and does not contact an SMTP provider. No production records were changed.

```powershell
bun install --frozen-lockfile
npm run dev
npm run test -- --maxWorkers=1
npm run build
npm --workspace @libflow/backend run test:mongo -- --maxWorkers=1 --testTimeout=60000
```

Where npm is unavailable, use `node --run dev`, `node --run test`, and `node --run build` from the root and run `node --run test:mongo` from `backend/`. The JavaScript backend starts directly through Node. The scheduled job and SMTP setup are described in [node-cron](https://nodecron.com/scheduling-options.html) and the upload interfaces in [Multer](https://expressjs.com/en/resources/middleware/multer/) and [Cloudinary](https://cloudinary.com/documentation/node_image_and_video_upload).

## Files

- Backend jobs `backend/src/jobs/library-deliveries.js` and `backend/src/jobs/library-scheduler.js`
- Backend services `backend/src/services/library-mail.js`, `backend/src/services/book-covers.js`, and `backend/src/services/cover-storage.js`
- Models and wiring `backend/src/models/supporting-models.js`, `mongo-models.js`, the circulation and catalogue repositories, `backend/src/routes/library-routes.js`, `backend/src/middleware/cover-upload.js`, the JWT config, change stream, and server entry point
- Frontend `frontend/src/components/book-cover.jsx`, `frontend/src/routes/app.books.jsx`, and `frontend/src/integrations/library-api.js`
- Tests `backend/tests/supporting-services.test.js` and `backend/tests/mongo/supporting-services.test.js`
