# Development Status

| Area | Status | Notes |
| --- | --- | --- |
| Rendering foundation (ACES, exposure, IBL, shadows, fog, presets, dynamic resolution) | Completed (Milestone 1) | `docs/graphics-overhaul/MILESTONE_REPORT.md`; physical-GPU verification pending |
| UI design system + cinematic menu + HUD | Completed (Milestone 1) | Real controls/telemetry only |
| PBR materials / terrain / vehicle visuals | Partial | Procedural tuning done; authored GLB assets + splat blending pending |
| Loading screen, world map, pause polish, controller nav, UI audio | Pending | Next UI phase |
| Vehicle physics | Separate branch | `muse/vehicle-physics`; untouched here |
| WebGPU parity (WGSL sky) | Pending | WebGL2 default, WebGPU opt-in |
| Physical GPU 60 FPS certification | Pending | SwiftShader numbers are not GPU FPS |

## Progress accounting (from ROADMAP.md checklist, 102 requirements)
- Overall project: 45/102 Implemented, Tested or Verified (19 Implemented,
  23 Tested, 3 Verified); 43 In Progress; 14 Not Started.
- Current milestone (graphics/UI Milestone 1): audit + visual baseline,
  rendering/lighting foundation, UI design system + cinematic menu/HUD, and
  targeted PBR/material improvements are implemented and validated
  (typecheck, 28/28 unit tests, production build, browser screenshots).
  Remaining milestone gaps: full Playwright e2e (browser download blocked)
  and physical-GPU verification.
