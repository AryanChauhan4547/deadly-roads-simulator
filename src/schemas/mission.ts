import type { VehicleCategory } from './vehicle.ts';
import type { WeatherId } from './weather.ts';

export type MissionType = 'cargo' | 'passenger' | 'free_roam';
export type MissionStatus = 'idle' | 'active' | 'completed' | 'failed';
export type MissionRating = 'S' | 'A' | 'B' | 'C';
export type PanicLevel = 'calm' | 'nervous' | 'terrified';

export interface MissionSpec {
  schemaVersion: 1;
  id: string;
  title: string;
  subtitle: string;
  type: MissionType;
  requiredCategory: VehicleCategory | null;
  recommendedVehicleId: string;
  startNodeId: string;
  destinationNodeId: string;
  stopNodeIds: string[];
  cargoName: string | null;
  cargoWeightKg: number;
  cargoFragility: number;
  passengerCount: number;
  parTimeS: number;
  rewardCredits: number;
  weatherOverride: WeatherId | null;
  timeOfDayOverride: number | null;
  description: string;
}

export interface MissionRuntimeState {
  missionId: string | null;
  type: MissionType;
  status: MissionStatus;
  currentStopIdx: number;
  stopsCompleted: number;
  aboardPassengers: number;
  riders?: { ticket: string; seat: number; destination: string; luggageKg: number }[];
  boardingSeconds?: number;
  cargoIntegrityPct: number;
  passengerComfortPct: number;
  panicLevel: PanicLevel;
  elapsedS: number;
  collisions: number;
  recoveriesUsed: number;
  earnedCredits: number;
  rewardPaid?: boolean;
  evacuated?: number;
  rating: MissionRating;
  failureReason: string | null;
}

export interface MissionCatalogSpec {
  schemaVersion: 1;
  missions: MissionSpec[];
}

export function createIdleMissionRuntimeState(): MissionRuntimeState {
  return {
    missionId: null,
    type: 'free_roam',
    status: 'idle',
    currentStopIdx: 0,
    stopsCompleted: 0,
    aboardPassengers: 0,
    cargoIntegrityPct: 100,
    passengerComfortPct: 100,
    panicLevel: 'calm',
    elapsedS: 0,
    collisions: 0,
    recoveriesUsed: 0,
    earnedCredits: 0,
    rating: 'A',
    failureReason: null,
  };
}

export function computeMissionRating(
  elapsedS: number,
  parTimeS: number,
  qualityPct: number,
  recoveriesUsed: number,
  collisions: number,
): MissionRating {
  const score =
    qualityPct -
    recoveriesUsed * 18 -
    collisions * 4 -
    Math.max(0, (elapsedS - parTimeS) / Math.max(60, parTimeS)) * 25;
  if (score >= 88) return 'S';
  if (score >= 70) return 'A';
  if (score >= 50) return 'B';
  return 'C';
}
