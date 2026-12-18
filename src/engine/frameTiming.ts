import type { FramePacingTelemetry } from '../schemas/index.ts';

const roundMs = (value: number) => Math.round(value * 100) / 100;

/** Summarize actual frame intervals; this is not GPU timing or a VSync counter. */
export function summarizeFramePacing(
  frameIntervalsMs: readonly number[],
  targetFrameMs: number,
): FramePacingTelemetry | null {
  if (!Number.isFinite(targetFrameMs) || targetFrameMs <= 0) return null;
  const samples = frameIntervalsMs.filter(ms => Number.isFinite(ms) && ms > 0).sort((a, b) => a - b);
  if (!samples.length) return null;
  const percentile = (p: number) => roundMs(samples[Math.ceil(p * samples.length) - 1]);
  // Allow 1 ms for rAF timestamp/VSync jitter. Count every larger overrun.
  return {
    sampleCount: samples.length,
    targetMs: roundMs(targetFrameMs),
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
    worstMs: roundMs(samples[samples.length - 1]),
    overBudgetFrames: samples.filter(ms => ms > targetFrameMs + 1).length,
    hitchFrames: samples.filter(ms => ms > 50).length,
  };
}
