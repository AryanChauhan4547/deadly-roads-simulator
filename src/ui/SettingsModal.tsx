import React, { useState } from 'react';
import { loadTouchLayout, saveTouchLayout, type TouchSteerMode } from './MobileTouchControls.tsx';
import { GRAPHICS_PRESETS } from '../schemas/index.ts';
import type {
  AccessibilitySettings,
  FrameGenerationMode,
  GraphicsPreset,
  MobileFpsMode,
  WeatherId,
} from '../schemas/index.ts';

export interface SettingsModalProps {
  isOpen: boolean;
  activePreset: GraphicsPreset;
  mobileFpsMode: MobileFpsMode;
  weather: WeatherId;
  timeOfDayHours: number;
  accessibility: AccessibilitySettings;
  audioMuted: boolean;
  audioVolume: number;
  forceTouchControls: boolean;
  canInstallPwa: boolean;
  savedAtIso?: string;
  onChangePreset: (preset: GraphicsPreset) => void;
  onChangeMobileFps: (fps: MobileFpsMode) => void;
  frameGenerationMode?: FrameGenerationMode;
  onChangeFrameGeneration?: (mode: FrameGenerationMode) => void;
  onChangeWeather: (weather: WeatherId) => void;
  onChangeTimeOfDay: (hours: number) => void;
  onChangeAccessibility: (patch: Partial<AccessibilitySettings>) => void;
  onToggleAudioMute: () => void;
  onChangeAudioVolume: (volume: number) => void;
  onToggleForceTouchControls: (enabled: boolean) => void;
  onSaveNow: () => void | Promise<void>;
  onResetSave: () => void | Promise<void>;
  onInstallPwa: () => void | Promise<void>;
  onClose: () => void;
  colorblindSafe?: boolean;
  onToggleColorblindSafe?: (enabled: boolean) => void;
  reducedMotion?: boolean;
  onToggleReducedMotion?: (enabled: boolean) => void;
}

const WEATHER_OPTIONS: ReadonlyArray<{ id: WeatherId; label: string }> = [
  { id: 'clear', label: 'Clear' },
  { id: 'fog', label: 'Fog' },
  { id: 'rain', label: 'Rain' },
  { id: 'storm', label: 'Storm' },
];

function formatClock(hours: number): string {
  const norm = ((hours % 24) + 24) % 24;
  const hh = Math.floor(norm);
  const mm = Math.floor((norm - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  activePreset,
  mobileFpsMode,
  weather,
  timeOfDayHours,
  accessibility,
  audioMuted,
  audioVolume,
  forceTouchControls,
  canInstallPwa,
  savedAtIso,
  onChangePreset,
  onChangeMobileFps,
  frameGenerationMode = 'auto',
  onChangeFrameGeneration,
  onChangeWeather,
  onChangeTimeOfDay,
  onChangeAccessibility,
  onToggleAudioMute,
  onChangeAudioVolume,
  onToggleForceTouchControls,
  onSaveNow,
  onResetSave,
  onInstallPwa,
  onClose,
  colorblindSafe = false,
  onToggleColorblindSafe,
  reducedMotion = false,
  onToggleReducedMotion,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const [touchLayout, setTouchLayout] = useState(loadTouchLayout);
  const gamepadName = typeof navigator !== 'undefined' && navigator.getGamepads ? (Array.from(navigator.getGamepads()).find(g=>g?.connected)?.id ?? null) : null;
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSaveClick = async () => {
    await onSaveNow();
    setSaveFeedback('Saved to IndexedDB');
    window.setTimeout(() => setSaveFeedback(null), 4500);
  };

  const handleResetClick = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    await onResetSave();
  };

  return (
    <div
      className="dr-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      data-testid="settings-modal"
    >
      <div className="dr-modal">
        <header className="dr-modal-header">
          <div>
            <h2 className="dr-modal-title">SIMULATOR SETTINGS</h2>
            <div style={{ fontSize: '0.78em', color: 'var(--dr-text-muted)' }}>
              Graphics scalability, Himalayan environment, driving assists &amp; persistence
            </div>
          </div>
          <button
            type="button"
            className="dr-btn dr-btn-sm"
            data-testid="settings-close-btn"
            onClick={onClose}
          >
            Close
          </button>
        </header>

        <div className="dr-modal-body">
          {/* Graphics & FPS */}
          <section className="dr-card">
            <div className="dr-menu-section-label">Graphics &amp; Performance</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {GRAPHICS_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`dr-btn dr-btn-sm ${
                    activePreset === preset ? 'dr-btn-primary' : ''
                  }`}
                  data-testid={`settings-preset-${preset}`}
                  onClick={() => onChangePreset(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="dr-toggle-row" style={{ marginTop: 4 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.86em' }}>Frame Rate Lock</div>
                <div style={{ fontSize: '0.75em', color: 'var(--dr-text-muted)' }}>
                  Locked at 60 FPS by default on desktop and mobile; 30 FPS saves battery
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                {([30, 60] as MobileFpsMode[]).map((fps) => (
                  <button
                    key={fps}
                    type="button"
                    className={`dr-btn dr-btn-sm ${
                      mobileFpsMode === fps ? 'dr-btn-primary' : ''
                    }`}
                    data-testid={`settings-fps-${fps}`}
                    onClick={() => onChangeMobileFps(fps)}
                  >
                    {fps} FPS
                  </button>
                ))}
              </div>
            </div>

            <div className="dr-toggle-row" style={{ marginTop: 4 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.86em' }}>Frame Generation</div>
                <div style={{ fontSize: '0.75em', color: 'var(--dr-text-muted)' }}>
                  Renders the scene at half rate and generates the in-between
                  frames for a smoother 60 FPS. Auto engages only when FPS
                  drops; HUD always stays native.
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                {(['off', 'auto', 'on'] as FrameGenerationMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`dr-btn dr-btn-sm ${
                      frameGenerationMode === mode ? 'dr-btn-primary' : ''
                    }`}
                    data-testid={`settings-framegen-${mode}`}
                    onClick={() => onChangeFrameGeneration?.(mode)}
                  >
                    {mode === 'off' ? 'Off' : mode === 'auto' ? 'Auto' : 'On'}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Weather & Time of Day */}
          <section className="dr-grid-2">
            <div className="dr-card">
              <div className="dr-menu-section-label">Weather Conditions</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {WEATHER_OPTIONS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className={`dr-btn dr-btn-sm ${weather === w.id ? 'dr-btn-primary' : ''}`}
                    data-testid={`settings-weather-${w.id}`}
                    onClick={() => onChangeWeather(w.id)}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="dr-card">
              <div className="dr-row-between">
                <span className="dr-menu-section-label">Time of Day</span>
                <span className="dr-mono" style={{ fontWeight: 700, color: 'var(--dr-amber-bright)' }}>
                  {formatClock(timeOfDayHours)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={24}
                step={0.25}
                value={timeOfDayHours}
                className="dr-range"
                aria-label="Time of Day Hours"
                data-testid="settings-time-slider"
                onChange={(e) => onChangeTimeOfDay(Number(e.target.value))}
              />
              <div className="dr-row-between" style={{ fontSize: '0.72em', color: 'var(--dr-text-dim)' }}>
                <span>00:00 Midnight</span>
                <span>12:00 Noon</span>
                <span>24:00</span>
              </div>
            </div>
          </section>

          {/* Audio */}
          <section className="dr-card">
            <div className="dr-menu-section-label">Procedural Audio</div>
            <div className="dr-row-between">
              <div style={{ flex: 1 }}>
                <div className="dr-row-between" style={{ marginBottom: 4 }}>
                  <span style={{ fontSize: '0.84em', fontWeight: 600 }}>Master Volume</span>
                  <span className="dr-mono" style={{ fontSize: '0.82em' }}>
                    {audioMuted ? 'MUTED' : `${Math.round(audioVolume * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={audioVolume}
                  className="dr-range"
                  aria-label="Master Volume"
                  data-testid="settings-volume-slider"
                  onChange={(e) => onChangeAudioVolume(Number(e.target.value))}
                />
              </div>
              <button
                type="button"
                className={`dr-btn dr-btn-sm ${audioMuted ? 'dr-btn-danger' : 'dr-btn-amber-outline'}`}
                data-testid="settings-mute-btn"
                onClick={onToggleAudioMute}
              >
                {audioMuted ? 'Unmute' : 'Mute'}
              </button>
            </div>
          </section>

          {/* Accessibility & Driving Controls */}
          <section className="dr-card">
            <div className="dr-menu-section-label">Accessibility &amp; Driving Assists</div>

            <div className="dr-toggle-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.85em' }}>
                  HUD Scale ({accessibility.uiScale.toFixed(2)}x)
                </div>
                <div style={{ fontSize: '0.74em', color: 'var(--dr-text-muted)' }}>
                  Scale typography and gauges for desktop or compact displays
                </div>
              </div>
              <div style={{ width: 160 }}>
                <input
                  type="range"
                  min={0.85}
                  max={1.3}
                  step={0.05}
                  value={accessibility.uiScale}
                  className="dr-range"
                  aria-label="HUD Scale"
                  data-testid="settings-uiscale-slider"
                  onChange={(e) => onChangeAccessibility({ uiScale: Number(e.target.value) })}
                />
              </div>
            </div>

            <div className="dr-toggle-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.85em' }}>High-Contrast HUD</div>
                <div style={{ fontSize: '0.74em', color: 'var(--dr-text-muted)' }}>
                  Stronger borders and darker panel backing in snow glare or storm fog
                </div>
              </div>
              <button
                type="button"
                className={`dr-btn dr-btn-sm ${
                  accessibility.highContrastHud ? 'dr-btn-primary' : ''
                }`}
                data-testid="settings-high-contrast"
                onClick={() =>
                  onChangeAccessibility({ highContrastHud: !accessibility.highContrastHud })
                }
              >
                {accessibility.highContrastHud ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="dr-toggle-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.85em' }}>Reduced Camera Shake</div>
                <div style={{ fontSize: '0.74em', color: 'var(--dr-text-muted)' }}>
                  Dampen cab &amp; chase camera vibration on rough scree
                </div>
              </div>
              <button
                type="button"
                className={`dr-btn dr-btn-sm ${
                  accessibility.reducedCameraShake ? 'dr-btn-primary' : ''
                }`}
                data-testid="settings-reduced-shake"
                onClick={() =>
                  onChangeAccessibility({ reducedCameraShake: !accessibility.reducedCameraShake })
                }
              >
                {accessibility.reducedCameraShake ? 'ON' : 'OFF'}
              </button>
            </div>

            {onToggleColorblindSafe && (
              <div className="dr-toggle-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.85em' }}>Colorblind-Safe Warnings</div>
                  <div style={{ fontSize: '0.74em', color: 'var(--dr-text-muted)' }}>
                    Danger/success readouts switch to a blue–orange palette that stays
                    distinguishable with red–green color vision deficiency
                  </div>
                </div>
                <button
                  type="button"
                  className={`dr-btn dr-btn-sm ${colorblindSafe ? 'dr-btn-primary' : ''}`}
                  data-testid="settings-colorblind-safe"
                  aria-pressed={colorblindSafe}
                  onClick={() => onToggleColorblindSafe(!colorblindSafe)}
                >
                  {colorblindSafe ? 'ON' : 'OFF'}
                </button>
              </div>
            )}

            {onToggleReducedMotion && (
              <div className="dr-toggle-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.85em' }}>Reduced Motion (UI)</div>
                  <div style={{ fontSize: '0.74em', color: 'var(--dr-text-muted)' }}>
                    Disable UI animation and pulsing warnings
                  </div>
                </div>
                <button
                  type="button"
                  className={`dr-btn dr-btn-sm ${reducedMotion ? 'dr-btn-primary' : ''}`}
                  data-testid="settings-reduced-motion"
                  aria-pressed={reducedMotion}
                  onClick={() => onToggleReducedMotion(!reducedMotion)}
                >
                  {reducedMotion ? 'ON' : 'OFF'}
                </button>
              </div>
            )}

            <div className="dr-toggle-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.85em' }}>
                  Steering Sensitivity ({accessibility.steeringSensitivity.toFixed(2)}x)
                </div>
              </div>
              <div style={{ width: 160 }}>
                <input
                  type="range"
                  min={0.4}
                  max={2.0}
                  step={0.05}
                  value={accessibility.steeringSensitivity}
                  className="dr-range"
                  aria-label="Steering Sensitivity"
                  data-testid="settings-steer-sens"
                  onChange={(e) =>
                    onChangeAccessibility({ steeringSensitivity: Number(e.target.value) })
                  }
                />
              </div>
            </div>

            <div className="dr-toggle-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.85em' }}>
                  Steering Deadzone ({Math.round(accessibility.steeringDeadzone * 100)}%)
                </div>
              </div>
              <div style={{ width: 160 }}>
                <input
                  type="range"
                  min={0}
                  max={0.25}
                  step={0.01}
                  value={accessibility.steeringDeadzone}
                  className="dr-range"
                  aria-label="Steering Deadzone"
                  data-testid="settings-steer-deadzone"
                  onChange={(e) =>
                    onChangeAccessibility({ steeringDeadzone: Number(e.target.value) })
                  }
                />
              </div>
            </div>

            <div className="dr-toggle-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.85em' }}>Auto-Shift Gearbox Assist</div>
                <div style={{ fontSize: '0.74em', color: 'var(--dr-text-muted)' }}>
                  Automatically shifts up/down; manual , / . always available
                </div>
              </div>
              <button
                type="button"
                className={`dr-btn dr-btn-sm ${
                  accessibility.autoShiftAssist ? 'dr-btn-primary' : ''
                }`}
                data-testid="settings-autoshift"
                onClick={() =>
                  onChangeAccessibility({ autoShiftAssist: !accessibility.autoShiftAssist })
                }
              >
                {accessibility.autoShiftAssist ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="dr-toggle-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.85em' }}>Tilt Steering (Mobile)</div>
                <div style={{ fontSize: '0.74em', color: 'var(--dr-text-muted)' }}>
                  Use device accelerometer when supported
                </div>
              </div>
              <button
                type="button"
                className={`dr-btn dr-btn-sm ${
                  accessibility.tiltSteeringEnabled ? 'dr-btn-primary' : ''
                }`}
                data-testid="settings-tilt-steer"
                onClick={() =>
                  onChangeAccessibility({
                    tiltSteeringEnabled: !accessibility.tiltSteeringEnabled,
                  })
                }
              >
                {accessibility.tiltSteeringEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="dr-toggle-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.85em' }}>Show On-Screen Touch Controls</div>
                <div style={{ fontSize: '0.74em', color: 'var(--dr-text-muted)' }}>
                  Force touch steering &amp; pedals visible even on non-touch screens
                </div>
              </div>
              <button
                type="button"
                className={`dr-btn dr-btn-sm ${forceTouchControls ? 'dr-btn-primary' : ''}`}
                data-testid="settings-force-touch"
                onClick={() => onToggleForceTouchControls(!forceTouchControls)}
              >
                {forceTouchControls ? 'FORCED ON' : 'AUTO'}
              </button>
            </div>
            <div className="dr-toggle-row">
              <div><div style={{fontWeight:600,fontSize:'0.85em'}}>Touch Steering</div>
              <div style={{fontSize:'0.74em',color:'var(--dr-text-muted)'}}>Buttons, slider ya steering wheel</div></div>
              <div style={{display:'flex',gap:6}}>
                {(['buttons','slider','wheel'] as TouchSteerMode[]).map(m=>(
                  <button key={m} type="button" data-testid={`settings-touch-steer-${m}`}
                    className={`dr-btn dr-btn-sm ${touchLayout.steerMode===m?'dr-btn-primary':''}`}
                    onClick={()=>{const n={...touchLayout,steerMode:m};setTouchLayout(n);saveTouchLayout(n);}}>{m.toUpperCase()}</button>))}
              </div>
            </div>
            <div className="dr-toggle-row">
              <div><div style={{fontWeight:600,fontSize:'0.85em'}}>Left-Handed Controls</div>
              <div style={{fontSize:'0.74em',color:'var(--dr-text-muted)'}}>Pedals left, steering right</div></div>
              <button type="button" data-testid="settings-touch-lefthand"
                className={`dr-btn dr-btn-sm ${touchLayout.leftHanded?'dr-btn-primary':''}`}
                onClick={()=>{const n={...touchLayout,leftHanded:!touchLayout.leftHanded};setTouchLayout(n);saveTouchLayout(n);}}>{touchLayout.leftHanded?'ON':'OFF'}</button>
            </div>
            <div className="dr-toggle-row">
              <div><div style={{fontWeight:600,fontSize:'0.85em'}}>Controller / Gamepad</div>
              <div style={{fontSize:'0.74em',color:'var(--dr-text-muted)'}}>{gamepadName ? `Connected: ${gamepadName}` : 'Bluetooth controller connect karo — left stick steer, RT gas, LT brake'}</div></div>
              <span data-testid="settings-gamepad-status">{gamepadName?'ON':'OFF'}</span>
            </div>
            <div className="dr-toggle-row">
              <div><div style={{fontWeight:600,fontSize:'0.85em'}}>iPhone Fullscreen</div>
              <div style={{fontSize:'0.74em',color:'var(--dr-text-muted)'}}>Safari Share → Add to Home Screen, phir wahan se kholo = true fullscreen. Game me ⛶ FULL button bhi hai.</div></div>
            </div>
          </section>

          {/* Persistence & PWA */}
          <section className="dr-card">
            <div className="dr-row-between">
              <div>
                <div className="dr-menu-section-label">Save Data (IndexedDB) &amp; App</div>
                <div style={{ fontSize: '0.75em', color: 'var(--dr-text-muted)' }}>
                  {saveFeedback
                    ? saveFeedback
                    : savedAtIso
                      ? `Last saved: ${new Date(savedAtIso).toLocaleTimeString()}`
                      : 'Local offline persistence'}
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {canInstallPwa && (
                  <button
                    type="button"
                    className="dr-btn dr-btn-amber-outline dr-btn-sm"
                    data-testid="settings-install-pwa"
                    onClick={() => void onInstallPwa()}
                  >
                    Install App (PWA)
                  </button>
                )}
                <button
                  type="button"
                  className="dr-btn dr-btn-primary dr-btn-sm"
                  data-testid="settings-save-now"
                  onClick={() => void handleSaveClick()}
                >
                  Save Now
                </button>
                <button
                  type="button"
                  className="dr-btn dr-btn-danger dr-btn-sm"
                  data-testid="settings-reset-save"
                  onClick={() => void handleResetClick()}
                >
                  {confirmReset ? 'Confirm Reset?' : 'Reset Save'}
                </button>
                {confirmReset && (
                  <button
                    type="button"
                    className="dr-btn dr-btn-sm"
                    onClick={() => setConfirmReset(false)}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>

        <footer className="dr-modal-footer">
          <button type="button" className="dr-btn dr-btn-primary" onClick={onClose}>
            Done
          </button>
        </footer>
      </div>
    </div>
  );
};
