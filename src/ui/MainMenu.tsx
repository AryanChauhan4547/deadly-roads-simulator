import React from 'react';
import type { MissionRating, MissionSpec, SaveGameV1, VehicleSpec } from '../schemas/index.ts';

export interface MainMenuProps {
  saveGame: SaveGameV1;
  vehicles: readonly VehicleSpec[];
  missions: readonly MissionSpec[];
  isPausedInGame?: boolean;
  onContinue: () => void;
  onStartPractice?: () => void;
  switching?: boolean;
  launchError?: string | null;
  onStartMission: (missionId: string) => void;
  onOpenGarage: () => void;
  onOpenSettings: () => void;
}

function getRatingClass(rating: MissionRating | undefined): string {
  if (!rating) return 'dr-rating-pill';
  return `dr-rating-pill rating-${rating}`;
}

function formatParTime(seconds: number): string {
  const mins = Math.round(seconds / 60);
  return `Par ${mins} min`;
}

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, value));
}

export const MainMenu: React.FC<MainMenuProps> = ({
  saveGame,
  vehicles,
  missions,
  isPausedInGame = false,
  onContinue,
  onStartPractice,
  switching = false,
  launchError,
  onStartMission,
  onOpenGarage,
  onOpenSettings,
}) => {
  const selectedVehicle =
    vehicles.find((v) => v.id === saveGame.selectedVehicleId) ?? vehicles[0] ?? null;

  const cargoMission = missions.find((m) => m.type === 'cargo') ?? missions[0];
  const passengerMission = missions.find((m) => m.type === 'passenger') ?? missions[1];
  const freeRoamMission = missions.find((m) => m.type === 'free_roam') ?? missions[2];

  const cargoId = cargoMission?.id ?? 'mission-baltal-supply-run';
  const passengerId = passengerMission?.id ?? 'mission-zoji-ridge-express';
  const freeRoamId = freeRoamMission?.id ?? 'mission-himalayan-free-roam';

  const cargoRating = saveGame.bestMissionRatings[cargoId];
  const passengerRating = saveGame.bestMissionRatings[passengerId];
  const freeRoamCompleted = saveGame.completedMissionIds.includes(freeRoamId);

  const selectedHealthPct = selectedVehicle
    ? Math.round(saveGame.vehicleHealth[selectedVehicle.id]?.overallPct ?? 100)
    : 100;
  const selectedFuelPct = selectedVehicle
    ? Math.round(saveGame.vehicleFuelPct[selectedVehicle.id] ?? 100)
    : 100;
  const driveHand =
    saveGame.vehicleCustomizations[saveGame.selectedVehicleId]?.driveHand ??
    selectedVehicle?.defaultDriveHand ??
    'RHD';

  return (
    <div className="dr-menu-overlay" role="dialog" aria-modal="true" aria-label="Main Menu">
      <div className="dr-menu-shell" inert={switching} aria-busy={switching}>
        <header className="dr-menu-header">
          <div className="dr-menu-kicker">Himalayan Vertical Slice · Zoji La Corridor</div>
          <h1 className="dr-menu-title">
            Deadly <span className="dr-menu-title-accent">Roads</span>
          </h1>
          <p className="dr-menu-subtitle">
            World Truck &amp; Bus Simulator — 5.1 km of single-lane cliff corridor.
            Passing bays, rockfalls and monsoon hazards. No guardrails.
          </p>

          <div className="dr-menu-status-strip">
            <div className="dr-stat-chip">
              <span className="dr-stat-chip-label">Credits</span>
              <span className="dr-stat-chip-value amber dr-mono" data-testid="menu-credits">
                {saveGame.credits.toLocaleString()} CR
              </span>
            </div>
            {selectedVehicle && (
              <div className="dr-stat-chip" data-testid="menu-selected-vehicle">
                <span className="dr-stat-chip-label">Active Rig</span>
                <span className="dr-stat-chip-value">
                  {selectedVehicle.name}{' '}
                  <span className="dr-badge dr-badge-amber">
                    {selectedVehicle.category.toUpperCase()} · {selectedVehicle.drivetrain}
                  </span>
                </span>
              </div>
            )}
            <div className="dr-stat-chip">
              <span className="dr-stat-chip-label">Saved Position</span>
              <span className="dr-stat-chip-value dr-mono">{saveGame.playerPose.segmentId}</span>
            </div>
          </div>
        </header>

        <nav className="dr-menu-actions-col" aria-label="Expedition Modes">
          <div className="dr-menu-section-label">
            {isPausedInGame ? 'Paused · Resume or Switch Mission' : 'Launch Expedition'}
          </div>

          <button
            type="button"
            className="dr-mission-card-btn primary"
            data-testid="btn-continue"
            onClick={onContinue}
          >
            <span className="dr-mission-index" aria-hidden="true">01</span>
            <span className="dr-mission-card-body">
              <span className="dr-mission-card-title">
                {isPausedInGame ? 'Resume Drive' : 'Continue Journey'}
              </span>
              <span className="dr-mission-card-sub">
                Resume saved pose on <span className="dr-mono">{saveGame.playerPose.segmentId}</span>{' '}
                · {selectedVehicle?.name ?? saveGame.selectedVehicleId}
              </span>
            </span>
            <span className="dr-badge dr-badge-amber">{isPausedInGame ? 'RESUME' : 'SAVED'}</span>
          </button>

          <button
            type="button"
            className="dr-mission-card-btn"
            data-testid="btn-mission-cargo"
            onClick={() => onStartMission(cargoId)}
          >
            <span className="dr-mission-index" aria-hidden="true">02</span>
            <span className="dr-mission-card-body">
              <span className="dr-mission-card-title">
                Cargo Mission ({cargoMission?.title ?? 'Baltal Supply Run'})
              </span>
              <span className="dr-mission-card-sub">
                {cargoMission?.subtitle ?? 'Heavy Cargo Convoy to Gompa Summit'}
              </span>
              {cargoMission && (
                <span className="dr-mission-card-meta">
                  <span>Reward <strong>+{cargoMission.rewardCredits.toLocaleString()} CR</strong></span>
                  <span>{formatParTime(cargoMission.parTimeS)}</span>
                  {cargoMission.cargoName && (
                    <span>{cargoMission.cargoWeightKg.toLocaleString()} kg cargo</span>
                  )}
                  {cargoMission.requiredCategory && (
                    <span>Requires {cargoMission.requiredCategory}</span>
                  )}
                </span>
              )}
            </span>
            <span
              className={getRatingClass(cargoRating)}
              title={cargoRating ? `Best Rating: ${cargoRating}` : 'Not completed yet'}
              aria-label={cargoRating ? `Best rating ${cargoRating}` : 'Not completed yet'}
              data-testid="rating-cargo"
            >
              {cargoRating ?? '—'}
            </span>
          </button>

          <button
            type="button"
            className="dr-mission-card-btn"
            data-testid="btn-mission-passenger"
            onClick={() => onStartMission(passengerId)}
          >
            <span className="dr-mission-index" aria-hidden="true">03</span>
            <span className="dr-mission-card-body">
              <span className="dr-mission-card-title">
                Passenger Bus Mission ({passengerMission?.title ?? 'Zoji Ridge Express'})
              </span>
              <span className="dr-mission-card-sub">
                {passengerMission?.subtitle ?? 'Scheduled High-Pass Passenger Coach'}
              </span>
              {passengerMission && (
                <span className="dr-mission-card-meta">
                  <span>Reward <strong>+{passengerMission.rewardCredits.toLocaleString()} CR</strong></span>
                  <span>{formatParTime(passengerMission.parTimeS)}</span>
                  <span>{passengerMission.passengerCount} passengers</span>
                  {passengerMission.requiredCategory && (
                    <span>Requires {passengerMission.requiredCategory}</span>
                  )}
                </span>
              )}
            </span>
            <span
              className={getRatingClass(passengerRating)}
              title={passengerRating ? `Best Rating: ${passengerRating}` : 'Not completed yet'}
              aria-label={passengerRating ? `Best rating ${passengerRating}` : 'Not completed yet'}
              data-testid="rating-passenger"
            >
              {passengerRating ?? '—'}
            </span>
          </button>

          <button
            type="button"
            className="dr-mission-card-btn"
            data-testid="btn-free-roam"
            onClick={() => onStartMission(freeRoamId)}
          >
            <span className="dr-mission-index" aria-hidden="true">04</span>
            <span className="dr-mission-card-body">
              <span className="dr-mission-card-title">Free Roam</span>
              <span className="dr-mission-card-sub">
                {freeRoamMission?.subtitle ?? 'Open Expedition & Hazard Practice'} · Dynamic
                weather &amp; bypasses
              </span>
            </span>
            <span className="dr-badge">{freeRoamCompleted ? 'CLEARED' : 'OPEN'}</span>
          </button>
          {onStartPractice && (
            <button
              type="button"
              className="dr-mission-card-btn"
              data-testid="btn-rainy-night"
              onClick={onStartPractice}
              disabled={switching}
            >
              <span className="dr-mission-index" aria-hidden="true">05</span>
              <span className="dr-mission-card-body">
                <span className="dr-mission-card-title">Rainy Night Practice</span>
                <span className="dr-mission-card-sub">
                  Baltal Depot · 21:30 · Your rig, headlights on. Your career is checkpointed;
                  this drive is not saved. Esc or End practice returns to the menu.
                </span>
              </span>
              <span className="dr-badge">{switching ? 'LOADING' : 'PRACTICE'}</span>
            </button>
          )}
          {launchError && <p role="alert">{launchError}</p>}
        </nav>

        <aside className="dr-menu-side-col" aria-label="Fleet and Controls">
          <div className="dr-menu-utility-row">
            <button
              type="button"
              className="dr-btn dr-btn-amber-outline"
              data-testid="btn-open-garage"
              onClick={onOpenGarage}
            >
              Garage &amp; Upgrades
            </button>
            <button
              type="button"
              className="dr-btn"
              data-testid="btn-open-settings"
              onClick={onOpenSettings}
            >
              Settings
            </button>
          </div>

          <div className="dr-menu-info-card">
            <div className="dr-row-between">
              <span className="dr-menu-section-label">Active Fleet Condition</span>
              <span className="dr-badge dr-badge-amber">{driveHand}</span>
            </div>
            {selectedVehicle ? (
              <>
                <div className="dr-menu-vehicle-name">
                  {selectedVehicle.brand} {selectedVehicle.name}
                </div>
                <div className="dr-menu-vehicle-desc">{selectedVehicle.description}</div>
                <div className="dr-condition-row">
                  <span className="dr-condition-label">Integrity</span>
                  <span
                    className="dr-progress-bar"
                    role="progressbar"
                    aria-label="Vehicle integrity"
                    aria-valuenow={selectedHealthPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <span
                      className={`dr-progress-fill${selectedHealthPct < 45 ? ' is-danger' : ''}`}
                      style={{ width: `${clampPct(selectedHealthPct)}%`, display: 'block' }}
                    />
                  </span>
                  <span className="dr-condition-value">{selectedHealthPct}%</span>
                </div>
                <div className="dr-condition-row">
                  <span className="dr-condition-label">Fuel</span>
                  <span
                    className="dr-progress-bar"
                    role="progressbar"
                    aria-label="Fuel level"
                    aria-valuenow={selectedFuelPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <span
                      className={`dr-progress-fill${selectedFuelPct < 15 ? ' is-danger' : ''}`}
                      style={{ width: `${clampPct(selectedFuelPct)}%`, display: 'block' }}
                    />
                  </span>
                  <span className="dr-condition-value">{selectedFuelPct}%</span>
                </div>
                <div className="dr-menu-spec-row">
                  <div className="dr-menu-spec">
                    <span className="dr-menu-spec-label">Power</span>
                    <span className="dr-menu-spec-value">{selectedVehicle.powerHp} HP</span>
                  </div>
                  <div className="dr-menu-spec">
                    <span className="dr-menu-spec-label">Torque</span>
                    <span className="dr-menu-spec-value">{selectedVehicle.torqueNm} Nm</span>
                  </div>
                  <div className="dr-menu-spec">
                    <span className="dr-menu-spec-label">Drivetrain</span>
                    <span className="dr-menu-spec-value">{selectedVehicle.drivetrain}</span>
                  </div>
                  <div className="dr-menu-spec">
                    <span className="dr-menu-spec-label">Length</span>
                    <span className="dr-menu-spec-value">{selectedVehicle.lengthM.toFixed(1)} m</span>
                  </div>
                </div>
              </>
            ) : (
              <div className="dr-menu-vehicle-desc">No vehicle selected.</div>
            )}
          </div>

          <div className="dr-menu-info-card">
            <div className="dr-menu-section-label">Keybindings</div>
            <div className="dr-menu-controls-hint">
              <div><span className="dr-kbd">W/S</span> Throttle / Brake</div>
              <div><span className="dr-kbd">A/D</span> Steer</div>
              <div><span className="dr-kbd">Space</span> Park Brake</div>
              <div><span className="dr-kbd">L/X/U</span> 4L / Diff / AWD</div>
              <div><span className="dr-kbd">B</span> Retarder</div>
              <div><span className="dr-kbd">, .</span> Gear Down / Up</div>
              <div><span className="dr-kbd">C</span> Camera</div>
              <div><span className="dr-kbd">H</span> Horn</div>
              <div><span className="dr-kbd">F/G</span> Lights / Doors</div>
              <div><span className="dr-kbd">V/Z</span> Wipers / Hazards</div>
              <div><span className="dr-kbd">R</span> Recovery</div>
              <div><span className="dr-kbd">Shift+H</span> Hide HUD</div>
            </div>
          </div>
        </aside>

        <footer className="dr-menu-footer">
          <span><span className="dr-kbd">Esc</span> {isPausedInGame ? 'Resume drive' : 'Continue journey'}</span>
          <span><span className="dr-kbd">F9</span> AI &amp; engine inspector (in drive)</span>
          <span>Progress saves locally on this device</span>
        </footer>
      </div>
    </div>
  );
};
