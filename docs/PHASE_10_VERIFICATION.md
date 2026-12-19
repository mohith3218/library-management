# Phase 10 subsequent verification

Date 2026-12-19. Application source baseline 539bf0af0330b9a4ac8b9e28b2b9a5245bfd1023, branch phase-9-finalization.

## Documentation

- All 67 files in the handover folder match the published ZIP byte-for-byte. ZIP CRC integrity passed.
- Word/PDF academic report has 57 A4 pages, code appendix 11, viva guide 9 pages and 63 questions.
- The PPTX opens as a valid package with 15 slides. The 14 PNG/SVG pairs and 23 PNG screenshots passed file checks, and nine technical guides are present.
- The archived report remains a historical snapshot at the named source revision. This record documents subsequent checks.

## Application verification

- Standard npm install in a clean temporary workspace succeeded with 457 locked packages before the dependency correction.
- The initial full-source clean build passed, and eight backend packages imported successfully.
- The initial clean test run failed before executing tests because the lockfile omitted the required @testing-library/dom peer.
- Added @testing-library/dom 10.4.2 as an explicit frontend development dependency. The lockfile adds nine entries and changes no previously locked package version.
- Existing-dependency production build passed into a temporary output directory.
- Latest ESLint result is zero errors and one React Fast Refresh warning.
- Six selected isolated MongoDB business tests passed, covering issue/return/renewal/fines, concurrent stock, transaction rollback, email queue, cover replacement/removal and cover failure recovery. Nine unselected tests were skipped.
- Prior Phase 10 selected tests recorded 55 passing cases and screenshots of all four dashboards.

## Corrected clean-checkout results

- npm ci succeeded using the updated lockfile (466 packages) on Node v26.15.0 / npm 11.21.3.
- The React production build passed from the fresh installation. The main bundle is 402.79 kB, 125.41 kB gzip.
- Express, Mongoose, bcrypt, Sharp, Socket.IO, Nodemailer, node-cron and Multer all imported successfully from fresh dependencies.
- 32 backend library-value and supporting-service tests passed (2 files).
- 25 selected frontend route/circulation tests passed, 2 skipped (2 files).
- npm emitted one warning about bcrypt's install script under npm 11.21.3. The fresh package import succeeded. Production authentication and hosting have not been fully verified.

The clean npm workflow now works on this computer. The retired Bun lock/configuration can be removed under the original Phase 9 requirement. The full current regression and deployment security quality gate remain open.

## Remaining limitations

Complete post-change regression, full account and security verification, browser/PWA coverage and external provider testing remain open. The sample cover-upload browser capture did not demonstrate successful completion, although the later isolated cover repository tests passed. The teacher My Fines menu and pending-fines card are still absent. The settings API permits changing the reminder window only. No live records, application business logic or deployment were modified.
