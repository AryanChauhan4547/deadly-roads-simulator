# Steering Physics — real-game study, principled model (v0.9.4, 2026-12-19)

Aryan: "Staring ke physics real game ko read krke lo abhi tum kuch bhi kr rahe ho."

## Study (concepts only, no proprietary code/assets)
- SnowRunner/MudRunner: slow deliberate steering, mud plow/sink, precise crawl.
- ETS2/ATS: speed-sensitive sensitivity + auto-centring growing with speed/angle, ~900° wheel, soft centre.
- Forza Normal steering: angle + rate shrink with speed for pad/keyboard; Simulation removes layers for wheels.
- BeamNG: peak vs sliding friction, load sensitivity, surface/tyre tradeoffs.
- Milliken/Gillespie: bicycle model + understeer gradient. Pacejka Magic Formula tyre.
- GitHub registry Part 4 (#254-262): chrono, VDrift, stuntrally, ArcadeCarPhysics, tork,
  linorobot (Ackermann), mechanical-engineering-skills, Pacejka-tire-model, TLabVehiclePhysics —
  all REFERENCE, stars/license live-verified, reimplemented originally.
  Registry now 262: USED 54 · REFERENCE 103 · ROADMAP 35 · REJECTED 70.

## Audit defects found
Exponential steer lag k=9.5 both ways (twitch/snap, no rate limit, no return distinction,
no self-aligning), both front wheels same angle (no Ackermann), lateral force ad-hoc
atan with fixed 48/52 caps, no weight transfer/load sensitivity, lock too large at speed,
no rollover cap, same params truck/bus.

## Implemented (src/physics/SteeringPhysics.ts, pure/deterministic 120 Hz)
- Per-category profiles: truck/bus/tractor/car differ in lock, rate, understeer,
  cornering stiffness, CG height, front weight, roll cap, wheel ratio.
- Speed-sensitive lock 0.62 rad crawl → ~0.30 @30 km/h → ~0.13 @90 (truck).
- Input shaping (fine centre), slew-rate limit, critically-damped approach,
  self-aligning return faster at speed, lazy at standstill.
- Ackermann inner>outer (cot identity), visual wheels + telemetry steerLeft/Right.
- Bicycle yaw with understeer gradient K_us (bus > truck > tractor),
  grip cap min(0.62·mu·g, roll cap 4.1 truck / 3.5 bus m/s²).
- Pacejka-lite axle forces: peak mu·Fz load-sensitive, peak ~7° slip,
  post-peak falloff, friction-ellipse combined slip, handbrake rear cut.
- Weight transfer longitudinal+lateral, self-aligning torque telemetry.
- Surface grip via existing mu (tarmac .94, rock .84, gravel .72, water .52, mud .45)
  + weather multiplier; mud yaws/plows less than tarmac (tested).

## Validation (honest)
- New tests/unit/steeringPhysics.test.ts 14 tests: lock table, shaping, slew,
  return, Ackermann cot identity, turning radius, yaw signs/reverse, understeer,
  roll cap, surface grip, Pacejka peak/falloff/load sensitivity, weight transfer.
- Full suite 454/454 pass (24 files), typecheck + build pass.
- Browser QA iPhone landscape viewport SwiftShader (CPU, NOT iPhone GPU):
  v0.9.4 marker, GAS+steer multi-touch, speed 0.2→16.3 km/h, moved 36.6 m,
  steer 0.387 rad, brake→0 + reverse, zero console errors, draws 353.
  Screenshot: screenshots/steering-drive-landscape.png
- E2E suite not run. Feel verdict = Aryan device test.

## Aryan test steps
Link kholo, v0.9.4 marker check, landscape: 1) crawl par full lock hairpin,
2) 30-50 km/h par steering tap precision + chhodne par khud centre return,
3) mud/snow level par plow feel, 4) bus vs truck vs tractor fark,
5) reverse steering. Batao: twitchy hai, laggy hai, ya real lag raha hai?
