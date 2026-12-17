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
