import { createWindthrownTrunk, timberOrientation } from './FallenTimber.ts';
import { CraneView, dispatch, workStep } from './RoadCrew.ts';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import '@babylonjs/core/Particles/particleSystemComponent';
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import { PhysicsShapeBox, PhysicsShapeCapsule, PhysicsShapeConvexHull, type PhysicsShape } from '@babylonjs/core/Physics/v2/physicsShape';
import type { Scene } from '@babylonjs/core/scene';
import type { EventBus } from '../engine/EventBus.ts';
import aiConfigJson from '../schemas/data/ai_config.json' with { type: 'json' };
import weatherPresetsJson from '../schemas/data/weather_presets.json' with { type: 'json' };
import {
  vec3Add,
  vec3Distance,
  vec3Scale,
  type AIConfigSpec,
  type IRoadGraphQuery,
  type Quat,
  type RoadSample,
  type RockfallRuntimeState,
  type RockfallRuntimeStatus,
  type RockfallZoneSpec,
  type Vec3,
  type WeatherCatalogSpec,
  type WeatherId,
  type WeatherPresetSpec,
  type WeatherState,
} from '../schemas/index.ts';
import type { FloatingOriginManager } from './FloatingOriginManager.ts';
import type { MountainHeightField } from './MountainHeightField.ts';
import type { ProceduralPBRMaterials } from './ProceduralPBRMaterials.ts';

export const WEATHER_CATALOG: WeatherCatalogSpec = weatherPresetsJson as WeatherCatalogSpec;
export const WEATHER_PRESETS: Readonly<Record<WeatherId, WeatherPresetSpec>> = WEATHER_CATALOG.presets;

const STANDING_TREE_LEAN_RAD = 0.34;

const DEFAULT_DEAD_END_CLEAR_TIMEOUT_S =
  (aiConfigJson as AIConfigSpec).deadEndRockfallClearTimeoutS ?? 25;

export interface WeatherAndDisasterSystemOptions {
  scene: Scene | null;
  roadGraph: IRoadGraphQuery;
  originManager: FloatingOriginManager;
  materials?: ProceduralPBRMaterials | null;
  eventBus?: EventBus;
  heightField?: MountainHeightField | null;
  catalog?: WeatherCatalogSpec;
  deadEndRockfallClearTimeoutS?: number;
  initialWeather?: WeatherId;
  initialTimeOfDayHours?: number;
  initialTimeScaleMultiplier?: number;
  /**
   * Scales rain particle emission (e.g. GraphicsPresetProfile.particleMultiplier:
   * 0.3 on Low). Defaults to 1 = previous behaviour. Can be changed later via
   * setParticleMultiplier().
   */
  particleMultiplier?: number;
}

interface BoulderRuntime {
  targetWorldPos: Vec3;
  startWorldPos: Vec3;
  radiusM: number;
  mesh: Mesh | null;
  body: PhysicsBody | null;
  shape: PhysicsShape | null;
  unregisterOrigin: (() => void) | null;
}

interface RockfallZoneRuntime {
  work?: RockfallRuntimeState['work'];
  timberRotation?: Quat;
  standingTimber?: BoulderRuntime;
  crane?: CraneView;
  spec: RockfallZoneSpec;
  zoneRoadWorldPos: Vec3;
  status: RockfallRuntimeStatus;
  elapsedSinceFallingS: number;
  elapsedSinceBlockingS: number;
  boulderPositions: Vec3[];
  boulders: BoulderRuntime[];
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRand(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 1000000) / 1000000;
  };
}

function wrapHours(hours: number): number {
  if (!Number.isFinite(hours)) return 9.5;
  const wrapped = ((hours % 24) + 24) % 24;
  return wrapped >= 24 ? 0 : wrapped;
}

function isOptionsObject(
  arg: WeatherAndDisasterSystemOptions | Scene | null,
): arg is WeatherAndDisasterSystemOptions {
  return (
    arg !== null &&
    typeof arg === 'object' &&
    'roadGraph' in arg &&
    'originManager' in arg
  );
}

/**
 * Manages Himalayan weather presets, 24h time-of-day cycling, Babylon rain particles,
 * dynamic PBR road/terrain wetness, and physical cliffside rockfall disasters.
 */
export class WeatherAndDisasterSystem {
  private readonly scene: Scene | null;
  private readonly roadGraph: IRoadGraphQuery;
  private readonly originManager: FloatingOriginManager;
  private readonly materials: ProceduralPBRMaterials | null;
  private readonly eventBus?: EventBus;
  private readonly heightField: MountainHeightField | null;
  private readonly catalog: WeatherCatalogSpec;
  private readonly deadEndRockfallClearTimeoutS: number;

  private weatherState: WeatherState;
  private wetness = 0;
  private particleMultiplier: number;
  /**
   * Rendered (smoothed) fog density / rain intensity. weatherState stays
   * authoritative and instant for gameplay/telemetry; only what the scene
   * shows eases toward it, so weather changes no longer snap visually.
   */
  private smoothedFogDensity: number;
  private smoothedRainIntensity: number;
  private rainParticleSystem: ParticleSystem | null = null;
  private rainTexture: DynamicTexture | null = null;
  private readonly zones = new Map<string, RockfallZoneRuntime>();
  private readonly unsubscribeCallbacks: Array<() => void> = [];
  private disposed = false;

  constructor(options: WeatherAndDisasterSystemOptions);
  constructor(
    scene: Scene | null,
    roadGraph: IRoadGraphQuery,
    originManager: FloatingOriginManager,
    materials?: ProceduralPBRMaterials | null,
    eventBus?: EventBus,
    heightField?: MountainHeightField | null,
  );
  constructor(
    optionsOrScene: WeatherAndDisasterSystemOptions | Scene | null,
    roadGraphArg?: IRoadGraphQuery,
    originManagerArg?: FloatingOriginManager,
    materialsArg?: ProceduralPBRMaterials | null,
    eventBusArg?: EventBus,
    heightFieldArg?: MountainHeightField | null,
  ) {
    let opts: WeatherAndDisasterSystemOptions;
    if (isOptionsObject(optionsOrScene)) {
      opts = optionsOrScene;
    } else {
      if (!roadGraphArg || !originManagerArg) {
        throw new Error(
          'WeatherAndDisasterSystem requires roadGraph and originManager arguments.',
        );
      }
      opts = {
        scene: optionsOrScene,
        roadGraph: roadGraphArg,
        originManager: originManagerArg,
        materials: materialsArg ?? null,
        eventBus: eventBusArg,
        heightField: heightFieldArg ?? null,
      };
    }

    this.scene = opts.scene ?? null;
    this.roadGraph = opts.roadGraph;
    this.originManager = opts.originManager;
    this.materials = opts.materials ?? null;
    this.eventBus = opts.eventBus;
    this.heightField = opts.heightField ?? null;
    this.catalog = opts.catalog ?? WEATHER_CATALOG;
    this.deadEndRockfallClearTimeoutS =
      opts.deadEndRockfallClearTimeoutS ?? DEFAULT_DEAD_END_CLEAR_TIMEOUT_S;

    const initialId = opts.initialWeather ?? 'clear';
    const preset = this.catalog.presets[initialId] ?? this.catalog.presets.clear;

    this.weatherState = {
      weather: preset.id,
      timeOfDayHours: wrapHours(
        opts.initialTimeOfDayHours ?? this.catalog.defaultTimeOfDayHours,
      ),
      timeScaleMultiplier: Math.max(
        0,
        opts.initialTimeScaleMultiplier ?? this.catalog.defaultTimeScaleMultiplier,
      ),
      rainIntensity: preset.rainIntensity,
      fogDensity: preset.fogDensity,
      visibilityM: preset.visibilityM,
      surfaceFrictionMultiplier: preset.surfaceFrictionMultiplier,
      crosswindMps: preset.crosswindMps,
    };
    this.particleMultiplier =
      opts.particleMultiplier !== undefined && Number.isFinite(opts.particleMultiplier)
        ? clamp(opts.particleMultiplier, 0, 2)
        : 1;
    this.smoothedFogDensity = preset.fogDensity;
    this.smoothedRainIntensity = preset.rainIntensity;

    for (const zoneSpec of this.catalog.rockfallZones) {
      const sample = this.roadGraph.sampleSegment(zoneSpec.segmentId, zoneSpec.sNorm);
      this.zones.set(zoneSpec.id, {
        spec: zoneSpec,
        zoneRoadWorldPos: { ...sample.worldPos },
        status: 'dormant',
        elapsedSinceFallingS: 0,
        elapsedSinceBlockingS: 0,
        boulderPositions: [],
        boulders: [],
      });
      this.prepareStandingTimber(this.zones.get(zoneSpec.id)!, sample);
    }

    if (this.scene) {
      if (typeof document !== 'undefined') this.initRainParticleSystem(this.scene);
    }

    // Keep rain emitter and boulder world-sync aligned on floating origin rebase
    const unsubShift = this.originManager.onShift((shiftDelta) => {
      if (this.rainParticleSystem && this.rainParticleSystem.emitter instanceof Vector3) {
        this.rainParticleSystem.emitter.x -= shiftDelta.x;
        this.rainParticleSystem.emitter.y -= shiftDelta.y;
        this.rainParticleSystem.emitter.z -= shiftDelta.z;
      }
    });
    this.unsubscribeCallbacks.push(unsubShift);

    if (this.eventBus) {
      const unsubBus = this.eventBus.on('origin:rebase', () => {
        this.syncAllBoulderWorldPositionsFromMeshes();
      });
      this.unsubscribeCallbacks.push(unsubBus);
    }
  }

  public setWeather(weather: WeatherId): void {
    const preset = this.catalog.presets[weather] ?? this.catalog.presets.clear;
    this.weatherState = {
      ...this.weatherState,
      weather: preset.id,
      rainIntensity: preset.rainIntensity,
      fogDensity: preset.fogDensity,
      visibilityM: preset.visibilityM,
      surfaceFrictionMultiplier: preset.surfaceFrictionMultiplier,
      crosswindMps: preset.crosswindMps,
    };
    // Rendered fog/rain ease toward the new preset in update(); only the
    // authoritative state changes instantly here.
    this.syncRainParticles(null);
  }

  /**
   * Scale rain particle emission, e.g. from
   * GraphicsPresetProfile.particleMultiplier when the graphics preset
   * changes. 1 = previous behaviour; clamped to [0, 2].
   */
  public setParticleMultiplier(multiplier: number): void {
    this.particleMultiplier = Number.isFinite(multiplier) ? clamp(multiplier, 0, 2) : 1;
    this.syncRainParticles(null);
  }

  public getParticleMultiplier(): number {
    return this.particleMultiplier;
  }

  public setTimeOfDay(hours: number): void {
    this.weatherState = {
      ...this.weatherState,
      timeOfDayHours: wrapHours(hours),
    };
  }

  public setTimeScale(mult: number): void {
    const safeMult = Number.isFinite(mult) ? Math.max(0, mult) : 0;
    this.weatherState = {
      ...this.weatherState,
      timeScaleMultiplier: safeMult,
    };
  }

  public getWeatherState(): WeatherState {
    return { ...this.weatherState };
  }

  public getRockfallStates(): RockfallRuntimeState[] {
    const states: RockfallRuntimeState[] = [];
    for (const zone of this.zones.values()) {
      states.push({
        id: zone.spec.id,
        segmentId: zone.spec.segmentId,
        status: zone.status,
        work: zone.work && {...zone.work},
        ...(zone.timberRotation && {timberRotation: {...zone.timberRotation}}),
        elapsedSinceBlockingS: zone.elapsedSinceBlockingS,
        boulderPositions: zone.boulderPositions.map((p) => ({ ...p })),
      });
    }
    return states;
  }

  public loadRockfallStates(states: RockfallRuntimeState[]): void {
    // Clear existing visual/physics boulders first without firing cleared events
    for (const zone of this.zones.values()) {
      this.disposeZoneBoulders(zone);
      zone.status = 'dormant';
      zone.elapsedSinceFallingS = 0;
      zone.elapsedSinceBlockingS = 0;
      zone.boulderPositions = [];
    }

    for (const saved of states) {
      const zone = this.zones.get(saved.id);
      if (!zone) continue;

      zone.status = saved.status;
      zone.work = saved.work && {...saved.work};
      zone.timberRotation = saved.timberRotation && {...saved.timberRotation};
      zone.elapsedSinceBlockingS = Math.max(0, saved.elapsedSinceBlockingS ?? 0);
      zone.elapsedSinceFallingS = saved.status === 'falling' ? 0.5 : 0;
      zone.boulderPositions = Array.isArray(saved.boulderPositions)
        ? saved.boulderPositions.map((p) => ({ ...p }))
        : [];

      if (
        (zone.status === 'falling' || zone.status === 'blocking') &&
        zone.boulderPositions.length > 0
      ) {
        this.spawnBouldersAtPositions(
          zone,
          zone.boulderPositions,
          zone.status === 'blocking',
        );
      }
    }
    // Old saves have no entry for the new site. A dormant snag still belongs there.
    for (const zone of this.zones.values()) {
      if (zone.status === 'dormant' && zone.spec.timber) {
        this.prepareStandingTimber(zone, this.roadGraph.sampleSegment(zone.spec.segmentId, zone.spec.sNorm));
      }
    }
  }

  public triggerRockfall(zoneId: string): void {
    const zone = this.zones.get(zoneId);
    if (!zone) return;
    if (zone.status === 'falling' || zone.status === 'blocking') {
      return;
    }

    const standing = zone.standingTimber;
    zone.standingTimber = undefined;
    this.disposeZoneBoulders(zone);

    const sample = this.roadGraph.sampleSegment(zone.spec.segmentId, zone.spec.sNorm);
    const rand = seededRand(hashString(zone.spec.id));
    const wallDir =
      sample.cliffSide === 'left'
        ? { ...sample.right }
        : vec3Scale(sample.right, -1);

    const timber = zone.spec.timber;
    const count = timber ? 1 : Math.max(1, zone.spec.boulderCount);
    const startPositions: Vec3[] = [];
    const targetPositions: Vec3[] = [];
    const radii: number[] = [];

    for (let i = 0; i < count; i++) {
      const radius = timber?.radiusM ?? (0.65 + rand() * 0.55);
      radii.push(radius);

      // Keep boulder 0 centered on road sNorm so RockfallReactionPlanner resolves sNorm accurately
      const alongOffset = i === 0 ? 0 : (rand() - 0.5) * 11.0;
      const acrossOffset = i === 0 ? 0 : (sample.shelfOffsetM ?? 0) + (rand() - 0.5) * (sample.widthM * 0.72);

      const roadPos = vec3Add(
        vec3Add(sample.worldPos, vec3Scale(sample.tangent, alongOffset)),
        vec3Scale(sample.right, acrossOffset),
      );
      const groundY = this.heightField
        ? this.heightField.sampleGroundHeight(roadPos.x, roadPos.z)
        : roadPos.y;
      const targetPos: Vec3 = {
        x: roadPos.x,
        y: Math.max(roadPos.y, groundY) + radius * 0.72,
        z: roadPos.z,
      };

      let startPos: Vec3;
      if (timber) {
        startPos = this.standingTimberCenter(sample, timber);
      } else {
        const slopeStart = vec3Add(roadPos, vec3Scale(wallDir, 2.6 + rand() * 3.8));
        const dropHeight = 4.5 + rand() * 5.0 + i * 0.65;
        const slopeY = this.heightField?.sampleGroundHeight(slopeStart.x, slopeStart.z) ?? roadPos.y;
        startPos = { ...slopeStart, y: Math.max(roadPos.y, slopeY) + dropHeight };
      }

      targetPositions.push(targetPos);
      startPositions.push(startPos);
    }

    zone.status = 'falling';
    zone.elapsedSinceFallingS = 0;
    zone.elapsedSinceBlockingS = 0;
    zone.boulderPositions = startPositions.map((p) => ({ ...p }));

    const tumbleDir = vec3Scale(wallDir, -1);
    if (timber) {
      const q = timberOrientation(tumbleDir, STANDING_TREE_LEAN_RAD);
      zone.timberRotation = { x: q.x, y: q.y, z: q.z, w: q.w };
    }
    for (let i = 0; i < count; i++) {
      // Promote the standing body in place. No new mesh, collider or visible pop on impact.
      if (standing && timber && standing.mesh) {
        standing.mesh.name = `windthrown-pine-${zone.spec.id}`;
        standing.targetWorldPos = { ...targetPositions[i] };
        if (standing.body) {
          standing.body.setMotionType(PhysicsMotionType.DYNAMIC);
          this.startDebrisMotion(standing.body, 0, tumbleDir, timber);
        }
        zone.boulders.push(standing);
        continue;
      }
      const boulder = this.createBoulderRuntime(
        zone.spec.id,
        i,
        startPositions[i],
        targetPositions[i],
        radii[i],
        tumbleDir,
        false,
        rand,
      );
      zone.boulders.push(boulder);
    }

    this.eventBus?.emit('rockfall:triggered', {
      zoneId: zone.spec.id,
      segmentId: zone.spec.segmentId,
    });
  }

  public clearRockfall(zoneId: string): void {
    const zone = this.zones.get(zoneId);
    if (!zone) return;

    const wasActive =
      zone.status === 'falling' ||
      zone.status === 'blocking' ||
      zone.boulders.length > 0 ||
      zone.boulderPositions.length > 0;

    this.disposeZoneBoulders(zone);
    zone.status = 'cleared';
    zone.elapsedSinceFallingS = 0;
    zone.elapsedSinceBlockingS = 0;
    zone.boulderPositions = [];

    if (wasActive) {
      this.eventBus?.emit('rockfall:cleared', {
        zoneId: zone.spec.id,
        segmentId: zone.spec.segmentId,
      });
    }
  }

  public update(
    dtS: number,
    playerWorldPos: Vec3,
    playerLocalPos: Vec3,
    autoCycleTime = true,
  ): void {
    if (this.disposed) return;

    const safeDt = Number.isFinite(dtS) ? clamp(dtS, 0, 0.25) : 0;

    // 1. Time-of-day cycle
    if (autoCycleTime && safeDt > 0 && this.weatherState.timeScaleMultiplier > 0) {
      const deltaHours = (safeDt * this.weatherState.timeScaleMultiplier) / 3600;
      this.setTimeOfDay(this.weatherState.timeOfDayHours + deltaHours);
    }

    // Illustrative alpine lapse rate and orographic cloud layer. Recompute
    // from the preset so ascending and descending do not accumulate drift.
    const preset = this.catalog.presets[this.weatherState.weather];
    const daylight = Math.cos((this.weatherState.timeOfDayHours - 14) * Math.PI / 12);
    const cloud = clamp((playerWorldPos.y - 2800) / 1100, 0, 1);
    const moisture = Math.max(preset.rainIntensity, preset.id === 'fog' ? 1 : 0);
    const haze = 1 + cloud * (0.15 + moisture * 0.8);
    this.weatherState.temperatureC = 23 + 5 * daylight - playerWorldPos.y * 0.0065 - moisture * 5;
    this.weatherState.visibilityM = preset.visibilityM / haze;
    this.weatherState.fogDensity = preset.fogDensity * haze;
    this.weatherState.crosswindMps = preset.crosswindMps * (1 + cloud * 0.4);

    // Ease the rendered fog/rain toward the authoritative state. Fog density
    // spans ~20x between clear and fog presets, so damp in log space
    // (multiplicative steps, ~1.2s time constant); rain damps linearly
    // (~0.8s). weatherState itself is untouched, so gameplay, telemetry and
    // visibility ordering see the target values immediately.
    if (safeDt > 0) {
      const fogAlpha = 1 - Math.exp(-safeDt / 1.2);
      const logCurrent = Math.log(Math.max(this.smoothedFogDensity, 1e-6));
      const logTarget = Math.log(Math.max(this.weatherState.fogDensity, 1e-6));
      this.smoothedFogDensity = Math.exp(logCurrent + (logTarget - logCurrent) * fogAlpha);
      const rainAlpha = 1 - Math.exp(-safeDt / 0.8);
      this.smoothedRainIntensity +=
        (this.weatherState.rainIntensity - this.smoothedRainIntensity) * rainAlpha;
    }
    if (this.scene) {
      this.scene.fogMode = 2; // Babylon exponential squared
      this.scene.fogDensity = this.smoothedFogDensity;
    }

    // 2. Smooth road/terrain wetness accumulation & drying
    const targetWetness =
      this.weatherState.rainIntensity > 0
        ? clamp(this.weatherState.rainIntensity, 0, 1)
        : this.weatherState.weather === 'fog'
          ? 0.12
          : 0;

    if (targetWetness > this.wetness) {
      this.wetness = Math.min(targetWetness, this.wetness + safeDt * 0.18);
    } else if (targetWetness < this.wetness) {
      this.wetness = Math.max(targetWetness, this.wetness - safeDt * 0.05);
    }
    this.materials?.setWetness(this.wetness);

    // 3. Rain particles centered above player
    this.syncRainParticles(playerLocalPos);

    // 4. Natural storm rockfalls + settling + maintenance response
    const hasPhysics = Boolean(this.scene && this.scene.getPhysicsEngine());

    for (const zone of this.zones.values()) {
      if (zone.status === 'dormant' && this.weatherState.weather === 'storm') {
        const dist = vec3Distance(playerWorldPos, zone.zoneRoadWorldPos);
        if (dist <= zone.spec.triggerRadiusM && dist >= 18) {
          this.triggerRockfall(zone.spec.id);
        }
      }

      if (zone.status === 'falling') {
        zone.elapsedSinceFallingS += safeDt;

        if (hasPhysics) {
          this.syncZoneBoulderWorldPositions(zone);
          if (zone.elapsedSinceFallingS >= 1.6) {
            zone.status = 'blocking';
            zone.elapsedSinceBlockingS = 0;
          }
        } else {
          // Headless or non-physics settle interpolation onto the road surface
          const settleT = clamp(zone.elapsedSinceFallingS / 1.0, 0, 1);
          const eased = 1 - Math.pow(1 - settleT, 2);
          for (let i = 0; i < zone.boulders.length; i++) {
            const b = zone.boulders[i];
            const pos: Vec3 = {
              x: b.startWorldPos.x + (b.targetWorldPos.x - b.startWorldPos.x) * eased,
              y: b.startWorldPos.y + (b.targetWorldPos.y - b.startWorldPos.y) * eased,
              z: b.startWorldPos.z + (b.targetWorldPos.z - b.startWorldPos.z) * eased,
            };
            zone.boulderPositions[i] = pos;
            if (zone.spec.timber) {
              const sample = this.roadGraph.sampleSegment(zone.spec.segmentId, zone.spec.sNorm);
              const towardRoad = vec3Scale(sample.right, sample.cliffSide === 'left' ? -1 : 1);
              const q = timberOrientation(towardRoad, STANDING_TREE_LEAN_RAD + (Math.PI / 2 - STANDING_TREE_LEAN_RAD) * eased);
              zone.timberRotation = { x: q.x, y: q.y, z: q.z, w: q.w };
              if (b.mesh) b.mesh.rotationQuaternion = q;
            }
            if (b.mesh) {
              const local = this.originManager.worldToLocal(pos);
              b.mesh.position.set(local.x, local.y, local.z);
            }
          }
          if (settleT >= 1) {
            zone.status = 'blocking';
            zone.elapsedSinceBlockingS = 0;
          }
        }
      } else if (zone.status === 'blocking') {
        zone.elapsedSinceBlockingS += safeDt;
        if (hasPhysics) {
          this.syncZoneBoulderWorldPositions(zone);
        }

        const work = zone.work ??= dispatch();
        const index = work.removed;
        const step = workStep(work, safeDt, this.roadGraph, zone.spec, zone.boulderPositions,
          this.deadEndRockfallClearTimeoutS, this.weatherState.weather === 'storm');
        if (this.scene && work.phase !== 'dispatch') {
          zone.crane ??= new CraneView(this.scene);
          zone.crane.update(this.originManager, step, work);
        }
        const boulder = zone.boulders[index];
        if (step.target && boulder) {
          const pos = this.originManager.worldToLocal(step.target);
          if (boulder.body && boulder.mesh) {
            if (boulder.body.getMotionType() !== PhysicsMotionType.ANIMATED)
              boulder.body.setMotionType(PhysicsMotionType.ANIMATED);
            boulder.body.setTargetTransform(new Vector3(pos.x,pos.y,pos.z),
              boulder.mesh.rotationQuaternion ?? Quaternion.Identity());
          } else {
            zone.boulderPositions[index] = step.target;
            boulder.mesh?.position.set(pos.x,pos.y,pos.z);
          }
        }
        if (work.removed > index && boulder?.body) {
          boulder.body.setMotionType(PhysicsMotionType.DYNAMIC);
          boulder.body.setMassProperties({mass:zone.spec.timber?.massKg ?? 1250 + index*220});
        }
        if (work.phase === 'reopened') this.clearRockfall(zone.spec.id);
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const unsub of this.unsubscribeCallbacks) {
      unsub();
    }
    this.unsubscribeCallbacks.length = 0;

    for (const zone of this.zones.values()) {
      this.disposeZoneBoulders(zone);
      zone.boulderPositions = [];
    }

    if (this.rainParticleSystem) {
      this.rainParticleSystem.stop();
      this.rainParticleSystem.dispose(false);
      this.rainParticleSystem = null;
    }
    if (this.rainTexture) {
      this.rainTexture.dispose();
      this.rainTexture = null;
    }
  }

  private initRainParticleSystem(scene: Scene): void {
    const tex = new DynamicTexture('tex-rain-streak', { width: 32, height: 64 }, scene, false);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D | null;
    if (ctx) {
      ctx.clearRect(0, 0, 32, 64);
      const grad = ctx.createLinearGradient(16, 0, 16, 64);
      grad.addColorStop(0, 'rgba(210, 230, 255, 0)');
      grad.addColorStop(0.25, 'rgba(220, 235, 255, 0.75)');
      grad.addColorStop(0.8, 'rgba(200, 222, 248, 0.85)');
      grad.addColorStop(1, 'rgba(180, 210, 245, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(13, 2, 6, 60);
      tex.update(false);
    }
    this.rainTexture = tex;

    const ps = new ParticleSystem('himalayan-rain-particles', 1400, scene);
    ps.particleTexture = tex;
    ps.emitter = new Vector3(0, 15, 0);
    ps.minEmitBox = new Vector3(-24, 0, -24);
    ps.maxEmitBox = new Vector3(24, 4, 24);
    ps.color1 = new Color4(0.78, 0.86, 0.95, 0.0);
    ps.color2 = new Color4(0.68, 0.78, 0.9, 0.0);
    ps.colorDead = new Color4(0.6, 0.7, 0.82, 0.0);
    ps.minSize = 0.14;
    ps.maxSize = 0.28;
    ps.minScaleY = 3.4;
    ps.maxScaleY = 5.8;
    ps.minLifeTime = 0.55;
    ps.maxLifeTime = 0.95;
    ps.emitRate = 0;
    ps.gravity = new Vector3(0, -28, 0);
    ps.direction1 = new Vector3(-0.6, -24, -0.6);
    ps.direction2 = new Vector3(0.6, -30, 0.6);
    ps.minEmitPower = 1.0;
    ps.maxEmitPower = 1.4;
    ps.updateSpeed = 0.016;
    ps.start();

    this.rainParticleSystem = ps;
  }

  private syncRainParticles(playerLocalPos: Vec3 | null): void {
    const ps = this.rainParticleSystem;
    if (!ps) return;

    if (playerLocalPos && ps.emitter instanceof Vector3) {
      ps.emitter.set(playerLocalPos.x, playerLocalPos.y + 15, playerLocalPos.z);
    }

    const intensity = clamp(this.smoothedRainIntensity, 0, 1);
    if (intensity <= 0.01) {
      ps.emitRate = 0;
      ps.color1.a = 0;
      ps.color2.a = 0;
      return;
    }

    ps.emitRate = Math.round(intensity * 1200 * this.particleMultiplier);
    ps.color1.a = 0.18 + intensity * 0.42;
    ps.color2.a = 0.12 + intensity * 0.34;
    ps.gravity.x = this.weatherState.crosswindMps * 0.38;
  }

  private standingTimberCenter(sample: RoadSample, timber: NonNullable<RockfallZoneSpec['timber']>): Vec3 {
    const towardRoad = vec3Scale(sample.right, sample.cliffSide === 'left' ? -1 : 1);
    const half = timber.lengthM / 2;
    const shelfCenter = vec3Add(sample.worldPos, vec3Scale(sample.right, sample.shelfOffsetM ?? 0));
    const foot = vec3Add(shelfCenter,
      vec3Scale(towardRoad, -(sample.widthM / 2 + half * Math.sin(STANDING_TREE_LEAN_RAD))));
    const center = vec3Add(foot, vec3Scale(towardRoad, half * Math.sin(STANDING_TREE_LEAN_RAD)));
    const ground = this.heightField?.sampleGroundHeight(foot.x, foot.z) ?? foot.y;
    center.y = ground + (half - timber.radiusM) * Math.cos(STANDING_TREE_LEAN_RAD) + timber.radiusM;
    return center;
  }

  private prepareStandingTimber(zone: RockfallZoneRuntime, sample: RoadSample): void {
    const timber = zone.spec.timber;
    if (!this.scene || !timber) return;
    const center = this.standingTimberCenter(sample, timber);
    const towardRoad = vec3Scale(sample.right, sample.cliffSide === 'left' ? -1 : 1);
    const standing = this.createBoulderRuntime(zone.spec.id, 0, center, center, timber.radiusM,
      towardRoad, true, seededRand(hashString(zone.spec.id)), timberOrientation(towardRoad, STANDING_TREE_LEAN_RAD));
    standing.mesh!.name = `standing-snag-${zone.spec.id}`;
    zone.standingTimber = standing;
  }

  private startDebrisMotion(body: PhysicsBody, index: number, dir: Vec3, timber?: RockfallZoneSpec['timber']): void {
    body.setMassProperties({ mass: timber?.massKg ?? 1250 + index * 220 });
    body.setLinearDamping(0.35);
    body.setAngularDamping(timber ? 0.85 : 0.45);
    const horizontalSpeed = timber ? 0.55 : 2.8;
    body.setLinearVelocity(new Vector3(dir.x * horizontalSpeed, timber ? -0.2 : -1.8, dir.z * horizontalSpeed));
    if (timber) body.setAngularVelocity(new Vector3(dir.z * 0.9, 0, -dir.x * 0.9));
  }

  private spawnBouldersAtPositions(
    zone: RockfallZoneRuntime,
    positions: readonly Vec3[],
    settled: boolean,
  ): void {
    const rand = seededRand(hashString(zone.spec.id));
    for (let i = 0; i < positions.length; i++) {
      const radius = zone.spec.timber?.radiusM ?? (0.65 + rand() * 0.55);
      const pos = { ...positions[i] };
      let target = pos;
      let towardRoad = { x: 0, y: -1, z: 0 };
      if (zone.spec.timber && !settled) {
        const site = this.roadGraph.sampleSegment(zone.spec.segmentId, zone.spec.sNorm);
        towardRoad = vec3Scale(site.right, site.cliffSide === 'left' ? -1 : 1);
        const ground = this.heightField?.sampleGroundHeight(site.worldPos.x, site.worldPos.z) ?? site.worldPos.y;
        target = { ...site.worldPos, y: Math.max(ground, site.worldPos.y) + radius };
      }
      const boulder = this.createBoulderRuntime(
        zone.spec.id,
        i,
        pos,
        target,
        radius,
        towardRoad,
        settled,
        rand,
      );
      zone.boulders.push(boulder);
    }
  }

  private createBoulderRuntime(
    zoneId: string,
    index: number,
    startWorldPos: Vec3,
    targetWorldPos: Vec3,
    radius: number,
    tumbleDir: Vec3,
    settledStatic: boolean,
    rand: () => number,
    initialTimberRotation?: Quat,
  ): BoulderRuntime {
    let mesh: Mesh | null = null;
    let body: PhysicsBody | null = null;
    let shape: PhysicsShape | null = null;
    let unregisterOrigin: (() => void) | null = null;

    if (this.scene) {
      const local = this.originManager.worldToLocal(startWorldPos);
      const zone = this.zones.get(zoneId)!;
      const timber = zone.spec.timber;
      mesh = timber
        ? createWindthrownTrunk(`windthrown-pine-${zoneId}`, timber.lengthM, timber.radiusM, this.scene)
        : MeshBuilder.CreatePolyhedron(
            `rockfall-${zoneId}-${index}`,
            { type: 1, size: radius },
            this.scene,
          );
      mesh.position.set(local.x, local.y, local.z);
      if (timber) {
        const saved = initialTimberRotation ?? zone.timberRotation;
        const sample = this.roadGraph.sampleSegment(zone.spec.segmentId, zone.spec.sNorm);
        const towardRoad = vec3Scale(sample.right, sample.cliffSide === 'left' ? -1 : 1);
        mesh.rotationQuaternion = saved ? new Quaternion(saved.x, saved.y, saved.z, saved.w).normalize()
          : timberOrientation(towardRoad, settledStatic ? Math.PI / 2 : STANDING_TREE_LEAN_RAD);
      } else {
        mesh.scaling.set(
          0.92 + rand() * 0.42,
          0.78 + rand() * 0.36,
          0.92 + rand() * 0.42,
        );
        mesh.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
      }

      if (this.materials) {
        mesh.material = timber ? this.materials.pineTrunkMaterial : this.materials.boulderMaterial;
      }

      if (this.scene.getPhysicsEngine()) {
        try {
          // Preserve the timber's irregular contact area, including the root flare.
          shape = new PhysicsShapeConvexHull(mesh, this.scene);
        } catch {
          if (timber) {
            const end = timber.lengthM / 2 - timber.radiusM;
            shape = new PhysicsShapeCapsule(new Vector3(0, -end, 0), new Vector3(0, end, 0), timber.radiusM, this.scene);
          } else {
            shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(),
              new Vector3(radius * 1.6, radius * 1.4, radius * 1.6), this.scene);
          }
        }
        shape.material = { friction: 0.85, restitution: 0.12 };

        body = new PhysicsBody(
          mesh,
          settledStatic ? PhysicsMotionType.STATIC : PhysicsMotionType.DYNAMIC,
          false,
          this.scene,
        );
        body.shape = shape;
        if (!settledStatic) this.startDebrisMotion(body, index, tumbleDir, timber);
      }

      unregisterOrigin = this.originManager.registerDynamicNode(mesh, body);
    }

    return {
      startWorldPos: { ...startWorldPos },
      targetWorldPos: { ...targetWorldPos },
      radiusM: radius,
      mesh,
      body,
      shape,
      unregisterOrigin,
    };
  }

  private syncZoneBoulderWorldPositions(zone: RockfallZoneRuntime): void {
    for (let i = 0; i < zone.boulders.length; i++) {
      const mesh = zone.boulders[i].mesh;
      if (!mesh) continue;
      const world = this.originManager.localToWorld({
        x: mesh.position.x,
        y: mesh.position.y,
        z: mesh.position.z,
      });
      zone.boulderPositions[i] = world;
      if (zone.spec.timber && mesh.rotationQuaternion) {
        const q = mesh.rotationQuaternion;
        zone.timberRotation = { x: q.x, y: q.y, z: q.z, w: q.w };
      }
    }
  }

  private syncAllBoulderWorldPositionsFromMeshes(): void {
    for (const zone of this.zones.values()) {
      if (zone.boulders.length > 0) {
        this.syncZoneBoulderWorldPositions(zone);
      }
    }
  }

  private disposeZoneBoulders(zone: RockfallZoneRuntime): void {
    if (zone.standingTimber) {
      zone.boulders.push(zone.standingTimber);
      zone.standingTimber = undefined;
    }
    for (const boulder of zone.boulders) {
      boulder.unregisterOrigin?.();
      boulder.body?.dispose();
      boulder.shape?.dispose();
      boulder.mesh?.dispose(false, false);
    }
    zone.boulders.length = 0;
    zone.crane?.dispose();
    zone.crane = undefined;
    zone.work = undefined;
    zone.timberRotation = undefined;
  }
}
