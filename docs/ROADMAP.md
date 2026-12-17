# DEADLY ROADS — Master Requirements Checklist

Every major and minor requirement from the AAA graphics, SnowRunner visual
fidelity, complete UI/UX and persistent-handoff directives. Items are never
silently removed; deferred/infeasible items stay listed with a reason.
Statuses: Not Started / In Progress / Implemented / Tested / Verified.
Evidence must be honest (screenshots, tests, measurements) — no fake claims.
Root `../ROADMAP.md` remains the long-term product roadmap; this file is the
requirements tracker. Last updated: 2026-12-17, graphics/UI Milestone 1.

## Rendering engine
- [Tested] WebGL2 rendering with fallback preserved (default backend)
- [In Progress] WebGPU rendering where practical (opt-in; WGSL sky pending)
- [Tested] Physically based rendering materials
- [Implemented] Image-based lighting (procedural sky-derived IBL)
- [Implemented] HDR environment lighting intensity per preset
- [Implemented] Physically plausible sunlight / day-night sun
- [Implemented] Cascaded shadow maps with per-preset filtering
- [Not Started] Ambient occlusion (SSAO/GTAO)
- [Not Started] Screen-space reflections
- [In Progress] Atmospheric scattering (procedural sky + fog; no volumetrics)
- [In Progress] Volumetric fog approximation (exp2 fog, smoothed transitions)
- [Implemented] Physically plausible exposure per preset
- [Tested] Cinematic tone mapping (ACES pinned)
- [Implemented] Anti-aliasing (canvas MSAA + preset FXAA)
- [Implemented] Dynamic resolution scaling (governor, preset-bounded)
- [In Progress] High-quality texture filtering (procedural textures; anisotropy audit pending)
- [Tested] GPU instancing (thin-instance vegetation/boulders, pre-existing)
- [Tested] Level-of-detail systems (terrain chunk LOD, pre-existing)
- [In Progress] Frustum/occlusion culling (Babylon frustum culling; occlusion pending)
- [In Progress] Asynchronous asset loading (chunk streaming; GLB pipeline pending)
- [Implemented] Graphics presets Low/Medium/High/Ultra/Cinematic
- [Implemented] Configurable shadow/vegetation/reflection/draw-distance/post settings via presets
- [In Progress] 60 FPS on suitable hardware (unverified on physical GPU)

## Vehicles (visual; physics owned by Codex branch)
- [In Progress] Accurate real-world proportions (procedural models)
- [In Progress] Detailed chassis and bodywork
- [In Progress] Realistic tyre geometry and tread
- [Implemented] PBR rubber and metallic materials
- [In Progress] Detailed headlights/taillights
- [In Progress] Functional indicators
- [Implemented] Windshield reflections (glass PBR + environment intensity)
- [Tested] Side mirrors (RTT, pre-existing)
- [In Progress] Detailed cabin interiors
- [Tested] Dashboard instruments (pre-existing)
- [Tested] Steering wheel animation (pre-existing)
- [In Progress] Suspension visual articulation
- [Tested] Wheel rotation synchronized with physics (pre-existing)
- [In Progress] Brake/reverse lights
- [In Progress] Dirt, dust, mud and wetness effects on vehicles
- [Not Started] Authored original GLB truck/bus assets (licensed/original only)
- [In Progress] No simple rectangular boxes as final models — NOT met; procedural
  primitive-composed models remain, hence In Progress items above

## Environment / SnowRunner-fidelity world
- [Tested] Dangerous mountain passes, narrow cliffside roads (pre-existing)
- [Tested] Realistic road elevation/gradients (pre-existing)
- [Tested] Deep valleys and ravines (pre-existing)
- [In Progress] Natural rock formations
- [In Progress] Mountain vegetation / pine forests
- [In Progress] Rivers and water crossings (fords exist; waterfalls pending)
- [In Progress] Roadside villages / settlements
- [Not Started] Bridges and tunnels
- [In Progress] Construction zones / road crew
- [In Progress] Damaged road surfaces
- [Tested] Landslide environments (rockfall zones, pre-existing)
- [In Progress] Snow-covered peaks / snow surfaces
- [In Progress] Mud/gravel/wet road surface visuals
- [Not Started] Mud deformation / persistent tyre tracks
- [In Progress] Natural roadside debris
- [In Progress] Non-repetitive terrain, no visibly tiled textures (mottling remains)
- [In Progress] One visually exceptional playable mountain route (hero route)

## Weather and atmosphere
- [Tested] Dynamic day/night, sunrise/sunset (pre-existing)
- [In Progress] Realistic cloud coverage
- [Tested] Rainfall (pre-existing; preset particle scaling now wired)
- [Not Started] Snowfall
- [Tested] Mountain fog (pre-existing; transitions smoothed)
- [In Progress] Thunderstorms (lightning in sky shader)
- [Implemented] Wet roads / wetness material response
- [In Progress] Water puddles
- [In Progress] Headlight illumination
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
