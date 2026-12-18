import { afterEach, describe, expect, it, vi } from 'vitest';
import { FixedTimestepLoop, MAX_SUBSTEPS_PER_FRAME } from '../../src/engine/FixedTimestepLoop.ts';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function fakeRefreshLoop() {
  let callback: FrameRequestCallback = () => {};
  vi.spyOn(performance, 'now').mockReturnValue(100);
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => { callback = next; return 1; });
  return (timeMs: number) => callback(100 + timeMs);
}

describe('30 and 60 fps frame pacing', () => {
  it.each([60, 75, 120, 144])('keeps a 30 fps average on a %d Hz display', (hz) => {
    const refresh = fakeRefreshLoop();
    const render = vi.fn();
    new FixedTimestepLoop(30).start(vi.fn(), render);
    for (let i = 1; i <= hz * 10; i++) refresh(i * 1000 / hz);
    expect(render).toHaveBeenCalledTimes(300);
  });

  it.each([60, 75, 120, 144])('caps rendering at 60 fps on a %d Hz display', (hz) => {
    const refresh = fakeRefreshLoop();
    const render = vi.fn();
    new FixedTimestepLoop(60).start(vi.fn(), render);
    for (let i = 1; i <= hz * 10; i++) refresh(i * 1000 / hz);
    expect(render).toHaveBeenCalledTimes(600);
  });

  it('does not flush a burst of renders or physics ticks after a stall', () => {
    const refresh = fakeRefreshLoop();
    const render = vi.fn();
    const tick = vi.fn();
    new FixedTimestepLoop(30).start(tick, render);
    refresh(1000);
    refresh(1010);
    expect(render).toHaveBeenCalledTimes(1);
    expect(tick).toHaveBeenCalledTimes(MAX_SUBSTEPS_PER_FRAME);
  });
});
