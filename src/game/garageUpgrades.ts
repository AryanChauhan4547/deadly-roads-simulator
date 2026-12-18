import type {
  GarageUpgradeId, GarageUpgradeSpec, SaveGameV1, VehicleCategory, VehicleSpec,
} from '../schemas/index.ts';

export function supportsUpgrade(category: VehicleCategory, upgrade: GarageUpgradeSpec): boolean {
  return !upgrade.requiredCategory || upgrade.requiredCategory === category;
}

/** One synchronous transaction: never debit a vehicle for duplicate or incompatible equipment. */
export function purchaseGarageUpgrade(
  save: SaveGameV1, spec: VehicleSpec, upgrade: GarageUpgradeSpec,
): boolean {
  if (!supportsUpgrade(spec.category, upgrade) || save.credits < upgrade.costCredits) return false;
  const custom = save.vehicleCustomizations[spec.id] ?? {
    paintHex: spec.primaryColor, accentHex: spec.accentColor,
    driveHand: spec.defaultDriveHand, installedUpgrades: [],
  };
  const installed = custom.installedUpgrades ?? [];
  if (installed.includes(upgrade.id)) return false;
  save.vehicleCustomizations[spec.id] = {
    ...custom, installedUpgrades: [...installed, upgrade.id],
  };
  save.credits -= upgrade.costCredits;
  return true;
}

/** Resolve once when the player changes or equips a vehicle, not every simulation step. */
export function passengerTiltLossMultiplier(
  category: VehicleCategory, installed: readonly GarageUpgradeId[], catalog: readonly GarageUpgradeSpec[],
): number {
  return catalog.reduce((multiplier, upgrade) => {
    if (!supportsUpgrade(category, upgrade) || !installed.includes(upgrade.id)) return multiplier;
    return multiplier * (1 - (upgrade.passengerTiltLossReduction ?? 0));
  }, 1);
}
