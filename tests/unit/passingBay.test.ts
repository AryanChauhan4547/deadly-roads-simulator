import { expect, it } from 'vitest';
import { evaluateSingleLaneConflict, type NegotiableAgentState } from '../../src/ai/PassingBayNegotiator.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';

it('finishes backing into the turnout even after the lane widens', () => {
  const graph = createHimalayanRoadGraphSampler();
  const segment = graph.getGraph().segments[0];
  const bay = segment.passingBays[1];
  const segmentId = segment.id;
  const agent: NegotiableAgentState = {
    id: 'car', segmentId, sNorm: bay.sNorm - 6 / segment.lengthM, direction: -1,
    lengthM: 4, widthM: 1.9, speedMs: 2, maxCruiseMs: 9, lateralOffsetM: 0,
    targetLateralOffsetM: 0, state: 'reversing_to_bay', targetBayId: bay.id,
    targetBaySNorm: bay.sNorm, targetBaySegmentId: segmentId, targetBayWidthM: 7.2,
    targetBaySide: 'wall', braking: false, hazardLights: true, flashingHeadlights: true,
    hornActive: false, reversing: true, conflictAgeS: 3, clearWaitS: 0, splineHistory: [],
  };
  function decide(approachDistM: number) {
    const agentSample = graph.sampleSegment(segmentId, agent.sNorm);
    expect(agentSample.widthM).toBeGreaterThan(5);
    return evaluateSingleLaneConflict({
      agent, agentSample, segment, approachDistM,
      oncoming: { id: 'truck', isPlayer: true, segmentId, direction: 1,
        sNorm: agent.sNorm - approachDistM / segment.lengthM, speedMs: 5,
        lateralOffsetM: 0, inPassingBay: false, lengthM: 9 },
    });
  }
  expect(decide(18).reversing).toBe(true);
  agent.sNorm = bay.sNorm;
  const stop = decide(12);
  expect(stop.nextState).toBe('waiting_in_bay');
  agent.state = stop.nextState;
  agent.targetLateralOffsetM = stop.targetLateralOffsetM;
  expect(decide(-3).targetSpeedMs).toBe(0);
  expect(decide(-20).nextState).toBe('cruising');
});
