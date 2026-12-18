import React from 'react';
import type { MissionRating, MissionSpec, SaveGameV1, VehicleSpec } from '../schemas/index.ts';

export interface MainMenuProps {
  saveGame: SaveGameV1;
  vehicles: readonly VehicleSpec[];
  missions: readonly MissionSpec[];
  isPausedInGame?: boolean;
  onContinue: () => void;
  onStartMission: (missionId: string) => void;
  onOpenGarage: () => void;
  onOpenSettings: () => void;
}

function getRatingClass(rating: MissionRating | undefined): string {
  if (!rating) return 'dr-rating-pill';
  return `dr-rating-pill rating-${rating}`;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  saveGame,
  vehicles,
  missions,
  isPausedInGame = false,
  onContinue,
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

  return (
    <div className="dr-menu-overlay" role="dialog" aria-modal="true" aria-label="Main Menu">
      <div className="dr-menu-shell">
        <header className="dr-menu-header">
          <div>
            <div className="dr-menu-kicker">Himalayan Vertical Slice · Zoji La Corridor</div>
            <h1 className="dr-menu-title">DEADLY ROADS: WORLD TRUCK &amp; BUS SIMULATOR</h1>
            <p className="dr-menu-subtitle">
              5.1 km single-lane cliff corridor · Oncoming traffic, rockfalls &amp; dynamic monsoon hazards
            </p>
          </div>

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
          </div>
        </header>

        <section className="dr-menu-actions-col" aria-label="Expedition Modes">
          <div className="dr-menu-section-label">
            {isPausedInGame ? 'Paused · Resume or Switch Mission' : 'Launch Expedition'}
          </div>

          <button
            type="button"
            className="dr-mission-card-btn primary"
            data-testid="btn-continue"
            onClick={onContinue}
          >
            <div>
              <div className="dr-mission-card-title">
                {isPausedInGame ? 'Resume Drive' : 'Continue Journey'}
              </div>
              <div className="dr-mission-card-sub">
                Resume saved pose on <span className="dr-mono">{saveGame.playerPose.segmentId}</span>{' '}
                · {selectedVehicle?.name ?? saveGame.selectedVehicleId}
              </div>
            </div>
            <span className="dr-badge dr-badge-amber">
              {isPausedInGame ? 'RESUME' : 'SAVED'}
            </span>
          </button>

          <button
            type="button"
            className="dr-mission-card-btn"
            data-testid="btn-mission-cargo"
            onClick={() => onStartMission(cargoId)}
          >
            <div>
              <div className="dr-mission-card-title">
                Cargo Mission ({cargoMission?.title ?? 'Baltal Supply Run'})
              </div>
              <div className="dr-mission-card-sub">
                {cargoMission?.subtitle ?? 'Heavy Cargo Convoy to Gompa Summit'} ·{' '}
                <span className="dr-mono">+{cargoMission?.rewardCredits ?? 1800} CR</span>
              </div>
            </div>
            <span
              className={getRatingClass(cargoRating)}
              title={cargoRating ? `Best Rating: ${cargoRating}` : 'Not completed yet'}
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
            <div>
              <div className="dr-mission-card-title">
                Passenger Bus Mission ({passengerMission?.title ?? 'Zoji Ridge Express'})
              </div>
              <div className="dr-mission-card-sub">
                {passengerMission?.subtitle ?? 'Scheduled High-Pass Passenger Coach'} ·{' '}
                <span className="dr-mono">+{passengerMission?.rewardCredits ?? 2100} CR</span>
              </div>
            </div>
            <span
              className={getRatingClass(passengerRating)}
              title={passengerRating ? `Best Rating: ${passengerRating}` : 'Not completed yet'}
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
            <div>
              <div className="dr-mission-card-title">Free Roam</div>
              <div className="dr-mission-card-sub">
                {freeRoamMission?.subtitle ?? 'Open Expedition & Hazard Practice'} · Dynamic weather
                &amp; bypasses
              </div>
            </div>
            <span className="dr-badge">
              {freeRoamCompleted ? 'CLEARED' : 'OPEN'}
            </span>
          </button>
        </section>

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
              <span className="dr-badge dr-badge-amber">
                {saveGame.vehicleCustomizations[saveGame.selectedVehicleId]?.driveHand ?? 'RHD'}
              </span>
            </div>
            {selectedVehicle ? (
              <>
                <div style={{ fontWeight: 700, fontSize: '0.95em' }}>{selectedVehicle.name}</div>
                <div style={{ fontSize: '0.79em', color: 'var(--dr-text-muted)', lineHeight: 1.4 }}>
                  {selectedVehicle.description}
                </div>
                <div className="dr-kv-grid dr-mono" style={{ fontSize: '0.8em' }}>
                  <div className="dr-kv-cell">
                    Power: <strong>{selectedVehicle.powerHp} HP</strong>
                  </div>
                  <div className="dr-kv-cell">
                    Torque: <strong>{selectedVehicle.torqueNm} Nm</strong>
                  </div>
                  <div className="dr-kv-cell">
                    Integrity: <strong>{selectedHealthPct}%</strong>
                  </div>
                  <div className="dr-kv-cell">
                    Fuel: <strong>{selectedFuelPct}%</strong>
                  </div>
                </div>
              </>
            ) : (
              <div style={{ fontSize: '0.82em', color: 'var(--dr-text-muted)' }}>
                No vehicle selected.
              </div>
            )}
          </div>

          <div className="dr-menu-info-card">
            <div className="dr-menu-section-label">Keybindings</div>
            <div className="dr-menu-controls-hint">
              <div>
                <span className="dr-kbd">W/S</span> Throttle / Brake
              </div>
              <div>
                <span className="dr-kbd">A/D</span> Steer
              </div>
              <div>
                <span className="dr-kbd">Space</span> Park Brake
              </div>
              <div>
                <span className="dr-kbd">L / X</span> 4L / Diff Lock
              </div>
              <div>
                <span className="dr-kbd">B / , .</span> Retarder / Gear
              </div>
              <div>
                <span className="dr-kbd">C / H</span> Camera / Hide HUD
              </div>
              <div>
                <span className="dr-kbd">R / F9</span> Recovery / AI Debug
              </div>
              <div>
                <span className="dr-kbd">F / G</span> Lights / Bus Doors
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
