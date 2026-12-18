# Milestone 4a — AI Traffic Fix

Date: 2026-12-18 · Branch: `muse/graphics-ui-overhaul` · Base: `40173fb` (Milestone 3)
Commission (Aryan): "Or AI traffic thik kro" (also fix the AI traffic).

## Defects found (root causes, from code inspection + simulation)

1. **Player direction/lateral never reached the AI (critical).** `GameController`
   omitted `direction` and `lateralOffsetM` from the player pose, so
   `TrafficAISystem` defaulted the player to *oncoming* for every agent. A
   same-direction AI ahead of the player yielded/reversed toward the player;
   one behind treated the player as head-on traffic. Also `inPassingBay` was
   true whenever the player merely drove through a bay zone, and player speed
   was unsigned (reversing player read as forward).
2. **No same-direction player following.** Platoon spacing only covered
   AI-vs-AI on the same segment. AI drove into/through a slower or stopped
   player ahead.
3. **No cross-junction awareness.** Oncoming and same-direction checks stopped
   at segment boundaries — head-on clipping and rear-ending at joins.
4. **Constant cruise speed.** No curve or gradient slowdown; full speed into
   hairpins and down steep descents. Acceleration 4.2 m/s² and braking
   9.5 m/s² were unrealistic for laden trucks; lateral bay entry slid
   sideways at 2.4 m/s.
5. **Dead-centre driving line** instead of keep-left (India), spawn overlaps
   possible, no stuck/deadlock recovery (waiting-in-bay could wait forever),
   and far-away agents were never recycled, so encounters dried up along the
   5.1 km corridor.
6. **No pedestrian/wildlife interaction** — AI ignored villagers/goats.
7. **Thin variety:** 4 templates (2 cars); no tractor/tipper/coach traffic.

## Fixes

- `GameController` now passes real player travel direction (heading·tangent),
  lateral offset, signed speed (gear −1 = reversing), and true bay yield
  (bay zone **and** |lateral| ≥ 1.4 m).
- IDM-lite same-direction following (`computeFollowSpeedMs`) for the player
  and cross-junction AI leads: smooth approach, full stop at 6 m bumper gap,
  short horn if the player is stopped close ahead. Never rams.
- Cross-junction oncoming AI detection (combined distance across the node)
  feeding the existing passing-bay negotiator (yield forward to bay, reverse
  to bay behind, upstream turnout fallback, hazard/flash/horn signalling).
- Curve + gradient speed caps (`computeCurveGradientSpeedMs`, ~0.16 g lateral,
  climb/descent caps), realistic accel/brake rates, 0.85 m/s lateral entry.
- Keep-left cruising line (`keepLeftOffsetM`), spawn de-overlap, deadlock
  escape (waiting >30 s with oncoming stopped far → creep out with hazards),
  stuck detection + far-agent recycling out of sight near the player's route
  (alternating oncoming encounters / same-direction traffic, spacing-checked,
  max one per 6 s) so traffic keeps appearing.
- Pedestrian/wildlife hazards passed to traffic: slow/stop + horn within 30 m.
- Fleet variety: 7 templates incl. Sutlej Tipper, Leh Alpine Coach, Chenab
  Farm Tractor (new `tractor` role). AI count unchanged (8, config-capped);
  procedural AI meshes retained for performance (GLB fleet stays player/garage).

## Validation

- `npm run typecheck` — PASS
- `npm run test:unit` — PASS, 16 files / 72 tests (4 new in
  `tests/unit/trafficNegotiation.test.ts`, incl. regression: AI stops behind a
  stopped same-direction player, never clips through, does not reverse away)
- `npm run build` — PASS
- Browser QA: see TEST_RESULTS / PERFORMANCE_REPORT M4 entries and
  `screenshots/m4-traffic-*.png` (headless Chromium SwiftShader, NOT GPU).

## Honest gaps

- AI still spline-follows (no tumbling/off-road physics like the player).
- Recycling teleports far/stuck agents out of sight; not a full traffic
  density simulation (SUMO-style flow remains REFERENCE in the registry).
- AI vehicles are procedural meshes, not the 150 GLB fleet models (draw-call
  budget); variety improved via templates instead.
- Physical-GPU FPS/behaviour on Aryan's Mac still unverified.

## Mac test

```bash
git fetch && git checkout muse/graphics-ui-overhaul && git pull
npm ci && npm run build && npm run preview   # http://127.0.0.1:4173
```
Drive the corridor: oncoming AI should flash/honk and pull into a bay or
reverse to one; follow a slow AI; stop in the lane and let AI come up behind
(it should stop, not ram); note FPS (High/Ultra) and any clipping/deadlock.
