# Drivetrain audio realism: review gate

This restores the original procedural diesel revision after loss of its temporary worktree. It is based on public revision `7d6aa71`. Runtime changes were reconstructed from the recorded implementation commands; the test script and this note were recreated separately. Prior local Git objects were not recovered. References to earlier tests or listening gates are historical only; new runs are reported against the new commit explicitly.

This work is an engine, gearbox and air-brake pass, not an update to all rain, impact, traffic or surface sounds. It exposes read-only drive and service-brake demand, combustion torque, traction-capped equivalent torque and force actually applied by the retarder. Nothing changes the physics equations or mappings. In reverse, S is drive and W is service brake. Sounds follow the actual action rather than those key names. The retarder sound follows delivered braking, not merely its enabled flag.

The file-free PCM covers 73 four-stroke cycles per engine (7.3 s at 1,200 RPM): timing, pressure rise and pulse strength vary around the firing order. One pressure voice is active per engine, with a bounded crossfade on category swaps. The truck and rear-engined coach have distinct casing/exhaust resonances and camera filters. Engine braking uses this engine pressure texture rather than a separate square buzz. Existing gesture unlock, master volume/mute, bounded transients and separate phases for ambient noise playback are retained. No outside audio.

## Before listening approval

1. Build a known baseline and this candidate separately. Use the same clear scene, chosen route, payload and camera. Record the actual master audio locally at a fixed sample rate. Keep the clips private until approved; don't substitute a waveform visualization or synthetic proxy for game audio.
2. For each vehicle, capture settled idle, a loaded low-range climb, lift/coast at comparable RPM, applied retarder at comparable RPM, and reverse with S drive and W brake release. Repeat idle/pull in cab and chase. The neutral simulation is fixed at idle. For a strictly matched engine-state pair, feed the same recorded RPM trace and the separately measured pull/lift/retarder torque envelopes through each real mixer, keeping venue, input timing and output routing unchanged.
3. Use one fixed gain per engine/build to match active-set loudness within about 0.5 dB while maintaining peak headroom. Don't normalize clips independently or add compression that conceals changes in load. Randomize labels A/B and alternate hearing order. Only reveal the variants once observations are written.
4. Listen on both headphones and laptop speakers. Assess whether the load change, exhaust brake and reverse pedal response sound natural, whether truck and coach remain distinguishable, and whether changes in view or mute introduce unwanted pops. A successful signal smoke does not establish this.

The non-recording runtime smoke builds and tests one real vehicle locally. With Playwright Chromium installed, run `npm run build` and then `AUDIO_SMOKE_VEHICLE=bus node scripts/audio-smoke.mjs` (use `truck` for Garuda). Optional configuration: `CHROMIUM_PATH`, `AUDIO_SMOKE_DIST`, `AUDIO_SMOKE_RESULT`, `AUDIO_BUILD_SHA`, and `AUDIO_SMOKE_VOICE=periodic` for the older oscillator baseline. The report fingerprints the entry bundle and records the real waveform and game motion. It does not record clips, establish the same vehicle RPM when changing cameras, approve realism, or benchmark Mac/console/mobile FPS.

No public preview or release follows automatically from these checks.

## Recovery verification

The durable reconstructed runtime passed a fresh typecheck, 131 unit/integration tests and production build against the exact baseline. The rebuilt entry is not byte-identical to the previous candidate's recorded bundle fingerprint; that earlier coach smoke is historical evidence only. The runtime assertions, generated signal and hardware listening criteria must be verified on the recovered build separately.
