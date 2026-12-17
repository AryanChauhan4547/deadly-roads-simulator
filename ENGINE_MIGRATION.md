# Native Engine Migration

**Status:** Unreal Engine 5 selected for the native production client. The browser game remains on Babylon.js + Havok. No Unreal gameplay project has been built yet.

## Decision

Use Unreal Engine 5 and Chaos Vehicles for the native high-fidelity client. Keep the current PWA as the browser client while native gameplay is built and verified in its own project. Do not remove the browser build or claim gameplay parity until the native client passes the gates below.

This choice is for the native visual and vehicle-simulation target. Unreal's Chaos Vehicles provides engine torque curves, gearbox ratios, wheel steering/rotation animation, and suspension simulation. Unity's WheelCollider also provides suspension and slip-based tire friction, so this decision does not claim that Unity lacks vehicle physics. We are choosing Unreal for this project's native high-fidelity direction and keeping the current web technology for direct browser play. [Unreal Chaos vehicle setup](https://dev.epicgames.com/documentation/en-us/unreal-engine/how-to-set-up-vehicles-in-unreal-engine?lang=en-US) · [Unity WheelCollider](https://docs.unity3d.com/jp/current/ScriptReference/WheelCollider.html)

## Delivery by platform

| Target | Client | Current status |
| --- | --- | --- |
| Desktop and mobile browsers | Babylon.js PWA | Existing playable client; current graphics and physics limitations remain documented in `KNOWN_ISSUES.md`. |
| Windows, macOS, Linux | Unreal Engine 5 native | Selected; project, vehicle pawn, and packaged builds are not implemented. |
| Android and iOS | Unreal Engine 5 native with device-profile quality tiers | Planned. Mobile rendering must be measured per device. Lumen has experimental support on some high-end Android configurations and is not supported on iOS/tvOS/iPadOS according to current Unreal documentation. [Lumen mobile limits](https://dev.epicgames.com/documentation/unreal-engine/using-lumen-global-illumination-on-mobile-in-unreal-engine) |
| PlayStation and Xbox | Unreal Engine 5 native | Long-term target after platform-holder access, SDK setup, engine build requirements, and per-console verification. Packaging documentation says console builds require a source engine build and platform access. [Packaging projects](https://dev.epicgames.com/documentation/unreal-engine/packaging-your-project?lang=en-US) |
| Browser access to the Unreal client | Optional Pixel Streaming service | Not a local browser build. Unreal renders on a remote GPU host and streams interactive video/audio to the browser, which introduces hosting, bandwidth, and network-latency requirements. [Pixel Streaming](https://dev.epicgames.com/documentation/unreal-engine/pixel-streaming-in-unreal-engine?lang=en-US) |

Pixel Streaming is optional and has no approved hosting budget or measured cost yet. It must not be presented as a free or offline browser export. Lumen and Nanite are selected per target profile; neither implies photorealism without suitable content, and their support differs by platform. [UE rendering requirements](https://dev.epicgames.com/documentation/en-us/unreal-engine/hardware-and-software-specifications-for-unreal-engine)

## Shared data contract

`src/schemas/data/*.json` remains the source of truth. `scripts/export-unreal-content.mjs` generates a versioned JSON import manifest from the current route and vehicle catalogs:

- Canonical coordinates use metres with Babylon axes `+X right`, `+Y up`, `+Z forward`. Unreal coordinates use centimetres with `+X forward`, `+Y right`, `+Z up`.
- Route points are rebased at the terminal node (Baltal Depot in the current route). The anchor's absolute elevation remains in the manifest so landscape placement can restore geographic altitude.
- Road widths, lengths, vehicle dimensions, axle offsets, suspension travel, and wheel sizes are emitted in centimetres. Engine output uses HP, torque uses N·m, mass uses kg, gear ratios are unitless, and engine speed uses RPM.
- Spring and damper rates remain in SI units. They need a measured Chaos setup and should not be copied blindly into engine properties with different unit conventions.
- The exporter does not change the source JSON, author vehicle physics, create meshes, or claim that Unreal imported the result.

Run the portable exporter and its tests:

```sh
npm run test:export:unreal
node scripts/export-unreal-content.mjs --out /tmp/deadly-roads-unreal-content.json
```

## Migration gates

1. **Toolchain:** Install and pin an Unreal Engine 5 minor version, open a native project, build a blank target, document required SDK access, and set up an honest native build check. This local environment currently has no Unreal Editor installed.
2. **Vehicle prototype:** Import the truck and bus specs; implement a Chaos vehicle pawn with visible wheels following steering and angular velocity, independent suspension, gear changes, engine braking, loaded/unloaded setups, and damage/recovery. Run repeatable acceleration, braking, grade, rough-surface, rollover, fall, save/load, and recovery scenarios.
3. **Route prototype:** Import the 5.1 km graph and create continuous road/terrain collision. Complete keyboard journeys in both vehicles without teleporting or translating meshes as a substitute for physics.
4. **Content and simulation:** Replace primitive forms incrementally with original or licensed vehicle, passenger, and environment assets. Add cockpit and external camera modes, functional lights, animation, audio, and traffic decisions grounded in road geometry, stopping distance, visibility, vehicle size, and live closures.
5. **Platform profiles:** Package and measure each agreed platform on representative physical hardware. Record device, settings, resolution, average and percentile frame times, memory, thermals, and known limitations. Do not claim a universal 60 FPS guarantee.
6. **Parity review:** Test route closures, AI traffic, passenger transport, incidents, physical recovery, and saves against the design document. Keep the browser client available until independent review accepts native parity.

## Visual and physics standard

SnowRunner is an inspiration for environmental framing and off-road pacing only. Do not use its assets, maps, branding, UI artwork, code, or audio. Use original or licensed PBR materials and models, list provenance in `ASSET_LICENSES.md`, and profile detail using LODs, instancing, streaming, animation budgets, and platform-specific render settings.

Chaos is a foundation to tune, not proof of realistic vehicle behavior. Validate tyre contact, suspension travel, torque delivery, transmission behavior, loaded mass distribution, stopping distance, slope traction, collisions, and recovery against observable measurements. Do not fake vehicle movement with rendered-mesh offsets.

## Licensing and packaging

Review the current [Unreal Engine license terms](https://www.unrealengine.com/en-US/license) before commercial release. Epic currently describes royalties for games after the stated revenue threshold; verify the agreement again before shipping because licensing can change. Console access and Pixel Streaming hosting are separate operational dependencies and are not included in this engine choice.
