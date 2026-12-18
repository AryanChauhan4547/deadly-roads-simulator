# Changelog

## 0.1.1-preview.1 · Unreleased

- Aligned fixed-step impulses and tire travel, integrated independent wheel speeds, and corrected cliff contact and origin shifts.
- Refined the shared terrain mesh, corrected surface normal maps and raised the chase cameras.
- Replaced the original named passing bays with unmarked inland shoulders and local give-and-take. Verify two-truck clearance using both road width and the signed shelf centre; see [Unmarked one-lane road](docs/gameplay/UNMARKED_SHELF.md).
- Added door-controlled ticketing, luggage, seat moments, passenger and wheel cameras, evacuation and response dispatch.
- Added persistent rockfall work orders with crane movement, collision-body clearance, inspection and reopening.
- Deferred terrain builds while driving and added elevation effects, browser audits, Havok tests and continuous integration.

## 0.1.0 · Inherited baseline

The original simulator introduced the web client, procedural vehicles, AI, mountain corridor and local persistence. Commit 8969673 selected WebGL2 by default.
