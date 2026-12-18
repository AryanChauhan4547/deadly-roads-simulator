# Vehicle feel validation

Scope: `muse/vehicle-physics`. No rendering/environment rewrite or main merge.

- The service brake no longer enters reverse merely because it was held while stopping. On auto shift, release and apply it again after stopping for deliberate reverse.
- The road-wheel steering angles follow Ackermann geometry for both rigs; wheel roll projection and visible pivots use the same signed angle. The steering rack caps full-input slew while retaining near-full lock at low speed.
- Signed roll no longer folds a roof-down orientation back to zero, so the existing recovery check can identify an overturned rig.
- Added real Havok grade tests (both rigs, ±20% neutral roll, loaded +20% low-range launch) and flat-road launch, wheel roll and service braking. Unit and integration suite: 59 passed; typecheck and production build passed.

## Integration notes

Draft PR #7 already includes steering changes on a different branch. Review overlapping changes rather than double-applying geometry/animation changes. The automatic-reverse issue also exists at draft head `f5ae633`; port the fix and regression if that PR becomes the integration base. Do not merge into main as part of this work.

## Still open

- A loaded truck/bus drifted about 0.13–0.17 m in six seconds of stationary service/parking brake on a 20% grade during an exploratory Havok probe. Green tests do not certify static grade hold.
- Low-range first gear still permits a speed inconsistent with the displayed redline. Wheel-contact force sharing, low-speed slip, and on-hardware handling need separate validation.
- No physical-GPU or platform performance claims. Browser QA and grade tests measure different aspects of the build.
