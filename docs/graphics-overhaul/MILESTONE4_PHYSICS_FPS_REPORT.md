# Milestone 4b — Truck Steering Physics, 60 FPS Lock, Recovery Dialog Removal

Date: 2026-12-18 · Branch: `muse/graphics-ui-overhaul` · Base: `58d8761`
Commissioned by Aryan after playing the GitHub Pages build:
"truck physics khrab hai truck straight ja raha hai, 60 fps pr lock kro"
(truck physics is bad, truck keeps going straight, lock at 60 FPS —
clarified: 60 FPS render lock, NOT a 60 mph speed limit), plus
"ise remove kro abhi kaam ka nahi hai, end me dalenge" for the
VEHICLE IMMOBILIZED / ENGINE DESTROYED recovery dialog.

## Root cause (measured in browser, headless Chromium + SwiftShader)

Driving via the debug API input override at ~29 km/h with full steering:
steer angle reached 27.4 degrees, yaw torque computed ~91,000 Nm, yet the
Havok body's angular velocity stayed ~0.0001 rad/s and heading was frozen
at exactly 8.6 degrees for 4 s in both directions, while lateral force
slid the truck sideways (vRight up to ~4 m/s). Input mapping (A/D,
arrows), steer sign and visual wheel steer were all correct; the failure
was that torque alone never rotated the Havok body.

## Fixes

- **Yaw drive** (`HeavyVehiclePhysics`): grounded yaw rate is driven
  directly toward a bicycle-model target
  (`computeTargetYawRate`: v/wheelbase * tan(steer), grip-capped at
  0.6*mu*g/v), preserving pitch/roll angular velocity. Deterministic at
  the fixed 120 Hz step; Havok still handles translation/collisions.
  Reverse steering flips correctly (vForward sign).
- **Speed-sensitive lock**: max steer now 0.60 rad at standstill,
  ~0.32 rad at 30 km/h, ~0.20 rad at 72 km/h (was near-constant 27
  degrees, which would spin the truck once yaw responded).
- **Lateral force rebalance**: tyre lateral force scaled 0.62 plus
  lateral-velocity damping, ending the sideways slide.
- **60 FPS lock**: render loop (`FixedTimestepLoop`) caps rendering at
  60 FPS by default on desktop and mobile (deadline-carrying pacing,
  no catch-up bursts; physics remains 120 Hz fixed). Settings keeps a
  30 FPS option, relabelled "Frame Rate Lock". No vehicle speed cap.
  Dynamic resolution already targets 16.67 ms in 60 mode.
- **Recovery dialog removed for now**: `RECOVERY_DIALOG_ENABLED=false`
  (`src/game/featureFlags.ts`). The immobilized/engine-destroyed modal,
  R-key shortcut and HUD Recover button are not presented, and
  immobilization no longer traps the player (including saved poses).
  Damage/recovery systems remain in code; flip the flag to re-enable.
  Deferred-to-end item recorded in ROADMAP/KNOWN_ISSUES.

## Evidence

- Before: heading 8.6 -> 8.6 deg over 4 s full lock both ways.
- After (full lock, ~29 km/h): right steer heading 8.6 -> 92.8 deg in
  4 s; left steer 8.6 -> -42 deg (then hillside contact stopped it);
  partial steer 0.55: 8.6 -> 32.8 deg in 1.6 s at 32.6 km/h.
  Screenshot: `screenshots/m4b-steering-turn.png` (truck turned across
  the road, HUD 33 km/h, no recovery modal, zero console errors).
- Typecheck PASS; unit tests 73/73 PASS (new heading-change regression
  test for truck + yaw-model sign/reverse/grip-cap assertions; existing
  frame-pacing tests verify the 60 FPS cap at 60/75/120/144 Hz).
- Headless SwiftShader FPS is CPU rasterization, NOT physical GPU;
  60 FPS on Aryan's Mac remains unverified. The cap/pacing is what is
  implemented and tested.

## Honest gaps

- Yaw is a driven bicycle model, not full tyre-force Havok rotation;
  the underlying Havok angular non-response is worked around, not
  explained at engine level.
- Steering feel (lock curve, grip cap) needs Aryan's Mac playtest tuning.
- Bus/tractor share the same physics path (bus covered by existing
  analytical test); no separate bus/tractor browser drive this milestone.
