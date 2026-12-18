import type { CameraMode, VehicleCategory, VehicleTelemetry } from '../schemas/index.ts';

type DieselTelemetry = Pick<VehicleTelemetry, 'category' | 'rpm' | 'powertrain' | 'fuelPct' | 'damage'>;
type MechanicalControls = Pick<VehicleTelemetry, 'gear' | 'powertrain' | 'handbrake' | 'airPressurePsi'>;

const CAMERA_ENGINE: Readonly<Record<VehicleCategory, Record<CameraMode, readonly [gain: number, cutoff: number]>>> = {
  truck: {
    cab: [0.9, 0.71],
    chase: [0.9, 0.9],
    hood: [1, 1.1],
    orbit: [0.87, 1],
    passenger: [0.79, 0.62],
    wheel: [0.8, 0.86],
  },
  bus: {
    cab: [0.63, 0.49],
    chase: [0.94, 1.04],
    hood: [0.53, 0.59],
    orbit: [0.86, 0.93],
    passenger: [0.74, 0.56],
    wheel: [0.75, 0.78],
  },
};

const clamp = (n: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));

export interface DieselTargets {
  firingHz: number;
  crankRpm: number;
  blockHz: number;
  rpmNorm: number;
  outputGain: number;
  pulseBlend: number;
  blockBlend: number;
  cutoffHz: number;
  turboGain: number;
  turboSpool: number;
  engineHealth: number;
  retarderGain: number;
  blockResonanceHz: number;
  blockResonanceDb: number;
  exhaustResonanceHz: number;
  exhaustResonanceDb: number;
}

export function createDieselTargets(): DieselTargets {
  return {
    firingHz: 32.5, crankRpm: 650, blockHz: 16.25, rpmNorm: 0,
    outputGain: 0, pulseBlend: 0, blockBlend: 0, cutoffHz: 180, turboGain: 0, turboSpool: 0, engineHealth: 1,
    retarderGain: 0, blockResonanceHz: 110, blockResonanceDb: 0,
    exhaustResonanceHz: 280, exhaustResonanceDb: 0,
  };
}

/** Current fictional powertrains use a four-stroke six-cylinder firing model. */
export function updateDieselTargets(
  out: DieselTargets,
  input: DieselTelemetry,
  camera: CameraMode,
): void {
  const rpm = clamp(input.rpm, 0, 3400);
  const running = rpm >= 250 && input.fuelPct > 0;
  const p = input.powertrain;
  const ratedNm = Math.max(1, Number.isFinite(p.ratedTorqueNm) ? p.ratedTorqueNm : 1);
  const cylinderLoad = clamp(p.combustionTorqueNm / ratedNm, 0, 1.22);
  const coupledLoad = clamp(p.tractiveEngineTorqueNm / ratedNm, 0, 1.22);
  const load = clamp(cylinderLoad * 0.32 + coupledLoad * 0.68, 0, 1);
  const exhaustBrake = clamp(p.retarderEngineTorqueNm / ratedNm, 0, 1);
  const isBus = input.category === 'bus';
  const [gain, cutoff] = CAMERA_ENGINE[input.category][camera];
  const health = clamp(input.damage.components.engine ?? 1, 0, 1);
  out.rpmNorm = clamp((rpm - 550) / (isBus ? 2100 : 1900), 0, 1);
  out.crankRpm = rpm;
  // Six evenly spaced ignitions across two crank turns. The lower order
  // approximates block vibration, not a second imaginary engine.
  out.firingHz = Math.max(12, rpm * 3 / 60);
  out.blockHz = out.firingHz * 0.5;
  out.outputGain = running ? gain * Math.min(0.32, 0.112 + out.rpmNorm * 0.09 + load * 0.116) : 0;
  out.pulseBlend = 0.50 + load * 0.34;
  out.blockBlend = isBus ? 0.24 : 0.29;
  out.cutoffHz = Math.max(120, cutoff * (260 + out.rpmNorm * 500 + load * 700));
  const boost = Math.max(0, out.rpmNorm * 0.24 + cylinderLoad * 0.67 + coupledLoad * 0.17 - 0.12);
  out.turboSpool = running ? clamp(boost, 0, 1) * health : 0;
  out.turboGain = Math.min(0.055, out.turboSpool * 0.068 * gain);
  out.engineHealth = health;
  out.blockResonanceHz = isBus ? 169 : 112;
  out.blockResonanceDb = (isBus ? 1.4 : 2.1) + load * (isBus ? 2.3 : 2.8);
  out.exhaustResonanceHz = isBus ? 410 : 272;
  out.exhaustResonanceDb = (isBus ? 1.0 : 0.4) + load * (isBus ? 1.9 : 2.5);
  out.retarderGain = Math.min(0.11, 0.14 * exhaustBrake * Math.min(1, 0.34 + out.rpmNorm) * gain);
}

export interface MechanicalTransition {
  forwardShift: boolean;
  airRelease: number;
}

/** Holds through intermediate pedal positions rather than chasing one sample. */
export class MechanicalEdgeDetector {
  private gear: number | undefined;
  private parking: boolean | undefined;
  private brakeLatched = false;
  public readonly output: MechanicalTransition = { forwardShift: false, airRelease: 0 };

  public reset(): void {
    this.gear = undefined;
    this.parking = undefined;
    this.brakeLatched = false;
    this.output.forwardShift = false;
    this.output.airRelease = 0;
  }

  public update(controls: MechanicalControls): void {
    this.output.forwardShift =
      this.gear !== undefined && this.gear > 0 && controls.gear > 0 && controls.gear !== this.gear;
    this.gear = controls.gear;
    const parkingChanged = this.parking !== undefined && this.parking !== controls.handbrake;
    this.parking = controls.handbrake;
    const serviceBrake = clamp(controls.powertrain.serviceBrakeDemand, 0, 1);
    if (serviceBrake >= 0.28) this.brakeLatched = true;
    const brakeReleased = this.brakeLatched && serviceBrake <= 0.08;
    if (brakeReleased) this.brakeLatched = false;
    const pressure = clamp((controls.airPressurePsi - 15) / 105, 0, 1);
    this.output.airRelease = pressure * (parkingChanged ? 0.88 : brakeReleased ? 0.66 : 0);
  }
}
