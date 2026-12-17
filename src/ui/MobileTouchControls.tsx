import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { TouchInputState } from '../engine/InputManager.ts';
import type { CameraMode } from '../schemas/index.ts';

export interface MobileTouchControlsProps {
  forceShow?: boolean;
  handbrakeActive: boolean;
  headlightsActive: boolean;
  cameraMode: CameraMode;
  onTouchInput: (input: TouchInputState) => void;
  onToggleHandbrake: () => void;
  onToggleHeadlights: () => void;
  onCycleCamera: () => void;
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return hasTouch || coarsePointer;
}

export const MobileTouchControls: React.FC<MobileTouchControlsProps> = ({
  forceShow = false,
  handbrakeActive,
  headlightsActive,
  cameraMode,
  onTouchInput,
  onToggleHandbrake,
  onToggleHeadlights,
  onCycleCamera,
}) => {
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => detectTouchDevice());
  const [activeState, setActiveState] = useState({
    steerLeft: false,
    steerRight: false,
    throttle: false,
    brake: false,
    horn: false,
  });

  const activeRef = useRef(activeState);
  activeRef.current = activeState;

  useEffect(() => {
    setIsTouchDevice(detectTouchDevice());
  }, []);

  const visible = forceShow || isTouchDevice;

  const emitTouch = useCallback(
    (next: typeof activeState) => {
      const steer = (next.steerRight ? 1 : 0) - (next.steerLeft ? 1 : 0);
      onTouchInput({
        throttle: next.throttle ? 1 : 0,
        brake: next.brake ? 1 : 0,
        steer,
        horn: next.horn,
      });
    },
    [onTouchInput],
  );

  const setKey = useCallback(
    (key: keyof typeof activeState, pressed: boolean) => {
      const prev = activeRef.current;
      if (prev[key] === pressed) return;
      const next = { ...prev, [key]: pressed };
      activeRef.current = next;
      setActiveState(next);
      emitTouch(next);
    },
    [emitTouch],
  );

  useEffect(() => {
    if (!visible) {
      onTouchInput({ throttle: 0, brake: 0, steer: 0, horn: false });
    }
    return () => {
      onTouchInput({ throttle: 0, brake: 0, steer: 0, horn: false });
    };
  }, [visible, onTouchInput]);

  if (!visible) return null;

  const makeHoldHandlers = (key: keyof typeof activeState) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer events in tests may not have an active pointerId to capture
      }
      setKey(key, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      setKey(key, false);
    },
    onPointerCancel: () => setKey(key, false),
    onLostPointerCapture: () => setKey(key, false),
  });

  return (
    <div
      className="dr-touch-layer"
      data-testid="mobile-touch-controls"
      aria-label="Touch Driving Controls"
    >
      <div className="dr-touch-utility-strip">
        <button
          type="button"
          className={`dr-pill ${handbrakeActive ? 'danger-on' : ''}`}
          data-testid="touch-handbrake-btn"
          aria-pressed={handbrakeActive}
          aria-label="Park brake"
          onClick={onToggleHandbrake}
        >
          PARK {handbrakeActive ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          className={`dr-pill ${headlightsActive ? 'on' : ''}`}
          data-testid="touch-lights-btn"
          aria-pressed={headlightsActive}
          aria-label="Headlights"
          onClick={onToggleHeadlights}
        >
          LIGHTS
        </button>
        <button
          type="button"
          className="dr-pill"
          data-testid="touch-camera-btn"
          onClick={onCycleCamera}
        >
          CAM: {cameraMode.toUpperCase()}
        </button>
        <button
          type="button"
          className={`dr-pill ${activeState.horn ? 'on' : ''}`}
          data-testid="touch-horn-btn"
          aria-label="Horn (hold)"
          {...makeHoldHandlers('horn')}
        >
          HORN
        </button>
      </div>

      <div className="dr-touch-bar">
        <div className="dr-touch-steer-group">
          <button
            type="button"
            className={`dr-touch-pad ${activeState.steerLeft ? 'active' : ''}`}
            data-testid="touch-steer-left"
            aria-label="Steer Left"
            {...makeHoldHandlers('steerLeft')}
          >
            <span aria-hidden="true">◀</span>
          </button>
          <button
            type="button"
            className={`dr-touch-pad ${activeState.steerRight ? 'active' : ''}`}
            data-testid="touch-steer-right"
            aria-label="Steer Right"
            {...makeHoldHandlers('steerRight')}
          >
            <span aria-hidden="true">▶</span>
          </button>
        </div>

        <div className="dr-touch-pedals">
          <button
            type="button"
            className={`dr-touch-pad dr-touch-pedal-brake ${activeState.brake ? 'active' : ''}`}
            data-testid="touch-brake"
            aria-label="Brake or Reverse"
            {...makeHoldHandlers('brake')}
          >
            <span>BRAKE</span>
          </button>
          <button
            type="button"
            className={`dr-touch-pad dr-touch-pedal-throttle ${
              activeState.throttle ? 'active' : ''
            }`}
            data-testid="touch-throttle"
            aria-label="Throttle"
            {...makeHoldHandlers('throttle')}
          >
            <span>GAS</span>
          </button>
        </div>
      </div>
    </div>
  );
};
