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
