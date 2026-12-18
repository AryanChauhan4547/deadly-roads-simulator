import type { EventBus } from '../engine/EventBus.ts';
import type {
  AITrafficState,
  IRoadGraphQuery,
  RoadSegment,
  RockfallRuntimeState,
  RockfallZoneSpec,
  Vec3,
} from '../schemas/index.ts';
import { signedSegmentDistanceM } from './TrafficNegotiator.ts';

export interface RockfallPlanAgent {
  id: string;
  segmentId: string;
  sNorm: number;
  direction: 1 | -1;
  targetNodeId: string;
  routeSegmentIds: string[];
  worldPos: Vec3;
  lengthM: number;
  widthM: number;
  speedMs: number;
  maxCruiseMs: number;
  state: AITrafficState;
  hasAlternateRoute: boolean;
  recoveryRequestedForZoneId: string | null;
  blockedWaitS: number;
  reversingToUpstreamForBypass: boolean;
  bypassRoute: string[] | null;
  targetLateralOffsetM: number;
}

export interface RockfallReactionResult {
  handled: boolean;
  nextState: AITrafficState;
  targetSpeedMs: number;
  targetLateralOffsetM: number;
  reversing: boolean;
  braking: boolean;
  hazardLights: boolean;
  flashingHeadlights: boolean;
  hasAlternateRoute: boolean;
  updatedRoute: string[] | null;
}

export interface ActiveRockfallBlockage {
  zoneId: string;
  segmentId: string;
  sNorm: number;
  status: RockfallRuntimeState['status'];
  hasAlternateBypass: boolean;
}

const ROCKFALL_STOP_BUFFER_M = 24;
const ROCKFALL_WAIT_BEFORE_RECOVERY_S = 3.5;

export class RockfallReactionPlanner {
  private readonly roadGraph: IRoadGraphQuery;
  private readonly eventBus?: EventBus;
  private readonly zoneSpecsById = new Map<string, RockfallZoneSpec>();
  private readonly activeBlockages = new Map<string, ActiveRockfallBlockage>();
  // One local search per stopped vehicle/closure. A null target means hold in lane.
  private readonly localStops = new WeakMap<RockfallPlanAgent, {
    zoneId: string; segmentId: string; sNorm: number | null;
  }>();

  constructor(
    roadGraph: IRoadGraphQuery,
    zoneSpecs: readonly RockfallZoneSpec[] = [],
    eventBus?: EventBus,
  ) {
    this.roadGraph = roadGraph;
    this.eventBus = eventBus;
    for (const spec of zoneSpecs) {
      this.zoneSpecsById.set(spec.id, spec);
    }
  }

  public syncRockfalls(rockfalls: readonly RockfallRuntimeState[]): void {
    this.activeBlockages.clear();
    for (const rf of rockfalls) {
      if (rf.status !== 'blocking' && rf.status !== 'falling') {
        continue;
      }
      const spec = this.zoneSpecsById.get(rf.id);
      let sNorm = spec?.sNorm ?? 0.5;
      if (!spec && rf.boulderPositions.length > 0) {
        const closest = this.roadGraph.findClosestSample(
          rf.boulderPositions[0],
          rf.segmentId,
        );
        if (closest.segmentId === rf.segmentId) {
          sNorm = closest.sNorm;
        }
      }
      this.activeBlockages.set(rf.segmentId, {
        zoneId: rf.id,
        segmentId: rf.segmentId,
        sNorm,
        status: rf.status,
        hasAlternateBypass: spec?.hasAlternateBypass ?? false,
      });
    }
  }

  public getBlockedSegmentIds(): Set<string> {
    return new Set(this.activeBlockages.keys());
  }

  public getActiveBlockageOnSegment(segmentId: string): ActiveRockfallBlockage | null {
    return this.activeBlockages.get(segmentId) ?? null;
  }

  /**
   * Evaluates whether an AI agent is affected by an active rockfall ahead on its route
   * or on its current segment, returning a deterministic reaction plan.
   */
  public planAgentReaction(
    agent: RockfallPlanAgent,
    currentSegment: RoadSegment,
    hasTrailingTrafficBehind: boolean,
    dt: number,
  ): RockfallReactionResult {
    const blockedSet = this.getBlockedSegmentIds();
    const currentBlockage = this.activeBlockages.get(agent.segmentId) ?? null;

    // Check if any upcoming segment in the agent's planned route is blocked
    const currentIdx = agent.routeSegmentIds.indexOf(agent.segmentId);
    let upcomingBlockedSegmentId: string | null = null;
    if (currentIdx >= 0) {
      for (let i = currentIdx; i < agent.routeSegmentIds.length; i++) {
        if (blockedSet.has(agent.routeSegmentIds[i])) {
          upcomingBlockedSegmentId = agent.routeSegmentIds[i];
          break;
        }
      }
    } else if (currentBlockage) {
      upcomingBlockedSegmentId = currentBlockage.segmentId;
    }

    // If agent is currently traversing an alternate bypass route, keep 'rerouting_rockfall' state
    if (
      !upcomingBlockedSegmentId &&
      currentSegment.isAlternateRoute &&
      blockedSet.size > 0
    ) {
      agent.recoveryRequestedForZoneId = null;
      agent.blockedWaitS = 0;
      this.localStops.delete(agent);
      agent.reversingToUpstreamForBypass = false;
      return {
        handled: false,
        nextState: 'rerouting_rockfall',
        targetSpeedMs: agent.maxCruiseMs,
        targetLateralOffsetM: 0,
        reversing: false,
        braking: false,
        hazardLights: false,
        flashingHeadlights: false,
        hasAlternateRoute: true,
        updatedRoute: null,
      };
    }

    if (!upcomingBlockedSegmentId) {
      agent.recoveryRequestedForZoneId = null;
      agent.blockedWaitS = 0;
      this.localStops.delete(agent);
      agent.reversingToUpstreamForBypass = false;
      agent.bypassRoute = null;
      return {
        handled: false,
        nextState: 'cruising',
        targetSpeedMs: agent.maxCruiseMs,
        targetLateralOffsetM: 0,
        reversing: false,
        braking: false,
        hazardLights: false,
        flashingHeadlights: false,
        hasAlternateRoute: true,
        updatedRoute: null,
      };
    }

    const blockage = this.activeBlockages.get(upcomingBlockedSegmentId)!;
    const isOnBlockedSegment = upcomingBlockedSegmentId === agent.segmentId;

    // Compute distance from agent to blockage if on same segment
    let distToBlockageM = Infinity;
    if (isOnBlockedSegment) {
      distToBlockageM = signedSegmentDistanceM(
        currentSegment.lengthM,
        agent.sNorm,
        blockage.sNorm,
        agent.direction,
      );
      // If agent already passed the rockfall well downstream, it is unaffected
      if (distToBlockageM < -12) {
        this.localStops.delete(agent);
        return {
          handled: false,
          nextState: 'cruising',
          targetSpeedMs: agent.maxCruiseMs,
          targetLateralOffsetM: 0,
          reversing: false,
          braking: false,
          hazardLights: false,
          flashingHeadlights: false,
          hasAlternateRoute: true,
          updatedRoute: null,
        };
      }
    } else {
      // Distance to end of current segment + distance into blocked segment
      const remainingOnCurr =
        agent.direction === 1
          ? (1 - agent.sNorm) * currentSegment.lengthM
          : agent.sNorm * currentSegment.lengthM;
      distToBlockageM = remainingOnCurr;
    }

    // Try finding an alternate route via RoadGraph
    const alternateRoute = this.findAlternateRouteForAgent(
      agent,
      currentSegment,
      blockedSet,
      isOnBlockedSegment,
    );

    if (alternateRoute && alternateRoute.length > 0) {
      agent.hasAlternateRoute = true;
      agent.blockedWaitS = 0;
      this.localStops.delete(agent);
      agent.recoveryRequestedForZoneId = null;

      if (!isOnBlockedSegment) {
        // Cleanly switch route before reaching the blocked segment!
        return {
          handled: true,
          nextState: 'rerouting_rockfall',
          targetSpeedMs: agent.maxCruiseMs * 0.9,
          targetLateralOffsetM: 0,
          reversing: false,
          braking: false,
          hazardLights: false,
          flashingHeadlights: false,
          hasAlternateRoute: true,
          updatedRoute: alternateRoute,
        };
      }

      // Already on the blocked segment upstream of the rockfall: reverse to upstream junction, then take bypass
      agent.reversingToUpstreamForBypass = true;
      agent.bypassRoute = alternateRoute;
      const upstreamSNorm = agent.direction === 1 ? 0 : 1;
      const distToUpstreamM = Math.abs(
        signedSegmentDistanceM(
          currentSegment.lengthM,
          agent.sNorm,
          upstreamSNorm,
          agent.direction,
        ),
      );

      if (distToUpstreamM <= 0.25) {
        return {
          handled: true,
          nextState: 'rerouting_rockfall',
          targetSpeedMs: agent.maxCruiseMs * 0.85,
          targetLateralOffsetM: 0,
          reversing: false,
          braking: false,
          hazardLights: false,
          flashingHeadlights: false,
          hasAlternateRoute: true,
          updatedRoute: alternateRoute,
        };
      }

      return {
        handled: true,
        nextState: 'rerouting_rockfall',
        targetSpeedMs: hasTrailingTrafficBehind ? 0 : Math.min(3.5, Math.max(1.8, distToUpstreamM * 0.32)),
        targetLateralOffsetM: 0,
        reversing: !hasTrailingTrafficBehind,
        braking: hasTrailingTrafficBehind,
        hazardLights: true,
        flashingHeadlights: false,
        hasAlternateRoute: true,
        updatedRoute: null,
      };
    }

    // NO alternate route exists (e.g., seg-main-04 single-path chokepoint)
    agent.hasAlternateRoute = false;

    let stop = this.localStops.get(agent);
    if (stop?.zoneId !== blockage.zoneId || stop?.segmentId !== agent.segmentId) {
      if (stop) agent.blockedWaitS = 0;
      stop = undefined;
    }
    // Never move forward into a closure after backing away.
    if (!stop && !isOnBlockedSegment && distToBlockageM > 75) {
      // Keep approaching until within sight/buffer of the blocked segment entrance
      return {
        handled: false,
        nextState: 'cruising',
        targetSpeedMs: agent.maxCruiseMs * 0.85,
        targetLateralOffsetM: 0,
        reversing: false,
        braking: false,
        hazardLights: false,
        flashingHeadlights: false,
        hasAlternateRoute: false,
        updatedRoute: null,
      };
    }

    const stopBufferM = ROCKFALL_STOP_BUFFER_M + agent.lengthM * 0.5;
    if (!stop && distToBlockageM > stopBufferM + 6) {
      // Approach safely until reaching upstream stop buffer
      const approachSpeed = Math.min(
        agent.maxCruiseMs * 0.6,
        Math.max(2.2, (distToBlockageM - stopBufferM) * 0.25),
      );
      return {
        handled: true,
        nextState: 'waiting_blocked',
        targetSpeedMs: approachSpeed,
        targetLateralOffsetM: 0,
        reversing: false,
        braking: agent.speedMs > approachSpeed + 0.4,
        hazardLights: true,
        flashingHeadlights: false,
        hasAlternateRoute: false,
        updatedRoute: null,
      };
    }

    if (!stop) {
      stop = { zoneId: blockage.zoneId, segmentId: agent.segmentId, sNorm: null };
      this.localStops.set(agent, stop);
      for (let backM = 0; backM <= (hasTrailingTrafficBehind ? 0 : 24); backM += 2) {
        const s = agent.sNorm - agent.direction * backM / currentSegment.lengthM;
        if (this.inlandStopOffset(agent, currentSegment, s, true) !== null) {
          stop.sNorm = s;
          break;
        }
      }
    }
    const toStopM = stop.sNorm === null ? 0 :
      (agent.sNorm - stop.sNorm) * agent.direction * currentSegment.lengthM;
    if (hasTrailingTrafficBehind && toStopM > 0.55) stop.sNorm = null;
    const lateral = stop.sNorm !== null
      ? this.inlandStopOffset(agent, currentSegment, agent.sNorm, false) ?? 0 : 0;

    // Reverse only a short, clear distance on this segment. Never invent a refuge.
    if (stop.sNorm !== null && toStopM > 0.55) {
      return {
        handled: true, nextState: 'waiting_blocked',
        targetSpeedMs: Math.min(1.4, Math.max(0.22, toStopM * 0.45)),
        targetLateralOffsetM: toStopM < 8 ? lateral : 0, reversing: true, braking: false,
        hazardLights: true, flashingHeadlights: false, hasAlternateRoute: false,
        updatedRoute: null,
      };
    }

    agent.blockedWaitS += dt;
    if (hasTrailingTrafficBehind || agent.blockedWaitS >= ROCKFALL_WAIT_BEFORE_RECOVERY_S) {
      if (agent.recoveryRequestedForZoneId !== blockage.zoneId) {
        agent.recoveryRequestedForZoneId = blockage.zoneId;
        this.eventBus?.emit('ai:recovery_requested', {
          agentId: agent.id,
          segmentId: agent.segmentId,
          worldPos: { ...agent.worldPos },
        });
      }
      return {
        handled: true,
        nextState: 'requesting_recovery',
        targetSpeedMs: 0,
        targetLateralOffsetM: lateral,
        reversing: false,
        braking: true,
        hazardLights: true,
        flashingHeadlights: true,
        hasAlternateRoute: false,
        updatedRoute: null,
      };
    }

    return {
      handled: true,
      nextState: 'waiting_blocked',
      targetSpeedMs: 0,
      targetLateralOffsetM: lateral,
      reversing: false,
      braking: true,
      hazardLights: true,
      flashingHeadlights: false,
      hasAlternateRoute: false,
      updatedRoute: null,
    };
  }

  /** Intersection of road cross-sections over the whole parked vehicle. An offset
   * usable for staging must leave another vehicle's width, not just fit one axle. */
  private inlandStopOffset(agent: RockfallPlanAgent, seg: RoadSegment, s: number, staging: boolean): number | null {
    const half = agent.lengthM / 2 + 1;
    if (s - half / seg.lengthM < 0 || s + half / seg.lengthM > 1) return null;
    const at = this.roadGraph.sampleSegment(seg.id, s);
    if (at.cliffSide !== 'left' && at.cliffSide !== 'right') return null;
    let left = -Infinity, right = Infinity;
    const count = Math.max(1, Math.ceil(half));
    for (let i = 0; i <= count; i++) {
      const q = this.roadGraph.sampleSegment(seg.id, s + (2 * i / count - 1) * half / seg.lengthM);
      if (q.cliffSide !== at.cliffSide) return null;
      const alignment = at.right.x * q.right.x + at.right.y * q.right.y + at.right.z * q.right.z;
      if (alignment < 0.98) return null;
      const shift = (q.worldPos.x - at.worldPos.x) * at.right.x +
        (q.worldPos.y - at.worldPos.y) * at.right.y + (q.worldPos.z - at.worldPos.z) * at.right.z;
      const center = shift + alignment * (q.shelfOffsetM ?? 0);
      left = Math.max(left, center - q.widthM * alignment / 2 + 0.25);
      right = Math.min(right, center + q.widthM * alignment / 2 - 0.25);
    }
    if (right - left < agent.widthM * (staging ? 2 : 1) + (staging ? 0.4 : 0)) return null;
    return at.cliffSide === 'right' ? left + agent.widthM / 2 : right - agent.widthM / 2;
  }

  private findAlternateRouteForAgent(
    agent: RockfallPlanAgent,
    currentSegment: RoadSegment,
    blockedSet: ReadonlySet<string>,
    isOnBlockedSegment: boolean,
  ): string[] | null {
    if (!isOnBlockedSegment) {
      const direct = this.roadGraph.findShortestRoute(
        agent.segmentId,
        agent.targetNodeId,
        blockedSet,
      );
      if (direct && direct.length > 0) {
        return direct;
      }
      // Also check connected segments from the downstream node toward targetNodeId
      const downstreamNodeId =
        agent.direction === 1 ? currentSegment.toNodeId : currentSegment.fromNodeId;
      const connected = this.roadGraph.getConnectedSegments(downstreamNodeId);
      for (const seg of connected) {
        if (seg.id === agent.segmentId || blockedSet.has(seg.id)) continue;
        const candidate = this.roadGraph.findShortestRoute(
          seg.id,
          agent.targetNodeId,
          blockedSet,
        );
        if (candidate && candidate.length > 0) {
          return [agent.segmentId, ...candidate];
        }
      }
      return null;
    }

    // If agent is currently ON the blocked segment, look for a route from its upstream node
    const upstreamNodeId =
      agent.direction === 1 ? currentSegment.fromNodeId : currentSegment.toNodeId;
    const connected = this.roadGraph.getConnectedSegments(upstreamNodeId);
    for (const seg of connected) {
      if (seg.id === agent.segmentId || blockedSet.has(seg.id)) continue;
      // Only pick a segment that reaches targetNodeId without going back through blockedSet
      const candidate = this.roadGraph.findShortestRoute(
        seg.id,
        agent.targetNodeId,
        blockedSet,
      );
      if (candidate && candidate.length > 0) {
        // Ensure candidate actually moves toward targetNodeId and isn't just looping away
        return candidate;
      }
    }

    return null;
  }
}
