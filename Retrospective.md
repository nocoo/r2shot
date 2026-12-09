# Retrospective

Accident narratives belong here. Keep only recurring project rules in `AGENTS.md`; cross-project lessons belong in global rules and deterministic checks in hooks/tests.

## 2026-10-04 — Preserve SVG arc flags when adopting icons

While copying Lucide markup into the popup, one `rotate-ccw` arc flag was mistyped.
The geometry comparison against the pinned reference SVG failed before commit;
restore the official value rather than adjusting the reference to match runtime.
Always compare the complete element tree and drawing attributes, not just icon
names or screenshots. Keep these checks alongside translation/action-state tests.
