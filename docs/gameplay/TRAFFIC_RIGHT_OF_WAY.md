# Unmarked-road traffic encounters

Traffic uses the existing single-lane [road geometry](UNMARKED_SHELF.md). There is no designated passing target, invented junction width or roadside barrier.

On the same segment, opposing AI vehicles look for enough **continuous** usable width behind either vehicle, up to 24 m. The check includes the parked body and enough road for the moving vehicle’s nose and tail; sharp changes in road direction are rejected. The nearer viable stop wins, with a stable ID tie-break. Both vehicles remember the agreement until their tails clear. The yielding rig rolls back and steers toward the wider side. The other approaches at a crawl and only enters the overlap once both bodies have lateral clearance. A truck stopped behind the yielding rig, or a player facing either way, limits how far it can safely reverse.

The player receives no automated steering, braking or gear changes. Backing can give the other driver room to inch forward; parking to one side can allow the AI to pass. A turned bus is evaluated by its projected chassis dimensions, not its nominal width. Same-heading traffic follows rather than treating the player as oncoming.

**Coverage:** `tests/integration/localRightOfWay.test.ts` drives the actual traffic update loop through a positive unmarked widening, a 3.7 m shelf where two heavy vehicles do not fit, a backing player, a parked player, a diagonally parked bus, an occupied rear path, and a pass on the playable Himalayan approach with world-space hull-corner checks. There is no driver animation, multi-vehicle priority scheduler, cross-junction passing guarantee, or physical-GPU frame-rate certification in this change. In a genuine impasse, the drivers wait rather than being teleported or crossing the cliff.
