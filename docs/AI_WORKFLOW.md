# DEADLY ROADS implementation and review pipeline

The project uses GPT-6.2 Astra **Ultra** and GPT-6.2 Sol **Ultra** for this workflow. The selected effort is Ultra for both. Do not silently substitute another model or lower effort; report unavailable access and pause or transfer only with the project owner's direction.

| Work | Astra Ultra | Sol Ultra |
| --- | --- | --- |
| Game concept, GDD and acceptance criteria | Lead and draft | Independently review game feel, scope and measurable gates |
| Technical architecture, schemas and platform boundaries | Lead design | Review integration ownership, portability and risks |
| Core gameplay and development | Implement and test | Review diffs and run independent regression checks |
| World and graphics | Co-design and build | Co-design and build |
| Audio and UI, including cockpit and accessibility | Co-design and build | Co-design and build |
| Optimization and frame pacing | Implement/fix the identified bottleneck; protect gameplay and appearance | Lead profiling and optimization design, compare before/after and review fixes |
| Packaging, PC/Mac compatibility, build verification and distribution | Collaborate on build, hardware checklist and release evidence | Collaborate on build, test and verification; confirm the same commit and artifact |

For shared disciplines, agree on the interface and file ownership before editing. One agent integrates at a time. Preserve work in isolated feature branches, exchange a reproducible test, and independently review the actual final diff and build. Use original assets only. No one merges main, changes repo visibility or submits store releases without the relevant approval. Stop before claiming native compatibility or a store-ready package that hasn't been built and tested.

## How a performance change lands

1. Sol records the same route, camera, weather, resolution, renderer and device, then isolates the limiting render/CPU/IO work. Distinguish software rendering from Apple Silicon GPU measurements, and do not turn a software smoke failure into a hardware claim.
2. Astra makes the smallest effective change and preserves mission state, control feel, collision safety and the look at the target setting. Remove only confirmed dead work; do not silently delete features.
3. Both check results on the same final build. Verify M1 as the minimum Mac performance target; use M3 as an additional hardware datapoint, not as M1 proof. Record a 150-second foreground test with raw timings, p95/p99, worst frame and hitches, along with device, visibility, camera and measured drive distance.
4. Report actual test status, known limitations and the improvement measured on the tested device. Keep the production build and any reference or method change reproducible.

## Commit and publish as work lands

Commit each small, independently useful and verified change on its assigned feature branch. Push that branch after checking the staged diff and relevant tests, and verify the remote commit/tree. Do not wait for an unrelated feature to land, and do not push draft captures or experimental proof as a finished release. Preserve authentic attribution; no empty commits, manufactured history, force push or merge to the default branch just to affect a profile graph. GitHub determines [which contributions count](https://docs.github.com/en/account-and-profile/how-tos/contribution-settings/troubleshooting-missing-contributions).
