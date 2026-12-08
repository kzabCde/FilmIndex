# Film Scanner Studio — M01–M08

This single draft PR is developed incrementally. No database migration, backend, or production release is required.

- [x] M01 — shared studio routes, responsive source selector, TH/EN, existing theme, extracted legacy conversion math, existing upload/PNG workflow and regression fixtures.
- [ ] M02 — robust decoding, profiles, film base calibration, manual geometry, full-resolution JPEG/PNG export.
- [ ] M03 — mobile camera permission, live positive preview, capture and native fallback.
- [ ] M04 — frame detection, perspective, focus/exposure checks.
- [ ] M05 — digital darkroom editing and history.
- [ ] M06 — batch/roll workflow.
- [ ] M07 — advanced formats and performance.
- [ ] M08 — browser/device QA and release review.

## M01 scope

Both /tools/film-scanner and /tools/negative-conversion use ScannerStudio and the same legacy engine. The original route opens Import. The new route shows an explicitly labeled camera placeholder with a working Import fallback. Switching modes keeps the import component mounted. No camera permission is requested in M01.

The existing 8-bit border-mask/inversion math and 1,800 px limit are retained intentionally; the export limit is disclosed in UI. The new engine mutates only the working RGBA buffer. The file picker supports JPEG, PNG and WebP and surfaces decode/unsupported errors. No uploads or persistent image storage.

## Verification

Run npm run test:scanner, npm run typecheck and npm run build (Node 22). Manually check both routes with lang=en/th, light/dark, mobile width, camera placeholder, import a JPEG/PNG/WebP, invalid/corrupt file, sliders, PNG download, and return to import after selecting Camera. Real device and full-resolution verification remain future milestones. Keep the PR Draft until M08 review.
