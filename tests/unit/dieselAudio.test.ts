import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDieselFiringTexture, FIRING_TEXTURE_RATE, FIRING_TEXTURE_RPM } from '../../src/audio/dieselFiringTexture.ts';
import { ProceduralAudioEngine } from '../../src/audio/ProceduralAudioEngine.ts';
import { createDieselTargets, MechanicalEdgeDetector, updateDieselTargets } from '../../src/audio/dieselAudio.ts';
import { createDefaultVehicleDamageState, type VehicleTelemetry } from '../../src/schemas/index.ts';

const powertrain = {
  driveDemand: 0, serviceBrakeDemand: 0, combustionTorqueNm: 0,
  tractiveEngineTorqueNm: 0, retarderEngineTorqueNm: 0, ratedTorqueNm: 2150,
};
const controls = { gear: 1, handbrake: false, airPressurePsi: 120, powertrain };
const telemetry = {
  ...controls,
  category: 'truck', rpm: 650, throttle: 0, fuelPct: 100,
  speedKmh: 0, hornActive: false, retarderActive: false, currentSurface: 'gravel',
  damage: createDefaultVehicleDamageState(),
} satisfies Partial<VehicleTelemetry>;

describe('procedural diesel controls', () => {
  it('locks firing rate to RPM and separates equal-RPM load from lift using measured torque', () => {
    const d = createDieselTargets();
    updateDieselTargets(d, telemetry, 'cab');
    expect(d.firingHz).toBe(32.5);
    expect(d.blockHz).toBe(16.25);
    const rev = { ...telemetry, rpm: 1800, throttle: 0.95 };
    updateDieselTargets(d, rev, 'cab');
    const lift = { ...d };
    expect(lift.retarderGain).toBe(0);
    const reversePull = {
      ...rev, throttle: 0, gear: -1,
      powertrain: { ...powertrain, driveDemand: 0.75, combustionTorqueNm: 1590, tractiveEngineTorqueNm: 1320 },
    };
    updateDieselTargets(d, reversePull, 'cab');
    expect(d.firingHz).toBe(90);
    expect(d.firingHz).toBe(lift.firingHz);
    expect(d.turboGain).toBeGreaterThan(lift.turboGain);
    expect(d.outputGain).toBeGreaterThan(lift.outputGain);
    expect(d.cutoffHz).toBeGreaterThan(lift.cutoffHz);
    expect(d.pulseBlend).toBeGreaterThan(lift.pulseBlend);
    expect(d.retarderGain).toBe(0);

    updateDieselTargets(d, {
      ...rev, powertrain: { ...powertrain, retarderEngineTorqueNm: 1200 },
    }, 'cab');
    expect(d.firingHz).toBe(lift.firingHz);
    expect(d.retarderGain).toBeGreaterThan(0);
    expect(d.retarderGain).toBeLessThanOrEqual(0.11);
  });

  it('attenuates the rear-engined bus in its cab without changing firing pitch', () => {
    const d = createDieselTargets();
    const bus = { ...telemetry, category: 'bus', rpm: 1650, throttle: 0.6 } as const;
    updateDieselTargets(d, bus, 'chase');
    const chase = { ...d };
    updateDieselTargets(d, bus, 'cab');
    expect(d.firingHz).toBe(chase.firingHz);
    expect(d.turboSpool).toBe(chase.turboSpool);
    expect(d.cutoffHz).toBeLessThan(chase.cutoffHz * 0.60);
    expect(d.outputGain).toBeLessThan(chase.outputGain * 0.72);
    const busCab = { ...d };
    updateDieselTargets(d, { ...bus, category: 'truck' }, 'cab');
    expect(d.firingHz).toBe(busCab.firingHz);
    expect(d.blockResonanceHz).not.toBe(busCab.blockResonanceHz);
    expect(d.exhaustResonanceHz).not.toBe(busCab.exhaustResonanceHz);
  });

  it('does not synthesize an idling combustion engine from zero fuel or a bad RPM sample', () => {
    const d = createDieselTargets();
    for (const sample of [{ ...telemetry, fuelPct: 0 }, { ...telemetry, rpm: NaN }]) {
      updateDieselTargets(d, sample, 'chase');
      expect(d.outputGain).toBe(0);
      expect(d.turboGain).toBe(0);
      expect(Object.values(d).every(Number.isFinite)).toBe(true);
    }
  });

  it('latches a gradually released pedal, once, scaled by air pressure', () => {
    const edges = new MechanicalEdgeDetector();
    const release = (airPressurePsi: number) => {
      for (const brake of [0.65, 0.32, 0.19, 0.10]) {
        edges.update({ ...controls, powertrain: { ...powertrain, serviceBrakeDemand: brake }, airPressurePsi });
        expect(edges.output.airRelease).toBe(0);
      }
      edges.update({ ...controls, powertrain: { ...powertrain, serviceBrakeDemand: 0.07 }, airPressurePsi });
      const amount = edges.output.airRelease;
      edges.update({ ...controls, airPressurePsi });
      expect(edges.output.airRelease).toBe(0);
      return amount;
    };
    const full = release(120);
    expect(full).toBeCloseTo(0.66);
    expect(release(55)).toBeLessThan(full / 2);
    expect(release(8)).toBe(0);
    edges.update({ ...controls, handbrake: true });
    expect(edges.output.airRelease).toBeCloseTo(0.88);
    edges.update({ ...controls, handbrake: true });
    expect(edges.output.airRelease).toBe(0);
  });

  it('never generates a gear click when spawning, staying put or selecting direction', () => {
    const edges = new MechanicalEdgeDetector();
    for (const gear of [2, 2, 0, -1, -1, 1, 1]) {
      edges.update({ ...controls, gear });
      expect(edges.output.forwardShift).toBe(false);
    }
    edges.update({ ...controls, gear: 2 });
    expect(edges.output.forwardShift).toBe(true);
    edges.update({ ...controls, gear: 1 });
    expect(edges.output.forwardShift).toBe(true);
    edges.reset();
    edges.update({ ...controls, gear: 3, handbrake: true });
    expect(edges.output).toEqual({ forwardShift: false, airRelease: 0 });
  });
});

describe('original PCM firing texture', () => {
  it('is bounded, reproducible and neither cylinder-periodic nor shared by both rigs', () => {
    const truck = buildDieselFiringTexture('truck');
    const bus = buildDieselFiringTexture('bus');
    expect(truck).toEqual(buildDieselFiringTexture('truck'));
    const cycle = 120 * FIRING_TEXTURE_RATE / FIRING_TEXTURE_RPM;
    expect(truck.length).toBe(73 * cycle);
    const mean = (xs: Float32Array) => xs.reduce((acc, x) => acc + x, 0) / xs.length;
    const rmsDifference = (xs: Float32Array, ys: Float32Array, lag = 0) => {
      let e = 0;
      for (let i = 0; i < xs.length - lag; i++) e += (xs[i] - ys[i + lag]) ** 2;
      return Math.sqrt(e / (xs.length - lag));
    };
    for (const shape of [truck, bus]) {
      expect(Math.abs(mean(shape))).toBeLessThan(0.00001);
      expect(shape.every(v => Number.isFinite(v) && Math.abs(v) < 0.771)).toBe(true);
      expect(rmsDifference(shape, shape, cycle)).toBeGreaterThan(0.015);
      expect(rmsDifference(shape, shape, cycle / 6)).toBeGreaterThan(0.020);
      expect(Math.abs(shape.at(-1)! - shape[0])).toBeLessThan(0.08);
    }
    expect(rmsDifference(truck, bus)).toBeGreaterThan(0.04);
  });
});

class Param {
  setValueAtTime = vi.fn();
  setTargetAtTime = vi.fn();
  exponentialRampToValueAtTime = vi.fn();
}
class NodeStub {
  gain = new Param();
  frequency = new Param();
  Q = new Param();
  connect = vi.fn((destination: NodeStub) => destination);
  disconnect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
  playbackRate = new Param();
  onended: (() => void) | null = null;
}
class ContextStub {
  static instances: ContextStub[] = [];
  oscillators: NodeStub[] = [];
  sources: NodeStub[] = [];
  gains: NodeStub[] = [];
  filters: NodeStub[] = [];
  destination = new NodeStub();
  currentTime = 1;
  sampleRate = 10;
  state: AudioContextState = 'running';
  resume = vi.fn(async () => { this.state = 'running'; });
  close = vi.fn(async () => { this.state = 'closed'; });
  createWaveShaper = () => new NodeStub();
  createBiquadFilter = () => this.add(this.filters);
  createGain = () => this.add(this.gains);
  createOscillator = () => this.add(this.oscillators);
  createBufferSource = () => this.add(this.sources);
  createBuffer = vi.fn((_channels: number, length: number, _rate: number) => {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  });
  add(list: NodeStub[]) { const node = new NodeStub(); list.push(node); return node; }
  constructor() { ContextStub.instances.push(this); }
}

describe('mechanical WebAudio graph lifecycle', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    ContextStub.instances.length = 0;
  });

  it('does not build a graph after disposal races a pending browser resume', async () => {
    let finish = () => {};
    class SuspendedContext extends ContextStub {
      state: AudioContextState = 'suspended';
      resume = vi.fn(() => new Promise<void>(resolve => {
        finish = () => { this.state = 'running'; resolve(); };
      }));
    }
    vi.stubGlobal('AudioContext', SuspendedContext);
    const audio = new ProceduralAudioEngine();
    const pending = audio.unlock();
    const ctx = ContextStub.instances[0];
    audio.dispose();
    finish();
    await pending;
    expect(ctx.close).toHaveBeenCalledOnce();
    expect(ctx.oscillators).toHaveLength(0);
  });

  it('creates only after unlock, schedules limited transient nodes, suppresses muted events and disconnects on end', async () => {
    vi.stubGlobal('AudioContext', ContextStub);
    const audio = new ProceduralAudioEngine();
    const update = (patch: Partial<VehicleTelemetry> = {}) =>
      audio.update({ ...telemetry, ...patch } as VehicleTelemetry, 'clear', 1 / 120, 'cab');
    update();
    expect(ContextStub.instances).toHaveLength(0);
    await audio.unlock();
    const ctx = ContextStub.instances[0];
    expect(ctx.oscillators).toHaveLength(5);
    expect(ctx.sources).toHaveLength(3);

    expect(ctx.sources[1].start).toHaveBeenCalledWith(1, 0.71);
    expect(ctx.sources[2].start).toHaveBeenCalledWith(1, 1.37);
    update();
    expect(ctx.sources).toHaveLength(4);
    expect(ctx.createBuffer).toHaveBeenLastCalledWith(1, 87600, FIRING_TEXTURE_RATE);
    update({ gear: 2 });
    expect(ctx.sources).toHaveLength(5);
    expect(ctx.sources[4].stop).toHaveBeenCalledWith(1.09);
    // Multiple simulation steps at one timestamp do not spray new targets.
    expect(ctx.oscillators[0].frequency.setTargetAtTime).toHaveBeenCalledTimes(1);
    update({ gear: 3 });
    expect(ctx.sources).toHaveLength(5);
    const gear = ctx.sources[4];
    gear.onended?.();
    expect(gear.disconnect).toHaveBeenCalledOnce();
    expect(gear.onended).toBeNull();

    ctx.currentTime = 1.45;
    update({ gear: 3, powertrain: { ...powertrain, serviceBrakeDemand: 0.6 } });
    update({ gear: 3, powertrain: { ...powertrain, serviceBrakeDemand: 0.15 } });
    update({ gear: 3 });
    expect(ctx.sources).toHaveLength(6);
    expect(ctx.sources[5].stop.mock.calls[0][0]).toBeCloseTo(1.81);

    audio.setMuted(true);
    ctx.currentTime = 2;
    update({ gear: 4 });
    expect(ctx.sources).toHaveLength(6);
    audio.setMuted(false);
    update({ gear: 4 });
    expect(ctx.sources).toHaveLength(6);

    audio.resetVehicleState();
    ctx.currentTime = 3;
    update({ gear: 2, handbrake: true });
    expect(ctx.sources).toHaveLength(6);

    ctx.currentTime = 3.5;
    update({ category: 'bus', gear: 2, handbrake: true });
    expect(ctx.sources).toHaveLength(7);
    expect(ctx.sources[3].stop.mock.calls[0][0]).toBeCloseTo(3.575);
    ctx.sources[3].onended?.();
    expect(ctx.sources[3].disconnect).toHaveBeenCalledOnce();
    ctx.currentTime = 4;
    update({ category: 'truck', gear: 2, handbrake: true });
    // World bed plus just two bounded PCM buffers cached by engine category.
    expect(ctx.createBuffer).toHaveBeenCalledTimes(3);
    expect(ctx.sources[6].stop.mock.calls[0][0]).toBeCloseTo(4.075);
    ctx.currentTime = 4.025;
    update({ category: 'bus', gear: 2, handbrake: true });
    expect(ctx.sources[6].stop.mock.calls[1][0]).toBeCloseTo(4.025);
    expect(ctx.createBuffer).toHaveBeenCalledTimes(3);

    audio.dispose();
    await audio.unlock();
    expect(ctx.close).toHaveBeenCalledOnce();
    expect(ctx.oscillators.every(node => node.stop.mock.calls.length === 1)).toBe(true);
    expect(ContextStub.instances).toHaveLength(1);
  });
});
