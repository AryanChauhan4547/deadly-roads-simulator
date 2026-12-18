# Changelog

## 0.1.1-preview.1 · Unreleased

- The Himachal Sherpa coach can equip Mountain Coach Seat Bolsters for 1,050 in-game credits in Garage & Upgrades. With riders aboard, body roll/pitch causes 25% less comfort loss. The kit does not change handling, collision, braking or cliff-fear penalties. Equipment and remaining credits persist together. See the [fleet roadmap](docs/gameplay/FLEET_ROADMAP.md) for the original fleet plan and design references.

- Aligned fixed-step impulses and tire travel, integrated independent wheel speeds, and corrected cliff contact and origin shifts.
- Refined the shared terrain mesh and turnout widths, corrected surface normal maps and raised the chase cameras.
- Added door-controlled ticketing, luggage, seat moments, passenger and wheel cameras, evacuation and response dispatch.
- Added persistent rockfall work orders with crane movement, collision-body clearance, inspection and reopening.
- Deferred terrain builds while driving and added elevation effects, browser audits, Havok tests and continuous integration.

## 0.1.0 · Inherited baseline

The original simulator introduced the web client, procedural vehicles, AI, mountain corridor and local persistence. Commit 8969673 selected WebGL2 by default.
