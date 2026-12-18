# Roadside character locomotion

Scope: the existing village pedestrians, goats, yaks and dogs. No extra geometry, textures, draw passes or third-party assets.

- Idle now means the actor's position is held. When walking or fleeing, each rig advances its gait by horizontal distance travelled rather than sharing one world clock. Species use different stride lengths.
- Pedestrians swing opposing arms and legs; quadrupeds use diagonal limb pairs. A still-startled actor at the edge of its refuge keeps its AI state but settles its legs instead of running on the spot.
- This does not add foot IK, ground-height sampling, new pathfinding, boarding behavior or production character models. It does not establish a 60 FPS hardware result.

Verification on this branch: the three Babylon NullEngine scene regressions failed on the previous implementation (idle drift, same-side arm/leg swing, motion while stopped) and then passed. TypeScript, the complete 31-test unit/integration suite and the production build passed. Tests use the real character rigs and check mesh/material counts remain stable.
