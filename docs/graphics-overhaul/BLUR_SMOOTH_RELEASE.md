# BLUR + SMOOTH RELEASE — 2026-12-19 (Aryan: debug, smooth, visuals very blurry)

## Root causes of blur (measured, not guessed)
1. **Medium preset started blurry on Retina**: DPR cap 1.0 / scaling 1.25 =
   **0.8 effective pixels per CSS pixel**. QA (1280×720 CSS, DPR 2):
   canvas **1024×576** displayed on a 2560×1440-native panel = 2.5× upscale.
2. **Governor crushed resolution first and hardest**: steps up to ×1.5 every
   0.12 s, ceiling scaling 2.5 = **0.4 effective** on Medium (5× upscale).
   The post ladder (SSR/SSAO/bloom) only stepped every 1.2 s, in parallel.
3. **Adaptive ladder killed sharpen at level 3** — blurriest exactly when
   overloaded. Sharpen edge amounts were weak (0.18–0.28).
4. **FXAA on High/Cinematic** softened edges where MSAA was affordable.
5. **Frame-gen generated frames** were bilinear reprojection with no
   sharpening: every other presented frame softer (blur in motion).
6. Anisotropy 8 on CC0 ground, 4 on vehicle/GLB textures (grazing smear).
7. Loose chase camera (posRate 4.6) read as swimmy in turns.

## Fixes
- **Sharpness floor** (`sharpnessFloorMaxScaling`): governor ceiling =
  baseline×1.35, never past **0.8 effective** (Medium/High/Cinematic/Ultra)
  or 0.6 (Low). Medium worst case is now the old *starting* point.
- **Ladder-first governor**: post/shadow/mirror ladder steps every 0.8 s
  from >1.15× budget; resolution may step only after 2.4 s sustained
  overload (severe >2.2×: immediate gentle ×1.15), steps ×1.06–1.15,
  cooldown 0.5 s; upscale recovery faster (÷1.12 every 1.5 s).
- **Presets**: Medium 0.8→**1.0 effective**; Low 0.667→0.75 + sharpen on;
  High/Cinematic **MSAA2, FXAA off**; Ultra MSAA4 FXAA off; sharpen
  0.32–0.5 (Medium 0.5). Ladder level 3: bloom off, mirrors shrunk,
  **sharpen kept and raised to ≥0.55**.
- **Frame-gen**: CAS-style contrast-clamped unsharp (4 taps) on generated
  frames only.
- **Anisotropy**: CC0 ground 16, vehicle/GLB textures 8 (terrain already 16).
- **Smooth**: shader/material prewarm during boot (`whenReadyAsync`,
  6 s bound) so first-drive frames don't compile-hitch; camera per-tick
  allocations removed (120 Hz temps); chase tightened 4.6/7 → 6.4/9 rates.
- **Learned from games** (SnowRunner TAA+MSAA+CAS, ETS2 native scaling +
  max anisotropy + mirror-first cuts, MudRunner dust): implemented as
  above + dust/spray rate/alpha up. Registry +2 REFERENCE entries
  (FidelityFX-CAS ★234 MIT, FidelityFX-FSR ★2,208 MIT, live-verified
  2026-12-19 via gh api; no code copied). Registry total **253 =
  USED 54 · REFERENCE 94 · ROADMAP 35 · REJECTED 70**.

## Evidence (SwiftShader CPU raster ≠ Mac GPU; no Mac FPS claim)
Same spot (seg-main-01 s=0.02), Medium, 1280×720 CSS @ DPR 2:
- Before: canvas 1024×576, effective **0.8**, hardwareScaling 1.25.
- After: canvas **1280×720**, effective **1.0**, hardwareScaling 1.0.
- Screenshots: `screenshots/blur-before-retina-medium.png`,
  `blur-after-retina-medium.png`, `blur-before-closeup.png`,
  `blur-after-closeup.png` (grille mesh/wood grain/rails visibly crisper).
- Steering regression identical before/after: yaw Δ53.1°, 28.2 km/h,
  dash RPM 1623, AI 5. Zero console errors (single-level + 7-level QA:
  see commit message / QA script `scripts/blur-smooth-qa.mjs`).
- Tests: typecheck pass, **432/432 unit** (4 new blur-floor tests), build pass.
  E2E not run.

## Release
- Branch `muse/graphics-ui-overhaul` (commit in git log; parent adds
  GitHub Release + Pages links here).
- Playable zip: `deadly-roads-latest-playable.zip` (dist, base `/`;
  serve locally, e.g. `npx serve dist` — Pages build is separate).

## Honest gaps
- Mac GPU FPS/sharpness unverified until Aryan drives it: Medium should
  now look native-CSS sharp; if still laggy, HUD FPS + preset needed —
  next lever is draw calls (~956 in QA scene), not resolution.
- No true TAA/FSR upscale (WebGL2 cost); MSAA+sharpen+floor instead.
- SwiftShader frame times in QA are seconds/frame — sharpness evidence
  only, never an FPS number.
