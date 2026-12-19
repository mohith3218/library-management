# Database design

Source revision 539bf0af0330b9a4ac8b9e28b2b9a5245bfd1023 on phase-9-finalization.

MongoDB is authoritative. Mongoose registration is in backend/src/models/mongo-models.js and supporting-models.js. The library data dictionary was extracted from disconnected Mongoose schemas. Account-session internals are outside this data dictionary.

Numeric IDs are retained. User references are UUID strings. Monetary amounts are paise. Calendar days are YYYY-MM-DD.

## users

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| _id | String | Yes | — | — | — |
| name | String | Yes | — | — | max length 320 |
| email | String | Yes | — | — | max length 320 |
| phone | String | No | null | — | max length 1000 |
| rollNumber | String | No | null | — | max length 1000 |
| department | String | No | null | — | max length 1000 |
| categoryId | Number | No | null | Category | min 1 |
| branchId | Number | No | null | Branch | min 1 |
| yearId | Number | No | null | AcademicYear | min 1 |
| session | String | No | null | — | max length 1000 |
| avatar | String | No | null | — | max length 1000 |
| pictureVisibility | String | No | null | — | max length 1000 |
| dailyLimitMinutes | Number | No | null | — | min 0 |
| quietHoursEnabled | Boolean | No | null | — | — |
| monthlyReadingGoal | Number | No | null | — | min 0 |
| status | String | Yes | — | — | enum active, pending, suspended |
| archivedAt | Date | No | null | — | — |
| role | String | No | null | — | enum student, teacher, co_librarian, librarian |
| requestedRole | String | No | null | — | enum student, teacher, co_librarian, librarian |
| mustChangePassword | Boolean | Yes | false | — | — |
| loanRevision | Number | Yes | 0 | — | min 0 |
| createdAt | Date | Yes | Generated | — | — |
| sourceTimestamp | String | No | — | — | max length 64 |

Indexes

- email 1 (unique)
- rollNumber 1 (unique) (partial)
- status 1, role 1, name 1

## books

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| _id | Number | Yes | — | — | min 1 |
| title | String | Yes | — | — | max length 320 |
| author | String | Yes | — | — | max length 320 |
| category | String | No | null | — | max length 1000 |
| totalCopies | Number | Yes | — | — | min 1 |
| availableCopies | Number | Yes | — | — | min 0 |
| coverAssetId | String | No | — | — | — |
| archivedAt | Date | No | null | — | — |
| createdAt | Date | Yes | Generated | — | — |
| sourceTimestamp | String | No | — | — | max length 64 |

Indexes

- archivedAt 1, title 1
- archivedAt 1, category 1, title 1

## book_cover_assets

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| _id | String | No | — | — | — |
| storage | String | Yes | — | — | enum mongo, cloudinary |
| state | String | Yes | — | — | enum pending, active, obsolete |
| data | Buffer | No | — | — | — |
| cleanupAt | Date | No | — | — | — |

Indexes

- state 1, cleanupAt 1

## email_deliveries

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| _id | String | No | — | — | — |
| kind | String | Yes | — | — | enum issued, returned, upcoming, overdue, fine-paid |
| userId | String | Yes | — | — | — |
| loanId | Number | Yes | — | — | — |
| dueDate | String | No | — | — | — |
| returnedOn | String | No | — | — | — |
| amountPaise | Number | No | — | — | — |
| status | String | No | queued | — | enum queued, sending, sent, previewed, failed, skipped |
| attempts | Number | No | 0 | — | — |
| nextAttemptAt | Date | No | Generated | — | — |
| claim | String | No | — | — | — |
| completedAt | Date | No | — | — | — |

Indexes

- status 1, nextAttemptAt 1

## categories

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| _id | Number | Yes | — | — | min 1 |
| name | String | Yes | — | — | max length 320 |

Indexes

MongoDB primary key index.

## branches

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| _id | Number | Yes | — | — | min 1 |
| categoryId | Number | Yes | — | Category | min 1 |
| name | String | Yes | — | — | max length 320 |
| code | String | Yes | — | — | max length 320 |
| active | Boolean | Yes | true | — | — |

Indexes

- categoryId 1, active 1, name 1

## academic_years

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| _id | Number | Yes | — | — | min 1 |
| categoryId | Number | Yes | — | Category | min 1 |
| yearNumber | Number | Yes | — | — | min 1 |
| label | String | Yes | — | — | max length 320 |

Indexes

- categoryId 1, yearNumber 1

## transactions

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| _id | Number | Yes | — | — | min 1 |
| bookId | Number | Yes | — | Book | min 1 |
| memberId | String | Yes | — | User | — |
| createdBy | String | No | null | User | — |
| issueDate | String | Yes | — | — | — |
| dueDate | String | Yes | — | — | — |
| returnDate | String | No | null | — | — |
| renewCount | Number | Yes | 0 | — | min 0, max 1 |
| reminderRevision | Number | No | — | — | min 0 |
| status | String | Yes | — | — | enum issued, returned |
| requestId | String | No | — | — | — |
| createdAt | Date | Yes | Generated | — | — |
| sourceTimestamp | String | No | — | — | max length 64 |

Indexes

- bookId 1, memberId 1 (unique) (partial)
- requestId 1 (unique) (sparse)
- memberId 1, status 1, issueDate -1
- status 1, dueDate 1
- createdAt -1

## fines

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| _id | Number | Yes | — | — | min 1 |
| transactionId | Number | Yes | — | Transaction | min 1, unique |
| amountPaise | Number | Yes | — | — | min 0 |
| paid | Boolean | Yes | false | — | — |
| paymentMode | String | No | null | — | enum cash, upi, online |
| paidAt | Date | No | null | — | — |
| sourceTimestamp | String | No | — | — | max length 64 |
| collectedBy | String | No | null | User | — |

Indexes

- transactionId 1 (unique)
- paid 1, paidAt -1

## announcements

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| _id | Number | Yes | — | — | min 1 |
| title | String | Yes | — | — | max length 320 |
| body | String | Yes | — | — | max length 20000 |
| priority | String | Yes | — | — | enum NORMAL, IMPORTANT |
| postedBy | String | No | null | User | — |
| postedAt | Date | Yes | Generated | — | — |
| sourceTimestamp | String | No | — | — | max length 64 |

Indexes

- postedAt -1

## notifications

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| _id | Number | Yes | — | — | min 1 |
| userId | String | No | null | User | — |
| title | String | Yes | — | — | max length 320 |
| message | String | Yes | — | — | max length 20000 |
| read | Boolean | Yes | false | — | — |
| createdAt | Date | Yes | Generated | — | — |
| sourceTimestamp | String | No | — | — | max length 64 |

Indexes

- userId 1, createdAt -1

## notification_reads

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| notificationId | Number | Yes | — | Notification | min 1 |
| userId | String | Yes | — | User | — |
| readAt | Date | Yes | Generated | — | — |
| _id | ObjectId | No | — | — | — |

Indexes

- notificationId 1, userId 1 (unique)
- userId 1, notificationId 1

## audit_logs

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| _id | Number | Yes | — | — | min 1 |
| actor | String | No | null | User | — |
| action | String | Yes | — | — | max length 320 |
| details | String | No | null | — | max length 20000 |
| createdAt | Date | Yes | Generated | — | — |
| sourceTimestamp | String | No | — | — | max length 64 |

Indexes

- createdAt -1

## library_settings

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| _id | String | Yes | — | — | enum library |
| studentBorrowDays | Number | Yes | 15 | — | min 1, max 365 |
| teacherBorrowDays | Number | Yes | 30 | — | min 1, max 365 |
| maxBooksPerStudent | Number | Yes | 3 | — | min 1, max 3 |
| maxBooksPerTeacher | Number | Yes | 3 | — | min 1, max 3 |
| warningDaysBeforeDue | Number | Yes | 2 | — | min 0, max 365 |
| dailyFinePaise | Number | Yes | 200 | — | min 0, max 1000000 |
| maxRenewals | Number | Yes | 1 | — | min 0, max 1 |

Indexes

MongoDB primary key index.

## library_counters

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| _id | String | Yes | — | — | — |
| value | Number | Yes | — | — | min 0 |

Indexes

MongoDB primary key index.

## migration_runs

| Field | Type | Required | Default | Reference | Constraints |
| --- | --- | --- | --- | --- | --- |
| _id | String | Yes | — | — | enum postgres-initial-v1 |
| digest | String | Yes | — | — | max length 320 |
| appliedAt | Date | Yes | Generated | — | — |

Indexes

MongoDB primary key index.

## Relationships and consistency

Book validation checks stock. Loan date and return state are consistent. The partial unique index disallows duplicate active member/title loans. A fine links uniquely to a transaction. Notifications have per-member reads. Cover assets track lifecycle. Email records track delivery.
