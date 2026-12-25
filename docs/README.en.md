<p align="center">
  <img src="../assets/brand/icon-rounded.png" alt="R2Shot" width="128" height="128" />
</p>

<h1 align="center">R2Shot</h1>

<p align="center">Capture web pages, upload to your own R2 storage, and copy a shareable link.</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/r2shot/chhcpjnlcbomogddjockcpjjpiijogha">Chrome Web Store</a> ·
  <a href="../README.md">简体中文</a>
</p>

## What it does

R2Shot is a Chrome extension that combines webpage screenshots and image uploads in one popup. Configure your own Cloudflare R2 bucket and public domain, and captures upload directly to that bucket. After uploading, click Copy URL to share the image in notes, documents, or messages.

You provide the storage and R2 credentials. The interface replicates Basalt v3.8.0's matte surface hierarchy and Bondi Teal accent using minimal native CSS and JavaScript with zero runtime dependencies. Both popup and settings support 10 languages and light, dark, and system themes without first-paint flicker. Chrome 123 or later is required.

## Features

- Capture the visible area of the current tab, or enable Full Page to scroll vertically and stitch captures together — with mid-capture cancel and automatic link recovery if the popup closes before upload finishes.
- Upload JPEG images with quality from 1–100. Full-page capture defaults to 5 viewport heights, adjustable from 1–100 (lossless intermediate frames for multi-screen stitching, zero re-encoding on single-viewport captures).
- Store images under a UTC date folder with a random UUID, such as `2026-12-25/<uuid>.jpg`.
- Generate an HTTPS image URL from the public domain, with an explicit Copy URL button and localized error feedback.
- Extract the endpoint and bucket name from a pasted R2 S3 API URL, test bucket connectivity, clear saved local credentials with confirmation, and auto-mask revealed secrets when leaving Settings.
- Keep configuration in the local browser with light, dark, and system themes, full keyboard focus management, persistent screen-reader live regions, and Forced Colors support.

Full-page output is limited to 32 million pixels and 32,767 pixels per side to bound memory use. Keep the original tab active and on the same URL during capture. Full-page mode stitches loaded content at the current viewport width and attempts to restore the original scroll position afterward. Browser internal pages and Chrome Web Store pages cannot be captured. Dynamic and infinite-scroll pages are limited by loaded content and the configured capture height.

## Usage

### Install

Install from the [Chrome Web Store](https://chromewebstore.google.com/detail/r2shot/chhcpjnlcbomogddjockcpjjpiijogha) and pin the extension. Alternatively, build from source below, open `chrome://extensions/`, enable Developer mode, and use Load unpacked to select `dist/`.

### Configure and capture

Open Settings and fill in:

| Setting | Value |
| --- | --- |
| Endpoint URL | Cloudflare R2 S3 API endpoint (`https://*.r2.cloudflarestorage.com`) |
| Bucket Name | Upload destination bucket (3–63 lowercase letters, numbers, or hyphens) |
| Access Key ID / Secret Access Key | R2 credentials with read and write access to the target bucket |
| Custom Domain | A public HTTPS domain configured for your bucket, such as `cdn.example.com`, with or without `https://` |
| JPG Quality | JPEG quality, default 90 |
| Full-page limit | Maximum number of viewport heights, default 5 |

Click Test Connection to check bucket access, then Save. The connection test uses `HeadBucket`; verify the public domain separately by opening a link after an actual upload.

Return to a regular webpage, open the popup, choose Visible area or Full page, and click Capture & upload. Click Copy URL after success. R2 credentials are stored as plain text in `chrome.storage.local` and can be cleared anytime from Settings; use credentials scoped to the target bucket. See the [privacy policy](../PRIVACY.md) for details.

## Development

Requires Bun 1.5+, Node.js 22.22.2+ (22.x), 24.15+ (24.x), or 26+, and Chrome. Run from the repository root:

```bash
git clone https://github.com/nocoo/r2shot.git
cd r2shot
bun install --frozen-lockfile
bun run build
```

Load the resulting `dist/` directory as an unpacked extension in Chrome. During development, run:

```bash
bun run dev
```

This watches files and rebuilds the extension with red development icons (production builds automatically exclude `icons/dev`). Reload the extension in `chrome://extensions/` after changes. It does not start a regular web development server.

```bash
bun run check
bun run build:zip
```

`build:zip` requires Bash and `zip`, runs typecheck and production build, and produces `dist/r2shot-<version>.zip`. Capture, storage, and clipboard functionality require a real extension environment.

```text
src/popup/         Capture popup, cancel/recovery, and copy action
src/settings/      R2 configuration, credential clearing, and theme
src/background/    Extension message handling and sender/page guards
src/core/          Capture, throttling, stitching, SigV4 upload, and local config
public/            Manifest V3, FOUC-free theme init, icons, and 10 locales
tests/             Workflow integration and real Chrome extension tests
```

## Tests

Run from the repository root:

| Test layer | Command |
| --- | --- |
| Static checks (format / lint / types) | `bun run check` |
| Unit and DOM tests | `bun run test` |
| Coverage report | `bun run test:coverage` |
| Workflow integration tests | `bun run test:integration` |
| Real Chrome extension tests (build first) | `bun run test:e2e` |
| Unit tests in watch mode | `bun run test:watch` |
| Full local quality check | `bun run verify` |

R2Shot uses the Bun 1.5 native toolchain (`bun test`, `bun fmt`, `bun lint`, `bun check`), with jsdom selected per DOM test file. CI enforces >= 90% aggregate lines/functions coverage via `base-ci` `lcov_gate.ts`. The AWS SDK is a development-only reference for Signature V4 compatibility tests.

Puppeteer installs a temporary copy of `dist/` in an isolated Chrome browser and tests the real popup, messaging, storage, screenshots, and scroll stitching. R2 HTTP responses and clipboard access are stubbed; no real credentials are needed. Run `bunx puppeteer browsers install chrome` once to install the matching browser, or set `PUPPETEER_EXECUTABLE_PATH` to use an existing Chrome.

`bun run verify` checks the frozen install, static checks, production build, coverage, workflow integration, and real Chrome extension tests. Local Git hooks live in `.githooks/`, and CI quality slots live in `.github/workflows/quality-slots.yml`. Browser evidence goes to `dist/verification/`. See [TESTING.md](../TESTING.md) for commands, optional paths, and manual acceptance.

## Stack

The shipped extension uses native JavaScript, HTML, CSS, Fetch, and Web Crypto. The TypeScript core is compiled during development; no UI framework or AWS SDK is included in the runtime.

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Cloudflare R2](https://img.shields.io/badge/Cloudflare_R2-F38020?logo=cloudflare&logoColor=white)
![Manifest V3](https://img.shields.io/badge/Chrome-Manifest_V3-4285F4?logo=googlechrome&logoColor=white)

| Area | Implementation |
| --- | --- |
| Extension | Chrome Manifest V3, background service worker, Chrome Tabs / Scripting / Storage APIs |
| Interface | Native DOM, Basalt v3.8.0 style native CSS (`@layer` / `light-dark()` / `oklab`), system fonts, inline Lucide SVG |
| Images and uploads | OffscreenCanvas, Fetch, Web Crypto SHA-256 / HMAC, Cloudflare R2 |
| Build and testing | Bun 1.5, Vite 8, jsdom, Puppeteer 26 |

## Documentation

- [Privacy policy and local credential storage](../PRIVACY.md)
- [Chrome Web Store listing and disclosures](../CHROMEWEBSTORE.md)
- [Changelog](../CHANGELOG.md)
- [R2Shot and Hooky dependency review (2026-09-16)](dependency-review-2026-09-16.md)
- [Extension manifest](../public/manifest.json)

A product of [hexly.ai](https://hexly.ai).

## License

[MIT](../LICENSE) © 2026 Zheng Li

## Design and submission materials

[Concepts and approved family designs](design/README.md) · [R2Shot 2.1.1 gallery](../materials/2.1.1/index.html) · [Manual testing](../materials/2.1.1/TESTING.md)

Run `bun run materials` from this repository to generate its own tested package, English store copy, promotional assets and standalone website. Original artwork, prompts and design references are retained. See [the directory and reproduction guide](../materials/README.md).
