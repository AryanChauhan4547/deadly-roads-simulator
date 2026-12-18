import React from 'react';
import type {
  AccessibilitySettings,
  CameraMode,
  DeadlyRoadsDebugSnapshot,
  GraphicsPreset,
  MissionSpec,
  PanicLevel,
  VehicleSpec,
  WeatherId,
} from '../schemas/index.ts';
import type { MinimapData } from '../game/GameController.ts';
import { Minimap } from './Minimap.tsx';

export interface GameplayHudProps {
  snapshot: DeadlyRoadsDebugSnapshot;
  activeMission: MissionSpec | null;
  vehicleSpec?: VehicleSpec | null;
  nextStopName?: string | null;
  nextStopDistanceM?: number | null;
  altitudeM?: number;
  gradientPct?: number;
  hudHidden: boolean;
  devInspectorOpen: boolean;
  audioMuted: boolean;
  accessibility: AccessibilitySettings;
  onCycleCamera: () => void;
  onToggleHudHidden: () => void;
  onToggleDevInspector: () => void;
  onOpenGarage: () => void;
  onOpenSettings: () => void;
  onOpenMenu: () => void;
  onOpenRecovery?: () => void;
  onToggleAudioMute: () => void;
  onToggleLowRange: () => void;
  onToggleDiffLock: () => void;
  onToggleAwd: () => void;
  onToggleRetarder: () => void;
  onToggleHandbrake: () => void;
  onToggleHeadlights: () => void;
  onToggleWipers: () => void;
  onToggleDoors: () => void;
  onToggleDriveHand: () => void;
  onDismissMissionToMenu?: () => void;
  onRestartMission?: () => void;
  minimap?: MinimapData | null;
  onOpenPhotoMode?: () => void;
  graphicsPreset?: GraphicsPreset;
  onCycleGraphicsPreset?: () => void;
  gamepadConnected?: boolean;
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Chase',
  cab: 'Cab',
  hood: 'Hood',
  orbit: 'Orbit',
  wheel: 'Wheel',
  passenger: 'Passenger',
};

const WEATHER_LABELS: Record<WeatherId, string> = {
  clear: 'Clear',
  fog: 'Dense Fog',
  rain: 'Rain',
  storm: 'Storm',
};

const PANIC_BADGE_CLASSES: Record<PanicLevel, string> = {
  calm: 'dr-badge dr-badge-success',
  nervous: 'dr-badge dr-badge-amber',
  terrified: 'dr-badge dr-badge-danger',
};

function formatClock24h(hoursFloat: number): string {
  const normalized = ((hoursFloat % 24) + 24) % 24;
  const hh = Math.floor(normalized);
  const mm = Math.floor((normalized - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function formatDistance(distanceM: number | null | undefined): string {
  if (distanceM == null || !Number.isFinite(distanceM)) return '—';
  const clamped = Math.max(0, distanceM);
  if (clamped >= 1000) {
    return `${(clamped / 1000).toFixed(2)} km`;
  }
  return `${Math.round(clamped)} m`;
}

function formatGear(gear: number): string {
  if (gear < 0) return 'R';
  if (gear === 0) return 'N';
  return String(gear);
}

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const GameplayHud: React.FC<GameplayHudProps> = ({
  snapshot,
  activeMission,
  vehicleSpec,
  nextStopName,
  nextStopDistanceM,
  altitudeM,
  gradientPct = 0,
  hudHidden,
  devInspectorOpen,
  audioMuted,
  accessibility,
  onCycleCamera,
  onToggleHudHidden,
  onToggleDevInspector,
  onOpenGarage,
  onOpenSettings,
  onOpenMenu,
  onOpenRecovery,
  onToggleAudioMute,
  onToggleLowRange,
  onToggleDiffLock,
  onToggleAwd,
  onToggleRetarder,
  onToggleHandbrake,
  onToggleHeadlights,
  onToggleWipers,
  onToggleDoors,
  onToggleDriveHand,
  onDismissMissionToMenu,
  onRestartMission,
  minimap,
  onOpenPhotoMode,
  graphicsPreset,
  onCycleGraphicsPreset,
  gamepadConnected = false,
}) => {
  const uiScaleStyle = {
    '--dr-ui-scale': String(accessibility.uiScale),
  } as React.CSSProperties;

  const rootClass = accessibility.highContrastHud ? 'dr-high-contrast' : '';

  if (hudHidden) {
    return (
      <div className={rootClass} style={uiScaleStyle}>
        <button
          type="button"
          className="dr-hud-restore-btn"
          data-testid="btn-restore-hud"
          onClick={onToggleHudHidden}
          title="Show HUD (Shift+H)"
        >
          Show HUD (Shift+H)
        </button>
      </div>
    );
  }

  const { vehicle, weather, performance, missionState, recentAlerts, playerPose } = snapshot;

  const resolvedAltitudeM = altitudeM ?? playerPose.worldPos.y;
  const backendLabel = performance.rendererBackend === 'webgpu' ? 'WebGPU' : 'WebGL2';

  const cliffDist = vehicle.cliffEdgeDistM;
  const cliffFall = cliffDist < 0;
  const cliffDanger = cliffDist < 0.7;
  const cliffWarn = !cliffDanger && cliffDist < 1.5;
  const cliffStateClass = cliffDanger ? 'danger' : cliffWarn ? 'warn' : '';
  const cliffBarPct = Math.max(0, Math.min(100, (cliffDist / 3.0) * 100));

  const redlineRpm = vehicleSpec?.redlineRpm ?? 2500;
  const rpmPct = Math.max(0, Math.min(100, (vehicle.rpm / redlineRpm) * 100));
  const speedDisplay = Math.round(Math.abs(vehicle.speedKmh));
  const isCab = snapshot.cameraMode === 'cab';
  const InstrumentPanel = isCab ? 'details' : 'div';

  const visibleAlerts = recentAlerts.slice(-2).reverse();

  const missionTitle =
    activeMission?.title ??
    (missionState.type === 'cargo'
      ? 'Cargo Delivery'
      : missionState.type === 'passenger'
        ? 'Passenger Service'
        : 'Himalayan Free Roam');

  return (
    <div
      className={`dr-hud-layer ${rootClass} ${isCab ? `dr-hud-cab dr-hud-cab-${vehicle.driveHand.toLowerCase()}` : ''}`}
      style={uiScaleStyle}
      data-testid="gameplay-hud"
    >
      {/* Top Row: Telemetry Bar & Quick Action Buttons */}
      <div className="dr-hud-top-row">
        <div className="dr-hud-telemetry-bar" aria-label="Route and Hazard Telemetry">
          <div className="dr-hud-metric">
            <span className="dr-hud-metric-label">Route</span>
            <span className="dr-hud-metric-value" data-testid="hud-mission-title">
              {missionTitle}
            </span>
          </div>

          <div className="dr-hud-divider" />

          <div className="dr-hud-metric">
            <span className="dr-hud-metric-label">Next Stop</span>
            <span className="dr-hud-metric-value dr-mono" data-testid="hud-next-stop">
              {nextStopName ?? 'Corridor'} · {formatDistance(nextStopDistanceM)}
            </span>
          </div>

          <div className="dr-hud-divider" />

          <div className="dr-hud-metric">
            <span className="dr-hud-metric-label">Altitude</span>
            <span className="dr-hud-metric-value dr-mono" data-testid="hud-altitude">
              {Math.round(resolvedAltitudeM).toLocaleString()} m
            </span>
          </div>

          <div className="dr-hud-metric">
            <span className="dr-hud-metric-label">Grade</span>
            <span className="dr-hud-metric-value dr-mono" data-testid="hud-gradient">
              {gradientPct >= 0 ? `+${gradientPct.toFixed(1)}` : gradientPct.toFixed(1)}%
            </span>
          </div>

          <div className="dr-hud-divider" />

          <div className="dr-hud-metric">
            <span className="dr-hud-metric-label">Weather &amp; Time</span>
            <span className="dr-hud-metric-value dr-mono" data-testid="hud-weather-time">
              {WEATHER_LABELS[weather.id]} {weather.temperatureC?.toFixed(0)}°C · {formatClock24h(weather.timeOfDayHours)}
            </span>
          </div>

          <div className="dr-hud-divider" />

          <div
            className={`dr-cliff-box ${cliffStateClass}`}
            data-testid="hud-cliff-bar"
            aria-label="Cliff Edge Distance"
          >
            <div className="dr-cliff-header">
              <span>Cliff Edge</span>
              <span className="dr-mono">
                {cliffFall ? 'OVER EDGE' : `${cliffDist.toFixed(2)} m`}
              </span>
            </div>
            <div
              className="dr-cliff-track"
              role="progressbar"
              aria-label="Cliff edge distance"
              aria-valuenow={Math.round(cliffBarPct)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="dr-cliff-fill" style={{ width: `${cliffBarPct}%` }} />
            </div>
          </div>

          <div className="dr-hud-divider" />

          <div className="dr-hud-metric">
            <span className="dr-hud-metric-label">Engine</span>
            <span className="dr-hud-fps" data-testid="hud-fps-badge">
              {performance.frameGeneration?.active
                ? `${performance.frameGeneration.presentedFps.toFixed(performance.frameGeneration.presentedFps < 10 ? 1 : 0)} FPS (${performance.frameGeneration.renderedFps.toFixed(performance.frameGeneration.renderedFps < 10 ? 1 : 0)} rendered + FG)`
                : `${performance.fps.toFixed(performance.fps < 10 ? 1 : 0)} FPS`} · {backendLabel}
            </span>
          </div>
        </div>

        <div className="dr-hud-quick-actions" aria-label="HUD Quick Actions">
          <button
            type="button"
            className="dr-hud-icon-btn"
            data-testid="hud-camera-btn"
            onClick={onCycleCamera}
            title="Cycle Camera (C)"
          >
            {CAMERA_LABELS[snapshot.cameraMode]}
          </button>
          <button
            type="button"
            className="dr-hud-icon-btn"
            data-testid="hud-hide-btn"
            onClick={onToggleHudHidden}
            title="Hide HUD (Shift+H)"
          >
            Hide
          </button>
          <button
            type="button"
            className={`dr-hud-icon-btn ${devInspectorOpen ? 'active' : ''}`}
            data-testid="hud-inspector-btn"
            aria-pressed={devInspectorOpen}
            onClick={onToggleDevInspector}
            title="AI & Engine Inspector (F9)"
          >
            AI
          </button>
          {onOpenRecovery && (
            <button
              type="button"
              className="dr-hud-icon-btn"
              data-testid="hud-recovery-btn"
              onClick={onOpenRecovery}
              title="Recovery Options (R)"
            >
              Recover
            </button>
          )}
          <button
            type="button"
            className="dr-hud-icon-btn"
            data-testid="hud-garage-btn"
            onClick={onOpenGarage}
          >
            Garage
          </button>
          <button
            type="button"
            className="dr-hud-icon-btn"
            data-testid="hud-settings-btn"
            onClick={onOpenSettings}
          >
            Settings
          </button>
          <button
            type="button"
            className={`dr-hud-icon-btn ${audioMuted ? 'active' : ''}`}
            data-testid="hud-mute-btn"
            aria-pressed={audioMuted}
            onClick={onToggleAudioMute}
            title="Toggle Audio Mute"
          >
            {audioMuted ? 'Muted' : 'Audio'}
          </button>
          {onOpenPhotoMode && (
            <button
              type="button"
              className="dr-hud-icon-btn"
              data-testid="hud-photo-btn"
              onClick={onOpenPhotoMode}
              title="Photo mode (P)"
            >
              Photo
            </button>
          )}
          {graphicsPreset && onCycleGraphicsPreset && (
            <button
              type="button"
              className="dr-hud-icon-btn"
              data-testid="hud-quality-btn"
              onClick={onCycleGraphicsPreset}
              title="Cycle graphics quality preset"
            >
              {graphicsPreset}
            </button>
          )}
          <button
            type="button"
            className="dr-hud-icon-btn"
            data-testid="hud-menu-btn"
            onClick={onOpenMenu}
            title="Pause / Menu"
          >
            Menu
          </button>
        </div>
      </div>

      {/* Cliff-fall emergency warning */}
      {cliffFall && (
        <div className="dr-cliff-fall-banner" role="alert" data-testid="hud-cliff-fall-warning">
          WARNING: OFF CLIFF EDGE — ENGAGE BRAKES, STEER TOWARD MOUNTAIN WALL
        </div>
      )}

      {/* Middle Row: Left Feed (Mission Integrity / Comfort, Alerts, Completion Banner) */}
      <div className="dr-hud-middle-row">
        <div className="dr-hud-left-feed">
          {minimap && (
            <Minimap
              minimap={minimap}
              vehicleWorldPos={playerPose.worldPos}
              nextStopName={nextStopName}
            />
          )}
          {gamepadConnected && (
            <div className="dr-gamepad-prompts" data-testid="hud-gamepad-prompts">
              <span className="dr-badge dr-badge-success">Gamepad</span>
              <span>Stick steer · RT throttle · LT brake · B park · Y camera · LB/RB gears · A horn</span>
            </div>
          )}
          {/* Cargo or Passenger Mission Status */}
          {missionState.type === 'cargo' && (
            <div className="dr-hud-card" data-testid="hud-cargo-card">
              <div className="dr-row-between">
                <span className="dr-hud-metric-label">Cargo Integrity</span>
                <span className="dr-hud-card-value">
                  {Math.round(missionState.cargoIntegrityPct)}%
                </span>
              </div>
              <div
                className="dr-progress-bar"
                role="progressbar"
                aria-label="Cargo integrity"
                aria-valuenow={Math.round(missionState.cargoIntegrityPct)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className={`dr-progress-fill${missionState.cargoIntegrityPct < 45 ? ' is-danger' : ''}`}
                  style={{ width: `${Math.max(0, Math.min(100, missionState.cargoIntegrityPct))}%` }}
                />
              </div>
              {activeMission?.cargoName && (
                <div className="dr-hud-card-sub">
                  {activeMission.cargoName} · {activeMission.cargoWeightKg.toLocaleString()} kg
                </div>
              )}
            </div>
          )}

          {missionState.type === 'passenger' && (
            <div className="dr-hud-card" data-testid="hud-passenger-card">
              <div className="dr-row-between">
                <span className="dr-hud-metric-label">
                  Passengers ({missionState.aboardPassengers}) · G for doors
                </span>
                <span
                  className={PANIC_BADGE_CLASSES[missionState.panicLevel]}
                  data-testid="hud-panic-badge"
                >
                  {missionState.panicLevel}
                </span>
              </div>
              <div className="dr-row-between">
                <span className="dr-hud-metric-label">Cabin Comfort</span>
                <span className="dr-hud-card-value">
                  {Math.round(missionState.passengerComfortPct)}%
                </span>
              </div>
              <div
                className="dr-progress-bar"
                role="progressbar"
                aria-label="Passenger comfort"
                aria-valuenow={Math.round(missionState.passengerComfortPct)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className={`dr-progress-fill${
                    missionState.panicLevel === 'terrified'
                      ? ' is-danger'
                      : missionState.panicLevel === 'calm'
                        ? ' is-success'
                        : ''
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, missionState.passengerComfortPct))}%` }}
                />
              </div>
            </div>
          )}

          {/* Mission Completed / Failed Overlay Banner */}
          {missionState.status === 'completed' && (
            <div
              className="dr-mission-banner"
              role="status"
              data-testid="mission-complete-banner"
            >
              <div className="dr-row-between">
                <div>
                  <div className="dr-hud-metric-label">Mission Completed</div>
                  <div className="dr-mission-banner-title">{missionTitle}</div>
                </div>
                <span
                  className={`dr-rating-pill rating-${missionState.rating}`}
                  data-testid="mission-complete-rating"
                >
                  {missionState.rating}
                </span>
              </div>
              <div className="dr-kv-grid dr-mono">
                <div className="dr-kv-cell">
                  Reward: <strong>+{missionState.earnedCredits} CR</strong>
                </div>
                <div className="dr-kv-cell">
                  Time: <strong>{formatDuration(missionState.elapsedS)}</strong>
                </div>
                <div className="dr-kv-cell">
                  Collisions: <strong>{missionState.collisions}</strong>
                </div>
                <div className="dr-kv-cell">
                  Recoveries: <strong>{missionState.recoveriesUsed}</strong>
                </div>
              </div>
              <div className="dr-mission-banner-actions">
                {onRestartMission && (
                  <button
                    type="button"
                    className="dr-btn dr-btn-sm"
                    onClick={onRestartMission}
                  >
                    Replay
                  </button>
                )}
                {onDismissMissionToMenu && (
                  <button
                    type="button"
                    className="dr-btn dr-btn-primary dr-btn-sm"
                    onClick={onDismissMissionToMenu}
                  >
                    Main Menu
                  </button>
                )}
              </div>
            </div>
          )}

          {missionState.status === 'failed' && (
            <div
              className="dr-mission-banner is-failed"
              role="alert"
              data-testid="mission-failed-banner"
            >
              <div className="dr-hud-metric-label">Mission Failed</div>
              <div className="dr-mission-banner-title">
                {missionState.failureReason ?? 'Route objective failed.'}
              </div>
              <div className="dr-mission-banner-actions">
                {onRestartMission && (
                  <button
                    type="button"
                    className="dr-btn dr-btn-danger dr-btn-sm"
                    onClick={onRestartMission}
                  >
                    Retry
                  </button>
                )}
                {onDismissMissionToMenu && (
                  <button
                    type="button"
                    className="dr-btn dr-btn-sm"
                    onClick={onDismissMissionToMenu}
                  >
                    Main Menu
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Dispatcher & Co-Driver Radio Feed */}
          {visibleAlerts.length > 0 && (
            <div className="dr-alert-list" aria-label="Dispatcher and Co-Driver Alerts" aria-live="polite">
              {visibleAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className={`dr-alert-item ${alert.severity}`}
                  data-testid="hud-alert-item"
                >
                  <div className="dr-alert-speaker">{alert.speaker}</div>
                  <div>{alert.message}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Instrument Cluster */}
      <div className="dr-hud-bottom-row">
        <InstrumentPanel
          key={isCab ? 'cab-controls' : 'driving-controls'}
          className={isCab ? 'dr-cab-controls' : 'dr-driving-controls'}
          data-testid={isCab ? 'cab-controls' : undefined}
        >
          {isCab && <summary className="dr-btn dr-cab-controls-toggle">Vehicle controls</summary>}
          <div className="dr-cluster" aria-label="Vehicle Instrument Cluster">
            <div className="dr-cluster-vehicle">
              <span>{vehicleSpec ? `${vehicleSpec.brand} ${vehicleSpec.name}` : vehicle.vehicleId}</span>
              <span>{vehicle.driveHand} · {vehicle.category.toUpperCase()}
              {vehicleSpec ? ` · ${vehicleSpec.drivetrain}` : ''}</span>
            </div>
            <div className="dr-cluster-primary">
              <div className="dr-speed-block">
                <span className="dr-speed-num dr-mono" data-testid="hud-speed-value">
                  {speedDisplay}
                </span>
                <span className="dr-speed-unit">km/h</span>
              </div>

              <div className="dr-rpm-wrap">
                <div className="dr-rpm-head">
                  <span>RPM</span>
                  <span className="dr-mono">{Math.round(vehicle.rpm)}</span>
                </div>
                <div
                  className="dr-rpm-track"
                  role="progressbar"
                  aria-label="Engine RPM"
                  aria-valuenow={Math.round(vehicle.rpm)}
                  aria-valuemin={0}
                  aria-valuemax={redlineRpm}
                >
                  <div
                    className={`dr-rpm-fill${rpmPct > 88 ? ' is-redline' : ''}`}
                    style={{ width: `${rpmPct}%` }}
                  />
                </div>
              </div>

              <div className="dr-gear-box dr-mono" data-testid="hud-gear-value" title="Current Gear">
                {formatGear(vehicle.gear)}
              </div>
            </div>

            <div className="dr-cluster-gauges">
              <div className="dr-mini-gauge">
                <span className="dr-mini-gauge-label">Fuel</span>
                <span
                  className={`dr-mini-gauge-val dr-mono${vehicle.fuelPct < 15 ? ' is-danger' : ''}`}
                >
                  {Math.round(vehicle.fuelPct)}%
                </span>
              </div>
              <div className="dr-mini-gauge">
                <span className="dr-mini-gauge-label">Brake</span>
                <span
                  className={`dr-mini-gauge-val dr-mono${
                    vehicle.brakeHeatPct > 80 ? ' is-danger' : vehicle.brakeHeatPct > 55 ? ' is-warn' : ''
                  }`}
                >
                  {Math.round(vehicle.brakeHeatPct)}%
                </span>
              </div>
              <div className="dr-mini-gauge">
                <span className="dr-mini-gauge-label">Air PSI</span>
                <span
                  className={`dr-mini-gauge-val dr-mono${vehicle.airPressurePsi < 65 ? ' is-danger' : ''}`}
                >
                  {Math.round(vehicle.airPressurePsi)}
                </span>
              </div>
              <div className="dr-mini-gauge">
                <span className="dr-mini-gauge-label">Body</span>
                <span
                  className={`dr-mini-gauge-val dr-mono${vehicle.damage.overallPct < 45 ? ' is-danger' : ''}`}
                >
                  {Math.round(vehicle.damage.overallPct)}%
                </span>
              </div>
            </div>

            <div className="dr-pill-grid" aria-label="Drivetrain and Cabin Controls">
              <button
                type="button"
                className={`dr-pill ${vehicle.lowRange ? 'on' : ''}`}
                data-testid="pill-low-range"
                aria-pressed={vehicle.lowRange}
                aria-label="Low range 4L (L)"
                title="Low range 4L (L)"
                onClick={onToggleLowRange}
              >
                4L
              </button>
              <button
                type="button"
                className={`dr-pill ${vehicle.diffLock ? 'on' : ''}`}
                data-testid="pill-diff-lock"
                aria-pressed={vehicle.diffLock}
                aria-label="Differential lock (X)"
                title="Differential lock (X)"
                onClick={onToggleDiffLock}
              >
                DIFF
              </button>
              <button
                type="button"
                className={`dr-pill ${vehicle.awdEngaged ? 'on' : ''}`}
                data-testid="pill-awd"
                aria-pressed={vehicle.awdEngaged}
                aria-label="All-wheel drive (U)"
                title="All-wheel drive (U)"
                onClick={onToggleAwd}
              >
                AWD
              </button>
              <button
                type="button"
                className={`dr-pill ${vehicle.retarderActive ? 'on' : ''}`}
                data-testid="pill-retarder"
                aria-pressed={vehicle.retarderActive}
                aria-label="Retarder (B)"
                title="Retarder (B)"
                onClick={onToggleRetarder}
              >
                RETARDER
              </button>
              <button
                type="button"
                className={`dr-pill ${vehicle.handbrake ? 'danger-on' : ''}`}
                data-testid="pill-handbrake"
                aria-pressed={vehicle.handbrake}
                aria-label="Park brake (Space)"
                title="Park brake (Space)"
                onClick={onToggleHandbrake}
              >
                PARK
              </button>
              <button
                type="button"
                className={`dr-pill ${vehicle.headlights ? 'on' : ''}`}
                data-testid="pill-lights"
                aria-pressed={vehicle.headlights}
                aria-label="Headlights (F)"
                title="Headlights (F)"
                onClick={onToggleHeadlights}
              >
                LIGHTS
              </button>
              <button
                type="button"
                className={`dr-pill ${vehicle.wipersActive ? 'on' : ''}`}
                data-testid="pill-wipers"
                aria-pressed={vehicle.wipersActive}
                aria-label="Wipers (V)"
                title="Wipers (V)"
                onClick={onToggleWipers}
              >
                WIPERS
              </button>
              <button
                type="button"
                className={`dr-pill ${vehicle.doorsOpen ? 'on' : ''}`}
                data-testid="pill-doors"
                aria-pressed={vehicle.doorsOpen}
                aria-label="Doors (G)"
                title="Doors (G)"
                onClick={onToggleDoors}
              >
                DOORS
              </button>
              <button
                type="button"
                className="dr-pill on"
                data-testid="pill-drive-hand"
                aria-label={`Drive hand ${vehicle.driveHand}, toggle (T)`}
                title="Toggle drive hand (T)"
                onClick={onToggleDriveHand}
              >
                {vehicle.driveHand}
              </button>
            </div>
          </div>
        </InstrumentPanel>
      </div>
    </div>
  );
};
