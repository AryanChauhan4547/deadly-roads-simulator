import { LocalRightOfWay } from './LocalRightOfWay.ts';
import type {
  AITrafficState,
  RoadSample,
  RoadSegment,
  Vec3,
  VehicleSpec,
} from '../schemas/index.ts';

export interface NegotiableAgentState {
  id: string;
  segmentId: string;
  sNorm: number;
  direction: 1 | -1;
  lengthM: number;
  widthM: number;
  rearClearM: number;
  speedMs: number;
  maxCruiseMs: number;
  lateralOffsetM: number;
  targetLateralOffsetM: number;
  state: AITrafficState;
  braking: boolean;
  hazardLights: boolean;
  flashingHeadlights: boolean;
  hornActive: boolean;
  reversing: boolean;
  conflictAgeS: number;
}

export interface OncomingTarget {
  id: string;
  isPlayer: boolean;
  segmentId: string;
  sNorm: number;
  direction: 1 | -1;
  speedMs: number;
  lateralOffsetM: number;
  lengthM: number;
  widthM: number;
  rearClearM: number;
}

export interface ConflictDecision {
  nextState: AITrafficState;
  targetSpeedMs: number;
  targetLateralOffsetM: number;
  reversing: boolean;
  braking: boolean;
  hazardLights: boolean;
  flashingHeadlights: boolean;
  hornActive: boolean;
}

export const DEFAULT_CONFLICT_DISTANCE_M = 95;
export const DEFAULT_PLATOON_SPACING_M = 18;

/**
 * Signed distance along `segment` from `fromSNorm` to `toSNorm` in the travel direction `direction`.
 * Positive means `toSNorm` is ahead of `fromSNorm` in `direction`.
 */
export function signedSegmentDistanceM(
  segmentLengthM: number,
  fromSNorm: number,
  toSNorm: number,
  direction: 1 | -1,
): number {
  return (toSNorm - fromSNorm) * direction * segmentLengthM;
}

/** Project the player's actual oriented chassis onto road axes. A long bus
 * stopped diagonally takes more usable road than its catalogue width. */
export function projectChassisOntoRoad(
  rotation: Readonly<{ x: number; y: number; z: number; w: number }>,
  body: Pick<VehicleSpec, 'lengthM' | 'widthM' | 'heightM'>,
  road: Pick<RoadSample, 'right' | 'tangent'>,
): { direction: 1 | -1; widthM: number; lengthM: number } {
  const { x, y, z, w } = rotation;
  const forward = { x: 2 * (x * z + w * y), y: 2 * (y * z - w * x), z: 1 - 2 * (x * x + y * y) };
  const right = { x: 1 - 2 * (y * y + z * z), y: 2 * (x * y + w * z), z: 2 * (x * z - w * y) };
  const up = { x: 2 * (x * y - w * z), y: 1 - 2 * (x * x + z * z), z: 2 * (y * z + w * x) };
  const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
  const extent = (axis: Vec3) =>
    Math.abs(dot(axis, forward)) * body.lengthM +
    Math.abs(dot(axis, right)) * body.widthM +
    Math.abs(dot(axis, up)) * body.heightM;
  return {
    direction: dot(road.tangent, forward) >= 0 ? 1 : -1,
    widthM: extent(road.right),
    lengthM: extent(road.tangent),
  };
}

/** Coordinates geometric right-of-way and same-direction following. */
export class TrafficNegotiator {
  private readonly conflictDistanceM: number;
  private readonly local = new LocalRightOfWay();
  private readonly platoonSpacingM: number;

  constructor(
    conflictDistanceM = DEFAULT_CONFLICT_DISTANCE_M,
    platoonSpacingM = DEFAULT_PLATOON_SPACING_M,
  ) {
    this.conflictDistanceM = conflictDistanceM;
    this.platoonSpacingM = Math.max(18, platoonSpacingM);
  }

  public negotiateAgent(
    agent: NegotiableAgentState,
    segment: RoadSegment,
    oncoming: OncomingTarget | null,
    approachDistM: number,
    dt: number,
    sampleAt: (s: number) => RoadSample,
  ): ConflictDecision {
    agent.conflictAgeS = oncoming ? agent.conflictAgeS + dt : 0;
    return this.local.update(agent, segment, oncoming, approachDistM, dt, this.conflictDistanceM, sampleAt);
  }

  /**
   * Enforces >= 18 m platoon convoy spacing between trailing AI vehicles moving in the same direction
   * behind another AI (especially when the lead AI is yielding or backing for room).
   */
  public applyPlatoonSpacing(
    agent: NegotiableAgentState,
    sameDirPeers: ReadonlyArray<{ agent: NegotiableAgentState; gapAheadM: number }>,
    currentTargetSpeedMs: number,
  ): { cappedSpeedMs: number; braking: boolean } {
    if (agent.reversing) {
      return { cappedSpeedMs: currentTargetSpeedMs, braking: false };
    }

    let cappedSpeedMs = currentTargetSpeedMs;
    let braking = false;

    for (const peer of sameDirPeers) {
      if (peer.agent.id === agent.id) continue;
      const minGapM =
        (agent.lengthM + peer.agent.lengthM) * 0.5 + this.platoonSpacingM;
      if (peer.gapAheadM > 0 && peer.gapAheadM < minGapM + 8) {
        if (peer.gapAheadM <= minGapM) {
          cappedSpeedMs = 0;
          braking = true;
        } else {
          const factor = (peer.gapAheadM - minGapM) / 8;
          const leadSpeed = peer.agent.reversing ? 0 : Math.max(0, peer.agent.speedMs);
          const safeSpeed = Math.max(0, leadSpeed * 0.85 * factor);
          if (cappedSpeedMs > safeSpeed) {
            cappedSpeedMs = safeSpeed;
            braking = true;
          }
        }
      }
    }

    return { cappedSpeedMs, braking };
  }
}
