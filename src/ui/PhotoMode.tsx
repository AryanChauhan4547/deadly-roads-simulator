import React, { useState } from 'react';
import type { PhotoCameraState } from '../game/GameController.ts';

export interface PhotoModeProps {
  camera: PhotoCameraState;
  onChangeCamera: (patch: Partial<PhotoCameraState>) => void;
  /** Returns a PNG data URL of the current frame, or null. */
  onCapture: () => string | null;
  onExit: () => void;
}

/**
 * Photo mode: simulation is paused by GameController, HUD is hidden by
 * App, and this panel drives a free orbit camera (yaw/pitch/zoom/FOV)
 * plus a real screenshot capture/download.
 */
export const PhotoMode: React.FC<PhotoModeProps> = ({
  camera,
  onChangeCamera,
  onCapture,
  onExit,
}) => {
  const [captured, setCaptured] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);

  const handleCapture = () => {
    const dataUrl = onCapture();
    if (!dataUrl) {
      setCaptureError('Capture failed — renderer not ready.');
      return;
    }
    setCaptureError(null);
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `deadly-roads-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
    link.click();
    setCaptured(true);
    window.setTimeout(() => setCaptured(false), 2400);
  };

  const slider = (
    label: string,
    testId: string,
    value: number,
    min: number,
    max: number,
    step: number,
    format: (v: number) => string,
    onChange: (v: number) => void,
  ) => (
    <label className="dr-photo-slider">
      <span>
        {label} <strong className="dr-mono">{format(value)}</strong>
      </span>
      <input
        type="range"
        className="dr-range"
        data-testid={testId}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );

  return (
    <div className="dr-photo-panel" role="dialog" aria-label="Photo mode" data-testid="photo-mode">
      <div className="dr-row-between">
        <span className="dr-menu-section-label">Photo Mode · Simulation Paused</span>
        <button
          type="button"
          className="dr-btn dr-btn-sm"
          data-testid="photo-exit"
          onClick={onExit}
        >
          Exit (Esc)
        </button>
      </div>
      {slider(
        'Orbit',
        'photo-orbit',
        camera.yawRad,
        -Math.PI,
        Math.PI,
        0.01,
        (v) => `${Math.round((v * 180) / Math.PI)}°`,
        (v) => onChangeCamera({ yawRad: v }),
      )}
      {slider(
        'Height angle',
        'photo-pitch',
        camera.pitchRad,
        -0.15,
        1.15,
        0.01,
        (v) => `${Math.round((v * 180) / Math.PI)}°`,
        (v) => onChangeCamera({ pitchRad: v }),
      )}
      {slider(
        'Distance',
        'photo-distance',
        camera.distanceM,
        4,
        34,
        0.1,
        (v) => `${v.toFixed(1)} m`,
        (v) => onChangeCamera({ distanceM: v }),
      )}
      {slider(
        'FOV',
        'photo-fov',
        camera.fovRad,
        0.45,
        1.35,
        0.01,
        (v) => `${Math.round((v * 180) / Math.PI)}°`,
        (v) => onChangeCamera({ fovRad: v }),
      )}
      <button
        type="button"
        className="dr-btn dr-btn-primary dr-photo-capture"
        data-testid="photo-capture"
        onClick={handleCapture}
      >
        {captured ? 'Saved PNG ✓' : 'Capture screenshot (PNG)'}
      </button>
      {captureError && (
        <div className="dr-photo-error" role="alert">
          {captureError}
        </div>
      )}
    </div>
  );
};
