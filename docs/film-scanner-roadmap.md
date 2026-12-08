# Film Scanner Studio — M01–M08

This single draft PR is developed incrementally. No database migration, backend, or production release is required.

- [x] M01 — shared studio routes, responsive source selector, TH/EN, existing theme, extracted legacy conversion math, existing upload/PNG workflow and regression fixtures.
- [x] M02 — robust decoding, profiles, film base calibration, manual geometry, full-resolution JPEG/PNG export.
- [x] M03 — mobile camera permission, live positive preview, capture and native fallback.
- [x] M04 — frame detection, perspective, focus/exposure checks.
- [x] M05 — digital darkroom editing and history.
- [x] M06 — batch/roll workflow.
- [x] M07 (partial advanced formats; see limitations) — advanced formats and performance.
- [x] M08 (automated QA infrastructure; release gates remain open) — browser/device QA and release review.

## M01 scope

Both /tools/film-scanner and /tools/negative-conversion use ScannerStudio and the same legacy engine. The original route opens Import. The new route shows an explicitly labeled camera placeholder with a working Import fallback. Switching modes keeps the import component mounted. No camera permission is requested in M01.

The existing 8-bit border-mask/inversion math and 1,800 px limit are retained intentionally; the export limit is disclosed in UI. The new engine mutates only the working RGBA buffer. The file picker supports JPEG, PNG and WebP and surfaces decode/unsupported errors. No uploads or persistent image storage.

## Verification

Run npm run test:scanner, npm run typecheck and npm run build (Node 22). Manually check both routes with lang=en/th, light/dark, mobile width, camera start/stop and review, import a JPEG/PNG/WebP, invalid/corrupt file, sliders, PNG download, and return to import after selecting Camera. Real device verification remains a future milestone. Keep the PR Draft until M08 review.

## M02 scope

- JPEG/PNG/WebP signature checks, native EXIF-oriented decoding and browser color management, 80 MiB / 40 MP input guard, stale import protection and decode errors.
- Generic density-based color negative and luminance-based monochrome negative; slide mode preserves polarity. Border heuristic, manual film-base picker on uncropped source, or manual RGB color input. This is 8-bit sRGB, not RAW/16-bit or stock-specific calibration.
- Non-destructive crop margins in original coordinates, 90-degree rotation, before/after view, reset.
- Preview capped at 1,800 px; export renders the oriented original after crop/rotation at full displayed size using bounded row tiles, shared transform, progress/cancel, JPEG 95% or PNG. No silent downscale. Browser canvas limits may still prevent export; errors are surfaced. JPEG transparency is composited onto white.
- M03 camera remains a placeholder; advanced formats, workers and real-device QA remain later milestones.

M02 manual verification: import a real EXIF-rotated JPEG, PNG and WebP; compare original/positive, pick film base, test monochrome and slide, crop and rotate, check downloaded dimensions and orientation, cancel export, and verify on iOS/Android. Verify that no images are sent to network. Unit fixtures cover conversion, geometry, calibration, alpha and tile parity. Browser/device verification is not implied by unit/build checks.

Automated Chromium smoke tests now run against the production build (`npm run test:scanner:browser` after installing Chromium with `npx playwright install chromium`). They check route compatibility, import, film-base sampling, crop, rotation, exported PNG dimensions and Thai invalid-file messaging. Real-device QA and real film color accuracy remain outstanding.

## M03 scope

- Camera mode opens only after an explicit Start action in a secure context; rear-facing preference and optional camera selection after permission. No audio, no upload.
- Live negative/positive preview uses the existing M02 transform on a bounded 640 px frame, about 8 fps. Film type selection, optional preview film-base lock, format guides (35mm, 645, 6x6, 6x7; landscape/portrait), no automatic crop or focus/exposure lock claims.
- Capture prefers ImageCapture.takePhoto when available; falls back to the full video frame, not the small live canvas. Device camera input uses capture=environment as a browser hint; JPEG/PNG/WebP only, HEIC/RAW still deferred.
- Review original dimensions and capture method; Retake discards the photo; Use photo passes the original file and film mode to M02. Locked base only carries into the editor for video-frame capture; still/native images are recalibrated because their exposure may differ. The original import/editor state is retained until acceptance.
- Stop, switching modes, background/pagehide, navigation and permission races release tracks; stale captures are discarded. Camera access errors include actionable import/native fallback.
- Tests cover synthetic camera stream, positive/negative preview, capture, retake, editor handoff, camera release, native file fallback and denied permission. Real devices and camera hardware/optical quality remain unverified. M04 auto frame detection is not started.

## M04 scope

- Conservative local frame detection on the 720 px uncropped sample using Otsu threshold, both contrast polarities, connected components, boundary contrast, convex corner and fill checks. The score is heuristic, not a probability; no candidate is applied automatically.
- Manual four-point editing by drag or accessible numeric coordinates, confirm/cancel, invalid/crossed frame rejection, clear/reset. The frame applies to imported or captured photos in the shared editor. Manual crop margins then refer to the rectified frame and rotation remains available.
- Projective homography and bilinear sampling, shared geometry across preview and original-resolution export. Rectified dimensions use mean opposite-edge lengths, not the preview dimensions. Row tiles bound temporary output processing; full source decoding still requires memory.
- Live camera estimates central detail using Laplacian variance and clipping from unconverted pixels at about 1 Hz; not a calibrated focus/exposure measurement. No automatic shutter, hardware lock, or real-film accuracy claims.
- M03 regression: camera device selector has explicit accessible name; synthetic test polls safely. M04 fixtures cover detection, invalid geometry, mapping, rotation, quality, and browser export dimensions.
- Real-world difficult frames, optical accuracy, iOS/Android and memory stress remain to be verified. No new dependencies, backend, or database migration.

## M05 scope

- Post-conversion tone controls (highlights/shadows/whites/blacks), relative white balance (temperature/tint), saturation/vibrance, five-point master and individual RGB curves with linear interpolation. Neutral controls are identity; monochrome stays neutral. Generic sRGB, not Kelvin or measured film profiles.
- Histogram (RGB/luminance, 64 bins) from the current rendered preview. Split view compares default conversion against edited output at identical geometry/base/mode. Original negative view remains separate.
- Basic pixel-radius sharpening and edge-aware noise reduction; second pass with a one-row untouched halo prevents export strip seams. Preview scale can change the perceived detail; grain may be softened.
- Unified non-destructive history for color, base, geometry, film stock and darkroom values, bounded to 50 steps with short same-control coalescing; new image clears history. Undo/redo are in-memory, not session persistence.
- Local custom presets (up to 30) contain darkroom adjustments only, with validated schema, save/apply/delete; no source image, geometry, base or stock stored.
- Film catalog stock picker uses slim server-provided metadata; stock detail page links to scanner with selected stock and generic family mode. No invented calibrated stock-specific color matrix.
- Unit and Chromium tests cover identity, tone/curve, monochrome, histogram, halo parity, history, presets and grade export. Real-film color, performance and real devices remain unverified. No M06 batch workflow or database migration.

## M06 scope

- Multi-file queue (100 frames / 512 MiB source budget), sequential camera captures append via the existing editor handoff, named filmstrip with per-frame history, removal and retry. Only active decoded image is retained; source files and edits live in memory, not across reloads. No thumbnails or automatic multi-shot capture.
- Apply color to all frames preserves their geometry and film base; explicit shared-base action uses the current calibrated base for consistent film/lighting. Sequential ZIP export decodes one additional frame at a time, preserves settings and full available geometry, reports failed frames in manifest, supports cancel and caps output at 256 MiB. ZIP uses stored entries and CRC32.
- Optional existing Roll Logbook association, separate last-export count/date (not exposure counter); link from roll detail. No image persistence or cloud sync.

## M07 scope

- Classic baseline TIFF (uncompressed contiguous strips, unsigned 8/16-bit grayscale/RGB, EXIF/TIFF orientation 1–8). Quantizes to 8-bit sRGB working raster; no true 16-bit pipeline, TIFF output, ICC transform, compressed/tiled TIFF, BigTIFF, or RAW decoder. 80 MiB/40 MP guards remain; many 16-bit high-resolution TIFFs exceed them.
- HEIC/HEIF container recognition with browser-native decode only; capability is device dependent, explicit JPEG/PNG conversion fallback if unavailable. No codec bundled.
- Export color tile processing uses a dedicated module worker with transferable buffer copy, cancellation, timeout, CPU fallback and disposal. Geometry, preview, detail filters, image decode and encoding still use main thread. No WebGL acceleration; full raster memory and device canvas limits remain.
- PNG and VP8X dimension preflight, TIFF validates strips/pixels before output allocation. No silent output resizing.

## M08 scope

- CI runs full Chromium regression and cross-engine smoke matrix (Chromium, Firefox, WebKit, emulated Android/iOS). Ubuntu 24.04 runner selected for browser dependency compatibility.
- Cross-engine smoke covers local file import, edit/history, exact PNG dimensions, no mutating network requests during workflow, TH UI and camera-to-import navigation.
- Release candidate checklist and manual gates in docs/film-scanner-release-checklist.md. No physical-device claims, production deploy or version bump. M07 partial-format and performance limitations are explicit.
