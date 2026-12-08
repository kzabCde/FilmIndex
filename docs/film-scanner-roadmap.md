# Film Scanner Studio — M01–M08

This single draft PR is developed incrementally. No database migration, backend, or production release is required.

- [x] M01 — shared studio routes, responsive source selector, TH/EN, existing theme, extracted legacy conversion math, existing upload/PNG workflow and regression fixtures.
- [x] M02 — robust decoding, profiles, film base calibration, manual geometry, full-resolution JPEG/PNG export.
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

Run npm run test:scanner, npm run typecheck and npm run build (Node 22). Manually check both routes with lang=en/th, light/dark, mobile width, camera placeholder, import a JPEG/PNG/WebP, invalid/corrupt file, sliders, PNG download, and return to import after selecting Camera. Real device verification remains a future milestone. Keep the PR Draft until M08 review.

## M02 scope

- JPEG/PNG/WebP signature checks, native EXIF-oriented decoding and browser color management, 80 MiB / 40 MP input guard, stale import protection and decode errors.
- Generic density-based color negative and luminance-based monochrome negative; slide mode preserves polarity. Border heuristic, manual film-base picker on uncropped source, or manual RGB color input. This is 8-bit sRGB, not RAW/16-bit or stock-specific calibration.
- Non-destructive crop margins in original coordinates, 90-degree rotation, before/after view, reset.
- Preview capped at 1,800 px; export renders the oriented original after crop/rotation at full displayed size using bounded row tiles, shared transform, progress/cancel, JPEG 95% or PNG. No silent downscale. Browser canvas limits may still prevent export; errors are surfaced. JPEG transparency is composited onto white.
- M03 camera remains a placeholder; advanced formats, workers and real-device QA remain later milestones.

M02 manual verification: import a real EXIF-rotated JPEG, PNG and WebP; compare original/positive, pick film base, test monochrome and slide, crop and rotate, check downloaded dimensions and orientation, cancel export, and verify on iOS/Android. Verify that no images are sent to network. Unit fixtures cover conversion, geometry, calibration, alpha and tile parity. Browser/device verification is not implied by unit/build checks.

Automated Chromium smoke tests now run against the production build (`npm run test:scanner:browser` after installing Chromium with `npx playwright install chromium`). They check route compatibility, import, film-base sampling, crop, rotation, exported PNG dimensions and Thai invalid-file messaging. Real-device QA and real film color accuracy remain outstanding.
