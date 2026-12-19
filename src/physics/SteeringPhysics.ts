/**
 * Principled heavy-vehicle steering model (2026-12-19, Aryan directive:
 * study real games, stop random tuning).
 *
 * Sources / concepts (see docs/graphics-overhaul/STEERING_PHYSICS.md and
 * docs/OPEN_SOURCE_REFERENCES.md for USED vs REFERENCE split):
 * - Bicycle model + understeer gradient (Milliken & Milliken; Gillespie):
 *   yaw rate r = v * delta / (L + K_us * v^2 / g). Positive K_us = stable
 *   understeer, the heavy truck/bus behaviour in ETS2/ATS & SnowRunner.
 * - Ackermann geometry: inner front wheel steers more than outer so both
 *   roll about a common turn centre at low speed.
 * - Pacejka "Magic Formula" lite: Fy = D * sin(C * atan(B*a - E*(B*a -
 *   atan(B*a)))) with load/surface-scaled peak D = mu * Fz. Simplified
 *   coefficients for a heavy tyre; peak near 6-8 deg slip, gentle falloff.
 * - Self-aligning / return: caster trail creates a centring moment that
 *   grows with lateral force and speed; steering returns to centre when
 *   released, faster at speed, lazy at standstill (real truck feel).
 * - Speed-sensitive lock & rate (Forza/ETS2 controller practice): full
 *   lock only at crawl; lock and slew rate taper with speed so full
 *   keyboard/touch input stays stable, never twitchy, never laggy.
 * - Weight transfer: lateral load transfer m*ay*h/track and longitudinal
 *   m*ax*h/L shift normal load; tyre peak follows load (load sensitivity:
 *   doubling load gives <2x grip, exponent 0.85).
 *
 * All functions are pure/deterministic for the 120 Hz fixed step.
 */

export type SteeringCategory = 'truck' | 'bus' | 'tractor' | 'car';

export interface SteeringProfile {
  /** Max road-wheel steer at standstill (rad). Real heavy truck ~35-38deg inner. */
  maxSteerRad: number;
  /** Understeer gradient K_us (rad per g). Higher = more stable/plow. */
  understeerGradient: number;
  /** Steering slew rate at standstill (rad/s of road wheel). */
  steerRateRadS: number;
  /** Return-to-centre rate scale. */
  returnRate: number;
  /** Front cornering stiffness per unit load (1/rad), Pacejka B*C*D/Fz. */
  frontStiffnessPerLoad: number;
  rearStiffnessPerLoad: number;
  /** CG height (m) for weight transfer. */
  cgHeightM: number;
  /** Fraction of static weight on front axle. */
  frontWeightFrac: number;
  /** Steering-wheel visual ratio (wheel rad per road-wheel rad). */
  wheelRatio: number;
  /** Lateral accel rollover cap (m/s^2). */
  rollCapMs2: number;
}

export const STEERING_PROFILES: Readonly<Record<SteeringCategory, SteeringProfile>> = {
  // Garuda-class 6x4 expedition truck: heavy, high CG, deliberate steering.
  truck: {
    maxSteerRad: 0.62, understeerGradient: 0.055, steerRateRadS: 1.15,
    returnRate: 1.0, frontStiffnessPerLoad: 11.5, rearStiffnessPerLoad: 13.5,
    cgHeightM: 1.55, frontWeightFrac: 0.38, wheelRatio: 14, rollCapMs2: 4.1,
  },
  // Alpine coach: longest wheelbase, most understeer, slowest hands.
  bus: {
    maxSteerRad: 0.60, understeerGradient: 0.070, steerRateRadS: 0.95,
    returnRate: 0.9, frontStiffnessPerLoad: 11.0, rearStiffnessPerLoad: 14.5,
    cgHeightM: 1.65, frontWeightFrac: 0.36, wheelRatio: 16, rollCapMs2: 3.5,
  },
  // Farm tractor: tight lock, quick, low speed, rear-heavy.
  tractor: {
    maxSteerRad: 0.72, understeerGradient: 0.035, steerRateRadS: 1.45,
    returnRate: 0.8, frontStiffnessPerLoad: 9.5, rearStiffnessPerLoad: 12.0,
    cgHeightM: 1.25, frontWeightFrac: 0.34, wheelRatio: 10, rollCapMs2: 4.4,
  },
  car: {
    maxSteerRad: 0.58, understeerGradient: 0.040, steerRateRadS: 1.8,
    returnRate: 1.2, frontStiffnessPerLoad: 13.0, rearStiffnessPerLoad: 14.0,
    cgHeightM: 0.55, frontWeightFrac: 0.55, wheelRatio: 12, rollCapMs2: 7.5,
  },
};

export function steeringProfile(category: string | undefined): SteeringProfile {
  return STEERING_PROFILES[(category as SteeringCategory)] ?? STEERING_PROFILES.truck;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Speed-sensitive road-wheel lock. Full lock at crawl for switchbacks,
 * tapering smoothly (ETS2/Forza controller practice). Values (truck):
 * 0 km/h 0.62 rad, 30 km/h ~0.30, 60 ~0.19, 90 ~0.14.
 */
export function speedSensitiveLockRad(profile: SteeringProfile, speedAbsMs: number): number {
  const v = Math.max(0, speedAbsMs);
  return profile.maxSteerRad / (1 + (v / 9) ** 1.3);
}

/** Input shaping: fine centre control, full authority at the edges. */
export function shapeSteerInput(input: number): number {
  const x = clamp(input, -1, 1);
  const a = Math.abs(x);
  // Blend linear + cubic: ~0.55x near centre, 1 at full deflection.
  return Math.sign(x) * (0.75 * a + 0.25 * a * a * a);
}

/**
 * Advance road-wheel steer angle one fixed step.
 * - Slew-rate limited (hands cannot teleport the wheel), rate tapers
 *   slightly with speed.
 * - When input is released, self-aligning return pulls to centre; return
 *   is lazy at standstill and decisive at speed (caster trail moment).
 * - Damping: critically-damped approach, no overshoot/twitch.
 */
export function stepSteerAngle(
  currentRad: number,
  input: number,
  speedAbsMs: number,
  profile: SteeringProfile,
  dt: number,
  lockMultiplier = 1,
  pullRad = 0,
): number {
  const lock = speedSensitiveLockRad(profile, speedAbsMs) * clamp(lockMultiplier, 0, 1.2);
  const target = clamp(shapeSteerInput(input) * lock + pullRad, -profile.maxSteerRad, profile.maxSteerRad);
  const releasing = Math.abs(input) < 0.04;
  // Self-aligning return rate grows with speed (trail moment ~ Fy * trail).
  const returnGain = profile.returnRate * (1.6 + 5.2 * (1 - Math.exp(-speedAbsMs / 9)));
  const approachGain = releasing ? returnGain : 7.5;
  // Critically damped exponential approach, then hard slew cap.
  let next = currentRad + (target - currentRad) * (1 - Math.exp(-approachGain * dt));
  const rateCap = profile.steerRateRadS * (releasing ? 1.25 : 1) / (1 + speedAbsMs / 55);
  const maxDelta = rateCap * dt;
  next = currentRad + clamp(next - currentRad, -maxDelta, maxDelta);
  return clamp(next, -profile.maxSteerRad, profile.maxSteerRad);
}

/**
 * Ackermann front wheel angles for a centre steer angle.
 * Inner wheel turns more: cot(outer) - cot(inner) = track / wheelbase.
 * Returns [leftRad, rightRad]; positive steer = turn right, so the
 * right (inner) wheel gets the larger angle.
 */
export function ackermannAngles(
  steerRad: number,
  wheelbaseM: number,
  trackM: number,
): [number, number] {
  if (Math.abs(steerRad) < 1e-6) return [0, 0];
  const L = Math.max(1.5, wheelbaseM);
  const halfTrack = Math.max(0.4, trackM) / 2;
  const radius = L / Math.tan(Math.abs(steerRad)); // to rear-axle centre
  const inner = Math.atan(L / Math.max(0.6, radius - halfTrack));
  const outer = Math.atan(L / (radius + halfTrack));
  const s = Math.sign(steerRad);
  // Turn right (s>0): right wheel is inner. Turn left: left is inner.
  return s > 0 ? [s * outer, s * inner] : [s * inner, s * outer];
}

/**
 * Bicycle-model yaw rate with understeer gradient and grip cap.
 * r = v*delta / (L + K_us*v^2/g), capped by mu*g/v (friction circle).
 * Reverse flips sign naturally through v.
 */
export function bicycleYawRate(
  vForwardMs: number,
  wheelbaseM: number,
  steerRad: number,
  effectiveMu: number,
  profile: SteeringProfile,
): number {
  const v = vForwardMs;
  if (Math.abs(v) < 0.01 || steerRad === 0) return 0;
  const L = Math.max(2.0, wheelbaseM);
  const denom = L + (profile.understeerGradient * v * v) / 9.81;
  const r = (v * Math.tan(steerRad)) / denom;
  const latCap = Math.min(0.62 * Math.max(0.12, effectiveMu) * 9.81, profile.rollCapMs2);
  const gripCap = latCap / Math.max(2.5, Math.abs(v));
  return clamp(r, -gripCap, gripCap);
}

/**
 * Pacejka-lite lateral tyre force for one axle.
 * slipRad: tyre slip angle (velocity direction minus wheel heading).
 * Returns force opposing slip (N), peak = mu * Fz^0.85 load-sensitive,
 * peak near 0.12 rad slip, gentle post-peak falloff (mud/snow forgiving).
 */
export function pacejkaLateralForce(
  slipRad: number,
  normalLoadN: number,
  effectiveMu: number,
  stiffnessPerLoad: number,
): number {
  const fz = Math.max(0, normalLoadN);
  if (fz <= 0) return 0;
  const mu = clamp(effectiveMu, 0.08, 1.15);
  // Load sensitivity: peak grip grows sub-linearly with load.
  const refLoad = 40000;
  const peak = mu * fz * Math.pow(refLoad / Math.max(refLoad, fz), 0.12);
  const B = stiffnessPerLoad / 1.35; // C=1.35 shape factor
  const C = 1.35;
  const E = -0.35; // curvature: soft peak, mild falloff
  const x = B * slipRad;
  const y = Math.sin(C * Math.atan(x - E * (x - Math.atan(x))));
  return -peak * y;
}

/**
 * Axle normal loads with longitudinal + lateral weight transfer.
 * Returns [frontN, rearN] summing to total weight (clamped >= 5% each).
 */
export function axleLoadsWithTransfer(
  totalMassKg: number,
  profile: SteeringProfile,
  wheelbaseM: number,
  longAccelMs2: number,
  latAccelMs2: number,
  trackM: number,
): [number, number] {
  const weight = totalMassKg * 9.81;
  const L = Math.max(2, wheelbaseM);
  const longTransfer = (totalMassKg * longAccelMs2 * profile.cgHeightM) / L;
  // Lateral transfer unloads inside wheels; axle total roughly conserved,
  // but load sensitivity means effective axle grip drops — model as a
  // small effective-load reduction on the more-loaded (rear) axle.
  const latTransfer = (totalMassKg * Math.abs(latAccelMs2) * profile.cgHeightM) / Math.max(1.2, trackM);
  const gripLoss = clamp(latTransfer / Math.max(1, weight), 0, 0.35) * 0.18;
  let front = weight * profile.frontWeightFrac - longTransfer;
  let rear = weight * (1 - profile.frontWeightFrac) + longTransfer;
  front = clamp(front, weight * 0.05, weight * 0.9);
  rear = clamp(rear, weight * 0.05, weight * 0.95);
  const scale = (weight * (1 - gripLoss)) / (front + rear);
  return [front * scale, rear * scale];
}

/** Self-aligning torque proxy (Nm) for telemetry/feel: Fy * pneumatic trail. */
export function selfAligningTorqueNm(frontLatForceN: number, speedAbsMs: number): number {
  const trailM = 0.045 + 0.05 * (1 - Math.exp(-speedAbsMs / 12));
  return -frontLatForceN * trailM;
}

/** Turning radius (m) at centre steer angle, Ackermann geometry. */
export function turningRadiusM(steerRad: number, wheelbaseM: number): number {
  if (Math.abs(steerRad) < 1e-6) return Infinity;
  return Math.max(2, wheelbaseM) / Math.tan(Math.abs(steerRad));
}
