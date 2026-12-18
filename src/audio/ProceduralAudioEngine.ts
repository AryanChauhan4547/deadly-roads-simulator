import type { CameraMode, SurfaceType, VehicleCategory, VehicleTelemetry, WeatherId } from '../schemas/index.ts';
import { createDieselTargets, MechanicalEdgeDetector, updateDieselTargets } from './dieselAudio.ts';
import { buildDieselFiringTexture, FIRING_TEXTURE_RATE, FIRING_TEXTURE_RPM } from './dieselFiringTexture.ts';

interface FiringVoice {
  category: VehicleCategory;
  source: AudioBufferSourceNode;
  fade: GainNode;
}

function createDieselCurve(amount = 18): Float32Array<ArrayBuffer> {
  const samples = 256;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Diesel engine nodes
  private engineSubOsc: OscillatorNode | null = null;
  private firingVoice: FiringVoice | null = null;
  private fadingFiringVoice: FiringVoice | null = null;
  private readonly firingBuffers = new Map<VehicleCategory, AudioBuffer>();
  private engineFilter: BiquadFilterNode | null = null;
  private engineBlockResonance: BiquadFilterNode | null = null;
  private engineExhaustResonance: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private enginePulseMix: GainNode | null = null;
  private engineBlockMix: GainNode | null = null;
  private readonly diesel = createDieselTargets();

  // Turbo whistle nodes
  private turboOsc: OscillatorNode | null = null;
  private turboFilter: BiquadFilterNode | null = null;
  private turboGain: GainNode | null = null;

  // Retarder / exhaust brake growl
  private retarderFilter: BiquadFilterNode | null = null;
  private retarderGain: GainNode | null = null;

  // Dual-tone mountain air horn
  private hornOscA: OscillatorNode | null = null;
  private hornOscB: OscillatorNode | null = null;
  private hornFilter: BiquadFilterNode | null = null;
  private hornGain: GainNode | null = null;

  // Low-air warning chime
  private chimeOsc: OscillatorNode | null = null;
  private chimeGain: GainNode | null = null;

  // Noise buffer & continuous ambient/surface beds
  private noiseBuffer: AudioBuffer | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  private rainSource: AudioBufferSourceNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;

  private tireSource: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  private initialized = false;
  private disposed = false;
  private muted = false;
  private masterVolume = 0.72;
  private hornActive = false;

  // Edge detectors & timers
  private readonly mechanicalEdges = new MechanicalEdgeDetector();
  private lastHissAtS = -Infinity;
  private lastShiftAtS = -Infinity;
  private lastMixAtS = -Infinity;
  private pendingMixDtS = 0;
  private lastImpactAtMs = 0;
  private lastRockfallAtMs = 0;
  private sputterPhase = 0;
  private chimePhase = 0;

  private readonly unlockHandlerBound: () => void;

  constructor() {
    this.unlockHandlerBound = () => {
      void this.unlock();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.unlockHandlerBound, { passive: true });
      window.addEventListener('keydown', this.unlockHandlerBound, { passive: true });
      window.addEventListener('touchstart', this.unlockHandlerBound, { passive: true });
    }
  }

  public async unlock(): Promise<void> {
    if (typeof window === 'undefined' || this.disposed) return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();
    }

    const ctx = this.ctx;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return;
      }
    }

    if (!this.disposed && this.ctx === ctx && !this.initialized && ctx.state === 'running') {
      this.buildGraph(ctx);
      this.initialized = true;
    }
  }

  private buildGraph(ctx: AudioContext): void {
    const now = ctx.currentTime;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.masterVolume, now);
    this.masterGain.connect(ctx.destination);

    // 2-second pink/white noise buffer for wind, rain, tires, air-brake hiss, and impacts
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 2;
    this.noiseBuffer = ctx.createBuffer(1, length, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.1848) * 0.18));
    }

    // One continuously running block order; the firing texture is a bounded
    // file-free PCM source lazily started for the active engine category.
    this.engineSubOsc = ctx.createOscillator();
    this.engineSubOsc.type = 'triangle';
    this.engineSubOsc.frequency.setValueAtTime(16.25, now);

    this.enginePulseMix = ctx.createGain();
    this.engineBlockMix = ctx.createGain();
    this.enginePulseMix.gain.setValueAtTime(0.56, now);
    this.engineBlockMix.gain.setValueAtTime(0.24, now);

    const shaper = ctx.createWaveShaper();
    shaper.curve = createDieselCurve(11);
    shaper.oversample = '2x';

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.setValueAtTime(180, now);
    this.engineFilter.Q.setValueAtTime(0.72, now);

    this.engineBlockResonance = ctx.createBiquadFilter();
    this.engineBlockResonance.type = 'peaking';
    this.engineBlockResonance.Q.setValueAtTime(0.92, now);
    this.engineExhaustResonance = ctx.createBiquadFilter();
    this.engineExhaustResonance.type = 'peaking';
    this.engineExhaustResonance.Q.setValueAtTime(1.12, now);
    this.engineGain = ctx.createGain();
    this.engineGain.gain.setValueAtTime(0, now);

    this.engineSubOsc.connect(this.engineBlockMix).connect(shaper);
    this.enginePulseMix.connect(shaper);
    shaper.connect(this.engineBlockResonance).connect(this.engineExhaustResonance).connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.masterGain);
    this.engineSubOsc.start(now);

    // 2. Turbocharger spool whistle
    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.setValueAtTime(1450, now);

    this.turboFilter = ctx.createBiquadFilter();
    this.turboFilter.type = 'bandpass';
    this.turboFilter.frequency.setValueAtTime(1900, now);
    this.turboFilter.Q.setValueAtTime(4.5, now);

    this.turboGain = ctx.createGain();
    this.turboGain.gain.setValueAtTime(0, now);

    this.turboOsc.connect(this.turboFilter);
    this.turboFilter.connect(this.turboGain);
    this.turboGain.connect(this.masterGain);
    this.turboOsc.start(now);

    // Overrun: a differently filtered path through the real pressure pulses,
    // not a square tone triggered by an on/off button.
    this.retarderFilter = ctx.createBiquadFilter();
    this.retarderFilter.type = 'bandpass';
    this.retarderFilter.frequency.setValueAtTime(190, now);
    this.retarderFilter.Q.setValueAtTime(1.1, now);
    this.retarderGain = ctx.createGain();
    this.retarderGain.gain.setValueAtTime(0, now);
    this.enginePulseMix.connect(this.retarderFilter).connect(this.retarderGain).connect(this.masterGain);

    // 4. Dual-tone Himalayan air horn (Ab3 + C4)
    this.hornOscA = ctx.createOscillator();
    this.hornOscA.type = 'sawtooth';
    this.hornOscA.frequency.setValueAtTime(207.65, now);

    this.hornOscB = ctx.createOscillator();
    this.hornOscB.type = 'sawtooth';
    this.hornOscB.frequency.setValueAtTime(261.63, now);

    this.hornFilter = ctx.createBiquadFilter();
    this.hornFilter.type = 'lowpass';
    this.hornFilter.frequency.setValueAtTime(1550, now);
    this.hornFilter.Q.setValueAtTime(2.2, now);

    this.hornGain = ctx.createGain();
    this.hornGain.gain.setValueAtTime(0, now);

    this.hornOscA.connect(this.hornFilter);
    this.hornOscB.connect(this.hornFilter);
    this.hornFilter.connect(this.hornGain);
    this.hornGain.connect(this.masterGain);

    this.hornOscA.start(now);
    this.hornOscB.start(now);

    // 5. Low-air pressure warning chime
    this.chimeOsc = ctx.createOscillator();
    this.chimeOsc.type = 'sine';
    this.chimeOsc.frequency.setValueAtTime(980, now);

    this.chimeGain = ctx.createGain();
    this.chimeGain.gain.setValueAtTime(0, now);

    this.chimeOsc.connect(this.chimeGain);
    this.chimeGain.connect(this.masterGain);
    this.chimeOsc.start(now);

    // 6. Mountain wind ambience
    this.windSource = ctx.createBufferSource();
    this.windSource.buffer = this.noiseBuffer;
    this.windSource.loop = true;

    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.setValueAtTime(240, now);
    this.windFilter.Q.setValueAtTime(1.1, now);

    this.windGain = ctx.createGain();
    this.windGain.gain.setValueAtTime(0.03, now);

    this.windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    this.windSource.start(now);

    // 7. Rain ambience
    this.rainSource = ctx.createBufferSource();
    this.rainSource.buffer = this.noiseBuffer;
    this.rainSource.loop = true;

    this.rainFilter = ctx.createBiquadFilter();
    this.rainFilter.type = 'highpass';
    this.rainFilter.frequency.setValueAtTime(2300, now);

    this.rainGain = ctx.createGain();
    this.rainGain.gain.setValueAtTime(0, now);

    this.rainSource.connect(this.rainFilter);
    this.rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    this.rainSource.start(now, 0.71);

    // 8. Surface tire/water-crossing loop
    this.tireSource = ctx.createBufferSource();
    this.tireSource.buffer = this.noiseBuffer;
    this.tireSource.loop = true;

    this.tireFilter = ctx.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.setValueAtTime(750, now);
    this.tireFilter.Q.setValueAtTime(0.8, now);

    this.tireGain = ctx.createGain();
    this.tireGain.gain.setValueAtTime(0, now);

    this.tireSource.connect(this.tireFilter);
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.masterGain);
    this.tireSource.start(now, 1.37);
  }

  private ensureFiringVoice(category: VehicleCategory, now: number, playbackRate: number): void {
    if (!this.ctx || !this.enginePulseMix || this.firingVoice?.category === category) return;
    const ctx = this.ctx;
    let buffer = this.firingBuffers.get(category);
    if (!buffer) {
      const samples = buildDieselFiringTexture(category);
      buffer = ctx.createBuffer(1, samples.length, FIRING_TEXTURE_RATE);
      buffer.getChannelData(0).set(samples);
      this.firingBuffers.set(category, buffer);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.setValueAtTime(playbackRate, now);
    const fade = ctx.createGain();
    fade.gain.setValueAtTime(0, now);
    fade.gain.setTargetAtTime(1, now, 0.017);
    source.connect(fade).connect(this.enginePulseMix);
    source.onended = () => {
      source.disconnect();
      fade.disconnect();
      if (this.fadingFiringVoice?.source === source) this.fadingFiringVoice = null;
      source.onended = null;
    };
    source.start(now);
    const previous = this.firingVoice;
    this.firingVoice = { category, source, fade };
    if (previous) {
      // A rapid sequence of swaps never piles up multiple crossfade tails.
      this.fadingFiringVoice?.source.stop(now);
      this.fadingFiringVoice = previous;
      previous.fade.gain.setTargetAtTime(0, now, 0.011);
      previous.source.stop(now + 0.075);
    }
  }

  /** Vehicle spawn/loading must not sound like a sudden gear or brake change. */
  public resetVehicleState(): void {
    this.setHorn(false);
    this.mechanicalEdges.reset();
    this.lastHissAtS = -Infinity;
    this.lastShiftAtS = -Infinity;
    this.lastMixAtS = -Infinity;
    this.pendingMixDtS = 0;
    this.sputterPhase = 0;
  }

  public update(
    telemetry: VehicleTelemetry,
    weather: WeatherId,
    dtS = 0.016,
    camera: CameraMode = 'chase',
  ): void {
    // Sample real control edges on every simulation tick, even while the
    // context/mix is muted or blocked, so unlocking never queues old sounds.
    this.mechanicalEdges.update(telemetry);
    this.setHorn(telemetry.hornActive);
    if (!this.ctx || !this.initialized || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const events = this.mechanicalEdges.output;
    if (events.forwardShift) this.triggerGearShift(telemetry.category, camera);
    if (events.airRelease > 0.025) this.triggerAirBrakeHiss(events.airRelease, camera);
    this.pendingMixDtS += Number.isFinite(dtS) ? Math.max(0, Math.min(0.1, dtS)) : 0;
    // One smoother target per audible frame, even if 120 Hz physics steps
    // multiple times at the very same AudioContext timestamp.
    if (now - this.lastMixAtS < 1 / 60) return;
    this.lastMixAtS = now;
    const dtMixS = Math.min(0.25, this.pendingMixDtS);
    this.pendingMixDtS = 0;

    const speedAbs = Number.isFinite(telemetry.speedKmh) ? Math.abs(telemetry.speedKmh) : 0;
    updateDieselTargets(this.diesel, telemetry, camera);
    const d = this.diesel;

    let sputter = 1;
    let pitchJitter = 1;
    if (d.engineHealth < 0.6) {
      const severity = Math.min(1, (0.6 - d.engineHealth) / 0.55);
      this.sputterPhase = (this.sputterPhase + dtMixS * (9 + severity * 14)) % (20 * Math.PI);
      if (Math.sin(this.sputterPhase) * Math.cos(this.sputterPhase * 1.7) < -0.25) {
        sputter = 1 - severity * 0.72;
        pitchJitter = 1 - severity * 0.07;
      }
    }

    const playbackRate = Math.max(0.23, d.crankRpm / FIRING_TEXTURE_RPM * pitchJitter);
    this.ensureFiringVoice(telemetry.category, now, playbackRate);
    this.firingVoice?.source.playbackRate.setTargetAtTime(playbackRate, now, 0.045);
    this.engineSubOsc?.frequency.setTargetAtTime(d.blockHz * pitchJitter, now, 0.045);
    this.engineFilter?.frequency.setTargetAtTime(d.cutoffHz, now, 0.065);
    this.engineBlockResonance?.frequency.setTargetAtTime(d.blockResonanceHz, now, 0.065);
    this.engineBlockResonance?.gain.setTargetAtTime(d.blockResonanceDb, now, 0.065);
    this.engineExhaustResonance?.frequency.setTargetAtTime(d.exhaustResonanceHz, now, 0.065);
    this.engineExhaustResonance?.gain.setTargetAtTime(d.exhaustResonanceDb, now, 0.065);
    this.engineGain?.gain.setTargetAtTime(d.outputGain * sputter, now, 0.045);
    this.enginePulseMix?.gain.setTargetAtTime(d.pulseBlend, now, 0.075);
    this.engineBlockMix?.gain.setTargetAtTime(d.blockBlend, now, 0.075);

    const turboHz = 1250 + d.rpmNorm * 2100 + d.turboSpool * 500;
    this.turboOsc?.frequency.setTargetAtTime(turboHz, now, 0.09);
    this.turboFilter?.frequency.setTargetAtTime(turboHz, now, 0.09);
    this.turboGain?.gain.setTargetAtTime(d.turboGain, now, 0.08);

    this.retarderFilter?.frequency.setTargetAtTime(160 + d.firingHz * 1.4, now, 0.05);
    this.retarderGain?.gain.setTargetAtTime(d.retarderGain, now, 0.05);

    // Low-air pressure warning chime (< 65 PSI)
    if (telemetry.airPressurePsi < 65) {
      this.chimePhase += dtMixS * 3.5;
      const beepOn = Math.sin(this.chimePhase * Math.PI) > 0.35;
      this.chimeGain?.gain.setTargetAtTime(beepOn ? 0.055 : 0, now, 0.015);
    } else {
      this.chimeGain?.gain.setTargetAtTime(0, now, 0.03);
    }

    // Surface tire & water crossing loop
    const speedFactor = Math.min(1, speedAbs / 65);
    const surfaceProfile = this.getSurfaceAudioProfile(telemetry.currentSurface);
    this.tireFilter?.frequency.setTargetAtTime(
      surfaceProfile.baseHz + speedFactor * surfaceProfile.spanHz,
      now,
      0.08,
    );
    this.tireFilter?.Q.setTargetAtTime(surfaceProfile.q, now, 0.08);
    const tireVol = speedAbs > 1.2 ? speedFactor * surfaceProfile.gain : 0;
    this.tireGain?.gain.setTargetAtTime(tireVol, now, 0.08);

    // Wind & rain ambience
    const windSpeedFactor = Math.min(1, speedAbs / 85);
    const weatherWindBase =
      weather === 'storm' ? 0.22 : weather === 'rain' ? 0.11 : weather === 'fog' ? 0.06 : 0.035;
    const windVol = weatherWindBase + windSpeedFactor * 0.14;
    const windHz = 200 + windSpeedFactor * 420 + (weather === 'storm' ? 240 : 0);
    this.windGain?.gain.setTargetAtTime(windVol, now, 0.18);
    this.windFilter?.frequency.setTargetAtTime(windHz, now, 0.18);

    const rainVol = weather === 'storm' ? 0.14 : weather === 'rain' ? 0.09 : 0;
    this.rainGain?.gain.setTargetAtTime(rainVol, now, 0.25);
  }

  private getSurfaceAudioProfile(surface: SurfaceType): {
    baseHz: number;
    spanHz: number;
    q: number;
    gain: number;
  } {
    switch (surface) {
      case 'gravel':
        return { baseHz: 950, spanHz: 1100, q: 1.1, gain: 0.13 };
      case 'mud':
        return { baseHz: 340, spanHz: 380, q: 1.8, gain: 0.11 };
      case 'water_crossing':
        return { baseHz: 1450, spanHz: 1650, q: 0.65, gain: 0.22 };
      case 'rock':
        return { baseHz: 480, spanHz: 520, q: 1.4, gain: 0.09 };
      case 'tarmac':
        return { baseHz: 520, spanHz: 600, q: 0.7, gain: 0.06 };
    }
  }

  private triggerGearShift(category: VehicleTelemetry['category'], camera: CameraMode): void {
    if (!this.ctx || !this.initialized || this.muted || !this.noiseBuffer || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShiftAtS < 0.20) return;
    this.lastShiftAtS = now;
    const click = this.ctx.createBufferSource();
    click.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    const rearCab = category === 'bus' && camera === 'cab';
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(rearCab ? 470 : 810, now);
    filter.frequency.exponentialRampToValueAtTime(rearCab ? 210 : 315, now + 0.066);
    filter.Q.setValueAtTime(1.65, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.exponentialRampToValueAtTime(rearCab ? 0.055 : 0.095, now + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.004, now + 0.028);
    gain.gain.exponentialRampToValueAtTime(rearCab ? 0.033 : 0.052, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.083);
    this.playMechanicalNoise(click, filter, gain, now, 0.09);
  }

  private triggerAirBrakeHiss(intensity: number, camera: CameraMode): void {
    if (!this.ctx || !this.initialized || this.muted || !this.noiseBuffer || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastHissAtS < 0.22) return;
    this.lastHissAtS = now;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    const enclosed = camera === 'cab' || camera === 'passenger';
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(enclosed ? 1900 : 2950, now);
    filter.frequency.exponentialRampToValueAtTime(enclosed ? 850 : 1200, now + 0.29);
    filter.Q.setValueAtTime(0.9, now);

    const gain = this.ctx.createGain();
    const peak = Math.max(0.001, Math.min(0.24, intensity * (enclosed ? 0.19 : 0.28)));
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.023);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);
    this.playMechanicalNoise(src, filter, gain, now, 0.36);
  }

  private playMechanicalNoise(src: AudioBufferSourceNode, filter: BiquadFilterNode, gain: GainNode, now: number, seconds: number): void {
    if (!this.masterGain) return;
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
      src.onended = null;
    };
    src.start(now);
    src.stop(now + seconds);
  }

  public triggerImpact(impulseNorm = 0.6): void {
    if (!this.ctx || !this.initialized || !this.noiseBuffer || !this.masterGain) return;
    const perfNow = performance.now();
    if (perfNow - this.lastImpactAtMs < 110) return;
    this.lastImpactAtMs = perfNow;

    const intensity = Math.max(0.15, Math.min(1.0, impulseNorm));
    const now = this.ctx.currentTime;

    // Metallic/chassis thud oscillator
    const thud = this.ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(115 + intensity * 45, now);
    thud.frequency.exponentialRampToValueAtTime(32, now + 0.22);

    const thudGain = this.ctx.createGain();
    thudGain.gain.setValueAtTime(intensity * 0.38, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    thud.connect(thudGain);
    thudGain.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.26);

    // Scrape / crunch burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900 + intensity * 1200, now);
    filter.Q.setValueAtTime(0.85, now);

    const crunchGain = this.ctx.createGain();
    crunchGain.gain.setValueAtTime(intensity * 0.32, now);
    crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    src.connect(filter);
    filter.connect(crunchGain);
    crunchGain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.34);
  }

  public triggerRockfallRumble(durationS = 2.4): void {
    if (!this.ctx || !this.initialized || !this.noiseBuffer || !this.masterGain) return;
    const perfNow = performance.now();
    if (perfNow - this.lastRockfallAtMs < 800) return;
    this.lastRockfallAtMs = perfNow;

    const now = this.ctx.currentTime;
    const dur = Math.max(0.8, Math.min(5.0, durationS));
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const lowpass = this.ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(170, now);
    lowpass.Q.setValueAtTime(1.8, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.36, now + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(this.masterGain);

    src.start(now);
    src.stop(now + dur + 0.05);
  }

  public setHorn(active: boolean): void {
    if (!this.ctx || !this.initialized || !this.hornGain || active === this.hornActive) return;
    this.hornActive = active;
    if (active && this.ctx.state === 'suspended') {
      void this.unlock();
    }
    const now = this.ctx.currentTime;
    this.hornGain.gain.setTargetAtTime(active ? 0.28 : 0, now, active ? 0.025 : 0.075);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.04);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.04);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.unlockHandlerBound);
      window.removeEventListener('keydown', this.unlockHandlerBound);
      window.removeEventListener('touchstart', this.unlockHandlerBound);
    }
    try {
      this.engineSubOsc?.stop();
      this.firingVoice?.source.stop();
      this.turboOsc?.stop();
      this.hornOscA?.stop();
      this.hornOscB?.stop();
      this.chimeOsc?.stop();
      this.windSource?.stop();
      this.rainSource?.stop();
      this.tireSource?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore already-stopped nodes on teardown
    }
    this.initialized = false;
    this.firingVoice = null;
    this.fadingFiringVoice = null;
    this.firingBuffers.clear();
    this.ctx = null;
  }
}
