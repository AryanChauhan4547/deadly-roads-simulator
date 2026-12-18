import { describe, expect, it } from 'vitest';
import { summarizeFramePacing } from '../../src/engine/frameTiming.ts';

describe('frame pacing telemetry', () => {
  it('reports no sample when nothing has been measured', () => {
    expect(summarizeFramePacing([NaN, Infinity, -1, 0], 1000 / 60)).toBeNull();
  });

  it('exposes a long hitch that an average or p95 would hide', () => {
    const frames = [...Array<number>(119).fill(1000 / 60), 340.17];
    expect(summarizeFramePacing(frames, 1000 / 60)).toEqual({
      sampleCount: 120, targetMs: 16.67, p50Ms: 16.67, p95Ms: 16.67, p99Ms: 16.67,
      worstMs: 340.17, overBudgetFrames: 1, hitchFrames: 1,
    });
    expect(frames[frames.length - 1]).toBe(340.17);
  });

  it('applies the selected budget, tolerates timestamp jitter and reports hitches separately', () => {
    const frames = [16.7, 17, 18, 33.4, 52];
    expect(summarizeFramePacing(frames, 1000 / 60)?.overBudgetFrames).toBe(3);
    expect(summarizeFramePacing(frames, 1000 / 30)).toMatchObject({
      overBudgetFrames: 1, hitchFrames: 1, targetMs: 33.33,
    });
  });
});
