# Milestone 8 Track A — Research: AAA components, registry additions, implement-now list

Date: 2026-12-19. Branch `muse/graphics-ui-overhaul`, HEAD `6f91dcc` (M7).
Research + registry only; no src changes in this track, no commit/push (coordinator integrates).
Registry: `docs/OPEN_SOURCE_REFERENCES.md` Part 3, entries 202–251 (50 new; total 251 =
USED 53 · REFERENCE 92 · ROADMAP 36 · REJECTED 70). Stars/license live-verified 2026-12-19
via GitHub API (`gh api repos/<owner>/<repo>`); CC0 sites via their own license statements.

Honest baseline (from M7 report + ROADMAP, not marketing): ACES/IBL/CSM/SSAO2/SSR presets,
150 parametric GLB fleet, garage/contracts/progression/minimap/photo mode, living-world AI
(capped at 5, M5), tyre-track decals, day-night/rain/fog, procedural audio, IndexedDB save.
Still stylized low-poly vegetation/terrain, close-up texture tiling in places, mud height
deformation pending, bridges/tunnels not started, snowfall not started, fatigue/rest not
modeled, replay/tutorial/accolades roadmap, Mac physical-GPU FPS and visuals unverified
(SwiftShader numbers are CPU raster, never GPU FPS). Aryan rated recent builds very poorly;
nothing below claims AAA/SnowRunner parity.

## Reference games studied (component-wise, reference only — no assets/UI/names copied)

- **SnowRunner / MudRunner / Spintires:** terrain is the antagonist — deformable mud/snow
  (heightfield + higher-res mud layer, GPU displacement, wheelspin digs ruts deeper), water
  current pushes vehicles, AWD/diff-lock/low-range/winch as normal driving tools with costs
  (fuel, turning), tyre choice per surface, contracts/tasks/contests, watchtowers revealing
  map, garage upgrades that change capability, fuel/repair/recovery economy, rank unlocks.
- **ETS2 / ATS:** detailed cab + working dashboard, Route Advisor (nav tab, speed/limit,
  gear, damage, fuel, fatigue, time, money), job market + company/fleet management, fatigue
  and mandatory rest (expanded rest mechanic in newer updates), service/fuel/rest stops as
  route planning, huge mod ecosystem, second-screen telemetry dashboards in the community.
- **Forza Horizon 5:** accessibility depth (colorblind UI/world filters separately, high
  contrast, HUD element toggles, notification duration, controller remapping, FOV), character
  customization + photo-mode poses, seasonal weather changing the same map, HUD information
  hierarchy (core gauge always on, objective top-left, minimap as-needed), photo mode with
  aperture/exposure/filters/hide-UI.
- **Mobile offroad/truck (Offroad Outlaws, Truck Simulator: Ultimate):** deep suspension/
  tyre-pressure tuning, map maker/community trails, multiplayer convoys, detailed cockpits
  with working dials/wipers/mirrors, touch-control layout customization + notch-safe buttons,
  tycoon/fleet layer, rest areas, weather forecast. Licensed trucks there are NOT a model
  for us — original brands only (AGENTS.md invariant 6).

## Component comparison: AAA feature → our status → feasible priority

Priority key: P0 = implement now (browser-feasible, visible), P1 = next, P2 = roadmap,
X = not feasible / not wanted in browser scope. Effort is relative, not a time promise.

| Component (reference) | Our status at M7 | Feasible implementation | Priority |
|---|---|---|---|
| Deformable mud/snow terrain (SnowRunner/MudRunner) | Tyre-track decal ribbons + slip/wetness; no height deformation | Local render-target height/splat deformation around wheels (visual sink + rut darkening) before true physics deformation; cap resolution by preset | P0 visual, P2 physics |
| Water crossings with current/drag (MudRunner) | Fords exist; waterfalls pending | Surface-type drag + spray + bow wake in existing ford zones; no fluid sim | P1 |
| AWD / diff-lock / low-range with costs (SnowRunner) | Heavy-vehicle physics exists (separate branch ownership) | HUD state + fuel/turning cost surfacing; physics changes belong to physics branch, coordinate don't fork | P1 |
| Winch as normal tool (SnowRunner) | Paid winch/tow recovery exists; recovery dialog gated off M4b | Anchor-point winch to trees/rocks with cable visual + tension, gated by Aryan's deferred-recovery decision | P1 (decision-gated) |
| Tyre choice per surface (SnowRunner) | Fleet specs/paint/upgrades exist | Tyre categories (highway/all-terrain/mud/chains) affecting grip spec + tread visual in garage | P0 |
| Contracts/tasks/contests + rank unlocks (SnowRunner) | Contracts board + XP/level from real stats | Contest timers, region completion %, unlock gates tied to existing XP | P1 |
| Watchtower/map reveal (SnowRunner) | Minimap/nav polish; settlements/vista points | Fog-of-war minimap reveal at vista points | P1 |
| Cab dashboard, working instruments (ETS2/mobile) | Detailed cabin interiors, dashboard instruments + steering animation tested; cab framing QA pending on GPU | Verify cab framing on real GPU first; add warning-light cluster, wiper/indicator states, trip computer page | P0 verify, P1 features |
| Route Advisor tabs (ETS2) | Real-telemetry HUD (compacted M7), minimap | Tabbed advisor: nav / job / damage / fuel-range / rest; keyboard-cycle, hideable | P0 |
| Fatigue/rest (ETS2/ATS) | Not modeled | Optional fatigue meter + rest stops (dhaba/depot), settings toggle, no microsleep punishment by default | P1 |
| Company/fleet tycoon (ETS2/mobile) | Economy, progression, fleet selection persist | Driver hiring/AI fleet income only after core driving is rated good | P2 |
| Character customization (FH5) | Bus passengers exist; no player character system | Original driver character in cab (hands on wheel) + garage avatar with clothing colors; no licensed likeness | P1 |
| Photo mode depth (FH5) | Pause/orbit/zoom/FOV/hide HUD/capture | Exposure/temperature sliders, rule-of-thirds grid, driver pose beside vehicle | P1 |
| Accessibility suite (FH5) | Reduced motion/contrast partial, options wired | HUD element toggles, notification duration, colorblind-safe HUD palette, text scale, full remapping | P0 |
| Seasonal/weather identity (FH5/ETS2) | Day-night, rain, fog, wetness, wind coupling; snowfall not started | Snowfall + snowline shift, weather forecast card in contracts, SunCalc-driven sun (registry 225) | P0 snowfall, P1 forecast |
| Levels/biomes variety (all) | One hero Himalayan corridor; bridges/tunnels not started | Second route variant (high pass + tunnel/bridge set-piece), checkpoint pacing, vista reveals | P0 set-piece, P1 route |
| AI traffic/pedestrians/wildlife (GTA/ETS2) | Living-world AI, cap 5, passing-bay negotiation | Navmesh (Recast 217/242) or Yuka steering (236) only if custom AI measurably fails; keep cap until GPU FPS known | P1 evaluate |
| Multiplayer/co-op convoys (SnowRunner/mobile) | Not present | Not feasible in current browser scope without server/auth/anti-cheat budget | X for now |
| Mod support / map maker (ETS2/Offroad Outlaws) | Fleet generator + Blender rebuild pipeline seed | Route/vehicle JSON import with schema validation (existing schemas) before any editor UI | P2 |
| Optimization: texture compression (industry) | Procedural PBR, lazy GLB, meshopt evaluated, dynamic resolution | KTX2/Basis pipeline (227/237) + Spector.js dev profiling (234) + web-vitals field metrics (218); measure before/after | P0 measure |
| Optimization: draw calls / LOD (industry) | ~1,083 draws SwiftShader M7; thin-instance vegetation, chunk LOD | Merge/instance audit per preset, occlusion culling (roadmap), BVH query pattern (223) | P0 |

## Top 10 implement-now recommendations

Ordered by player-visible value per risk. Each needs screenshot evidence + honest FPS
(rendered vs presented, SwiftShader labeled) before any quality claim.

1. **Levels — one set-piece + surface identity:** a bridge/tunnel or landslide-bypass
   set-piece on the hero route plus stronger per-zone surface identity (mud corridor,
   snowline, rockfall). Bridges/tunnels are explicitly Not Started in ROADMAP; one authored
   set-piece beats more scattered props. (SnowRunner route-reading, not asset copying.)
2. **Terrain — visual mud/snow deformation:** wheel-local rut/sink render-target around the
   player vehicle (preset-scaled), deepening with wheelspin, fading on firm ground. This is
   the single most SnowRunner-defining feel we lack; true physics deformation stays P2.
3. **UI — Route-Advisor-style tabbed HUD panel:** nav/job/damage/fuel-range tabs, hideable,
   keyboard-cycled, building on M7's compact HUD instead of re-expanding it. Include
   HUD-element toggles + notification duration + text scale (FH5 accessibility pattern).
4. **Dashboard — cab verification then instruments:** first verify cab camera/framing on
   Aryan's Mac GPU (currently unverified), then warning-light cluster, indicator/wiper
   states, trip-computer page, tabular-numeral font candidate Inter (registry 209, OFL).
5. **Character — visible original driver:** hands-on-wheel driver in cab + simple garage
   avatar (clothing/skin-tone options, original geometry). Quaternius/KayKit are REFERENCE
   only (250/251); build original to satisfy the original-assets rule.
6. **Garage — tyre categories with real effect:** highway/all-terrain/mud/chains changing
   grip spec and tread appearance, explained per surface in the spec sheet. Cheap, visible,
   SnowRunner-core decision-making.
7. **Weather — snowfall + sun position:** snowfall particles (preset-scaled, ROADMAP gap),
   snowline movement, and SunCalc (225, BSD-2) for believable Himalayan sun/moon angles.
8. **Optimization — measure, then compress:** Spector.js (234) dev-only frame capture to
   find the real draw-call/shader hotspots, KTX2/Basis (227/237) texture pipeline with
   before/after VRAM + download numbers, web-vitals (218) for load/INP. No perf claim
   without physical-GPU numbers.
9. **UI/UX design system — one icon set + tokens:** adopt ONE of Lucide (207, verify
   LICENSE first) or Heroicons (208, MIT), formalize HUD/menu design tokens (spacing,
   type scale, colorblind-safe palette) from Radix/Mantine patterns (210/206, REFERENCE —
   do not adopt the libraries; Ant/MUI/Chakra rejected 202–204 for bloat/identity).
10. **Progression — contests + map reveal:** timed contests and vista-point minimap reveal
    with region completion %, reusing contracts/XP. Gives levels a reason to be replayed
    without new physics. Fatigue/rest (ETS2) is the next P1 after this, toggleable.

Explicitly NOT recommended now: multiplayer, gaussian splats (214/229 rejected), adopting
a component library, react-babylonjs refactor (240), soft-body physics port (238 GPL
reference only), importing CC0 assets before Aryan decides on the original-assets rule
(247–249 are ROADMAP-gated, however license-clean CC0 is).

## Sources

GitHub API live checks 2026-12-19 for every registry entry 202–246 and 251 (stars/license
in the registry table). Web reference (feature facts only): SnowRunner guides
(snowrunner.wiki, deadgoodreviews.com), MudRunner terrain-deformation interview (80.lv),
ETS2 Route Advisor + expanded rest mechanic (truck-simulator.fandom.com,
store.steampowered.com news), Forza Horizon 5 accessibility (support.forza.net,
news.xbox.com), Offroad Outlaws / Truck Simulator: Ultimate store listings
(play.google.com), CC0 license statements for Poly Haven / ambientCG / Kenney via their
license/support pages as summarized in 2026 CC0 asset guides. No proprietary assets, UI
art, names, or text copied; all implementation must remain original.
