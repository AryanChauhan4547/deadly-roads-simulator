import type {
  AccessibilitySettings,
  GraphicsPreset,
  MobileFpsMode,
  VehicleCustomization,
} from './economy.ts';
import { DEFAULT_ACCESSIBILITY_SETTINGS } from './economy.ts';
import type { MissionRating, MissionRuntimeState } from './mission.ts';
import { createIdleMissionRuntimeState } from './mission.ts';
import type { VehicleDamageState } from './vehicle.ts';
import { createDefaultVehicleDamageState } from './vehicle.ts';
import type { RockfallRuntimeState, WeatherId } from './weather.ts';
import type { Quat, Vec3 } from './world.ts';

export const SAVE_SCHEMA_VERSION = 1;

export interface PlayerPoseSave {
  worldPos: Vec3;
  rotationQuat: Quat;
  segmentId: string;
  sNorm: number;
  immobilized: boolean;
}

export interface RescueCall {
  segment: string;
  start: number;
  s: number;
  goal: number;
  serviceS: number;
  passengers: number;
  role: string;
  phase: 'responding' | 'waiting for clearance' | 'on scene';
}

export interface SaveGameV1 {
  rescueCall?: RescueCall;
  schemaVersion: 1;
  savedAtIso: string;
  credits: number;
  selectedVehicleId: string;
  selectedPreset: GraphicsPreset;
  mobileFpsMode: MobileFpsMode;
  accessibility: AccessibilitySettings;
  playerPose: PlayerPoseSave;
  activeRockfalls: RockfallRuntimeState[];
  vehicleCustomizations: Record<string, VehicleCustomization>;
  vehicleHealth: Record<string, VehicleDamageState>;
  vehicleFuelPct: Record<string, number>;
  completedMissionIds: string[];
  bestMissionRatings: Record<string, MissionRating>;
  worldTimeHours: number;
  weather: WeatherId;
  activeMissionSnapshot: MissionRuntimeState | null;
}

export function createDefaultSaveGame(
  startPos: Vec3 = { x: 0, y: 2840, z: 0 },
  startSegmentId = 'seg-main-01',
): SaveGameV1 {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAtIso: new Date().toISOString(),
    credits: 2500,
    selectedVehicleId: 'garuda-k650',
    selectedPreset: 'High',
    mobileFpsMode: 60,
    accessibility: { ...DEFAULT_ACCESSIBILITY_SETTINGS },
    playerPose: {
      worldPos: { ...startPos },
      rotationQuat: { x: 0, y: 0, z: 0, w: 1 },
      segmentId: startSegmentId,
      sNorm: 0.01,
      immobilized: false,
    },
    activeRockfalls: [],
    vehicleCustomizations: {
      'garuda-k650': {
        paintHex: '#d97706',
        accentHex: '#1f2937',
        driveHand: 'RHD',
        installedUpgrades: [],
      },
      'himachal-sherpa-420': {
        paintHex: '#f59e0b',
        accentHex: '#111827',
        driveHand: 'RHD',
        installedUpgrades: [],
      },
    },
    vehicleHealth: {
      'garuda-k650': createDefaultVehicleDamageState(115),
      'himachal-sherpa-420': createDefaultVehicleDamageState(110),
    },
    vehicleFuelPct: {
      'garuda-k650': 100,
      'himachal-sherpa-420': 100,
    },
    completedMissionIds: [],
    bestMissionRatings: {},
    worldTimeHours: 9.5,
    weather: 'clear',
    activeMissionSnapshot: createIdleMissionRuntimeState(),
  };
}

export function validateAndMigrateSaveGame(raw: unknown): SaveGameV1 | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const obj = raw as Partial<SaveGameV1>;
  if (obj.schemaVersion !== SAVE_SCHEMA_VERSION) {
    return null;
  }
  const fallback = createDefaultSaveGame();
  return {
    ...fallback,
    ...obj,
    schemaVersion: SAVE_SCHEMA_VERSION,
    accessibility: {
      ...fallback.accessibility,
      ...(obj.accessibility ?? {}),
    },
    playerPose: obj.playerPose
      ? {
          ...fallback.playerPose,
          ...obj.playerPose,
          worldPos: { ...fallback.playerPose.worldPos, ...(obj.playerPose.worldPos ?? {}) },
          rotationQuat: {
            ...fallback.playerPose.rotationQuat,
            ...(obj.playerPose.rotationQuat ?? {}),
          },
        }
      : fallback.playerPose,
    activeRockfalls: Array.isArray(obj.activeRockfalls) ? obj.activeRockfalls : [],
    vehicleCustomizations: {
      ...fallback.vehicleCustomizations,
      ...(obj.vehicleCustomizations ?? {}),
    },
    vehicleHealth: {
      ...fallback.vehicleHealth,
      ...(obj.vehicleHealth ?? {}),
    },
    vehicleFuelPct: {
      ...fallback.vehicleFuelPct,
      ...(obj.vehicleFuelPct ?? {}),
    },
    completedMissionIds: Array.isArray(obj.completedMissionIds) ? obj.completedMissionIds : [],
    bestMissionRatings: obj.bestMissionRatings ?? {},
  };
}
