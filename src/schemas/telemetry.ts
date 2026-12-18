import type {
  AIAgentSnapshot,
  DispatcherAlert,
  PedestrianSnapshot,
  WildlifeSnapshot,
} from './ai.ts';
import type { GraphicsPreset, MobileFpsMode } from './economy.ts';
import type { MissionRuntimeState } from './mission.ts';
import type { RoadSample } from './roadGraph.ts';
import type { DriveHand, VehicleCategory, VehicleDamageState } from './vehicle.ts';
import type { RockfallRuntimeState, WeatherId } from './weather.ts';
import type { Quat, SurfaceType, Vec3 } from './world.ts';

export type RendererBackend = 'webgpu' | 'webgl2';
export type CameraMode = 'chase' | 'cab' | 'hood' | 'orbit' | 'passenger' | 'wheel';
export type TurnSignalState = 'none' | 'left' | 'right';

/** Read-only measurements from the same step that applies drivetrain forces. */
export interface VehiclePowertrainTelemetry {
  readonly driveDemand: number;
  readonly serviceBrakeDemand: number;
  readonly combustionTorqueNm: number;
  /** The traction-capped driven wheel force, expressed at the input shaft. */
  readonly tractiveEngineTorqueNm: number;
  /** Existing applied drivetrain retarder force expressed in equivalent shaft torque. */
  readonly retarderEngineTorqueNm: number;
  readonly ratedTorqueNm: number;
}

export interface VehicleTelemetry {
  vehicleId: string;
  category: VehicleCategory;
  driveHand: DriveHand;
  speedKmh: number;
  rpm: number;
  powertrain: VehiclePowertrainTelemetry;
  gear: number;
  lowRange: boolean;
  diffLock: boolean;
  awdEngaged: boolean;
  retarderActive: boolean;
  handbrake: boolean;
  headlights: boolean;
  turnSignal: TurnSignalState;
  hazardLights: boolean;
  wipersActive: boolean;
  hornActive: boolean;
  doorsOpen: boolean;
  throttle: number;
  brake: number;
  steerAngleRad: number;
  pitchDeg: number;
  rollDeg: number;
  fuelPct: number;
  brakeHeatPct: number;
  airPressurePsi: number;
  cliffEdgeDistM: number;
  currentSurface: SurfaceType;
  /** Water above the chassis wheel datum, capped at the streambed depth (m). */
  waterImmersionM: number;
  slipRatio: number;
  immobilized: boolean;
  damage: VehicleDamageState;
}

export interface FramePacingTelemetry {
  sampleCount: number;
  targetMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  worstMs: number;
  overBudgetFrames: number;
  hitchFrames: number;
}

export interface PerformanceTelemetry {
  rendererBackend: RendererBackend;
  fps: number;
  frameMs: number;
  framePacing: FramePacingTelemetry | null;
  physicsStepMs: number;
  drawCalls: number;
  activeVertices: number;
  activeChunks: number;
  dpr: number;
  hardwareScaling: number;
  jsHeapUsedMb: number | null;
}

export interface DeadlyRoadsDebugSnapshot {
  timestampMs: number;
  performance: PerformanceTelemetry;
  activePreset: GraphicsPreset;
  mobileFpsMode: MobileFpsMode;
  cameraMode: CameraMode;
  worldOriginOffset: Vec3;
  playerPose: {
    worldPos: Vec3;
    localPos: Vec3;
    rotationQuat: Quat;
    velocityMps: Vec3;
    segmentId: string;
    sNorm: number;
  };
  vehicle: VehicleTelemetry;
  weather: {
    temperatureC?: number;
    id: WeatherId;
    timeOfDayHours: number;
    fogDensity: number;
    visibilityM: number;
    surfaceFrictionMultiplier: number;
    rainIntensity: number;
  };
  aiVehicles: AIAgentSnapshot[];
  pedestrians: PedestrianSnapshot[];
  wildlife: WildlifeSnapshot[];
  rockfalls: RockfallRuntimeState[];
  recentAlerts: DispatcherAlert[];
  missionState: MissionRuntimeState;
}

export interface DeadlyRoadsDebugAPI {
  getSnapshot(): DeadlyRoadsDebugSnapshot;
  getRoadGraphSample(segmentId: string, sNorm: number): RoadSample;
  setTimeOfDay(hours: number): void;
  setWeather(weather: WeatherId): void;
  setGraphicsPreset(preset: GraphicsPreset): void;
  triggerRockfall(zoneId: string): void;
  clearRockfall(zoneId: string): void;
  setVehicleInputOverride(
    input: Partial<{ throttle: number; brake: number; steer: number }> | null,
  ): void;
  placeVehicleForTest(segmentId: string, sNorm: number, lateralOffsetM?: number): void;
  advanceSimulationForTest(seconds: number): void;
}
