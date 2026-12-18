/**
 * Baked road-wear coverage, not displacement or live tyre tracks.
 * lateralM is relative to the travel line, never to the climb-side shoulder.
 * Both native rigs have 2.04–2.08 m axle tracks; repeated passes wear a
 * slightly wider band than one tyre. Noise fields are stationary in world space.
 */
export function compactedWheelPath(
  lateralM: number, depthFromEdgeM: number, broadNoise: number, patch01: number,
): number {
  const patch = Math.min(1, Math.max(0, patch01));
  const drift = broadNoise * 0.21 + (patch - 0.5) * 0.12;
  const distance = Math.abs(Math.abs(lateralM - drift) - 1.03);
  const halfWidth = 0.42 + patch * 0.12;
  const t = Math.max(0, 1 - distance / halfWidth);
  const edgeFade = Math.min(1, Math.max(0, depthFromEdgeM / 0.3));
  return t * t * (3 - 2 * t) * edgeFade * (0.67 + 0.33 * patch);
}
