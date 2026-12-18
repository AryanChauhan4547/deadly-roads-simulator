import type { VehicleCategory } from '../schemas/index.ts';

export const FIRING_TEXTURE_RPM = 1200;
export const FIRING_TEXTURE_RATE = 12_000;

const CYCLES = 73;
const CYLINDERS = 6;
// Two crank rotations per four-stroke cycle.
const CYCLE_FRAMES = 120 * FIRING_TEXTURE_RATE / FIRING_TEXTURE_RPM;
const INTERVAL = CYCLE_FRAMES / CYLINDERS;

interface FiringTone {
  seed: number;
  attacks: readonly number[];
  timingFrames: readonly number[];
  expansionS: number;
  casingHz: number;
  pipeHz: number;
  grit: number;
}

const TONES: Readonly<Record<VehicleCategory, FiringTone>> = {
  truck: {
    seed: 0x86ab1401,
    attacks: [1.00, 0.93, 1.07, 0.91, 1.035, 0.965],
    timingFrames: [0, -3, 2, -2, 1, 3],
    expansionS: 0.0049,
    casingHz: 205,
    pipeHz: 360,
    grit: 0.105,
  },
  bus: {
    seed: 0x584912a7,
    attacks: [0.965, 1.055, 0.985, 0.925, 1.035, 1.07],
    timingFrames: [-2, 1, -3, 2, 0, 1],
    expansionS: 0.0036,
    casingHz: 283,
    pipeHz: 491,
    grit: 0.064,
  },
};

function prng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * One bounded, seam-wrapped pressure texture per fictional engine.
 * Firing order remains evenly spaced on average. Mild individual cylinder
 * bias, combustion timing & cycle strength are deterministic, not a repeated
 * ideal waveform. The file-free PCM is generated once per category on demand.
 */
export function buildDieselFiringTexture(category: VehicleCategory): Float32Array<ArrayBuffer> {
  const tone = TONES[category];
  const sampleCount = CYCLES * CYCLE_FRAMES;
  const result = new Float32Array(sampleCount);
  const pressure = new Float32Array(Math.ceil(FIRING_TEXTURE_RATE * 0.0195));
  const textureEnvelope = new Float32Array(pressure.length);
  for (let i = 0; i < pressure.length; i++) {
    const t = i / FIRING_TEXTURE_RATE;
    const expansion = Math.exp(-t / tone.expansionS);
    const onset = 1 - Math.exp(-t / 0.00038);
    // Short pressure rise, a slower opposing pulse, and damped mechanical
    // ring. The quiet tail blends into the next cylinder rather than resetting.
    const ring = Math.sin(t * 2 * Math.PI * tone.casingHz) * Math.exp(-t / 0.0031);
    const pipe = Math.sin(t * 2 * Math.PI * tone.pipeHz) * Math.exp(-t / 0.00135);
    pressure[i] = onset * (expansion - 0.25 * Math.exp(-t / 0.0106) + 0.36 * ring + 0.19 * pipe);
    textureEnvelope[i] = onset * Math.exp(-t / 0.0021);
  }

  // Separate randomness for slow firing variation and the quiet internal texture.
  const cycleRandom = prng(tone.seed);
  const grainRandom = prng(tone.seed ^ 0xa1864d7b);
  for (let n = 0; n < CYCLES * CYLINDERS; n++) {
    const cylinder = n % CYLINDERS;
    const strength = tone.attacks[cylinder] * (0.893 + 0.214 * cycleRandom());
    // Place the loop seam between ignition attacks. The prior pulse wraps
    // naturally, so interpolation at a repitched boundary cannot click.
    const phase = n * INTERVAL + INTERVAL * 0.5 + tone.timingFrames[cylinder] + (cycleRandom() - 0.5) * 5;
    const start = Math.floor(phase);
    const subSample = phase - start;
    let grain = 0;
    for (let tap = 0; tap < pressure.length; tap++) {
      grain = grain * 0.63 + (grainRandom() * 2 - 1) * 0.37;
      const sample = strength * (pressure[tap] + tone.grit * grain * textureEnvelope[tap]);
      const at = (start + tap + sampleCount) % sampleCount;
      result[at] += sample * (1 - subSample);
      result[(at + 1) % sampleCount] += sample * subSample;
    }
  }

  let sum = 0;
  for (const sample of result) sum += sample;
  const mean = sum / sampleCount;
  let peak = 0;
  for (const sample of result) peak = Math.max(peak, Math.abs(sample - mean));
  const scale = 0.77 / Math.max(0.25, peak);
  for (let i = 0; i < result.length; i++) result[i] = (result[i] - mean) * scale;
  return result;
}
