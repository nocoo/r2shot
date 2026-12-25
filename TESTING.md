# R2Shot testing

Current build and browser evidence are generated in `dist/verification/`. The dated
2.0.3 candidate below is historical evidence, not verification of the current tree.

R2Shot uses the Bun 1.5 native toolchain (`bun test`, `bun fmt`, `bun lint`, `bun check`), jsdom for DOM unit tests, and Puppeteer + real Chrome for E2E checks. Historical 2.0.0 design and store materials remain in `materials/2.0.0/`.

## Automated checks

Use Bun 1.5+, Node.js supported by `package.json` (22.22.2+ on 22.x, 24.15+ on 24.x, or 26+), and Chrome:

```sh
bun install --frozen-lockfile
bunx puppeteer browsers install chrome
bun run verify
```

To use an existing Chrome instead of downloading one, set `PUPPETEER_EXECUTABLE_PATH` to its executable. The browser suite never uses your normal Chrome profile.

| Command | What it checks |
| --- | --- |
| `bun run check` | `bun fmt --check --no-script`, `bun lint --no-script --max-warnings=0`, and `bun check --no-script` |
| `bun run test` | Unit tests and shipped popup/settings DOM |
| `bun run test:coverage` | Unit tests with LCOV coverage (`>= 90%` aggregate lines and functions enforced in CI via `base-ci` `lcov_gate.ts`) |
| `bun run test:integration` | Mocked end-to-end messaging, validation, signing, and upload workflows in `tests/workflow.test.ts` |
| `bun run build && bun run test:e2e` | Production extension in real headless Chrome (CDP `Extensions.loadUnpacked` / `Extensions.triggerAction`) |
| `bun run verify` | Frozen install, format/lint/typecheck, production build, coverage, integration, then Chrome E2E |

`src/ui.test.js` and `src/icons.test.js` use jsdom (`tests/dom-env.js`) against the shipped `popup.html` and `settings.html` markup. The AWS SDK is only a dev-only signing oracle in `src/core/s3-client.test.ts`. Coverage excludes `src/background/index.ts` and `src/types/**`; Chrome E2E exercises the shipped MV3 Service Worker listener directly.

CI runs the `system1-quality` slots in `.github/workflows/quality-slots.yml` (`S1` Types, `S2` Lint, `S3` Workflow, `G1` Secrets, `G2` Dependencies, `B1` Build, `L1` Unit, `L3` Integration, `L4` E2E, `Z1` Gate). Local Git hooks live in `.githooks/` (`pre-commit` checks staged index formatting, linting, gitleaks, typecheck, and unit tests; `pre-push` runs build, coverage, lint, and `osv-scanner`). `S2` blocks `.only` and `.skip` tests.

## Chrome extension suite

`tests/e2e/extension.e2e.cjs` copies the production build to a temporary directory, installs it in a fresh browser via `browser.installExtension()`, verifies the exact Service Worker URL, and opens the real toolbar popup with `Extensions.triggerAction`. This exercises the shipped MV3 worker, tightened CSP (including Trusted Types), and real popup without adding test exports or a worker driver. The temporary extension and browser profile are removed after the run.

The suite checks settings validation and persistence, an unsaved signed connection test, visible JPEG capture and its uploaded bytes, full-page dimensions and scroll restoration, failed upload and retry, clipboard feedback, responsive settings, and light/dark themes. Scroll-container regressions also check the actual image pixels across the page, a single header and footer, hidden panels, the height limit, and 2× pixel density. R2 HTTP responses are intercepted with synthetic credentials; clipboard success and rejection use stubs. This verifies local capture, signing, and UI behavior. A live bucket, CDN, and native clipboard still require manual acceptance.

Oversized-page regressions capture a 1920 × 1080 viewport at 2× pixel density and a 40,005 CSS-pixel page. They verify bounded output dimensions (up to 32M pixels and 32,767 px per side), proportional scaling, actual content throughout the image including the last section (falling back to the zero-dependency baseline JPEG pixel sampler `tests/e2e/jpeg-pixels.cjs` on Chrome 160+ where Blink's decoder caps at 16,384 px), a single upload, and restored scroll position.

Screenshots, captured JPEGs, and `chrome-extension.json` are written to `dist/verification/`. The report includes Chrome/version information and SHA-256 hashes of the installed runtime files. A build clears `dist/`, so run browser tests after building. Each run clears its preceding report and captured images; a new success report is written only after cleanup completes. A failed run exits nonzero.

Optional environment variables:

| Variable | Purpose |
| --- | --- |
| `EXTENSION_PATH` | An unpacked build to test; defaults to `dist/` and must match the current manifest/package version |
| `PUPPETEER_EXECUTABLE_PATH` | Existing Chrome executable; otherwise Puppeteer uses its installed browser |
| `E2E_OUTPUT_DIR` | Evidence directory; defaults to `dist/verification/` |
| `E2E_PACKAGE_PATH` | Also record the SHA-256 of the ZIP from which the tested extension was extracted |

The material generator delegates to this same suite through `scripts/materials/test-extension.cjs`, preserving its screenshots and archive checksum without maintaining a second test implementation.

## Interface contract — Basalt v3.8.0 native replica

The popup and settings use minimal native CSS and DOM replicating `@nocoo/basalt` v3.8.0 (zero external UI dependencies): matte L0/L1/L2 surfaces, Bondi Teal contrast-derived brand accent, 7-tier `rem` typography (`11 / 12 / 13 / 14 / 15 / 18 / 24px` at 16px root), non-uppercase medium-weight buttons, edge-lit matte shadows, and `@supports (corner-shape: superellipse(1.6))` continuous corners. Chrome's injected 75% body font is overridden explicitly with `rem` tokens so OS text scaling works cleanly. Complete official Lucide SVGs keep their original 24×24 geometry and `2px` attributes (validated by `src/icons.test.js`) with CSS optical stroke sizing.

The Chrome suite (`tests/e2e/ui-contract.cjs`) checks both themes, 390/860/1280px settings widths (keeping footer attribution visible at 390px), all ten locales, native toolbar-popup sizing without viewport emulation, pending/cancel/error/success/copy states, one visible icon per action and status, keyboard radio selection, reduced motion, WCAG AA (`>= 4.5:1`) text/link/button contrast (normal and hover), and WCAG 1.4.11 (`>= 3:1`) control border contrast. Completed results replace scope/destination controls so Copy URL stays visible in the native toolbar viewport; New restores controls and focus.

Screenshots include `r2shot-popup-working.png`, `r2shot-popup-error.png`, `r2shot-popup-native-dark.png`, `r2shot-result-native-dark.png`, and `r2shot-settings-mobile-dark.png`. Check native clipboard behavior, your intended language, actual toolbar focus, Windows Forced Colors mode, and live bucket/CDN manually before acceptance.

## Prepared candidate — 2.0.3, 2026-09-17 (historical)

`dist/unpacked/` is ready to load in Chrome. It is an exact extraction of `dist/r2shot-2.0.3.zip`, which is 71,416 bytes and contains 24 runtime files. The Chrome suite passed against this unpacked candidate, and every tested runtime hash matches the archive.

This candidate fixes the "Page exceeds the safe image size" error on high-DPI and long pages. Oversized images are scaled to fit the canvas limits while retaining all page content within the configured capture limit. The two oversized Chrome fixtures produced complete 3503 × 9133 and 655 × 32767 JPEGs. The scrolling-container and bitmap source-scale fixes from 2.0.2 are retained.

SHA-256 of this local archive:

```text
e9a0f0c88aed0d9aa5f655d0b177b365ebc749b83c9fd65e1e770ca5d051d96d
```

## Package and manual acceptance

Use a dedicated Chrome test profile. At `chrome://extensions/`, use **Load
unpacked** to select `dist/` (or an extracted ZIP folder), or **Reload** if it is already loaded.
Confirm its version matches `public/manifest.json`. To reproduce the candidate,
run `bun run build:zip` and extract `dist/r2shot-<version>.zip` into a separate
directory. Automated checks do not mark the following steps as accepted:

- [ ] Load existing saved R2 configuration and confirm the bucket, domain, quality, capture limit, and theme survive the upgrade.
- [ ] Use your scoped R2 credentials to test the connection and save settings. Capture a normal page, copy its URL, and open the public image through your CDN.
- [ ] Capture a long page with Full Page while keeping the tab active. Test cancelling mid-capture and closing/reopening the popup to confirm result recovery.
- [ ] Repeat on a page with an inner scrollable container; confirm its content scrolls cleanly and the uploaded image includes content below the viewport.
- [ ] Test clearing saved credentials from Settings via the confirmation dialog and confirm storage is removed cleanly.
- [ ] Exercise Chrome's actual toolbar, native clipboard permissions, invalid credentials, non-R2 endpoints, and browser internal / Chrome Web Store pages.
- [ ] Check light/dark/system themes (without first-paint flash), keyboard focus, screen reader announcements, translated labels, and settings after reopening Chrome.

Report the browser version, ZIP SHA-256, reproduction steps, and expected/actual behavior. Keep credentials out of reports. Packaging and tests do not publish a GitHub release or submit to the Chrome Web Store.
