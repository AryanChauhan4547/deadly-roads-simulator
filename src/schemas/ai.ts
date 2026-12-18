import type { Vec3 } from './world.ts';

export type AITrafficRole = 'truck' | 'bus' | 'car' | 'tractor';

export type AITrafficState =
  | 'cruising'
  | 'signaling_conflict'
  | 'yielding_to_bay'
  | 'reversing_to_bay'
  | 'waiting_in_bay'
  | 'rerouting_rockfall'
  | 'waiting_blocked'
  | 'requesting_recovery';

export interface AIAgentSnapshot {
  id: string;
  role: AITrafficRole;
  name: string;
  segmentId: string;
  sNorm: number;
  direction: 1 | -1;
  speedKmh: number;
  state: AITrafficState;
  targetBayId: string | null;
  hasAlternateRoute: boolean;
  braking: boolean;
  hazardLights: boolean;
  flashingHeadlights: boolean;
  hornActive: boolean;
  worldPos: Vec3;
}

export interface AICollisionHull {
  id: string;
  role: AITrafficRole;
  worldPos: Vec3;
  forward: Vec3;
  halfExtents: Vec3;
  physicsBodyId: string | null;
}

export interface IAICollisionProbe {
  getActiveHulls(): readonly AICollisionHull[];
}

export type PedestrianState = 'idle' | 'walking' | 'fleeing';

export interface PedestrianSnapshot {
  id: string;
  nodeId: string;
  position: Vec3;
  state: PedestrianState;
}

export type WildlifeSpecies = 'mountain_goat' | 'yak' | 'snow_dog';
export type WildlifeState = 'idle' | 'walking' | 'fleeing';

export interface WildlifeSnapshot {
  id: string;
  species: WildlifeSpecies;
  position: Vec3;
  state: WildlifeState;
}

export type AlertSeverity = 'info' | 'warn' | 'critical';
export type AlertSpeaker = 'Dispatcher' | 'Co-Driver';

export interface DispatcherAlert {
  id: string;
  severity: AlertSeverity;
  speaker: AlertSpeaker;
  message: string;
  timestampMs: number;
}

export interface AIConfigSpec {
  schemaVersion: 1;
  maxActiveTrafficAgents: number;
  conflictDetectionDistanceM: number;
  platoonFollowDistanceM: number;
  visibilitySlowdownFactor: number;
  deadEndRockfallClearTimeoutS: number;
  pedestriansPerVillage: number;
  wildlifeCount: number;
  fleetTemplates: Array<{
    templateId: string;
    role: AITrafficRole;
    name: string;
    lengthM: number;
    widthM: number;
    heightM: number;
    maxCruiseKmh: number;
    primaryColor: string;
  }>;
}
