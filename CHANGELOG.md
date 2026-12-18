# Changelog

## 0.1.1-preview.1 · Unreleased

- Aligned fixed-step impulses and tire travel, integrated independent wheel speeds, and corrected cliff contact and origin shifts.
- Refined the shared terrain mesh and turnout widths, corrected surface normal maps and raised the chase cameras.
- Added door-controlled ticketing, luggage, seat moments, passenger and wheel cameras, evacuation and response dispatch.
- Added persistent rockfall work orders with crane movement, collision-body clearance, inspection and reopening.
- Added an original standing snag that storms can topple across Lower Gorge, a signalling road worker, whole-trunk clearance checks, and driver alerts. [Play and verification notes](docs/gameplay/road-work.md).
- Deferred terrain builds while driving and added elevation effects, browser audits, Havok tests and continuous integration.

## 0.1.0 · Inherited baseline

The original simulator introduced the web client, procedural vehicles, AI, mountain corridor and local persistence. Commit 8969673 selected WebGL2 by default.
