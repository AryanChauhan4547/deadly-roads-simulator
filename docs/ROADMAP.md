# DEADLY ROADS — Master Requirements Checklist

Every major and minor requirement from the AAA graphics, SnowRunner visual
fidelity, complete UI/UX and persistent-handoff directives. Items are never
silently removed; deferred/infeasible items stay listed with a reason.
Statuses: Not Started / In Progress / Implemented / Tested / Verified.
Evidence must be honest (screenshots, tests, measurements) — no fake claims.
Root `../ROADMAP.md` remains the long-term product roadmap; this file is the
requirements tracker. Last updated: 2026-12-17, Milestone 2 graphical fidelity overhaul.

## Rendering engine
- [Tested] WebGL2 rendering with fallback preserved (default backend)
- [In Progress] WebGPU rendering where practical (opt-in; WGSL sky pending)
- [Tested] Physically based rendering materials
- [Implemented] Image-based lighting (procedural sky-derived IBL)
- [Implemented] HDR environment lighting intensity per preset
- [Implemented] Physically plausible sunlight / day-night sun
- [Implemented] Cascaded shadow maps with per-preset filtering
- [Implemented] Ambient occlusion (SSAO2 High+, preset-scaled; physical-GPU QA pending)
- [Implemented] Screen-space reflections (Cinematic preset, support-probed)
- [In Progress] Atmospheric scattering (procedural sky + fog; no volumetrics)
- [In Progress] Volumetric fog approximation (exp2 fog, smoothed transitions)
- [Implemented] Physically plausible exposure per preset
- [Tested] Cinematic tone mapping (ACES pinned)
- [Implemented] Anti-aliasing (canvas MSAA + preset FXAA)
- [Implemented] Dynamic resolution scaling (governor, preset-bounded)
- [Implemented] High-quality texture filtering (anisotropy 16 on procedural PBR sets)
- [Tested] GPU instancing (thin-instance vegetation/boulders, pre-existing)
- [Tested] Level-of-detail systems (terrain chunk LOD, pre-existing)
- [In Progress] Frustum/occlusion culling (Babylon frustum culling; occlusion pending)
- [In Progress] Asynchronous asset loading (chunk streaming; GLB pipeline pending)
- [Implemented] Graphics presets Low/Medium/High/Ultra/Cinematic
- [Implemented] Configurable shadow/vegetation/reflection/draw-distance/post settings via presets
- [In Progress] 60 FPS on suitable hardware (unverified on physical GPU)

## Vehicles (visual; physics owned by Codex branch)
- [In Progress] Accurate real-world proportions (procedural models)
- [Implemented] Detailed chassis and bodywork (profile-prism cab/hood, C-channel frame, axles/diffs/propshafts; procedural, not GLB)
- [Implemented] Realistic tyre geometry and tread (lathe profile + geometric chevron/shoulder lugs)
- [Implemented] PBR rubber and metallic materials
- [Implemented] Detailed headlights/taillights (twin-round, fog, tail clusters, emissive lenses)
- [In Progress] Functional indicators
- [Implemented] Windshield reflections (glass PBR + environment intensity)
- [Tested] Side mirrors (RTT, pre-existing)
- [Implemented] Detailed cabin interiors (dash, seats, headliner, bus 36 seats/passengers; cab camera framing QA pending on GPU)
- [Tested] Dashboard instruments (pre-existing)
- [Tested] Steering wheel animation (pre-existing)
- [Implemented] Suspension visual articulation (leaf/coil springs, shocks, radius rods; pivots unchanged)
- [Tested] Wheel rotation synchronized with physics (pre-existing)
- [In Progress] Brake/reverse lights
- [Implemented] Dirt, dust, mud and wetness effects on vehicles (dust-wash paint, mud splatter decals, wetness response)
- [Not Started] Authored original GLB truck/bus assets (licensed/original only)
- [In Progress] No simple rectangular boxes as final models — improved (beveled/profile geometry, merged detail) but still procedural primitive-composed; authored GLB remains the end state

## Environment / SnowRunner-fidelity world
- [Tested] Dangerous mountain passes, narrow cliffside roads (pre-existing)
- [Tested] Realistic road elevation/gradients (pre-existing)
- [Tested] Deep valleys and ravines (pre-existing)
- [Implemented] Natural rock formations (displaced icosphere boulders/erratics/talus, strata vertex color)
- [Implemented] Mountain vegetation / pine forests (road-biased clustered pines/shrubs/tufts, treeline gating)
- [In Progress] Rivers and water crossings (fords exist; waterfalls pending)
- [In Progress] Roadside villages / settlements
- [Not Started] Bridges and tunnels
- [In Progress] Construction zones / road crew
- [Implemented] Damaged road surfaces (rut bands, edge breakup, mud/asphalt splat layers)
- [Tested] Landslide environments (rockfall zones, pre-existing)
- [Implemented] Snow-covered peaks / snow surfaces (patchy snowline vertex color + snow PBR splat layer)
- [Implemented] Mud/gravel/wet road surface visuals (9 procedural PBR sets + terrain splat shader, puddle wetness)
- [Not Started] Mud deformation / persistent tyre tracks
- [Implemented] Natural roadside debris (talus, fallen debris, retaining walls, milestones, signage, prayer flags)
- [In Progress] Non-repetitive terrain, no visibly tiled textures (leopard mottling killed, macro breakup; close-up tiling still visible in places)
- [In Progress] One visually exceptional playable mountain route (hero route detailed; not yet SnowRunner-grade, GPU QA pending)

## Weather and atmosphere
- [Tested] Dynamic day/night, sunrise/sunset (pre-existing)
- [In Progress] Realistic cloud coverage
- [Tested] Rainfall (pre-existing; preset particle scaling now wired)
- [Not Started] Snowfall
- [Tested] Mountain fog (pre-existing; transitions smoothed)
- [In Progress] Thunderstorms (lightning in sky shader)
- [Implemented] Wet roads / wetness material response
- [Implemented] Water puddles (wetness-driven reflective patches in terrain splat shader)
- [Implemented] Headlight illumination (detailed housings + existing spot lights repositioned)
- [Not Started] Dust particles
- [Not Started] Wind-driven vegetation
- [Implemented] Atmospheric mountain haze (fog tracks horizon)

## UI/UX system
- [Implemented] Design system: semantic tokens, type/spacing scales, states
- [In Progress] Icon system (no emoji icons; custom icon set pending)
- [Implemented] Responsive breakpoints + reduced-motion support
- [In Progress] Accessibility: contrast/focus (audit pending)
- [Not Started] Startup/loading screen overhaul
- [Tested] Cinematic main menu (real controls only)
- [In Progress] Continue/new journey, free drive (exist); career mode (pending)
- [Tested] Garage with real customization (pre-existing; visual polish pending)
- [Not Started] Interactive 3D garage inspection/rotation
- [Not Started] World map and navigation UI
- [Tested] Driving HUD with real telemetry only
- [In Progress] HUD navigation/route objectives/warnings completeness
- [Tested] Pause/settings with persistence (pre-existing)
- [In Progress] Graphics/controls/audio/accessibility settings completeness
- [Tested] Mission selection, recovery interface (pre-existing)
- [In Progress] Career progression / trip completion / accident reporting UI
- [In Progress] Dynamic event warnings
- [Implemented] Motion design with reduced-motion respect
- [Not Started] UI audio
- [In Progress] Keyboard navigation; controller navigation pending
- [Tested] Multiple viewports (1280×720, 390×844 screenshots)
- [Verified] Every implemented button works — menu/HUD controls wired to real
  functionality; unavailable systems documented, not faked

## QA, performance, handoff
- [Tested] Before/after screenshots at desktop + mobile viewports
- [In Progress] Screenshot comparison automation
- [Not Started] Gameplay recording capture
- [Implemented] Frame time / draw call / vertex measurement (telemetry)
- [In Progress] GPU usage and asset-loading measurement
- [Verified] No fabricated FPS/quality claims (SwiftShader labeled as CPU raster)
- [Implemented] Persistent handoff docs (AGENTS, AI_HANDOFF, DEVELOPMENT_STATUS,
  ROADMAP checklist, TEST_RESULTS, PERFORMANCE_REPORT; root ARCHITECTURE/
  KNOWN_ISSUES canonical)
- [Implemented] Isolated branch/worktree; physics branch untouched
- [In Progress] Meaningful commits + push of validated branch (this milestone)
- [Verified] No merge to main without approval; no secrets/unlicensed assets
- [Not Started] Full Playwright e2e green run for this milestone (browser
  download blocked; see TEST_RESULTS.md)
