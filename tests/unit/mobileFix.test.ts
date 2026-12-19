import { describe, expect, it } from 'vitest';
import { detectInitialPreset, isMobileDevice } from '../../src/engine/adaptiveQuality.ts';
import { InputManager } from '../../src/engine/InputManager.ts';
import { DEFAULT_ACCESSIBILITY_SETTINGS } from '../../src/schemas/index.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';
describe('mobile fix', () => {
  it('detects iPhone and starts Low (smooth tier)', () => {
    expect(isMobileDevice({ userAgent: IPHONE })).toBe(true);
    expect(detectInitialPreset({ userAgent: IPHONE })).toBe('Low');
    expect(isMobileDevice({ userAgent: 'Mozilla/5.0 (Macintosh) Safari', maxTouchPoints: 0 })).toBe(false);
    expect(isMobileDevice({ userAgent: 'Mozilla/5.0 (Macintosh) Safari', maxTouchPoints: 5 })).toBe(true);
  });
  it('touch gas+steer simultaneously reach vehicle input', () => {
    const im = new InputManager();
    im.setTouchInput({ throttle: 1, brake: 0, steer: -1, horn: false });
    const s = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(s.throttle).toBe(1); expect(s.steer).toBeLessThan(-0.5);
    im.setTouchInput({ throttle: 0, brake: 1, steer: 0.5, horn: false });
    const s2 = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(s2.brake).toBe(1); expect(s2.steer).toBeGreaterThan(0.2);
    im.dispose();
  });
});
