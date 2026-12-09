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
