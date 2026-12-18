import type { DriveHand, VehicleCategory } from './vehicle.ts';

export type GraphicsPreset = 'Low' | 'Medium' | 'High' | 'Ultra' | 'Cinematic';
export type MobileFpsMode = 30 | 60;

export interface AccessibilitySettings {
  uiScale: number;
  highContrastHud: boolean;
  reducedCameraShake: boolean;
  steeringSensitivity: number;
  steeringDeadzone: number;
  autoShiftAssist: boolean;
  tiltSteeringEnabled: boolean;
}

export type GarageUpgradeId =
  | 'tires_allterrain'
  | 'brakes_ceramic'
  | 'suspension_hd'
  | 'turbo_tune'
  | 'coach_seat_bolsters';

export interface GarageUpgradeSpec {
  id: GarageUpgradeId;
  name: string;
  costCredits: number;
  description: string;
  requiredCategory?: VehicleCategory;
  /** Fraction of roll/pitch passenger comfort loss prevented while occupied. */
  passengerTiltLossReduction?: number;
  tractionBonus: number;
  brakeCoolingBonus: number;
  springStiffnessMultiplier: number;
  powerMultiplier: number;
}

export interface VehicleCustomization {
  paintHex: string;
  accentHex: string;
  driveHand: DriveHand;
  installedUpgrades: GarageUpgradeId[];
}

export interface EconomyConfigSpec {
  schemaVersion: 1;
  startingCredits: number;
  fuelCostPerLiter: number;
  repairCostPerPct: number;
  winchRecoveryFee: number;
  towRecoveryFee: number;
  paintCostCredits: number;
  upgrades: GarageUpgradeSpec[];
}

export const GRAPHICS_PRESETS: readonly GraphicsPreset[] = [
  'Low',
  'Medium',
  'High',
  'Ultra',
  'Cinematic',
] as const;

export const DEFAULT_ACCESSIBILITY_SETTINGS: AccessibilitySettings = {
  uiScale: 1.0,
  highContrastHud: false,
  reducedCameraShake: false,
  steeringSensitivity: 1.0,
  steeringDeadzone: 0.05,
  autoShiftAssist: true,
  tiltSteeringEnabled: false,
};
