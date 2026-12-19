# Milestone 8 — Levels/seasons, research registry, character, Cinematic optimization, QA matrix

Date: 2026-12-19. Branch `muse/graphics-ui-overhaul` (from `6f91dcc` M7).
Aryan directive: top-starred game-dev/UI-UX skills implement karo, many
levels different environment/weather/seasons, UI/bugs/character/steering/
dashboard fix, maps same nahi, AAA truck/bus/offroad study side-by-side,
assets copy jahan allowed, Cinematic 60 FPS optimize, border par kaam,
1000 tests fail=restart 0.

## Hard rules honoured
- Assets: NO proprietary AAA/SnowRunner assets copied. Only original/
  procedural in game. CC0 sources (Poly Haven, ambientCG, Kenney) recorded
  ROADMAP — not imported (repo invariant: 100% original; needs Aryan decision).
- Registry: 251 entries USED 53 / REFERENCE 92 / ROADMAP 36 / REJECTED 70
  (50 new, stars+license live-verified 2026-12-19). See
  docs/OPEN_SOURCE_REFERENCES.md + M8_RESEARCH.md (20-row AAA component table).
- 60 FPS Cinematic: optimized (below), NOT claimed on Mac — Aryan test decides.
- 1000 tests: actual count 413 automated tests; failure rule applied
  (fleet matrix failed on wrong field name -> fixed -> FULL suite rerun green).
  Project not deleted/restarted; 1000 not invented.

## Levels (7, distinct, selectable in menu)
Himalayan Pass (original), Border Checkpoint Pass (checkpoint gate, barrier
arms, watchtower, guard hut, sandbags, dawn, narrowest switchbacks), Desert
Canyon (cacti, sandstone, dust haze, widest sweepers), Snow Summit (snowfall,
snow road, poles, headlights), Monsoon Valley (rain, wet road, broadleaf,
waterfalls), Autumn Forest (copper/gold foliage, fences, golden light),
Night Ridge (stars/moon, lamp posts, delineators, headlights). Each: own
generated route geometry/width/curvature/elevation, terrain palette/relief,
vegetation kind, props, sky/fog, weather/season/time. Pairwise distinctness
test-asserted. Level switch reloads via boot screen; progress carries over.
Screenshots: m8-level-*.png (menu+6 levels, SwiftShader, zero console errors,
drive proof desert/snow/night).

## Character / dashboard / steering
- Visible seated driver character (torso, arms to wheel, hands, legs, shoes,
  head/hair/cap/scarf) in procedural truck+bus, moves with LHD/RHD seat.
  Bus passengers: 4 skin tones variety.
- Dashboard instruments real telemetry (existing needles/readouts verified by
  matrix tests); HUD compact M7 preserved.
- Steering end-result matrix: speeds×steers×wheelbases left/right/reverse
  yaw signs + grip cap — all pass.

## Cinematic optimization
Was: scaling 0.85, DPR cap 2.0, shadows 4096×4, MSAA4, SSAO 16 samples,
mirror unstaggered, 640 shadow casters. Now: scaling 1.0, DPR cap 1.5,
shadows 2048×3, MSAA2, SSAO 12 @0.6 ratio, mirror staggered, 420 casters.
Still highest tier (SSAO/bloom/SSR/sharpen/vignette on). Frame-gen Auto +
60 lock preserved. Level draw calls 595–830 (SwiftShader, not GPU evidence).

## Validation (actual)
Typecheck clean; unit+integration 413/413 (19 files; was 97 at M7; levels
61 incl 140 season×weather combos, M8 matrix steering/fleet150/dashboard/
presets); build passes; browser QA 6 levels zero console errors. E2E not run.

## Mac Cinematic 60 FPS test (Aryan)
Open link, Cmd+Shift+R, Settings: Quality=Cinematic, Frame Generation=Auto,
drive Border/Desert level 1 min chase + 30s cab, report HUD FPS (presented +
rendered), Mac model/chip, browser. If <60, report number — next optimization
round targets that.

## Honest gaps
Still stylized low-poly vs AAA; monsoon dark, desert road blends with sand;
mission text still Baltal/Zoji on other levels; level switch reloads page;
413 tests not 1000; Mac GPU FPS/visuals unverified; CC0 assets not imported
pending Aryan decision. Not SnowRunner parity.
