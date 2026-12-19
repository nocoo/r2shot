# R2Shot

Manifest V3 Chrome extension (Chrome 123+, TypeScript/Vite, no Worker backend) that captures pages, uploads JPEGs to Cloudflare R2, and copies share links.
Docs: [README](README.md) · [Acceptance](TESTING.md) · [Privacy](PRIVACY.md) · [Design](docs/design/README.md) · [Release](docs/01-release-materials.md) · [Retrospective](Retrospective.md)

## Commands & Pitfalls

- `bun run dev` runs a Vite MV3 watch build into `dist/` (not a web server); load `dist/` unpacked in Chrome.
- `bun run test:integration` and `bun run test:e2e` require `bun run build` first; E2E needs `bunx puppeteer browsers install chrome`.
- `bun run materials` builds `materials/<version>/` from `materials/source/`; validate via `bun run materials:check`; `bun run build:zip` packages `dist/`.

## Invariants

- Preserve MV3 behavior and Chrome 123+ support; keep R2 credentials in `chrome.storage.local` with bucket-scoped access and never commit or log them.
- Report real upload/CDN outcomes honestly: passing `HeadBucket` does not prove the public CDN URL works, and mocked fetches are never live uploads.
- Preserve full-page capture limits (32M total pixels, 32,767 px per side), active-tab ownership, and scroll restoration.
- `public/manifest.json` is the sole version authority (`src/shared/version.ts` reads it at runtime); sync `package.json` in the same commit.
- SemVer: `major` for storage/config breaks, `minor` for features/i18n/UI, `patch` for fixes; use annotated tags and keep `unpacked/` untracked.
- Preserve original logos, Lucide fixtures (`public/icons/LUCIDE-LICENSE`), and [docs/design/](docs/design/README.md) HTML; never fabricate manual acceptance.
- Releases need authorization: use [Release](docs/01-release-materials.md) to sync versions/`CHANGELOG.md`, tag, attach ZIP, and run [Acceptance](TESTING.md).

## Quality Exceptions

Follows `system1-quality` ([quality-slots.yml](.github/workflows/quality-slots.yml)); no automated CD workflow.

- `L2 Runtime`: `N/A` (Chrome extension, no Worker); `P1 Package`: `N/A` (private ZIP via `bun run build:zip`); live R2/CDN acceptance is `manual`.
- `L1 Unit` enforces aggregate >=90% lines/functions via `bun test src` + `base-ci` `lcov_gate.ts` ([bunfig.toml](bunfig.toml), excl. `src/background/index.ts`, `src/types/**`); Bun 1.5 LCOV lacks `BRF/BRH` branch records and ignores `/* v8 ignore */` comments, and `S2` blocks skip/only (`bun lint` lacks CSS/HTML/`noDelete`/`noSecrets`; secrets covered by `G1` `gitleaks`, and `popup.html`, `settings.html`, `src/shared/index.css`, `public/**`, `scripts/**` are excluded from `[fmt]`).
