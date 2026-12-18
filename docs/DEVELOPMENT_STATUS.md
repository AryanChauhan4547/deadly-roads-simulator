# Development Status

| Area | Status | Notes |
| --- | --- | --- |
| Rendering foundation (ACES, exposure, IBL, shadows, fog, presets, dynamic resolution) | Completed (Milestone 1) | `docs/graphics-overhaul/MILESTONE_REPORT.md`; physical-GPU verification pending |
| UI design system + cinematic menu + HUD | Completed (Milestone 1) | Real controls/telemetry only |
| PBR materials / terrain / vehicle visuals | Milestone 2 done (procedural) | Detailed truck/bus, hero route, splat shader, SSAO/SSR; authored GLB pending, GPU QA pending |
| Loading screen, world map, pause polish, controller nav, UI audio | Pending | Next UI phase |
| Vehicle physics | Separate branch | `muse/vehicle-physics`; untouched here |
| WebGPU parity (WGSL sky) | Pending | WebGL2 default, WebGPU opt-in |
| Physical GPU 60 FPS certification | Pending | SwiftShader numbers are not GPU FPS |

## Progress accounting (from ROADMAP.md checklist, 102 requirements)
- Overall project: 62/102 Implemented, Tested or Verified (36 Implemented,
  23 Tested, 3 Verified); 28 In Progress; 12 Not Started.
- Current milestone (M2 graphical fidelity): detailed procedural vehicles,
  hero-route environment, road PBR/splat, SSAO/SSR, cinematic cameras,
  shadow registry, draw-call reduction — implemented, validated
  (typecheck, 28/28 unit tests, build, browser screenshots, zero console
  errors). Remaining: physical-GPU verification, GLB assets, e2e run.

## Milestone 3 — 2026-12-18
Implemented: 150-vehicle GLB fleet + garage showroom + drive-any (incl. tractors), AAA UI
(menu/contracts/progression/minimap/photo mode/accessibility), environment (vegetation,
settlements, tyre tracks, dust/spray, birds, ridge haze), AAA component matrix, 201-entry
skills/repos registry (USED 50/REFERENCE 69/ROADMAP 20/REJECTED 62). Typecheck/unit (37/37)/
build/fleet validation pass; browser screenshot QA zero console errors (SwiftShader, not GPU).
Overall ROADMAP 77/110 Implemented/Tested/Verified. Report: docs/graphics-overhaul/MILESTONE3_REPORT.md.

## Milestone 4a — AI traffic fix (2026-12-18)
Fixed: player direction/lateral/signed-speed now reach AI (was defaulting to
oncoming), same-direction following (no ramming stopped player),
cross-junction oncoming/lead detection, curve/gradient speed caps, keep-left
line, deadlock/stuck recovery + far-agent recycling, pedestrian/wildlife
slowdown, 7 AI templates incl. tractor. Typecheck PASS, 72/72 unit tests,
build PASS, browser negotiation evidence (SwiftShader). Report:
docs/graphics-overhaul/MILESTONE4_TRAFFIC_REPORT.md. Overall ROADMAP count
unchanged at 77/110 (traffic was already counted; quality improved within it).

## M4b (2026-12-18)
Truck steering actually turns (browser heading evidence), 60 FPS render lock default, recovery dialog removed/gated. 73/73 unit tests, typecheck+build pass, zero console errors in browser QA. Mac GPU FPS unverified.

## Milestone 5 (2026-12-18)
AI cap 5 + side-pass-first negotiation; outer-damage-only (internal damage off, no speed effect); fleet GLBs regenerated Blender-grade parametric (not Blender-made, Blender unavailable); visual sky/foliage/terrain contrast pass; browser frame generation (async timewarp reprojection, Settings Off/Auto/On default Auto, honest rendered-vs-presented telemetry, not DLSS). Typecheck clean, 97/97 tests, fleet 150/150, build pass. Mac GPU FPS/frame-gen engagement unverified. Report: docs/graphics-overhaul/MILESTONE5_REPORT.md

M6 (2026-12-18): graphics/environment only — lighting/sky/fog, terrain splat slope fix + road shoulder apron, layered pines/props/delineators, Low/Medium preset lift. Report docs/graphics-overhaul/MILESTONE6_REPORT.md. Typecheck clean, 97/97 tests, build pass, SwiftShader draws 1094/verts 249017 (not GPU FPS), cab/mobile shots timed out headless, E2E not run, Mac GPU unverified.

## M7 defect fixes (2026-12-18)
See docs/graphics-overhaul/MILESTONE7_REPORT.md. Typecheck clean, 97/97 tests, build pass, browser QA zero errors, FPS badge real changing number. SwiftShader ≠ Mac GPU.
