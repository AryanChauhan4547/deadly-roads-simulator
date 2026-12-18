# AI Handoff — DEADLY ROADS

Read first: `../AGENTS.md` (invariants, ownership, no-fake-results), then
`DEVELOPMENT_STATUS.md`, `TEST_RESULTS.md`, `PERFORMANCE_REPORT.md`.
Canonical long-form docs live at repo root (`../ARCHITECTURE.md`,
`../ROADMAP.md`, `../KNOWN_ISSUES.md`, `../FEATURE_STATUS.md`,
`../PERFORMANCE_BENCHMARKS.md`) — this folder records milestone state and
links there instead of duplicating them.

## Current branch state
- Graphics/UI: `muse/graphics-ui-overhaul` — Milestone 1 (rendering/UI) and
  Milestone 2 (graphical fidelity: detailed procedural truck/bus, hero-route
  environment, 9-set PBR + terrain splat shader, SSAO/SSR, cinematic cameras,
  world shadow registry, draw calls 1,614→1,224) implemented, validated,
  screenshot-QA iterated; see `graphics-overhaul/MILESTONE2_REPORT.md` and
  `m2-*.png` screenshots. GLB assets NOT yet delivered (procedural only;
  export path documented in MILESTONE2_REPORT).
- Vehicle physics: separate worktree/branch `muse/vehicle-physics` (Codex).
  Do not overwrite `src/physics/*` from the graphics branch.
- Never merge to main without Aryan's approval. Push only the assigned
  feature branch after validation; compare remote SHA to HEAD.

## Next task (priority order)
1. Physical-GPU visual QA on Aryan's Mac (instructions in
   MILESTONE2_REPORT): High/Ultra FPS chase+cab, SSAO/mirror cost, menu
   backdrop darkness check, 1080p screenshots.
2. Authored original GLB truck/bus via @babylonjs/serializers export of the
   procedural bundles, then runtime GLB loading; vegetation fidelity pass
   (tufts/pines still low-poly up close), mud deformation/tyre tracks.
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
Overall: 62/102 checklist requirements Implemented/Tested/Verified
(36 Implemented, 23 Tested, 3 Verified), 28 In Progress, 12 Not Started
(`ROADMAP.md`). Current milestone scope (M2 graphical fidelity)
is implemented and validated except e2e + physical-GPU checks.

## Ford water slice (feature branch based on M2)

The two authored water bands in `src/schemas/data/himalayan_route.json` are the source of bed depth. `FordSurface` builds one small ribbon per ford; chunk rendering and the vehicle query use its **same world-space triangles**. Do not infer depth solely from the road surface tag or the midpoint elevation. To replay, enter the cargo mission and use `placeVehicleForTest('seg-main-01', 0.6175)`; the midpoint on `seg-main-05` is 0.23. No third-party assets or water solvers were imported.

## Drive benchmark: preset and input provenance

Use the new [Mac baseline / matched Low protocol](gameplay/MAC_BASELINE.md) for this branch. A passing preflight is **not** a benchmark. Sol should review the harness independently before matched production-game runs on a quiet machine. Leave the four-tick cap and the art intact; a stalled software replay is not a diagnosed M1 problem.
