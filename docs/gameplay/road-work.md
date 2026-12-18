# Lower Gorge storm windthrow and road works

**Try it.** From Baltal Depot, start the cargo run and drive up Lower Gorge Gravel Track in Storm weather. Approximately 200 m along the route is a standing dead pine above the road. A storm can dislodge it as you come within 110 m, not while parked directly beneath it. In clear weather the standing snag remains in place. For a repeatable demonstration, use **AI (F9) → Trigger Fallen Tree (Lower Gorge)**; the existing rockfall buttons still work.

**What actually happens**

- One original unbranded, procedurally modeled snag with broken roots and limbs is present before the event. Its Havok body changes from static to dynamic without replacing the mesh. Gravity, terrain contact and angular velocity topple it; the visual model and physical convex hull fall together. A fallback capsule is used only if hull creation fails.
- The existing closure planner holds traffic; a queue depends on vehicles actually approaching. The dispatcher identifies the tree and road by name. The crane travels from the upstream junction. A visible worker in a hard hat and high-visibility vest signals from the uphill side while the crane works.
- The crane lifts and moves a real collision body. The clearance check conservatively includes the **entire** trunk rather than just its center. The site is inspected and the single lane remains closed until the crane withdraws; the dispatcher then announces reopening once. No extra detour or passing bay is required for this event.
- Existing boulder sites still use their original data, bypass behavior where available, and the same crew path. Old saves with no tree record begin with a standing snag. Trunk orientation and work order survive a save during cleanup.

**Checks.** `npm run test:unit` exercises the complete original suite plus storm approach/no-trigger cases, physical falling and lifting on actual Lower Gorge terrain, mid-lift save/restore, inspection when a trunk tip still obstructs the road, a separated queue of real AI vehicles and resumption after reopening. The convoy test seeds returning traffic on this route and outbound traffic farther away so an unrelated oncoming conflict does not influence the release. `npm run build` typechecks and creates the production build.

**Limits.** This is one authored windthrow site plus the existing two rockfall sites, not randomly destructible forests. The signaller is an animated crew member, not a free-roaming pathfinding NPC. Crane travel and sling motion follow the work order, not a hydraulic/cable simulation. A headless/no-physics run uses interpolation for debris, not Havok. A saved moving trunk restores pose but does not preserve exact impact velocity. No physical GPU, console, or mobile FPS claim is made by this branch.
