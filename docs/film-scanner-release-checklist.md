# FilmIndex v0.11.0 — Digital Darkroom release candidate

## Status
Draft PR #20, branch feat/film-scanner-studio. No release, merge, production deployment or database migration is authorized by this milestone. Version remains 0.10.0 until release approval.

## Automated verification
- Unit fixtures for M01–M07: legacy, density, calibration, geometry, rectification, grade/history, ZIP and TIFF.
- Chromium full regression including synthetic camera, export resolution, presets, queue and format fallback.
- Cross-engine smoke matrix: desktop Chromium/Firefox/WebKit and Android/iOS viewport/device emulation. These are browser simulations, not physical devices or actual Safari/Android camera certification.
- Network assertion checks no POST/PUT/PATCH during the local import/edit/export smoke case; source review confirms no image upload endpoint. This is not a comprehensive privacy audit.
- Run: npm run test:scanner; npm run typecheck; npm run build; npm run test:scanner:browser; npm run test:scanner:compat.
- CI conclusion must be checked at the final head before release.

## Manual release gates (not yet verified)
- Physical iOS Safari and Android Chrome: permission denied/allowed, rear camera, switching, interruptions, orientation, native capture fallback, still photo vs stream-frame resolution, download/share.
- Desktop Chrome, Firefox, Safari: real JPEG/PNG/WebP, TIFF variants, HEIC capability, EXIF orientations, color management; unsupported formats must fail clearly.
- Real film samples: color/B&W/slide, uneven backlight, orange mask, borders, perspective, quality hints; compare to reference scans.
- Accessibility: keyboard, screen reader, touch target and contrast review in TH/EN and light/dark.
- Memory/performance: 24–40 MP source, 80 MiB input, 100-frame queue, 256 MiB ZIP, cancellation, worker use/fallback, repeated imports and camera teardown; record peak memory and durations on representative devices. Limits are guards, not measured device guarantees.
- Verify ZIP in OS archive utilities, compare all output dimensions and manifest errors, verify roll metadata without changing exposure count.
- No release if CI fails, physical camera/lifecycle faults, unexpected image network transfer, or silent output downscaling.

## Known limitations / deferred M07 work
- Native HEIC only; no bundled HEIC codec. TIFF limited to uncompressed baseline 8/16-bit input, quantized to 8-bit. No compressed/tiled TIFF, BigTIFF, true 16-bit processing/export, RAW, ICC-specific TIFF processing or WebGL acceleration.
- Worker accelerates/offloads export color tiles only; preview, geometry, decode, detail and encode still use main thread. Full source raster memory remains necessary.
- No automatic multi-shot capture, image thumbnail generation, cross-reload roll session persistence, cloud sync or calibrated stock profile.
- Heuristic frame detection/detail/clipping and generic color conversion may be inaccurate for real film; manual overrides provided.

## Release decision
M08 delivers automated QA infrastructure and a release checklist. Physical-device, optical/color and performance gates remain open. Keep PR Draft until reviewer verifies these gates and explicitly approves release.
