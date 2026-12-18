import { describe, expect, it } from 'vitest';
import { HeavyVehiclePhysics, type IWorldEnvironmentQuery } from '../../src/physics/HeavyVehiclePhysics.ts';
import { RecoverySystem } from '../../src/physics/RecoverySystem.ts';
import vehicles from '../../src/schemas/data/vehicles.json' with { type: 'json' };
import weather from '../../src/schemas/data/weather_presets.json' with { type: 'json' };
import type { VehicleSpec, WeatherCatalogSpec } from '../../src/schemas/index.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';

const roads = createHimalayanRoadGraphSampler();
const clear = (weather as WeatherCatalogSpec).presets.clear;
const origin = { x: 0, y: 0, z: 0 };
const env: IWorldEnvironmentQuery = {
  sampleRoad: (p) => roads.findClosestSample(p),
  getWeatherState: () => ({ ...clear, weather: 'clear', timeOfDayHours: 10, timeScaleMultiplier: 1 }),
  getWaterDepthM: () => 0,
  getOriginOffset: () => origin,
};

describe('signed bank and rollover recovery', () => {
  for (const spec of vehicles.vehicles as VehicleSpec[]) {
    it.each([0, -30, 30, -80, 80, -120, 120, 180])(
      spec.id + ' at %i degrees of bank',
      (bank) => {
        const physics = new HeavyVehiclePhysics(spec);
        try {
          const sample = roads.findClosestSample(origin);
          // Put the rig clear of the ground, so a tire or slope cannot change the specified pose.
          const pose = { ...sample.worldPos, y: sample.worldPos.y + 10 };
          const halfAngle = -bank * Math.PI / 360;
          physics.placeAtWorldPose(pose, { x: 0, y: 0, z: Math.sin(halfAngle), w: Math.cos(halfAngle) }, origin);
          const telemetry = physics.step(1 / 120, { throttle: 0, brake: 0, steer: 0, horn: false }, env);
          if (bank === 180) expect(Math.abs(telemetry.rollDeg)).toBeCloseTo(180, 1);
          else expect(telemetry.rollDeg).toBeCloseTo(bank, 1);

          const recovery = new RecoverySystem();
          // Hold that observed pose long enough for the existing slow-vehicle recovery threshold.
          for (let tick = 0; tick < 16; tick++) recovery.update(0.1, telemetry, pose, sample);
          expect(recovery.getStatus().reason).toBe(Math.abs(bank) > 72 ? 'overturned' : null);
        } finally {
          physics.dispose();
        }
      },
    );
  }
});
