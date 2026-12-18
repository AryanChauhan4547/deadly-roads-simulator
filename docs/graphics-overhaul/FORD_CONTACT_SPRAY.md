# Ford contact spray

The game already had camera-area rain particles, authored moving rock/timber debris, and the graded animated ford water ribbon. None of those effects responded to a specific wheel entering water. This pass adds only the player's local ford droplets; dry dust, rain-film tyre mist, distant AI vehicles, spray audio, and new rock/wood effects are separate work.

- Start from the rendered ford's triangle surface at each grounded wheel and the existing suspension pose. Require visible water above the tread, plus actual horizontal travel. Gently raise density with depth, speed and slip. The fan moves out from the wheel and trails behind the actual travel vector in both forward and reverse; stopping or leaving the water stops new emission, not the brief decay of droplets already in flight.
- The sprite is a small original procedural gradient. One lazily constructed 96-particle system handles the full truck/bus and follows the existing preset particle multipliers. It uses scene fog, no shadow caster, no new physics raycasts, and no shader or terrain edits. Far from a crossing, skip velocity readback and wheel transforms entirely.
- Preserve already-live droplet positions across floating-origin shifts. Vehicle switches clear stale droplets. Garage/menu/pause do not emit.
- Verification: the route/geometry test and NullEngine particle test cover dry banks, suspended wheels, rest, forward/reverse, preset scale, rebase, and reset. Runtime visuals and device frame budgets still need a controlled matched browser drive and physical M1 profiling; no FPS claim.
