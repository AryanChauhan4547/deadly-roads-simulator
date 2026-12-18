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

## Ford water slice

Implemented for the existing two mountain fords: a graded, bank-faded, depth-tinted water surface with cross-slope ripples; continuous shallow-water resistance based on immersion; a centimetre HUD readout that appears only in water. The depth reference is the chassis centre at its nominal wheel-line datum, not individual tyres. The drag approximation opposes longitudinal motion. Per-wheel forces, lateral currents, buoyancy, wakes and free-surface simulation are **not** implemented by this slice.

## Rainy-night drive baseline

The test harness separates playable real-key motion from the timed capture and reports the resident terrain, not just the preset label. Chunk diagnostics are requested on demand; no art, physics, AI or rendering settings were removed. Matched full-game before/after and physical-GPU baselines remain outstanding. See [the protocol](gameplay/MAC_BASELINE.md).
