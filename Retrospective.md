# Retrospective

Accident narratives belong here. Keep only recurring project rules in `AGENTS.md`; cross-project lessons belong in global rules and deterministic checks in hooks/tests.

## 2026-10-04 — Preserve SVG arc flags when adopting icons

While copying Lucide markup into the popup, one `rotate-ccw` arc flag was mistyped.
The geometry comparison against the pinned reference SVG failed before commit;
restore the official value rather than adjusting the reference to match runtime.
Always compare the complete element tree and drawing attributes, not just icon
names or screenshots. Keep these checks alongside translation/action-state tests.

## 2026-10-04 — Check gradient contrast at both ends

The new light-theme primary gradient mixed 10% white into the action color, reducing
white-label contrast to about 4.2:1 despite a contrast-safe solid action token.
Reduce that mix to 2% and verify both gradient endpoints and the hover fill in
Chrome. A passing solid-color pair does not establish gradient contrast.

## 2026-10-04 — Verify completed results in the native toolbar viewport

Fixed-viewport Chrome screenshots passed, but the real toolbar popup kept a
461px viewport while success content grew to 544px, clipping Copy URL. Replace
scope/destination controls with the completed result until New restores the
capture flow. Check native action geometry without Puppeteer viewport emulation;
a screenshot of an extension tab does not prove toolbar sizing.

## 2026-12-25 — Audit v2.1.0 regressions: session removal, CSS specificity, contrast, and swallowed errors

Several regressions shipped in v2.1.0 despite green unit/E2E suites because
their failure paths were untested:

1. **Reopened-popup cancel deadlock**: `CANCEL_CAPTURE` removed the session
   key (`newValue: undefined`), which `popup/main.js` ignored while
   `applySessionState` also returned early on `idle`, leaving a reopened popup
   locked in `busy = true`. Meanwhile, open popups double-handled both
   `storage.onChanged` and `sendMessage`, and `announce()` flipped a parity flag
   on every call so `A -> B -> B` failed to alternate. Always handle key
   deletion (`"key" in changes`), guard popup ownership, and track the last
   emitted text directly.
2. **`:not(...)` specificity killed `:focus-visible`**: Narrowing bare `input`
   to `input:not([type="range"], [type="radio"], [type="checkbox"])` raised
   specificity from `(0,0,1)` to `(0,1,1)`, causing its `outline: none` to
   override `:focus-visible` `(0,1,0)` in the same `@layer base`. Wrap base
   control rules in `:where(...)`, remove unconditional `outline: none`, and
   assert keyboard Tab `:focus-visible` outline width/style in real Chrome E2E.
3. **Dark non-text contrast & Forced Colors inheritance**: `--danger-solid`
   (2.55:1/2.81:1), dark `accent-color: var(--primary)` (2.99:1), and selected
   `.scope-option` against `.scope-track` (2.47:1) fell under WCAG 1.4.11 3:1,
   while `forced-color-adjust: none` on the active sidebar link inherited to its
   `svg.icon` (`color: var(--link)`). Check dark-theme non-text pairs in
   `ui-contract.cjs` and explicitly set child icon colors inside
   `@media (forced-colors: active)`.
4. **Swallowed timeout errors**: `verifyR2Connection()` caught all errors into
   `{ ok: false, error }`, making `handleVerifyConnection`'s timeout error-code
   branch dead code; and `classifyCaptureError()` missed native
   `DOMException("TimeoutError")` from the overall capture timeout. Propagate
   structured `errorCode` from core helpers and cover both timeout paths with
   unit tests.
