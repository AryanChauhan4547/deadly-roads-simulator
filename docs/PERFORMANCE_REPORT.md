# Performance Report

Canonical history: `../PERFORMANCE_BENCHMARKS.md`. SwiftShader = CPU
rasterization; never present it as GPU FPS.

## 2026-12-17 headless SwiftShader, preview build, cargo mission
| Capture | Viewport | FPS | Frame ms | Draw calls | Active vertices | Heap MB |
| --- | --- | --- | --- | --- | --- | --- |
| Before | 1280×720 | 5.3 | 190.0 | 1,592 | 91,618 | 61.0 |
| After | 1280×720 | 7.1 | 140.6 | 1,614 | 99,946 | 73.1 |
| Before | 390×844 | 5.7 | 176.8 | 1,569 | 83,829 | 68.9 |
| After | 390×844 | 6.4 | 156.4 | 1,592 | 90,973 | 64.8 |

Physics step readings in these runs are inflated by CPU-raster contention
and are not used as physics benchmarks. Physical-GPU FPS: not yet measured
for this milestone.

## 2026-12-17 Milestone 2 headless SwiftShader (CPU raster, NOT GPU)
| Capture | Viewport | FPS | Frame ms | Draw calls | Active vertices |
| --- | --- | --- | --- | --- | --- |
| M1 final chase | 1280×720 | 7.1 | 140.6 | 1,614 | 99,946 |
| M2 chase | 1280×720 | 4.5 | ~220 | 1,224 | 246,239 |
| M2 bus chase | 1280×720 | 5.1 | 195.7 | 1,141 | 220,983 |
| M2 mobile | 390×844 | 5.0 | 200.0 | 468* | 238,232 |

*Mobile snapshot taken before mission scene fully populated; not comparable.
Draw calls −24% vs M1 despite SSAO prepass + world shadow casters;
vertices +146% (detailed geometry). SwiftShader FPS is not GPU FPS.
Physical-GPU test instructions: docs/graphics-overhaul/MILESTONE2_REPORT.md.

## Ford water budget

One shared PBR material and one streamed mesh per near ford, as before. The ribbon is static and capped at 388 vertices, with shoreline colour and opacity calculated only when the chunk is built. Dry positions are rejected by two crossing bounds; points near water test strip bounds and only candidate triangles before querying the terrain. No additional render target, water reflection pass, fluid solver or per-frame geometry rebuild. This is a structural budget, **not** a measured device frame time. Sustained M1/mobile/console and physical-GPU performance remain unverified.
