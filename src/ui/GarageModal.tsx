import React from 'react';
import { supportsUpgrade } from '../game/garageUpgrades.ts';
import {
  ALL_DAMAGE_COMPONENT_IDS,
  createDefaultVehicleDamageState,
} from '../schemas/index.ts';
import type {
  DamageComponentId,
  DriveHand,
  EconomyConfigSpec,
  GarageUpgradeId,
  SaveGameV1,
  VehicleCustomization,
  VehicleDamageState,
  VehicleSpec,
} from '../schemas/index.ts';

export interface GarageModalProps {
  isOpen: boolean;
  saveGame: SaveGameV1;
  vehicles: readonly VehicleSpec[];
  economy: EconomyConfigSpec;
  onSelectVehicle: (vehicleId: string) => void;
  onUpdateCustomization: (vehicleId: string, patch: Partial<VehicleCustomization>) => void;
  onRepairComponent: (vehicleId: string, componentId: DamageComponentId) => void;
  onRepairAll: (vehicleId: string) => void;
  onRefuel: (vehicleId: string) => void;
  onInstallUpgrade: (vehicleId: string, upgradeId: GarageUpgradeId) => void;
  onClose: () => void;
}

const PAINT_SWATCHES = ['#d97706', '#f59e0b', '#dc2626', '#2563eb', '#059669', '#e5e7eb', '#374151'];
const ACCENT_SWATCHES = ['#111827', '#1f2937', '#f59e0b', '#f3f4f6', '#7f1d1d', '#0f172a'];

const TWO_AXLE_EXCLUDED = new Set<DamageComponentId>([
  'suspension_ml',
  'suspension_mr',
  'wheel_ml',
  'wheel_mr',
]);

const COMPONENT_LABELS: Record<DamageComponentId, string> = {
  chassis: 'Chassis Frame',
  engine: 'Diesel Engine',
  steering: 'Steering Rack',
  brakes: 'Air Brakes & Drums',
  headlights: 'Headlamp Assembly',
  windshield: 'Windshield Glass',
  suspension_fl: 'Suspension Front-L',
  suspension_fr: 'Suspension Front-R',
  suspension_ml: 'Suspension Mid-L',
  suspension_mr: 'Suspension Mid-R',
  suspension_rl: 'Suspension Rear-L',
  suspension_rr: 'Suspension Rear-R',
  wheel_fl: 'Wheel / Tire Front-L',
  wheel_fr: 'Wheel / Tire Front-R',
  wheel_ml: 'Wheel / Tire Mid-L',
  wheel_mr: 'Wheel / Tire Mid-R',
  wheel_rl: 'Wheel / Tire Rear-L',
  wheel_rr: 'Wheel / Tire Rear-R',
};

function getComponentRepairCost(healthRatio: number, repairCostPerPct: number): number {
  const missingPct = Math.max(0, (1 - Math.max(0, Math.min(1, healthRatio))) * 100);
  if (missingPct < 0.1) return 0;
  return Math.max(1, Math.ceil(missingPct * repairCostPerPct));
}

export const GarageModal: React.FC<GarageModalProps> = ({
  isOpen,
  saveGame,
  vehicles,
  economy,
  onSelectVehicle,
  onUpdateCustomization,
  onRepairComponent,
  onRepairAll,
  onRefuel,
  onInstallUpgrade,
  onClose,
}) => {
  if (!isOpen) return null;

  const activeVehicle =
    vehicles.find((v) => v.id === saveGame.selectedVehicleId) ?? vehicles[0];

  if (!activeVehicle) return null;

  const customization: VehicleCustomization = saveGame.vehicleCustomizations[activeVehicle.id] ?? {
    paintHex: activeVehicle.primaryColor,
    accentHex: activeVehicle.accentColor,
    driveHand: activeVehicle.defaultDriveHand,
    installedUpgrades: [],
  };

  const healthState: VehicleDamageState =
    saveGame.vehicleHealth[activeVehicle.id] ??
    createDefaultVehicleDamageState(activeVehicle.airTankCapacityPsi);

  const fuelPct = Math.max(0, Math.min(100, saveGame.vehicleFuelPct[activeVehicle.id] ?? 100));
  const missingLiters = ((100 - fuelPct) / 100) * activeVehicle.fuelCapacityL;
  const refuelCost = missingLiters > 0.2 ? Math.max(1, Math.ceil(missingLiters * economy.fuelCostPerLiter)) : 0;

  const activeComponents = ALL_DAMAGE_COMPONENT_IDS.filter(
    (id) => activeVehicle.axles.length >= 3 || !TWO_AXLE_EXCLUDED.has(id),
  );

  const totalRepairCost = activeComponents.reduce((sum, id) => {
    const ratio = healthState.components[id] ?? 1;
    return sum + getComponentRepairCost(ratio, economy.repairCostPerPct);
  }, 0);

  const installedSet = new Set(customization.installedUpgrades);
  const powerMult = economy.upgrades.reduce(
    (acc, u) => (installedSet.has(u.id) ? acc * u.powerMultiplier : acc),
    1.0,
  );
  const effectiveHp = Math.round(activeVehicle.powerHp * powerMult);

  return (
    <div
      className="dr-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Garage and Upgrades"
      data-testid="garage-modal"
    >
      <div className="dr-modal">
        <header className="dr-modal-header">
          <div>
            <h2 className="dr-modal-title">BALTAL BASE GARAGE &amp; WORKSHOP</h2>
            <div style={{ fontSize: '0.78em', color: 'var(--dr-text-muted)' }}>
              Fleet selection, livery, LHD/RHD conversion, repairs &amp; Himalayan upgrades
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="dr-badge dr-badge-amber dr-mono" data-testid="garage-credits">
              {saveGame.credits.toLocaleString()} CR
            </span>
            <button
              type="button"
              className="dr-btn dr-btn-sm"
              data-testid="garage-close-btn"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </header>

        <div className="dr-modal-body">
          {/* Vehicle Selector */}
          <section>
            <div className="dr-menu-section-label">1. Select Vehicle</div>
            <div className="dr-grid-2">
              {vehicles.map((veh) => {
                const isSelected = veh.id === activeVehicle.id;
                const vehHealth = Math.round(saveGame.vehicleHealth[veh.id]?.overallPct ?? 100);
                const vehFuel = Math.round(saveGame.vehicleFuelPct[veh.id] ?? 100);
                return (
                  <button
                    key={veh.id}
                    type="button"
                    className={`dr-card ${isSelected ? 'selected' : ''}`}
                    style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--dr-text)' }}
                    data-testid={`garage-select-${veh.id}`}
                    onClick={() => onSelectVehicle(veh.id)}
                  >
                    <div className="dr-row-between">
                      <strong>{veh.name}</strong>
                      <span className="dr-badge dr-badge-amber">
                        {veh.category.toUpperCase()} · {veh.drivetrain}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.77em', color: 'var(--dr-text-muted)' }}>
                      {veh.brand} · {veh.powerHp} HP · {veh.torqueNm} Nm · {veh.axles.length} Axles
                    </div>
                    <div className="dr-row-between dr-mono" style={{ fontSize: '0.75em' }}>
                      <span>Integrity: {vehHealth}%</span>
                      <span>Fuel: {vehFuel}%</span>
                      <span>{isSelected ? 'ACTIVE' : 'SELECT'}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Paint, Accent & Drive Hand */}
          <section className="dr-grid-2">
            <div className="dr-card">
              <div className="dr-row-between">
                <span className="dr-menu-section-label">2. Livery &amp; Paint</span>
                <span className="dr-mono" style={{ fontSize: '0.74em', color: 'var(--dr-text-muted)' }}>
                  Custom Finish ({economy.paintCostCredits} CR ref)
                </span>
              </div>

              <div style={{ fontSize: '0.78em', color: 'var(--dr-text-muted)' }}>Primary Paint</div>
              <div className="dr-swatch-row">
                {PAINT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`dr-swatch ${customization.paintHex.toLowerCase() === hex ? 'active' : ''}`}
                    style={{ background: hex }}
                    aria-label={`Primary paint ${hex}`}
                    onClick={() => onUpdateCustomization(activeVehicle.id, { paintHex: hex })}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom primary paint hex"
                  value={customization.paintHex}
                  onChange={(e) =>
                    onUpdateCustomization(activeVehicle.id, { paintHex: e.target.value })
                  }
                  style={{ width: 28, height: 24, background: 'none', border: 'none', cursor: 'pointer' }}
                />
              </div>

              <div style={{ fontSize: '0.78em', color: 'var(--dr-text-muted)', marginTop: 4 }}>
                Accent Trim
              </div>
              <div className="dr-swatch-row">
                {ACCENT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`dr-swatch ${customization.accentHex.toLowerCase() === hex ? 'active' : ''}`}
                    style={{ background: hex }}
                    aria-label={`Accent paint ${hex}`}
                    onClick={() => onUpdateCustomization(activeVehicle.id, { accentHex: hex })}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom accent paint hex"
                  value={customization.accentHex}
                  onChange={(e) =>
                    onUpdateCustomization(activeVehicle.id, { accentHex: e.target.value })
                  }
                  style={{ width: 28, height: 24, background: 'none', border: 'none', cursor: 'pointer' }}
                />
              </div>
            </div>

            <div className="dr-card">
              <div className="dr-menu-section-label">3. Cabin Configuration &amp; Service</div>
              <div style={{ fontSize: '0.78em', color: 'var(--dr-text-muted)' }}>
                Steering Side (Drive Hand)
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {(['RHD', 'LHD'] as DriveHand[]).map((hand) => (
                  <button
                    key={hand}
                    type="button"
                    className={`dr-btn dr-btn-sm ${
                      customization.driveHand === hand ? 'dr-btn-primary' : ''
                    }`}
                    data-testid={`garage-drivehand-${hand}`}
                    onClick={() => onUpdateCustomization(activeVehicle.id, { driveHand: hand })}
                  >
                    {hand} ({hand === 'RHD' ? 'Himalayan Std' : 'Export'})
                  </button>
                ))}
              </div>

              <div className="dr-row-between" style={{ marginTop: 6 }}>
                <div style={{ fontSize: '0.8em' }}>
                  Fuel:{' '}
                  <strong className="dr-mono">
                    {Math.round(fuelPct)}% ({Math.round((fuelPct / 100) * activeVehicle.fuelCapacityL)} /{' '}
                    {activeVehicle.fuelCapacityL} L)
                  </strong>
                </div>
                <button
                  type="button"
                  className="dr-btn dr-btn-amber-outline dr-btn-sm"
                  data-testid="garage-refuel-btn"
                  disabled={refuelCost === 0 || saveGame.credits < refuelCost}
                  onClick={() => onRefuel(activeVehicle.id)}
                >
                  {refuelCost === 0 ? 'Tank Full' : `Refuel (${refuelCost} CR)`}
                </button>
              </div>

              <div className="dr-row-between">
                <div style={{ fontSize: '0.8em' }}>
                  Overall Integrity:{' '}
                  <strong className="dr-mono">{Math.round(healthState.overallPct)}%</strong> · Power:{' '}
                  <strong className="dr-mono">{effectiveHp} HP</strong>
                </div>
                <button
                  type="button"
                  className="dr-btn dr-btn-primary dr-btn-sm"
                  data-testid="garage-repair-all-btn"
                  disabled={totalRepairCost === 0 || saveGame.credits < totalRepairCost}
                  onClick={() => onRepairAll(activeVehicle.id)}
                >
                  {totalRepairCost === 0 ? 'All Healthy' : `Repair All (${totalRepairCost} CR)`}
                </button>
              </div>
            </div>
          </section>

          {/* Upgrades */}
          <section>
            <div className="dr-menu-section-label">4. Performance &amp; Mountain Upgrades</div>
            <div className="dr-grid-2">
              {economy.upgrades.filter((upg) => supportsUpgrade(activeVehicle.category, upg)).map((upg) => {
                const installed = installedSet.has(upg.id);
                const canAfford = saveGame.credits >= upg.costCredits;
                return (
                  <div
                    key={upg.id}
                    className={`dr-card ${installed ? 'selected' : ''}`}
                    data-testid={`garage-upgrade-${upg.id}`}
                  >
                    <div className="dr-row-between">
                      <strong style={{ fontSize: '0.9em' }}>{upg.name}</strong>
                      <span
                        className={`dr-badge ${installed ? 'dr-badge-success' : 'dr-badge-amber'}`}
                      >
                        {installed ? 'INSTALLED' : `${upg.costCredits.toLocaleString()} CR`}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.77em', color: 'var(--dr-text-muted)', lineHeight: 1.35 }}>
                      {upg.description}
                    </div>
                    <div className="dr-row-between" style={{ marginTop: 'auto', paddingTop: 4 }}>
                      <span className="dr-mono" style={{ fontSize: '0.72em', color: 'var(--dr-text-dim)' }}>
                        {upg.passengerTiltLossReduction
                          ? `${Math.round(upg.passengerTiltLossReduction * 100)}% less comfort loss from body roll/pitch`
                          : ''}
                        {upg.tractionBonus > 0 ? `+${Math.round(upg.tractionBonus * 100)}% Grip ` : ''}
                        {upg.brakeCoolingBonus > 0
                          ? `+${Math.round(upg.brakeCoolingBonus * 100)}% Cooling `
                          : ''}
                        {upg.springStiffnessMultiplier > 1
                          ? `${upg.springStiffnessMultiplier.toFixed(2)}x Springs `
                          : ''}
                        {upg.powerMultiplier > 1
                          ? `${upg.powerMultiplier.toFixed(2)}x Power`
                          : ''}
                      </span>
                      <button
                        type="button"
                        className={`dr-btn dr-btn-sm ${installed ? '' : 'dr-btn-amber-outline'}`}
                        data-testid={`garage-install-${upg.id}`}
                        disabled={installed || !canAfford}
                        onClick={() => onInstallUpgrade(activeVehicle.id, upg.id)}
                        aria-label={installed
                          ? `${upg.name} equipped`
                          : `Install ${upg.name} for ${upg.costCredits.toLocaleString()} CR`}
                      >
                        {installed ? 'Equipped' : canAfford
                          ? 'Install' : `Need ${(upg.costCredits - saveGame.credits).toLocaleString()} more CR`}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Component-by-component Repair */}
          <section>
            <div className="dr-menu-section-label">5. Component Diagnostics &amp; Repairs</div>
            <div className="dr-grid-2">
              {activeComponents.map((compId) => {
                const ratio = Math.max(0, Math.min(1, healthState.components[compId] ?? 1));
                const pct = Math.round(ratio * 100);
                const cost = getComponentRepairCost(ratio, economy.repairCostPerPct);
                return (
                  <div
                    key={compId}
                    className="dr-kv-cell dr-row-between"
                    style={{ padding: '8px 10px' }}
                  >
                    <div>
                      <div style={{ fontSize: '0.8em', fontWeight: 600 }}>
                        {COMPONENT_LABELS[compId]}
                      </div>
                      <div
                        className="dr-mono"
                        style={{
                          fontSize: '0.73em',
                          color:
                            pct < 50
                              ? '#fca5a5'
                              : pct < 85
                                ? 'var(--dr-amber-bright)'
                                : 'var(--dr-success)',
                        }}
                      >
                        {pct}% Integrity
                      </div>
                    </div>
                    <button
                      type="button"
                      className="dr-btn dr-btn-sm"
                      data-testid={`garage-repair-${compId}`}
                      disabled={cost === 0 || saveGame.credits < cost}
                      onClick={() => onRepairComponent(activeVehicle.id, compId)}
                    >
                      {cost === 0 ? 'OK' : `Fix (${cost} CR)`}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <footer className="dr-modal-footer">
          <button type="button" className="dr-btn dr-btn-primary" onClick={onClose}>
            Done &amp; Return
          </button>
        </footer>
      </div>
    </div>
  );
};
