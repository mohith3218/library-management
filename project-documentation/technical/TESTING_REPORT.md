# Testing report

| Evidence | Result |
|---|---|
| Phase 8 archived baseline | 50 frontend/API + 15 backend + 35 MongoDB = 100 passed |
| Phase 9 production build | Passed with existing dependencies |
| Phase 9 lint | 0 errors, 1 Fast Refresh warning |
| Phase 9 selected frontend | 25 passed, 2 skipped |
| Phase 9 library-value tests | 29 passed |
| Phase 9 isolated Mongo business runs | 5 + 5 passed, borrowing-period repeat passed |
| Clean npm verification | Dry run passed, actual install failed EPERM |
| Full current regression and security work | Incomplete |
| Hosting, SMTP, Cloudinary | Unverified |

Sources: docs/PHASE_8.md and docs/PHASE_9_PROGRESS.md. The 100 tests describe the earlier baseline. Current tests exist for routing, pages, API, transactions, realtime and supporting services. Full regression, PWA, responsive and external service coverage remains outstanding. Phase 10 screenshot evidence is limited to the displayed screens. See ../screenshots/READ_ME.md.

## Phase 10 reruns

- Library-value suite: 29 passed.
- Selected frontend route/circulation tests: 25 passed, 2 skipped.
- Isolated MongoDB borrowing-period selection: 1 passed, 8 skipped.
- Browser capture: 23 genuine screens from the existing build, including all four role dashboards. Cover upload completion was not demonstrated in the capture harness.
- The application was not rebuilt. Full current regression and security verification remain open.
