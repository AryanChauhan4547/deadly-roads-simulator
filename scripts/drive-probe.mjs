// Benchmark helpers, not part of the simulation or the render loop.
import { setTimeout as delay } from 'node:timers/promises';

export function presetStorageState(url, bootPreset) {
  if (!['Low', 'Medium', 'High', 'Ultra', 'Cinematic'].includes(bootPreset)) throw Error('Invalid boot preset: ' + bootPreset);
  // This versioned sparse save is expanded by validateAndMigrateSaveGame at load.
  // Restore into a disposable context BEFORE navigation (no async init-script race).
  return { cookies: [], origins: [{ origin: new URL(url).origin, localStorage: [], indexedDB: [{
    name: 'deadly-roads-db', version: 1, stores: [{ name: 'saves', autoIncrement: false, indexes: [],
      records: [{ key: 'primary-save', value: { schemaVersion: 1, selectedPreset: bootPreset } }] }],
  }] }] };
}

export function checkPresetEvidence(state, requested, requireUniformResidents) {
  const t = state.terrain;
  const built = Object.entries(t?.nearChunksByBuildDensity ?? {});
  if (state.preset !== requested || t?.profilePreset !== requested ||
      !Number.isFinite(t.configuredDensity) || t.profileDensity !== t.configuredDensity || !built.length ||
      (requireUniformResidents && built.some(([density,count]) => Number(density) !== t.configuredDensity || !(count > 0)))) {
    throw Error('Preset, configured density or resident near-chunk build densities do not match: ' + requested);
  }
}

export const horizontalDistance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);

// Bound even browser protocol operations: a hung renderer must not strand the
// test in evaluate()/keyDown() forever. No artificial render or physics ticks.
async function within(ms, task) {
  if (ms <= 0) throw Error('wall deadline');
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(task),
      new Promise((_, reject) => { timer = setTimeout(() => reject(Error('wall deadline')), ms); }),
    ]);
  } finally { clearTimeout(timer); }
}

export async function verifyMotion({ read, keyDown, keyUp, now = () => performance.now(), sleep = delay },
    { wallMs = 90_000, pollMs = 250 } = {}) {
  const started = now(), deadline = started + wallMs;
  const evidence = { status: 'blocked', reason: null, limits: { wallMs, minPoweredSimS: 1, minDistanceM: 1 },
    initial: null, firstPowered: null, last: null, afterKeyUp: null, sampleCount: 0,
    poweredSimS: null, horizontalM: null, keyDownWallMs: null, firstPoweredWallMs: null,
    keyUpAcknowledged: false, elapsedWallMs: null };
  let downAttempted = false;
  const take = async () => {
    const s = await within(deadline - now(), read);
    evidence.last = s; evidence.sampleCount++;
    if (now() >= deadline) throw Error('wall deadline');
    if (!s.focused || s.visibility !== 'visible') throw Error('page not focused and visible');
    if (s.mission !== 'active') throw Error('mission is not active');
    if (s.handbrake || s.immobilized || s.doorsOpen) throw Error('vehicle cannot drive: check handbrake, immobilization or doors');
    if (![s.simulatedElapsedS, s.position?.x, s.position?.z, s.throttle, s.brake, s.gear].every(Number.isFinite))
      throw Error('missing or non-finite driving telemetry');
    return s;
  };
  try {
    const initial = evidence.initial = await take();
    if (initial.throttle !== 0 || initial.brake !== 0) throw Error('non-neutral input before keydown');
    downAttempted = true;
    await within(deadline - now(), keyDown);
    evidence.keyDownWallMs = Math.round(now() - started);
    while (now() < deadline) {
      const s = await take();
      if (s.focusLosses !== initial.focusLosses) throw Error('focus/visibility interrupted while holding W');
      if (s.trustedWUp !== initial.trustedWUp) throw Error('W released unexpectedly');
      if (s.trustedWDown > initial.trustedWDown && s.throttle === 1 && s.brake === 0 && s.gear > 0) {
        evidence.firstPoweredWallMs ??= Math.round(now() - started);
        const first = evidence.firstPowered ??= s;
        evidence.poweredSimS = s.simulatedElapsedS - first.simulatedElapsedS;
        evidence.horizontalM = horizontalDistance(first.position, s.position);
        if (evidence.poweredSimS >= 1 && evidence.horizontalM >= 1) {
          evidence.status = 'passed'; break;
        }
      } else if (evidence.firstPowered) {
        throw Error('sampled forward control lost while W held');
      }
      if (deadline > now()) await sleep(Math.min(pollMs, deadline - now()));
    }
    if (evidence.status !== 'passed') throw Error('wall deadline');
  } catch (error) {
    evidence.reason = error.message === 'wall deadline'
      ? (evidence.firstPowered ? 'deadline: insufficient powered simulation time or motion' : 'deadline: no confirmed forward throttle')
      : String(error.message ?? error);
  } finally {
    if (downAttempted) {
      // Separate short cleanup budget; even a timed-out down is paired with an up.
      try {
        await within(3_000, keyUp);
        const after = evidence.afterKeyUp = await within(3_000, read);
        evidence.keyUpAcknowledged = after.trustedWUp > evidence.initial.trustedWUp;
        if (!evidence.keyUpAcknowledged) throw Error('no trusted keyup observed');
        if (!after.focused || after.visibility !== 'visible' || after.focusLosses !== evidence.initial.focusLosses)
          throw Error('focus/visibility lost before keyup');
      } catch (error) {
        evidence.status = 'blocked';
        evidence.reason = [evidence.reason, 'release: ' + String(error.message ?? error)].filter(Boolean).join('; ');
      }
    }
    evidence.elapsedWallMs = Math.round(now() - started);
  }
  return evidence;
}
