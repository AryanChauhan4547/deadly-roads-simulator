const START_RAD = Math.PI * 0.75;
const SWEEP_RAD = Math.PI * 1.5;

export function instrumentFraction(value: number, fullScale: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(fullScale) || fullScale <= 0) return 0;
  return Math.max(0, Math.min(1, value / fullScale));
}

/** A Canvas dial runs clockwise from lower left to lower right. */
export function dialMarkAngle(value: number, fullScale: number): number {
  return START_RAD + SWEEP_RAD * instrumentFraction(value, fullScale);
}

/** From a mesh whose needle points up (+Y), expressed in its local Z rotation. */
export function dialNeedleAngle(value: number, fullScale: number): number {
  return Math.PI * 1.5 - dialMarkAngle(value, fullScale);
}

export function formatCabReadout(speedKmh: number, rpm: number, gear: number) {
  return {
    speed: Number.isFinite(speedKmh) ? String(Math.round(Math.abs(speedKmh))) : '—',
    rpm: Number.isFinite(rpm) && rpm >= 0 ? String(Math.round(rpm)) : '—',
    gear: !Number.isInteger(gear) || gear < -1 ? '—' :
      gear === -1 ? 'R' : gear === 0 ? 'N' : String(gear),
  };
}
