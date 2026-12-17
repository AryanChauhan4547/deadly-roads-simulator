# Changelog

## 0.1.1-preview.1 · Unreleased

- Selected Unreal Engine 5 as the native production target and added a tested route/vehicle schema exporter; kept the Babylon browser client in place.
- Documented native delivery constraints, content conversion rules, and staged vehicle/route/platform verification gates.
- Added isolated Playwright preview ports, a fast software-rendered CI smoke test, a visible full desktop suite, and stable active-vertex telemetry.
- Updated GitHub Actions to Node 24-compatible checkout and Node setup releases after CI reported the Node 20 deprecation.
- Aligned fixed-step impulses and tire travel, integrated independent wheel speeds, and corrected cliff contact and origin shifts.
- Refined the shared terrain mesh and turnout widths, corrected surface normal maps and raised the chase cameras.
- Added door-controlled ticketing, luggage, seat moments, passenger and wheel cameras, evacuation and response dispatch.
- Added persistent rockfall work orders with crane movement, collision-body clearance, inspection and reopening.
- Deferred terrain builds while driving and added elevation effects, browser audits, Havok tests and continuous integration.

## 0.1.0 · Inherited baseline

The original simulator introduced the web client, procedural vehicles, AI, mountain corridor and local persistence. Commit 8969673 selected WebGL2 by default.
