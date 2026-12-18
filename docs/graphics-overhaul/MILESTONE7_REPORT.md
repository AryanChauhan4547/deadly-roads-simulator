# Milestone 7 — Defect fixes only (approved order)

Date: 2026-12-18. Branch `muse/graphics-ui-overhaul` (from `c9955ed`).
Aryan: game still very bad, no improvements visible, many bugs; approved
fixing the self-audit defects in order with screenshot evidence.

1. **HUD compact:** telemetry bar 760→560 px, smaller type/padding, quick
   actions shortened (Cam/Hide/AI/Garage/Settings/Audio/Photo/preset/Menu),
   left feed 320→210 px, minimap 168 px at 82% opacity, alerts 4→2,
   instrument cluster 408→304 px, speed numeral smaller, pills compact.
   Real telemetry and accessibility labels/testids kept.
2. **FPS counter:** root cause — slow frames rounded to integer `0 FPS`
   (e.g. 0.1–0.4 FPS in SwiftShader). Now one decimal below 10 FPS, and
   when frame generation is active it shows presented FPS plus
   "(rendered + FG)" separately. Browser QA evidence: badge read
   `0.1 FPS` then `4.4 FPS (4.4 rendered + FG)` — a real changing number,
   zero console/page errors. Headless SwiftShader CPU raster, NOT Mac GPU.
3. **Vegetation grounding:** slope gates tightened (pines 1.05→0.58,
   shrubs 1.15→0.52, tufts 0.9→0.48), shallower burial, deeper blue-green
   pine tones. No trees/shrubs planted on cliff faces.
4. **Cliff/road tiling:** schist repeat ~2× larger (uvScale 5.5→2.6),
   gravel repeat 13→6.5 with softer normals (cobblestone read reduced),
   macro breakup strengthened in splat shader.
5. **Chase camera:** height 3.55→2.6 m (bus 4.0→3.05), slightly farther
   back, lower look target — wheels/road visible, less top-down. Cab kept.
6. **Menu:** scrim lightened (0.93→0.78 left, 0.12 right) so corridor and
   truck show; `seg-main-01` debug text removed ("Baltal corridor"),
   verified absent in browser QA.

Evidence: before `screenshots/m6-after-driving.png`, `m6-after-menu.png`;
after `screenshots/m7-after-driving.png`, `m7-after-driving2.png`,
`m7-after-menu.png` (960×540, High, SwiftShader).

Validation: typecheck clean, unit+integration 97/97, build passes,
browser drive zero console errors. Draws ~1,083, verts ~239,948
(SwiftShader). E2E suite not run. Frame-gen/60 FPS lock preserved.

Honest gaps: still stylized low-poly vegetation/terrain, shrubs simple,
menu backdrop partly shadow-side, Mac GPU FPS/visuals unverified —
Aryan's playtest/rating is the verdict. Not AAA/SnowRunner parity.
