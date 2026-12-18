import type { Quat, Vec3 } from './world.ts';

export type WeatherId = 'clear' | 'fog' | 'rain' | 'storm';

export interface WeatherPresetSpec {
  id: WeatherId;
  label: string;
  rainIntensity: number;
  fogDensity: number;
  visibilityM: number;
  surfaceFrictionMultiplier: number;
  crosswindMps: number;
  ambientLightMultiplier: number;
  description: string;
}

export interface WeatherState {
  temperatureC?: number;
  weather: WeatherId;
  timeOfDayHours: number;
  timeScaleMultiplier: number;
  rainIntensity: number;
  fogDensity: number;
  visibilityM: number;
  surfaceFrictionMultiplier: number;
  crosswindMps: number;
}

export interface RockfallZoneSpec {
  id: string;
  segmentId: string;
  sNorm: number;
  triggerRadiusM: number;
  hasAlternateBypass: boolean;
  boulderCount: number; // Debris piece count; retained for V1 rockfall catalogs.
  timber?: { lengthM: number; radiusM: number; massKg: number };
}

export type RockfallRuntimeStatus = 'dormant' | 'falling' | 'blocking' | 'cleared';

export interface WorkOrder {
  phase: 'dispatch' | 'approach' | 'clearance' | 'inspection' | 'return' | 'reopened';
  distanceM: number;
  seconds: number;
  removed: number;
}

export interface RockfallRuntimeState {
  work?: WorkOrder;
  id: string;
  segmentId: string;
  status: RockfallRuntimeStatus;
  elapsedSinceBlockingS: number;
  boulderPositions: Vec3[]; // V1 canonical debris centers for all obstruction kinds.
  /** Saved for non-spherical tree trunks; omitted for legacy boulder zones. */
  timberRotation?: Quat;
}

export interface WeatherCatalogSpec {
  schemaVersion: 1;
  defaultTimeOfDayHours: number;
  defaultTimeScaleMultiplier: number;
  presets: Record<WeatherId, WeatherPresetSpec>;
  rockfallZones: RockfallZoneSpec[];
}
