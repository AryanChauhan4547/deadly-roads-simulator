import type { CliffSide, SurfaceType, Vec3 } from './world.ts';

export interface RoadNode {
  id: string;
  name: string;
  position: Vec3;
  kind: 'terminal' | 'junction' | 'village' | 'waypoint' | 'passing_bay' | 'summit';
  elevationM: number;
}

export interface PassingBaySpec {
  id: string;
  segmentId: string;
  sNorm: number;
  side: 'wall' | 'valley';
  bayWidthM: number;
  lengthM: number;
}

export interface RoadSegment {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  name: string;
  isAlternateRoute: boolean;
  controlPoints: Vec3[];
  lengthM: number;
  widthMinM: number;
  widthMaxM: number;
  widthProfile: number[];
  surfaceProfile: Array<{ sStart: number; sEnd: number; surface: SurfaceType; fordDepthM?: number }>;
  cliffSide: CliffSide;
  /** Continuous extra width at evenly spaced chainages, cut into the inland wall only. */
  inlandShoulderProfileM?: number[];
  /** Legacy schema-v1 records; no longer authored or used as traffic rights of way. */
  passingBays: PassingBaySpec[];
  blindCornerZones: Array<{ sStart: number; sEnd: number }>;
  rockfallZoneIds: string[];
  allowTraffic: boolean;
}

export interface RoadGraphSpec {
  schemaVersion: 1;
  routeId: string;
  name: string;
  region: 'himalayas';
  totalMainLengthM: number;
  nodes: RoadNode[];
  segments: RoadSegment[];
}

export interface RoadSample {
  segmentId: string;
  sNorm: number;
  globalDistanceM: number;
  worldPos: Vec3;
  tangent: Vec3;
  right: Vec3;
  normal: Vec3;
  widthM: number;
  shelfOffsetM?: number;
  surface: SurfaceType;
  cliffSide: CliffSide;
  isPassingBay: boolean;
  activeBayId: string | null;
  slopeRad: number;
  gradientPct: number;
}

export interface IRoadGraphQuery {
  getGraph(): RoadGraphSpec;
  sampleSegment(segmentId: string, sNorm: number): RoadSample;
  findClosestSample(worldPos: Vec3, hintSegmentId?: string): RoadSample;
  findShortestRoute(
    fromSegmentId: string,
    toNodeId: string,
    blockedSegmentIds: ReadonlySet<string>,
  ): string[] | null;
  getConnectedSegments(nodeId: string): RoadSegment[];
}

export function validateRoadGraphSpec(graph: RoadGraphSpec): string[] {
  const errors: string[] = [];
  if (graph.schemaVersion !== 1) {
    errors.push(`Expected schemaVersion 1, got ${String(graph.schemaVersion)}`);
  }
  if (graph.totalMainLengthM < 5000) {
    errors.push(`totalMainLengthM (${graph.totalMainLengthM}) must be >= 5000`);
  }

  const nodeIds = new Set(graph.nodes.map((n) => n.id));
  for (const seg of graph.segments) {
    if (!nodeIds.has(seg.fromNodeId)) {
      errors.push(`Segment ${seg.id} references unknown fromNodeId ${seg.fromNodeId}`);
    }
    if (!nodeIds.has(seg.toNodeId)) {
      errors.push(`Segment ${seg.id} references unknown toNodeId ${seg.toNodeId}`);
    }
    if (seg.controlPoints.length < 4) {
      errors.push(`Segment ${seg.id} needs >= 4 controlPoints`);
    }
    if (seg.widthMinM < 2.8 || seg.widthMaxM > 4.5 || seg.widthMinM > seg.widthMaxM) {
      errors.push(
        `Segment ${seg.id} width bounds [${seg.widthMinM}, ${seg.widthMaxM}] violate [2.8, 4.5]`,
      );
    }
    for (let i = 0; i < seg.widthProfile.length; i++) {
      const w = seg.widthProfile[i];
      if (w < 2.8 || w > 4.5) {
        errors.push(`Segment ${seg.id} widthProfile[${i}]=${w} outside [2.8, 4.5]`);
      }
    }
    const shoulder = seg.inlandShoulderProfileM;
    if (shoulder !== undefined && (
      shoulder.length < 2 || shoulder[0] !== 0 || shoulder[shoulder.length - 1] !== 0 ||
      shoulder.some(w => !Number.isFinite(w) || w < 0 || w > 3.5) ||
      (seg.cliffSide !== 'left' && seg.cliffSide !== 'right' && shoulder.some(w => w > 0))
    )) {
      errors.push(`Segment ${seg.id} invalid inland shoulder profile; endpoints must be zero and extra width requires an inland wall`);
    }
    for (const band of seg.surfaceProfile) {
      if (band.fordDepthM !== undefined && (band.surface !== 'water_crossing'
        || !Number.isFinite(band.fordDepthM) || band.fordDepthM <= 0 || band.fordDepthM > 2)) {
        errors.push(`Segment ${seg.id} fordDepthM must be in (0, 2] on a water_crossing band`);
      }
    }
    for (const bay of seg.passingBays ?? []) {
      if (bay.segmentId !== seg.id) {
        errors.push(`PassingBay ${bay.id} segmentId mismatch (${bay.segmentId} vs ${seg.id})`);
      }
      if (bay.bayWidthM < 6.8 || bay.bayWidthM > 7.8) {
        errors.push(`PassingBay ${bay.id} bayWidthM=${bay.bayWidthM} outside [6.8, 7.8]`);
      }
      if (bay.sNorm <= 0 || bay.sNorm >= 1) {
        errors.push(`PassingBay ${bay.id} sNorm=${bay.sNorm} must be inside (0, 1)`);
      }
    }
  }
  return errors;
}
