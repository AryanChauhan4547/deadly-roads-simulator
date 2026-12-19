import React from 'react';
import type {
  LevelId,
  LevelSpec,
  MissionRating,
  MissionSpec,
  SaveGameV1,
  VehicleSpec,
  WeatherId,
} from '../schemas/index.ts';
import { LEVELS, resolveSelectedLevel, selectLevelAndReload } from '../world/LevelCatalog.ts';
import { generateLevelRoadGraph } from '../world/LevelRouteGenerator.ts';
import { computeDriverProgression } from './progression.ts';
import { APP_VERSION } from '../version.ts';

const WEATHER_LABELS: Record<WeatherId, string> = {
  clear: 'Clear',
  fog: 'Fog',
  rain: 'Rain',
  storm: 'Storm',
};
const DIFFICULTY_LABELS = ['', 'Gentle', 'Moderate', 'Hard', 'Severe', 'Extreme'] as const;

/** Real route length per level, generated once (same data the world builds). */
const LEVEL_LENGTH_KM = new Map<LevelId, number>(
  LEVELS.map((level) => [level.id, generateLevelRoadGraph(level).totalMainLengthM / 1000]),
);

function levelMeta(level: LevelSpec): string {
  const precip =
    level.precipitation === 'snow' ? 'Snowfall'
    : level.precipitation === 'dust' ? 'Dust haze'
    : WEATHER_LABELS[level.weather];
  const season = level.season[0].toUpperCase() + level.season.slice(1);
  const length = LEVEL_LENGTH_KM.get(level.id)?.toFixed(1) ?? '—';
  return `${precip} · ${season} · ${length} km · ${DIFFICULTY_LABELS[level.difficulty]}`;
}

export interface MainMenuProps {
  saveGame: SaveGameV1;
  vehicles: readonly VehicleSpec[];
  missions: readonly MissionSpec[];
  isPausedInGame?: boolean;
  /** Level the world was built for; defaults to the persisted selection. */
  activeLevelId?: LevelId;
  /** Defaults to persisting the choice and reloading into that level. */
  onSelectLevel?: (levelId: LevelId) => void;
  onContinue: () => void;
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
  activeLevelId,
  onSelectLevel,
  onContinue,
  onStartMission,
  onOpenGarage,
  onOpenSettings,
}) => {
  const activeLevel = LEVELS.find((l) => l.id === (activeLevelId ?? resolveSelectedLevel().id)) ?? LEVELS[0];
  const handleSelectLevel = (levelId: LevelId) => {
    if (levelId === activeLevel.id) return;
    if (onSelectLevel) onSelectLevel(levelId);
    else selectLevelAndReload(levelId);
  };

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
  const progression = computeDriverProgression(saveGame);
  const fleetCounts = {
    truck: vehicles.filter((v) => v.category === 'truck').length,
    bus: vehicles.filter((v) => v.category === 'bus').length,
    tractor: vehicles.filter((v) => v.category === 'tractor').length,
  };

  return (
    <div className="dr-menu-overlay" role="dialog" aria-modal="true" aria-label="Main Menu">
      <div className="dr-version-marker" data-testid="app-version">{APP_VERSION}</div>
      <div className="dr-menu-shell">
        <header className="dr-menu-header">
          <div className="dr-menu-kicker">
            {activeLevel.regionLabel} · {activeLevel.environment}
          </div>
          <h1 className="dr-menu-title">
            Deadly <span className="dr-menu-title-accent">Roads</span>
          </h1>
          <p className="dr-menu-subtitle">
            World Truck &amp; Bus Simulator — {activeLevel.description}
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
              <span className="dr-stat-chip-value">{activeLevel.name}</span>
            </div>
            <div className="dr-stat-chip" data-testid="menu-driver-level">
              <span className="dr-stat-chip-label">Driver Level</span>
              <span className="dr-stat-chip-value">
                Lv {progression.level} · {progression.title}
              </span>
            </div>
            <div className="dr-stat-chip" data-testid="menu-fleet-count">
              <span className="dr-stat-chip-label">Fleet</span>
              <span className="dr-stat-chip-value dr-mono">
                {vehicles.length} vehicles · {fleetCounts.truck}T / {fleetCounts.bus}B /{' '}
                {fleetCounts.tractor}Tr
              </span>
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
                Resume your saved drive on {activeLevel.name}{' '}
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

          <div
            className="dr-menu-section-label"
            style={{ marginTop: 'var(--dr-space-6)', marginBottom: 'var(--dr-space-2)' }}
          >
            Select Level · Environment
          </div>
          <div
            role="radiogroup"
            aria-label="Select level"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(168px, 1fr))',
              gap: 'var(--dr-space-2)',
            }}
          >
            {LEVELS.map((level) => {
              const isActive = level.id === activeLevel.id;
              return (
                <button
                  key={level.id}
                  type="button"
                  role="radio"
                  aria-checked={isActive}
                  aria-label={`${level.name}, ${level.environment}, ${levelMeta(level)}${isActive ? ', current level' : ''}`}
                  data-testid={`level-${level.id}`}
                  onClick={() => handleSelectLevel(level.id)}
                  style={{
                    pointerEvents: 'auto',
                    textAlign: 'left',
                    cursor: isActive ? 'default' : 'pointer',
                    padding: 0,
                    overflow: 'hidden',
                    borderRadius: 10,
                    border: `1px solid ${isActive ? level.accentHex : 'rgba(255,255,255,0.14)'}`,
                    background: 'rgba(12,14,16,0.72)',
                    color: 'inherit',
                    font: 'inherit',
                    boxShadow: isActive ? `0 0 0 1px ${level.accentHex}` : 'none',
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      display: 'block',
                      height: 34,
                      background: `linear-gradient(120deg, ${level.cardGradient[0]}, ${level.cardGradient[1]})`,
                      borderBottom: `2px solid ${level.accentHex}`,
                    }}
                  />
                  <span style={{ display: 'block', padding: '8px 10px 10px' }}>
                    <span
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'baseline',
                        gap: 6,
                        fontWeight: 650,
                        fontSize: 'var(--dr-text-md)',
                        lineHeight: 1.25,
                      }}
                    >
                      <span style={{ minWidth: 0, overflowWrap: 'break-word' }}>{level.name}</span>
                      {isActive && (
                        <span className="dr-badge dr-badge-amber" style={{ flex: 'none' }}>
                          CURRENT
                        </span>
                      )}
                    </span>
                    <span className="dr-mission-card-sub" style={{ display: 'block' }}>
                      {level.environment}
                    </span>
                    <span
                      className="dr-mission-card-meta"
                      style={{ display: 'block', marginTop: 4 }}
                    >
                      {levelMeta(level)}
                    </span>
                    <span
                      aria-hidden="true"
                      style={{ display: 'flex', gap: 3, marginTop: 6 }}
                    >
                      {[1, 2, 3, 4, 5].map((step) => (
                        <span
                          key={step}
                          style={{
                            width: 16,
                            height: 4,
                            borderRadius: 2,
                            background:
                              step <= level.difficulty
                                ? level.accentHex
                                : 'rgba(255,255,255,0.16)',
                          }}
                        />
                      ))}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="dr-mission-card-sub" style={{ marginTop: 'var(--dr-space-2)' }}>
            Switching level loads that environment; your vehicle, credits and
            route progress carry over.
          </p>
        </nav>

        <aside className="dr-menu-side-col" aria-label="Fleet and Controls">
          <div className="dr-menu-utility-row">
            <button
              type="button"
              className="dr-btn dr-btn-amber-outline"
              data-testid="btn-open-garage"
              onClick={onOpenGarage}
            >
              Fleet Garage ({vehicles.length})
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

          <div className="dr-menu-info-card" data-testid="menu-progression">
            <div className="dr-row-between">
              <span className="dr-menu-section-label">Driver Progression</span>
              <span className="dr-badge dr-badge-amber">LEVEL {progression.level}</span>
            </div>
            <div className="dr-menu-vehicle-name">{progression.title}</div>
            <div
              className="dr-progress-bar"
              role="progressbar"
              aria-label="Experience to next level"
              aria-valuenow={Math.round(progression.progressPct)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span
                className="dr-progress-fill"
                style={{ width: `${progression.progressPct}%`, display: 'block' }}
              />
            </div>
            <div className="dr-menu-vehicle-desc dr-mono">
              {progression.xpIntoLevel} / {progression.xpForNextLevel} XP ·{' '}
              {progression.completedContracts} contracts completed
            </div>
          </div>

          <div className="dr-menu-info-card" data-testid="menu-contracts-board">
            <div className="dr-menu-section-label">Contracts Board · Zoji La Corridor</div>
            {missions.map((mission) => {
              const rating = saveGame.bestMissionRatings[mission.id];
              const done = saveGame.completedMissionIds.includes(mission.id);
              return (
                <button
                  key={mission.id}
                  type="button"
                  className="dr-contract-row"
                  data-testid={`contract-${mission.id}`}
                  onClick={() => onStartMission(mission.id)}
                >
                  <span className="dr-contract-main">
                    <span className="dr-contract-title">{mission.title}</span>
                    <span className="dr-contract-sub">
                      {mission.startNodeId} → {mission.destinationNodeId}
                      {mission.requiredCategory
                        ? ` · requires ${mission.requiredCategory}`
                        : ' · any vehicle'}
                    </span>
                  </span>
                  <span className="dr-contract-side dr-mono">
                    +{mission.rewardCredits.toLocaleString()} CR
                    <span className={getRatingClass(rating)}>{rating ?? (done ? '✓' : '—')}</span>
                  </span>
                </button>
              );
            })}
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
