# API reference

Source revision 539bf0af0330b9a4ac8b9e28b2b9a5245bfd1023 on phase-9-finalization.

Base path /api/v1/library. Staff means Chief or Co-Librarian. Active means an active account session. Sources are backend/src/routes/library-routes.js, controllers/library-controller.js and services/library-service.js.

| Method | Library path | Role | Input | Success |
| --- | --- | --- | --- | --- |
| GET | /profile | Active | None | Profile object |
| PUT | /profile | Active | name, phone, avatar, pictureVisibility, monthlyReadingGoal | 204 |
| POST | /profile/close | Active | Account confirmation | 204 |
| GET | /books | Active | q?, page?, pageSize? | results, total |
| POST | /books | Staff | title, author, category?, totalCopies | 204 |
| PUT | /books/:id | Staff | title, author, category?, totalCopies | 204 |
| DELETE | /books/:id | Staff | Numeric ID | 204 |
| GET | /books/:id/cover | Active | Numeric ID | WebP or 404 |
| PUT | /books/:id/cover | Staff | Multipart cover | Cover asset result |
| DELETE | /books/:id/cover | Staff | Numeric ID | 204 |
| GET | /academics | Active | None | Academic data |
| POST | /categories | Staff | name | 204 |
| PUT | /categories/:id | Staff | name | 204 |
| DELETE | /categories/:id | Staff | Numeric ID | 204 |
| GET | /members | Staff | q?, status? | Profile array |
| POST | /members | Staff | name, email, phone, role, rollNumber?, department? | 204 |
| PUT | /members/:id/status | Staff | status: active or suspended | 204 |
| DELETE | /members/:id | Staff | Member UUID | 204 |
| POST | /members/:id/reset | Chief | Member UUID | 204 |
| GET | /approvals | Chief | None | Profile array |
| GET | /loans | Staff | q?, overdue? | Loan array |
| GET | /me/loans | Active | None | Own loans |
| POST | /loans | Staff | bookId, memberId, issueDate, requestId | Loan view |
| POST | /loans/:id/return | Staff | date? | Loan and fine result |
| POST | /loans/:id/renew | Staff | Numeric ID | 204 |
| GET | /fines | Staff | None | Fine array |
| GET | /me/fines | Active | None | Own fines |
| POST | /fines/:id/collect | Staff | mode: cash, upi, online | 204 |
| GET | /dashboard | Staff | None | stats, recent, overdue |
| GET | /announcements | Active | None | Announcement array |
| POST | /announcements | Staff | title, body, priority | 204 |
| DELETE | /announcements/:id | Staff | Numeric ID | 204 |
| GET | /notifications | Active | None | Notification array |
| GET | /notifications/unread | Active | None | count |
| POST | /notifications/read | Active | ids array | count |
| POST | /notifications | Staff | userId or null, title, message | 204 |
| GET | /settings | Active | None | Library settings |
| PUT | /settings | Staff | warningDaysBeforeDue | 204 |
| GET | /reports/audit | Staff | None | Activity data |
| GET | /reports/backup | Chief | None | JSON backup |

## Health

GET /api/v1/health/live returns status. GET /api/v1/health/ready and /api/v1/health report readiness and use 503 when unavailable. Source backend/src/app-base.js.

## Account operations

The registered route group is /api/v1/auth/jwt. The backend README lists POST register, login, refresh, logout, recovery, reset, password, and GET me, profiles/:id, academics. GET approvals and POST approvals/:id manage staff approval. Detailed account request and error contracts have not been independently verified in Phase 10.

## Result conventions

JSON reads and selected circulation mutations return payloads. Other mutations return 204. Errors use ok, code and message. Circulation examples include INVALID_DATE (400), LOAN_NOT_FOUND (404), BORROW_LIMIT (409), ALREADY_BORROWED (409), OUT_OF_STOCK (409), RENEWAL_UNAVAILABLE (409), FINE_ALREADY_PAID (409) and STOCK_INCONSISTENT (409). Upload errors may include 413 and 415.
