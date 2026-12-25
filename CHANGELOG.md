# Changelog

All notable changes to R2Shot will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [2.1.1] - 2026-12-25

### Fixed

- Unblock reopened popup capture cancellation when `chrome.storage.session` removes the capture state key, prevent open-popup double status handling/focus steals, and preserve keyboard focus when submitting from scope radios or hiding Cancel.
- Fix screen-reader live-region duplicate replay across odd/even sequences, cancel stale pending announcement frames, and clear `#sr-status` when clearing active status messages without clobbering sibling banners.
- Wrap base input/select CSS rules in `:where(...)` so `:focus-visible` renders a full 2px focus ring on all form inputs, align `:user-invalid:focus` error styling, raise dark-mode invalid border / slider / selected scope contrast above 3:1, add a non-color active sidebar indicator, and fix active sidebar icon contrast under `@media (forced-colors: active)`.
- Sync `<meta name="color-scheme">` in `/theme-init.js` and `applyTheme()`, enforce 44px touch targets on coarse pointers, and prevent 200% text-scale overflow on `.appearance-control`.
- Preserve `errRequestTimeout` / `errConnectionFailed` error codes across `verifyR2Connection()` and overall 180s capture timeouts, add timeout protection to `restoreScroll()`, check tab navigation before scrolling the next frame, harden `isAuthorizedSender` protocol/host checks, and tighten extension CSP (`trusted-types 'none'`, remove unused `img-src data:`).
- Reject percent-encoded dot segments in `customDomain`, avoid double-encoding pre-encoded path prefixes in `buildPublicUrl()`, and restrict `accessKeyId` to printable ASCII excluding header delimiters.
- Guard Clear credentials confirmation against busy states, add `autofocus` on Cancel and `overscroll-behavior: contain` on the modal, reset `:user-invalid` state on clear/blur, unify English `Clear credentials` wording with the other 9 locales, and refresh Chrome Web Store listing copy and materials for `2.1.1`.

## [2.1.0] - 2026-12-25

### Added

- Native minimal CSS/JS replica of Basalt v3.8.0 matte surface hierarchy (L0/L1/L2, Bondi Teal contrast-derived accent, superellipse continuous corners PE, 7-tier `rem` typography, `@layer` cascade with zero `!important` and zero UI dependencies).
- Capture cancellation (`Cancel` button + `AbortController` / `CANCEL_CAPTURE`) and `chrome.storage.session` recovery so closing the popup mid-capture preserves the uploaded URL.
- Confirmed **Clear** credentials action in Settings (`clearConfig()` + native `<dialog>`), plus automatic secret masking on tab `visibilitychange`.
- Persistent `.visually-hidden` ARIA live region with duplicate announcement replay, complete `@media (forced-colors: active)` support, `>= 3:1` control borders (WCAG 1.4.11), and FOUC-free `/theme-init.js` bootstrap.
- Root [CHROMEWEBSTORE.md](CHROMEWEBSTORE.md) listing/disclosure reference and localized validation/background error messages across all 10 locales.

### Changed

- Upgrade `vite` to `8.4.6` (#437) and remove obsolete `overrides` that downgraded `nanoid` and `source-map-js`.
- Upgrade `puppeteer` to `26.3.0` (#423) and adapt E2E tests for Puppeteer 26 (`installExtension` object, `tab` target filtering, exact Service Worker URL match, and Chrome 160 `> 16,384 px` JPEG pixel verification).
- Modernize `public/manifest.json` to `options_ui` (`open_in_tab: true`), tighten `extension_pages` CSP (`connect-src https://*.r2.cloudflarestorage.com`, `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'none'`, `require-trusted-types-for 'script'`).
- Improve full-page capture performance and quality: chunked `scheduler.yield()` DOM scanning, lossless PNG intermediate frames, single-viewport zero-reencode fast path, `{ alpha: false }` canvas context, monotonic rate-limit window with backoff retry, and `Uint8Array.fromBase64` feature detection.
- Sync all 9 non-English `extDescription` locale strings, `PRIVACY.md` (with Cloudflare privacy link and contact email), `TESTING.md`, `README.md`, `docs/README.en.md`, and `materials/2.1.0/`.

### Fixed

- Enforce `*.r2.cloudflarestorage.com` endpoint host/port/path validation, R2 bucket regex (`^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$`), credential character validation, and WHATWG URL bypass checks across `r2-config.ts`, `s3-client.ts`, and `uploader.ts`.
- Validate MV3 `onMessage` senders (`sender.id` + page origin/pathname), wrap handler in async `try/catch`, guard restricted/Chrome Web Store/undefined-URL tabs in both visible and full-page modes, detect mid-capture URL navigation, and preserve `TimeoutError` `{ cause }`.
- Fix keyboard focus preservation during async actions (`aria-disabled`), DOM-order error focusing, detached `<label>` / `aria-describedby` token syncing, `#toggle-secret` semantics, primary button hover flash, invalid-input focus ring, sticky bar mobile overlap, and `<= 420px` footer visibility.
- Exclude `dist/icons/dev` during production Vite builds and add `typecheck` + map/OS exclusions in `scripts/build.sh`.

## [2.0.10] - 2026-12-19

### Changed

- Migrate toolchain to Bun 1.5.0 (`bun fmt`, `bun lint`, `bun check`, `bun test`, `@types/bun`), replacing Biome, Vitest, `tsc`, and `@types/node`.
- Replace Husky with `.githooks/` (`pre-commit` and `pre-push` with `osv-scanner`) and remove legacy L1 gate scripts (`scripts/l1-coverage-guard.cjs`, `scripts/l1-gate-selftest.sh`, `tests/selected-run*`).
- Bump `nocoo/base-ci` to `v2026.28` (`75d55d94f2e5`) using native Bun quality-slot actions (`bun-check`, `bun-lint-fmt`, `bun-test`).

## [2.0.9] - 2026-12-18

### Changed

- Bump `nocoo/base-ci` to `v2026.27` (`a8a318475855`) and pin Node.js `26.15.1` (CVE-2026-143945).

## [2.0.8] - 2026-11-10

### Changed

- Bump dev dependencies: `@biomejs/biome` 2.6.6, `@types/node` 26.6.6, `jsdom` 31.0.0, and `vitest` / `@vitest/coverage-v8` 5.1.0.

## [2.0.7] - 2026-10-31

### Changed

- Bump dev dependencies: `@types/chrome` 0.3.7 and `puppeteer` 25.16.0.

## [2.0.6] - 2026-10-22

### Changed

- Bump dev dependencies: `@aws-sdk/client-s3` 3.1155.0, `@biomejs/biome` 2.6.2, `@types/chrome` 0.3.6, `vitest` / `@vitest/coverage-v8` 5.0.5, `jsdom` 30.1.3, `puppeteer` 25.15.0, and `vite` 8.3.5.

## [2.0.5] - 2026-10-13

### Changed

- Bump dev dependencies: `@aws-sdk/client-s3` 3.1150.0, `@types/chrome` 0.3.5, `@types/node` 26.6.5, `vitest` / `@vitest/coverage-v8` 5.0.4, `vite` 8.3.4, `puppeteer` 25.13.0, and `jsdom` 30.1.2.

### Fixed

- Override transitive `source-map-js` to 1.2.2 (GHSA-68fv-2mgg-jv7q).

## [2.0.4] - 2026-09-22

### Changed

- Install Husky 9 and run pre-commit typecheck, lint, and coverage on the staged Git index.
- Reject skipped, focused, and empty Vitest runs while keeping the 95% coverage floors.
- Take the merged dependency updates: AWS SDK 3.1136.0, Biome 2.5.14, and @types/node 26.6.2.

### Fixed

- Reject a staged bug when the working tree already contains an unstaged fix.
- Remove the unused lint-staged autofix configuration.

## [2.0.3] - 2026-09-17

### Fixed

- Automatically scale oversized full-page images to fit the canvas memory and dimension limits, preserving all content within the configured capture limit instead of rejecting high-DPI and long pages.
- Keep stitched slices, headers, and footers aligned when output dimensions require fractional scaling.
- Verify actual Chrome uploads for a 1920 × 1080 viewport at 2× pixel density and a page over 40,000 CSS pixels tall, including content near the bottom and scroll restoration.

## [2.0.2] - 2026-09-16

### Fixed

- Capture the primary scrollable content area when the document itself stays one viewport tall, instead of uploading only the first screen.
- Stitch inner scrolling areas with their surrounding header and footer once, preserve the capture height limit, and restore the original scroll position.
- Use actual viewport bitmap dimensions for source cropping so browser pixel scaling does not skip or misalign content.
- Add real Chrome regression checks for scrolling containers, hidden panels, image contents, and a capped capture at 2× pixel density.

## [2.0.1] - 2026-09-16

### Changed

- Align extension testing with Hooky: Vitest uses Node by default and jsdom for DOM tests, with mocked workflows kept in a separate integration suite.
- Promote the real Puppeteer Chrome suite to `test:e2e`, reuse it for material verification, and run integration and browser checks in CI and local verification.
- Update the AWS SDK signing reference, Chrome/Node types, Vitest coverage tools, Puppeteer, and compatible transitive dependencies; remove unused test packages and obsolete overrides.
- Document the supported Node versions, local candidate testing, and the read-only Hooky dependency review.

### Fixed

- Stop Git hooks on the first failed quality check and enforce the existing 95% coverage gates before committing.
- Clear stale browser reports and screenshots before each run, reject mismatched build versions, and write success evidence only after browser cleanup.

## [2.0.0] - 2026-09-14

### Added

- Compact sea-glass popup and settings workspace, with subtle hexly.ai family attribution.
- Full interface translations in 10 languages, inline validation, secret reveal, and clear save/test feedback.
- Bounded full-page capture memory, immediate bitmap cleanup, active-tab checks, and capture concurrency control.
- Scoped host permission `https://*.r2.cloudflarestorage.com/*` for direct authenticated R2 requests.
- Chrome 123 minimum version and Signature V4 comparison tests against the AWS SDK.

### Changed

- Replace React, Tailwind, and Lucide UI with native DOM and CSS using system fonts.
- Replace the bundled AWS SDK with Fetch and Web Crypto signing; retain the SDK only as a development test oracle.
- Keep existing configuration and theme storage keys, icons, visible/full-page capture, JPEG quality, and manual copy behavior.
- Normalize public domains supplied with or without an HTTPS scheme.

### Fixed

- Ignore stale connection-test responses after configuration changes.
- Report clipboard failures and select the URL for manual copying.
- Restore scroll position after capture failures and throttle screenshots across successive captures.
- Keep manifest and package versions synchronized at 2.0.0.

## [1.3.1] - 2026-07-31

### Changed
- STU-2029: chore(deps): 2026-07-31 batch — vite 8.1.5→8.2.0, lucide-react 1.25.0→1.28.0, brace-expansion 5.0.8→5.0.9, @vitejs/plugin-react 6.0.4→6.0.5, @types/react-dom 19.2.3→19.2.4, @types/react 19.2.17→19.2.18, @aws-sdk/client-s3 3.1093.0→3.1099.0, @types/node 26.1.1→26.1.2, @biomejs/biome 2.5.5→2.5.6

## v1.3.0

### Added
- Enable react domain and stricter hooks-adjacent rules

### Changed
- Expand biome coverage to root configs and update docs
- Bump typescript to 7.0.2
- Replace ts-eslint with biome for lint + format
- STU-2145: chore(deps): 2026-07-23 batch — happy-dom + plugin-react + aws-sdk s3 (#151)
- STU-2120: chore(deps): 2026-07-22 batch — aws-sdk s3 + react 19.2.8 (#147)
- 2026-07-21 batch — brace-expansion CVE, aws-sdk, typescript-eslint 8.65, jest-dom v7 (#143)
- Bump happy-dom 20.10.6 → 20.11.0
- Bump lucide-react 1.24.0 → 1.25.0
- Bump @aws-sdk/client-s3 3.1089.0 → 3.1090.0
- Bump vite 8.1.4 → 8.1.5
- Bump tailwindcss + @tailwindcss/vite 4.3.2 → 4.3.3
- Bump @aws-sdk/client-s3 3.1088.0 → 3.1089.0
- Bump @aws-sdk/client-s3 3.1086.0 → 3.1088.0
- Bump ws 8.21.0 → 8.21.1
- Bump typescript-eslint family 8.63.0 → 8.64.0 (#122)
- Bump @aws-sdk/client-s3 3.1085.0 → 3.1086.0 (#121)
- Bump @aws-sdk/client-s3 3.1084.0 → 3.1085.0
- Bump eslint 10.6.0 → 10.7.0
- Bump vite 8.1.3 → 8.1.4
- Bump lucide-react 1.23.0 → 1.24.0
- Bump @aws-sdk/client-s3 3.1083.0 → 3.1084.0
- Bump @types/node 26.1.0 → 26.1.1
- Bump @aws-sdk/client-s3 3.1081.0 → 3.1083.0
- Bump @aws-sdk/client-s3 3.1080.0 → 3.1081.0
- Upgrade dependencies (batch 2026-07-07)
- Upgrade dependencies (batch 2026-07-03)
- Add root .npmrc for supply chain security baseline
- Upgrade dependencies (batch 2026-07-02)
- Upgrade dependencies (batch 2026-07-01)
- Upgrade dependencies (batch 2026-06-30) (#81)
- Bump lucide-react 1.21.0 → 1.22.0
- Bump postcss 8.5.15 → 8.5.16
- Bump eslint 10.5.0 → 10.6.0
- Bump @types/node 26.0.0 → 26.0.1
- Pin direct vite to 8.1.0 (no caret)
- Bump vite 8.0.16 → 8.1.0
- Bump @vitejs/plugin-react 6.0.2 → 6.0.3
- Bump @aws-sdk/client-s3 3.1074.0 → 3.1075.0
- Bump globals 17.6.0 → 17.7.0
- Bump typescript-eslint 8.61.1 → 8.62.0
- Bump @aws-sdk/client-s3 3.1073.0 → 3.1074.0
- Bump @types/chrome 0.1.43 → 0.2.0
- Bump @types/node 25.9.3 → 26.0.0
- Bump lucide-react 1.20.0 → 1.21.0
- Bump @aws-sdk/client-s3 3.1071.0 → 3.1073.0
- Bump fast-xml-parser 5.9.2 → 5.9.3
- Pin base-ci reusable workflow to v2026.5 SHA
- Bump @aws-sdk/client-s3 3.1070.0 → 3.1071.0
- Bump fast-xml-parser 5.9.0 → 5.9.2
- Bump happy-dom 20.10.5 → 20.10.6
- Bump lucide-react 1.18.0 -> 1.20.0
- Bump happy-dom 20.10.4 -> 20.10.5
- Bump @aws-sdk/client-s3 3.1069.0 -> 3.1070.0
- Bump happy-dom 20.10.3 -> 20.10.4
- Bump fast-xml-parser 5.8.0 -> 5.9.0
- Bump @aws-sdk/client-s3 3.1068.0 -> 3.1069.0
- Bump vitest family 4.1.8 -> 4.1.9
- Bump typescript-eslint family 8.61.0 -> 8.61.1

### Fixed
- Widen lint scripts from src to repo root
- Regenerate bun.lock against official npm registry

### Removed
- Drop unused fast-xml-parser dep
- Drop unused root postcss dep

## [1.2.1] - 2026-06-16

### Security

- Force transitive `vite` to `^8.0.16` via `overrides`, eliminating the
  vulnerable `vite@8.0.12` pulled in by `vitest` (GHSA-fx2h-pf6j-xcff
  `server.fs.deny` bypass, GHSA-v6wh-96g9-6wx3 launch-editor NTLMv2 disclosure)

## [1.2.0] - 2026-05-12

### Changed

- Upgrade Vite from 6.x to 8.0.12
- Upgrade vulnerable dependencies

### Added

- Automated release script (`bun run release`)
- G1 static analysis compliance (typecheck + lint-staged)
- G2 security scanning (gitleaks + osv-scanner)
- L2 API E2E tests in CI
- CI workflow_dispatch trigger and base-ci v2026.1
- Expanded test coverage to 95%+ (159 tests across 14 files)

### Fixed

- Coverage config aligned with best practices

## [1.1.2] - 2026-04-14

### Fixed

- `DOMParser is not defined` crash in service worker by replacing browser XML parser with fast-xml-parser via Vite build plugin

## [1.1.0] - 2026-02-22

### Added

- Full-page screenshot capture via scroll-and-stitch (popup toggle)
- Max screens setting (1–100, default 5) to limit full-page capture height on infinite-scroll pages
- Red dev logo variant to distinguish unpacked/development builds from production
- Chrome Web Store badge in README

### Changed

- Full-page toggle moved from Settings to Popup as per-capture local state
- S3Client is now cached as a singleton instead of recreated per request
- Test connection now uses current UI config instead of last-saved config
- Store descriptions rewritten with emoji formatting
- Content Security Policy added to manifest.json

### Fixed

- Full-page capture on browser internal pages (chrome://, edge://) now shows a friendly error instead of crashing
- CSP violation on data: URI fetch replaced with direct blob conversion
- Chrome captureVisibleTab rate limit handled with 550ms throttle between calls
- Settings load/save error handling prevents stuck spinner
- Error text in popup now wraps properly

## [1.0.0] - 2026-02-19

Initial public release.

### Added

- One-click visible tab screenshot capture from browser toolbar
- Upload to Cloudflare R2 via S3-compatible API with date-folder/GUID naming
- CDN URL generation from custom domain, auto-copied to clipboard
- Smart endpoint parsing — paste a full S3 API URL to auto-extract endpoint + bucket name
- Connection test — verify R2 credentials before saving
- Theme support — system / light / dark with persistence
- Configurable JPG quality (1-100)
- i18n — 10 languages (EN, ZH-CN, ZH-TW, JA, KO, FR, DE, ES, PT-BR, RU)
- Settings page with card layout, Lucide icons, version display
- Popup with description text, capture button, copy URL with toast feedback
- Chrome Web Store build script (`bun run build:zip`)
- Store descriptions for 10 languages in `assets/`
- Privacy policy (`PRIVACY.md`)
- 115 tests (108 unit + 7 E2E), 97%+ coverage
- Git hooks — pre-commit (UT), pre-push (UT + lint)

[2.1.1]: https://github.com/nocoo/r2shot/releases/tag/v2.1.1
[2.1.0]: https://github.com/nocoo/r2shot/releases/tag/v2.1.0
[2.0.10]: https://github.com/nocoo/r2shot/releases/tag/v2.0.10
[2.0.9]: https://github.com/nocoo/r2shot/releases/tag/v2.0.9
[2.0.8]: https://github.com/nocoo/r2shot/releases/tag/v2.0.8
[2.0.7]: https://github.com/nocoo/r2shot/releases/tag/v2.0.7
[2.0.6]: https://github.com/nocoo/r2shot/releases/tag/v2.0.6
[2.0.5]: https://github.com/nocoo/r2shot/releases/tag/v2.0.5
[2.0.4]: https://github.com/nocoo/r2shot/releases/tag/v2.0.4
[2.0.3]: https://github.com/nocoo/r2shot/releases/tag/v2.0.3
[2.0.2]: https://github.com/nocoo/r2shot/releases/tag/v2.0.2
[2.0.1]: https://github.com/nocoo/r2shot/releases/tag/v2.0.1
[1.3.1]: https://github.com/nocoo/r2shot/releases/tag/v1.3.1
[1.2.1]: https://github.com/nocoo/r2shot/releases/tag/v1.2.1
[1.2.0]: https://github.com/nocoo/r2shot/releases/tag/v1.2.0
[1.1.2]: https://github.com/nocoo/r2shot/releases/tag/v1.1.2
[1.1.0]: https://github.com/nocoo/r2shot/releases/tag/v1.1.0
[1.0.0]: https://github.com/nocoo/r2shot/releases/tag/v1.0.0
