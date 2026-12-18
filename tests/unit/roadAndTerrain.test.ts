import { describe, expect, it } from 'vitest';
import {
  createHimalayanRoadGraphSampler,
  RoadGraphSampler,
} from '../../src/world/RoadGraphSampler.ts';
import canonicalRoute from '../../src/schemas/data/himalayan_route.json';
import { MountainHeightField } from '../../src/world/MountainHeightField.ts';

describe('RoadGraphSampler & MountainHeightField (Himalayan Corridor)', () => {
  const sampler = createHimalayanRoadGraphSampler();
  const heightField = new MountainHeightField(sampler);

  it('defines a continuous Himalayan main corridor exceeding 5,000 m', () => {
    expect(sampler.getTotalMainLengthM()).toBeGreaterThan(5000);

    const graph = sampler.getGraph();
    const mainSegments = graph.segments.filter((s) => !s.isAlternateRoute);
    const actualMainLength = mainSegments.reduce(
      (sum, seg) => sum + sampler.getSegmentActualLengthM(seg.id),
      0,
    );
    expect(actualMainLength).toBeGreaterThan(5000);
    expect(graph.nodes[0].id).toBe('node-baltal-depot');
    expect(graph.nodes[graph.nodes.length - 1].id).toBe('node-summit-village');
  });

  const graph = sampler.getGraph();
  const baseSampler = new RoadGraphSampler({
    ...graph,
    segments: graph.segments.map(s => ({ ...s, inlandShoulderProfileM: undefined })),
  });

  it('has no authored passing bays or turnout POIs on the playable corridor', () => {
    expect(canonicalRoute.segments.some(s => 'passingBays' in s)).toBe(false);
    expect(canonicalRoute.nodes.some(n => n.kind === 'passing_bay' || /turnout/i.test(n.name))).toBe(false);
    for (const seg of graph.segments) {
      expect(seg.passingBays).toEqual([]); // legacy readers may still inspect the normalized shape
      expect(sampler.getAllSegmentSamples(seg.id).some(s => s.isPassingBay || s.activeBayId !== null)).toBe(false);
    }
  });

  it('keeps most of the route single-file; natural shoulders never extend a cliff edge', () => {
    let narrow = 0, total = 0, longestRoomM = 0, leftAndRight = new Set<string>();
    for (const seg of graph.segments) {
      let runM = 0;
      const samples = sampler.getAllSegmentSamples(seg.id);
      const stepM = sampler.getSegmentActualLengthM(seg.id) / (samples.length - 1);
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i], base = baseSampler.getAllSegmentSamples(seg.id)[i];
        const offset = s.shelfOffsetM ?? 0, extra = s.widthM - base.widthM;
        expect(base.widthM).toBeGreaterThanOrEqual(2.8);
        expect(base.widthM).toBeLessThanOrEqual(4.5);
        expect(extra).toBeGreaterThanOrEqual(0);
        expect(s.widthM).toBeLessThanOrEqual(7.8);
        if (s.cliffSide === 'right') expect(offset + s.widthM / 2).toBeCloseTo(base.widthM / 2, 7);
        else if (s.cliffSide === 'left') expect(offset - s.widthM / 2).toBeCloseTo(-base.widthM / 2, 7);
        else { expect(extra).toBe(0); expect(Math.abs(offset)).toBe(0); }
        if (s.widthM >= 6) {
          leftAndRight.add(s.cliffSide);
          runM += stepM;
          longestRoomM = Math.max(longestRoomM, runM);
        } else runM = 0;
        if (s.widthM <= 4.5) narrow++;
        total++;
      }
    }
    expect(narrow / total).toBeGreaterThan(0.60);
    expect(longestRoomM).toBeGreaterThan(30);
    expect(leftAndRight).toEqual(new Set(['left', 'right']));
  });

  it('rejects shoulders beyond both cliff edges, bad widths and discontinuous segment joins', () => {
    const withProfile = (id: string, profile: number[]) => () => new RoadGraphSampler({
      ...graph, segments: graph.segments.map(s => s.id === id ? { ...s, inlandShoulderProfileM: profile } : s),
    });
    expect(withProfile('seg-main-05', [0, 1, 0])).toThrow(/inland shoulder/);
    for (const p of [[0, NaN, 0], [0, -1, 0], [0, 4, 0], [0, 1, 2], [0]])
      expect(withProfile('seg-main-01', p)).toThrow(/inland shoulder/);
  });

  it('places solid road under an inland shoulder on either hand while the outer lip still drops', () => {
    for (const [segId, at] of [['seg-main-01', 21 / 26], ['seg-alt-ridge', 11 / 22]] as const) {
      const s = sampler.sampleSegment(segId, at);
      const base = baseSampler.sampleSegment(segId, at);
      const outward = s.cliffSide === 'right' ? 1 : -1, extra = s.widthM - base.widthM;
      expect(extra).toBeGreaterThan(2);
      const pos = (lat: number) => ({
        x: s.worldPos.x + lat * s.right.x, y: s.worldPos.y, z: s.worldPos.z + lat * s.right.z,
      });
      const inside = pos(-outward * (base.widthM / 2 + extra * 0.55));
      const top = heightField.sampleSurfaceInfo(inside.x, inside.z);
      expect(top.isRoad).toBe(true);
      expect(Math.abs(top.height - inside.y)).toBeLessThan(0.7);
      const out = pos(outward * (base.widthM / 2 + 5));
      const lower = heightField.sampleSurfaceInfo(out.x, out.z);
      expect(lower.isRoad).toBe(false);
      expect(lower.height).toBeLessThan(out.y - 5);
      expect(sampler.computeCliffEdgeDistance(out, s).isOffCliffEdge).toBe(true);
    }
  });

  it('routes via seg-alt-ridge when seg-main-02 is blocked and returns null when dead-end seg-main-04 is blocked', () => {
    const normalRoute = sampler.findShortestRoute(
      'seg-main-01',
      'node-summit-village',
      new Set<string>(),
    );
    expect(normalRoute).not.toBeNull();
    expect(normalRoute).toContain('seg-main-02');
    expect(normalRoute).not.toContain('seg-alt-ridge');

    const bypassRoute = sampler.findShortestRoute(
      'seg-main-01',
      'node-summit-village',
      new Set<string>(['seg-main-02']),
    );
    expect(bypassRoute).not.toBeNull();
    expect(bypassRoute).toContain('seg-alt-ridge');
    expect(bypassRoute).not.toContain('seg-main-02');
    expect(bypassRoute).toEqual([
      'seg-main-01',
      'seg-alt-ridge',
      'seg-main-03',
      'seg-main-04',
      'seg-main-05',
    ]);

    const deadEndRoute = sampler.findShortestRoute(
      'seg-main-03',
      'node-summit-village',
      new Set<string>(['seg-main-04']),
    );
    expect(deadEndRoute).toBeNull();
  });

  it('carves sheer valley dropoffs off-road with zero guardrails or invisible barriers', () => {
    // The centreline remains the driving reference, not the shifted shelf centre.
    const sample = sampler.sampleSegment('seg-main-02', 0.5);
    expect(sample.cliffSide).toBe('right');
    expect(sample.isPassingBay).toBe(false);

    const onRoadSurface = heightField.sampleSurfaceInfo(sample.worldPos.x, sample.worldPos.z);
    expect(onRoadSurface.isRoad).toBe(true);
    expect(Math.abs(onRoadSurface.height - sample.worldPos.y)).toBeLessThan(0.5);

    const offCliffPos = (lateralM: number) => ({
      x: sample.worldPos.x + sample.right.x * lateralM,
      y: sample.worldPos.y,
      z: sample.worldPos.z + sample.right.z * lateralM,
    });

    const halfWidth = sample.widthM * 0.5;
    const nearEdgeOut = offCliffPos(halfWidth + 4);
    const midDropOut = offCliffPos(halfWidth + 12);
    const deepValleyOut = offCliffPos(halfWidth + 30);

    const infoNear = heightField.sampleSurfaceInfo(nearEdgeOut.x, nearEdgeOut.z);
    const infoMid = heightField.sampleSurfaceInfo(midDropOut.x, midDropOut.z);
    const infoDeep = heightField.sampleSurfaceInfo(deepValleyOut.x, deepValleyOut.z);

    expect(infoNear.isRoad).toBe(false);
    expect(infoMid.isRoad).toBe(false);
    expect(infoDeep.isRoad).toBe(false);

    // Terrain drops steeply below road elevation with no lip, wall, or barrier
    expect(infoNear.height).toBeLessThan(sample.worldPos.y - 4);
    expect(infoMid.height).toBeLessThan(infoNear.height - 15);
    expect(infoDeep.height).toBeLessThan(sample.worldPos.y - 60);

    // Cliff edge query confirms vehicle past road width is immediately off cliff
    const cliffCheck = sampler.computeCliffEdgeDistance(nearEdgeOut, sample);
    expect(cliffCheck.cliffEdgeDistM).toBeLessThan(0);
    expect(cliffCheck.isOffCliffEdge).toBe(true);

    // Inner mountain wall side (-right) rises above road height
    const innerWallPos = offCliffPos(-(halfWidth + 8));
    const innerInfo = heightField.sampleSurfaceInfo(innerWallPos.x, innerWallPos.z);
    expect(innerInfo.isRoad).toBe(false);
    expect(innerInfo.height).toBeGreaterThan(sample.worldPos.y + 4);
  });

  it('exposes mountain water crossings on seg-main-01 and seg-main-05', () => {
    const crossings = heightField.getWaterCrossings();
    expect(crossings.length).toBe(2);

    for (const ford of crossings) {
      const q = heightField.getWaterCrossingAt(ford.centerWorldPos);
      expect(q.inWater).toBe(true);
      expect(q.depthM).toBeGreaterThanOrEqual(0.35);
      expect(q.depthM).toBeLessThanOrEqual(0.55);
    }

    const drySpot = sampler.sampleSegment('seg-main-02', 0.5).worldPos;
    expect(heightField.getWaterCrossingAt(drySpot).inWater).toBe(false);
  });

  it('validates custom RoadGraphSampler construction rejects invalid specs', () => {
    const valid = sampler.getGraph();
    expect(() => new RoadGraphSampler(valid)).not.toThrow();
    expect(() =>
      new RoadGraphSampler({
        ...valid,
        totalMainLengthM: 1200,
      }),
    ).toThrow(/totalMainLengthM/);
  });
});
