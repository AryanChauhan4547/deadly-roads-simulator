/**
 * Convert a virtual front-center road-wheel angle to a wheel's Ackermann angle.
 * +X is right, +Z is forward, and a positive steering angle turns right.
 * Use the same signed wheel offset and angle for rolling speed and mesh yaw.
 */
export function ackermannWheelSteerRad(
  centerSteerRad: number,
  wheelbaseM: number,
  wheelOffsetXM: number,
): number {
  if (centerSteerRad === 0) return 0;
  const tangent = Math.tan(centerSteerRad);
  return Math.atan2(tangent, 1 - (wheelOffsetXM * tangent) / wheelbaseM);
}

/** First-order rack response with a physical slew cap; faster self-centering
 * stops holding residual lock without making digital inputs jump to full lock. */
export function stepSteeringRackRad(current: number, target: number, dt: number): number {
  const centering = current * target >= 0 && Math.abs(target) < Math.abs(current);
  const rate = centering ? 9 : 6;
  const maxDelta = (centering ? 2.4 : 1.75) * dt;
  const filteredDelta = (target - current) * -Math.expm1(-rate * dt);
  return current + Math.max(-maxDelta, Math.min(maxDelta, filteredDelta));
}
