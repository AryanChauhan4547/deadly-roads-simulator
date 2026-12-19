import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { TouchInputState } from '../engine/InputManager.ts';
import type { CameraMode } from '../schemas/index.ts';
import { APP_VERSION } from '../version.ts';

export type TouchSteerMode = 'buttons' | 'slider' | 'wheel';
export const TOUCH_LAYOUT_KEY = 'dr-touch-layout-v1';
export interface TouchLayout { steerMode: TouchSteerMode; leftHanded: boolean; }
export function loadTouchLayout(): TouchLayout {
  try {
    const raw = window.localStorage.getItem(TOUCH_LAYOUT_KEY);
    if (raw) { const p = JSON.parse(raw); return { steerMode: ['buttons','slider','wheel'].includes(p.steerMode) ? p.steerMode : 'wheel', leftHanded: !!p.leftHanded }; }
  } catch { /* ignore */ }
  return { steerMode: 'wheel', leftHanded: false };
}
export function saveTouchLayout(l: TouchLayout): void {
  try { window.localStorage.setItem(TOUCH_LAYOUT_KEY, JSON.stringify(l)); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('dr-touch-layout'));
}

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
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0 ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);
}

type Key = 'steerLeft' | 'steerRight' | 'throttle' | 'brake' | 'horn';
const ZERO = { steerLeft: false, steerRight: false, throttle: false, brake: false, horn: false };

export const MobileTouchControls: React.FC<MobileTouchControlsProps> = ({
  forceShow = false, handbrakeActive, headlightsActive, cameraMode,
  onTouchInput, onToggleHandbrake, onToggleHeadlights, onCycleCamera,
}) => {
  const [isTouchDevice, setIsTouchDevice] = useState(detectTouchDevice);
  const [active, setActive] = useState(ZERO);
  const [layout, setLayout] = useState<TouchLayout>(loadTouchLayout);
  const [analogSteer, setAnalogSteer] = useState(0);
  const [portrait, setPortrait] = useState(() => typeof window !== 'undefined' && window.innerHeight > window.innerWidth);
  const activeRef = useRef(active); activeRef.current = active;
  const analogRef = useRef(0);
  const handbrakeRef = useRef(handbrakeActive); handbrakeRef.current = handbrakeActive;
  const owners = useRef(new Map<number, Key>());

  useEffect(() => {
    setIsTouchDevice(detectTouchDevice());
    const onLayout = () => setLayout(loadTouchLayout());
    const onResize = () => setPortrait(window.innerHeight > window.innerWidth);
    window.addEventListener('dr-touch-layout', onLayout);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => { window.removeEventListener('dr-touch-layout', onLayout); window.removeEventListener('resize', onResize); window.removeEventListener('orientationchange', onResize); };
  }, []);

  const visible = forceShow || isTouchDevice;

  const emit = useCallback((next: typeof ZERO) => {
    const btnSteer = (next.steerRight ? 1 : 0) - (next.steerLeft ? 1 : 0);
    onTouchInput({
      throttle: next.throttle ? 1 : 0,
      brake: next.brake ? 1 : 0,
      steer: btnSteer !== 0 ? btnSteer : analogRef.current,
      horn: next.horn,
    });
  }, [onTouchInput]);

  const setKey = useCallback((key: Key, pressed: boolean) => {
    const prev = activeRef.current;
    if (prev[key] === pressed) return;
    if (key === 'throttle' && pressed && handbrakeRef.current) onToggleHandbrake();
    const next = { ...prev, [key]: pressed };
    activeRef.current = next; setActive(next); emit(next);
  }, [emit, onToggleHandbrake]);

  const setAnalog = useCallback((v: number) => {
    analogRef.current = Math.max(-1, Math.min(1, v));
    setAnalogSteer(analogRef.current);
    emit(activeRef.current);
  }, [emit]);

  const onTouchInputRef = useRef(onTouchInput);
  onTouchInputRef.current = onTouchInput;
  useEffect(() => {
    if (!visible) onTouchInputRef.current({ throttle: 0, brake: 0, steer: 0, horn: false });
  }, [visible]);
  useEffect(
    () => () => onTouchInputRef.current({ throttle: 0, brake: 0, steer: 0, horn: false }),
    [],
  );

  if (!visible) return null;

  const hold = (key: Key) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault(); owners.current.set(e.pointerId, key);
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
      setKey(key, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => { e.preventDefault(); owners.current.delete(e.pointerId); setKey(key, false); },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => { owners.current.delete(e.pointerId); setKey(key, false); },
    onTouchStart: (e: React.TouchEvent<HTMLButtonElement>) => {
      for (const t of Array.from(e.changedTouches)) owners.current.set(t.identifier, key);
      setKey(key, true);
    },
    onTouchEnd: (e: React.TouchEvent<HTMLButtonElement>) => {
      for (const t of Array.from(e.changedTouches)) owners.current.delete(t.identifier);
      if (![...owners.current.values()].includes(key)) setKey(key, false);
    },
    onTouchCancel: (e: React.TouchEvent<HTMLButtonElement>) => {
      for (const t of Array.from(e.changedTouches)) owners.current.delete(t.identifier);
      if (![...owners.current.values()].includes(key)) setKey(key, false);
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const analogHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
      const r = e.currentTarget.getBoundingClientRect();
      setAnalog(((e.clientX - r.left) / r.width) * 2 - 1);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.buttons === 0) return;
      const r = e.currentTarget.getBoundingClientRect();
      setAnalog(((e.clientX - r.left) / r.width) * 2 - 1);
    },
    onPointerUp: () => setAnalog(0),
    onPointerCancel: () => setAnalog(0),
    onTouchStart: (e: React.TouchEvent<HTMLDivElement>) => {
      const t = e.changedTouches[0]; if (!t) return;
      const r = e.currentTarget.getBoundingClientRect();
      setAnalog(((t.clientX - r.left) / r.width) * 2 - 1);
    },
    onTouchMove: (e: React.TouchEvent<HTMLDivElement>) => {
      const t = e.changedTouches[0]; if (!t) return;
      const r = e.currentTarget.getBoundingClientRect();
      setAnalog(((t.clientX - r.left) / r.width) * 2 - 1);
    },
    onTouchEnd: () => { setAnalog(0); },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };

  const toggleFullscreen = async () => {
    try {
      const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
    } catch { /* iPhone Safari: no element fullscreen; 100dvh layout fills screen */ }
    try { await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'); } catch { /* iOS unsupported */ }
  };

  const steerGroup = layout.steerMode === 'buttons' ? (
    <div className="dr-touch-steer-group">
      <button type="button" className={`dr-touch-pad ${active.steerLeft ? 'active' : ''}`} data-testid="touch-steer-left" aria-label="Steer Left" {...hold('steerLeft')}><span aria-hidden="true">◀</span></button>
      <button type="button" className={`dr-touch-pad ${active.steerRight ? 'active' : ''}`} data-testid="touch-steer-right" aria-label="Steer Right" {...hold('steerRight')}><span aria-hidden="true">▶</span></button>
    </div>
  ) : (
    <div className={layout.steerMode === 'wheel' ? 'dr-touch-wheel' : 'dr-touch-slider'} data-testid="touch-steer-analog"
      role="slider" aria-label="Steering" aria-valuemin={-1} aria-valuemax={1} aria-valuenow={Number(analogSteer.toFixed(2))} {...analogHandlers}>
      <div className="dr-touch-slider-track" />
      <div className="dr-touch-slider-knob" style={{ left: `${((analogSteer + 1) / 2) * 100}%`, transform: layout.steerMode === 'wheel' ? `translate(-50%,-50%) rotate(${analogSteer * 120}deg)` : 'translate(-50%,-50%)' }}>
        {layout.steerMode === 'wheel' ? '◎ STEER' : '◀▶'}
      </div>
    </div>
  );

  const pedals = (
    <div className="dr-touch-pedals">
      <button type="button" className={`dr-touch-pad dr-touch-pedal-brake ${active.brake ? 'active' : ''}`} data-testid="touch-brake" aria-label="Brake or Reverse" {...hold('brake')}><span>BRAKE</span></button>
      <button type="button" className={`dr-touch-pad dr-touch-pedal-throttle ${active.throttle ? 'active' : ''}`} data-testid="touch-throttle" aria-label="Throttle" {...hold('throttle')}><span>GAS</span><span className="dr-throttle-bar" data-testid="throttle-bar" style={{ transform: `scaleX(${active.throttle ? 1 : 0})` }} /></button>
    </div>
  );

  return (
    <div className="dr-touch-layer" data-testid="mobile-touch-controls" aria-label="Touch Driving Controls">
      <div className="dr-version-marker dr-version-marker-touch" data-testid="app-version-touch">{APP_VERSION}</div>
      {portrait && <div className="dr-rotate-hint" data-testid="rotate-hint">↻ Phone ko landscape (side) karo — best view milega</div>}
      <div className="dr-touch-utility-strip">
        <button type="button" className={`dr-pill ${handbrakeActive ? 'danger-on' : ''}`} data-testid="touch-handbrake-btn" aria-pressed={handbrakeActive} aria-label="Park brake" onClick={onToggleHandbrake}>PARK {handbrakeActive ? 'ON' : 'OFF'}</button>
        <button type="button" className={`dr-pill ${headlightsActive ? 'on' : ''}`} data-testid="touch-lights-btn" aria-pressed={headlightsActive} aria-label="Headlights" onClick={onToggleHeadlights}>LIGHTS</button>
        <button type="button" className="dr-pill" data-testid="touch-camera-btn" onClick={onCycleCamera}>CAM: {cameraMode.toUpperCase()}</button>
        <button type="button" className={`dr-pill ${active.horn ? 'on' : ''}`} data-testid="touch-horn-btn" aria-label="Horn (hold)" {...hold('horn')}>HORN</button>
        <button type="button" className="dr-pill" data-testid="touch-fullscreen-btn" aria-label="Fullscreen" onClick={() => void toggleFullscreen()}>⛶ FULL</button>
      </div>
      <div className="dr-touch-bar" data-testid="touch-steering-controller">
        {layout.leftHanded ? <>{pedals}{steerGroup}</> : <>{steerGroup}{pedals}</>}
      </div>
    </div>
  );
};
