# AI Handoff — DEADLY ROADS

Read first: `../AGENTS.md` (invariants, ownership, no-fake-results), then
`DEVELOPMENT_STATUS.md`, `TEST_RESULTS.md`, `PERFORMANCE_REPORT.md`.
Canonical long-form docs live at repo root (`../ARCHITECTURE.md`,
`../ROADMAP.md`, `../KNOWN_ISSUES.md`, `../FEATURE_STATUS.md`,
`../PERFORMANCE_BENCHMARKS.md`) — this folder records milestone state and
links there instead of duplicating them.

## Current branch state
- Graphics/UI: `muse/graphics-ui-overhaul` — Milestone 1 (rendering/IBL/ACES,
  UI design system + cinematic menu/HUD, PBR materials) implemented and
  validated and pushed to `origin/muse/graphics-ui-overhaul` (verified at `5eb5175`, 2026-12-17); see `graphics-overhaul/MILESTONE_REPORT.md` and screenshots in
  `graphics-overhaul/screenshots/`.
- Vehicle physics: separate worktree/branch `muse/vehicle-physics` (Codex).
  Do not overwrite `src/physics/*` from the graphics branch.
- Never merge to main without Aryan's approval. Push only the assigned
  feature branch after validation; compare remote SHA to HEAD.

## Next task (priority order)
1. Physical-GPU visual QA (Mac/Windows): verify ACES/IBL exposure, shadow
   filtering, dynamic resolution; capture 1080p screenshots + real FPS.
2. Hero-route art pass: terrain splat blending (reduce mottling), road
   edge/mud/wet detail, vegetation placement, authored original GLB truck/bus.
3. UI: loading screen, world map/navigation, pause polish, controller focus
   navigation, UI audio. Every button must work; document unavailable systems.
4. Run full Playwright e2e where Chromium download succeeds; record results
   in `TEST_RESULTS.md`.

## Run commands
```bash
npm ci && npm run build && npm run preview  # http://127.0.0.1:4173
npm run dev                                  # development server
npm run typecheck && npm run test:unit
```

## Progress accounting
Overall: 45/102 checklist requirements Implemented/Tested/Verified,
43 In Progress, 14 Not Started (`ROADMAP.md`). Current milestone scope
(audit/baseline, rendering foundation, design system/menu/HUD, materials)
is implemented and validated except e2e + physical-GPU checks.
