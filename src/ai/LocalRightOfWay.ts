import type { RoadSample, RoadSegment } from '../schemas/index.ts';
import type { ConflictDecision, NegotiableAgentState, OncomingTarget } from './TrafficNegotiator.ts';

export const LOCAL_BACKTRACK_M = 24;
const EDGE_M = 0.25;
const SIDE_GAP_M = 0.35;
const BUMPER_GAP_M = 2;
/** Max sideways travel per metre rolling along the road: a stopped heavy
 * vehicle cannot slide sideways to make a pass work. */
export const LATERAL_RATE_PER_METRE = 0.42;
type Body = Pick<NegotiableAgentState, 'id' | 'sNorm' | 'direction' | 'lengthM' | 'widthM' | 'lateralOffsetM' | 'speedMs' | 'rearClearM'>;
type SampleAt = (s: number) => RoadSample;
type Envelope = { left: number; right: number };
type LocalPlan = { yieldingId: string; s: number; parkOffset: number; passOffset: number; backM: number };
type Encounter = { plan: LocalPlan | null; retryS: number };
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(n, hi));

/** Intersection of cross sections over a body or passing footprint. Use the
 * shifted, asymmetric road shelf, not the nominal half-width or a fixed side. */
function footprint(sampleAt: SampleAt, segmentM: number, s: number, halfLengthM: number): Envelope | null {
  if (s - halfLengthM / segmentM < 0 || s + halfLengthM / segmentM > 1) return null;
  const anchor = sampleAt(s);
  let left = -Infinity, right = Infinity;
  const steps = Math.ceil(2 * halfLengthM / 2);
  for (let i = 0; i <= steps; i++) {
    const along = -halfLengthM + 2 * halfLengthM * i / steps;
    const sample = sampleAt(s + along / segmentM);
    const dot = anchor.right.x * sample.right.x + anchor.right.y * sample.right.y + anchor.right.z * sample.right.z;
    if (dot < 0.96) return null; // don't try a two-abreast pass around a sharp blind bend
    const delta = (sample.worldPos.x - anchor.worldPos.x) * anchor.right.x +
      (sample.worldPos.y - anchor.worldPos.y) * anchor.right.y +
      (sample.worldPos.z - anchor.worldPos.z) * anchor.right.z;
    const center = delta + (sample.shelfOffsetM ?? 0) * dot;
    left = Math.max(left, center - sample.widthM * dot / 2 + EDGE_M);
    right = Math.min(right, center + sample.widthM * dot / 2 - EDGE_M);
  }
  return right > left ? { left, right } : null;
}

function localStop(body: Body, other: Body, lengthM: number, sampleAt: SampleAt): LocalPlan | null {
  for (let backM = 0; backM <= Math.min(LOCAL_BACKTRACK_M, body.rearClearM - BUMPER_GAP_M); backM += 2) {
    const s = body.sNorm - body.direction * backM / lengthM;
    if (s <= 0 || s >= 1) continue;
    // An ordinary narrow shelf fails cheaply, without probing the whole hull.
    const center = sampleAt(s);
    if (center.widthM < body.widthM + other.widthM + SIDE_GAP_M + 2 * EDGE_M) continue;
    // The passing vehicle must fit as its nose arrives and until its tail clears.
    const room = footprint(sampleAt, lengthM, s, body.lengthM / 2 + other.lengthM + BUMPER_GAP_M);
    if (!room || room.right - room.left < body.widthM + other.widthM + SIDE_GAP_M) continue;
    const putLeft = center.cliffSide !== 'left';
    const parkOffset = putLeft ? room.left + body.widthM / 2 : room.right - body.widthM / 2;
    // Allow enough rolling distance to tuck in, even if the road is
    // already wide directly under the vehicle.
    if (Math.abs(parkOffset - body.lateralOffsetM) > Math.max(0, backM - 0.7) * LATERAL_RATE_PER_METRE + 0.10) continue;
    return {
      yieldingId: body.id, s, backM, parkOffset,
      passOffset: putLeft ? room.right - other.widthM / 2 : room.left + other.widthM / 2,
    };
  }
  return null;
}

function voluntaryPlayerYield(player: Body, ai: Body, lengthM: number, sampleAt: SampleAt): LocalPlan | null {
  if (Math.abs(player.speedMs) > 0.5) return null;
  const room = footprint(sampleAt, lengthM, player.sNorm, player.lengthM / 2 + ai.lengthM + BUMPER_GAP_M);
  if (!room || player.lateralOffsetM - player.widthM / 2 < room.left ||
    player.lateralOffsetM + player.widthM / 2 > room.right) return null;
  const passLeft = player.lateralOffsetM >= (room.left + room.right) / 2;
  const offset = passLeft ? room.left + ai.widthM / 2 : room.right - ai.widthM / 2;
  if (Math.abs(player.lateralOffsetM - offset) < (player.widthM + ai.widthM) / 2 + SIDE_GAP_M) return null;
  return { yieldingId: player.id, s: player.sNorm, backM: 0, parkOffset: player.lateralOffsetM, passOffset: offset };
}

function decision(state: ConflictDecision['nextState'], speed: number, offset: number, agent: NegotiableAgentState): ConflictDecision {
  return {
    nextState: state, targetSpeedMs: Math.abs(speed), targetLateralOffsetM: offset,
    reversing: speed < 0, braking: state === 'holding_for_pass' || speed < agent.speedMs - 0.1,
    hazardLights: state === 'backing_for_room' || state === 'holding_for_pass',
    flashingHeadlights: state !== 'cruising', hornActive: state === 'signaling_conflict' && agent.conflictAgeS < 0.6,
  };
}

/** A short-lived two-driver agreement in road coordinates. No named bays,
 * painted pull-offs, fabricated junction widths or player input overrides. */
export class LocalRightOfWay {
  private readonly pairs = new Map<string, Encounter>();
  private readonly agentPairs = new Map<string, string>();

  update(agent: NegotiableAgentState, segment: RoadSegment, oncoming: OncomingTarget | null,
    gap: number, dt: number, detectionM: number, sampleAt: SampleAt): ConflictDecision {
    const length = segment.lengthM;
    const old = this.agentPairs.get(agent.id);
    const key = oncoming && (agent.id < oncoming.id ? agent.id + ':' + oncoming.id : oncoming.id + ':' + agent.id) + ':' + segment.id;
    if (old && old !== key) {
      this.agentPairs.delete(agent.id);
      if (![...this.agentPairs.values()].includes(old)) this.pairs.delete(old);
    }
    if (!oncoming || !key) return decision('cruising', agent.maxCruiseMs, 0, agent);
    const halfLengths = (agent.lengthM + oncoming.lengthM) / 2;
    const halfWidths = (agent.widthM + oncoming.widthM) / 2;
    if (gap < -(halfLengths + BUMPER_GAP_M) || (gap > detectionM && !this.pairs.has(key))) {
      this.agentPairs.delete(agent.id);
      this.pairs.delete(key);
      return decision('cruising', agent.maxCruiseMs, 0, agent);
    }

    const approach = Math.min(2.2, Math.max(0, (gap - halfLengths - BUMPER_GAP_M - 1) * 0.5));
    if (oncoming.segmentId !== segment.id) return decision('signaling_conflict', approach, 0, agent);
    this.agentPairs.set(agent.id, key);
    let encounter = this.pairs.get(key);
    if (!encounter) { encounter = { plan: null, retryS: 0 }; this.pairs.set(key, encounter); }
    encounter.retryS -= dt;
    // Occasional rechecks catch a player who deliberately backed or pulled
    // aside. An AI-AI agreement stays stable throughout the pass.
    if (encounter.retryS <= 0) {
      encounter.retryS = 0.6;
      const voluntary = oncoming.isPlayer ? voluntaryPlayerYield(oncoming, agent, length, sampleAt) : null;
      if (voluntary) encounter.plan = voluntary;
      else if (!encounter.plan || (oncoming.isPlayer && encounter.plan.yieldingId === oncoming.id)) {
        const mine = localStop(agent, oncoming, length, sampleAt);
        const theirs = oncoming.isPlayer ? null : localStop(oncoming, agent, length, sampleAt);
        encounter.plan = !mine ? theirs : !theirs ? mine :
          (mine.backM < theirs.backM || (mine.backM === theirs.backM && mine.yieldingId < theirs.yieldingId) ? mine : theirs);
      }
    }
    const plan = encounter.plan;
    if (!plan) return decision('signaling_conflict', approach, 0, agent);

    const clampToRoad = (offset: number) => {
      const room = footprint(sampleAt, length, agent.sNorm, agent.lengthM / 2 + 0.5);
      if (!room || room.right - room.left < agent.widthM) return 0;
      return clamp(offset, room.left + agent.widthM / 2, room.right - agent.widthM / 2);
    };
    if (plan.yieldingId === agent.id) {
      const back = (agent.sNorm - plan.s) * agent.direction * length;
      const park = back < 16 ? clampToRoad(plan.parkOffset) : 0;
      if (back > 0.45) return decision('backing_for_room', -Math.min(1.8, Math.max(0.28, back * 0.6)), park, agent);
      return decision('holding_for_pass', 0, park, agent);
    }
    const partnerParked = Math.abs(oncoming.sNorm - plan.s) * length < 1.2 &&
      Math.abs(oncoming.lateralOffsetM - plan.parkOffset) < 0.23 && Math.abs(oncoming.speedMs) < 0.55;
    const near = gap <= halfLengths + 10;
    const offset = near ? clampToRoad(plan.passOffset) : 0;
    const actualGap = Math.abs(agent.lateralOffsetM - oncoming.lateralOffsetM) - halfWidths;
    const passable = partnerParked && actualGap >= SIDE_GAP_M - 0.01;
    const mayMove = gap > halfLengths + 2 || passable;
    return decision(passable ? 'passing_slowly' : 'signaling_conflict',
      !mayMove ? 0 : passable ? Math.min(agent.maxCruiseMs, 1.55) : approach, offset, agent);
  }
}
