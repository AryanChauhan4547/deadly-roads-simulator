import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { PedestrianAndWildlifeAI } from '../../src/ai/PedestrianAndWildlifeAI.ts';
import { createHimalayanRoadGraphSampler } from '../../src/world/RoadGraphSampler.ts';

const graph = createHimalayanRoadGraphSampler();
const quiet = { playerWorldPos: { x: 1e5, y: 6000, z: 1e5 }, playerHornActive: false, aiWorldPositions: [] };
const dt = 1 / 120;
let scene: Scene, renderer: NullEngine, ai: PedestrianAndWildlifeAI;

function setup() {
  renderer = new NullEngine();
  scene = new Scene(renderer);
  ai = new PedestrianAndWildlifeAI(scene, graph);
}
afterEach(() => { ai?.dispose(); scene?.dispose(); renderer?.dispose(); });

describe('roadside character movement and rig poses', () => {
  it('holds an idle animal at its position with all four feet at rest', () => {
    setup();
    const before = ai.getWildlifeSnapshots()[0];
    for (let n = 0; n < 24; n++) ai.update(dt, quiet);
    const after = ai.getWildlifeSnapshots()[0];
    expect(after.state).toBe('idle');
    expect(after.position).toEqual(before.position);
    for (let i = 0; i < 4; i++) expect(scene.getTransformNodeByName(after.id + '-leg-' + i)!.rotation.x).toBe(0);
  });

  it('swings opposite arm and leg while walking, using the existing four limb pivots', () => {
    setup();
    const id = ai.getPedestrianSnapshots()[0].id;
    const meshesBefore = scene.meshes.length;
    const materialsBefore = scene.materials.length;
    for (let n = 0; n < 12; n++) ai.update(dt, quiet);
    const agent = ai.getPedestrianSnapshots()[0];
    expect(agent.state).toBe('walking');
    const leftLeg = scene.getTransformNodeByName(id + '-leg--1')!.rotation.x;
    const rightLeg = scene.getTransformNodeByName(id + '-leg-1')!.rotation.x;
    const leftArm = scene.getTransformNodeByName(id + '-arm--1')!.rotation.x;
    expect(Math.abs(leftLeg)).toBeGreaterThan(0.01);
    expect(rightLeg).toBeCloseTo(-leftLeg, 10);
    expect(leftArm).toBeCloseTo(-leftLeg, 10);
    expect(scene.meshes.length).toBe(meshesBefore);
    expect(scene.materials.length).toBe(materialsBefore);
  });

  it('settles a startled villager’s limbs once actual travel stops at its refuge limit', () => {
    setup();
    const start = ai.getPedestrianSnapshots()[0];
    const near = { ...quiet, playerWorldPos: { ...start.position, z: start.position.z - 1 }, playerHornActive: true };
    for (let n = 0; n < 720; n++) ai.update(dt, near);
    const stopped = ai.getPedestrianSnapshots()[0];
    expect(stopped.state).toBe('fleeing');
    for (let n = 0; n < 60; n++) ai.update(dt, near);
    expect(ai.getPedestrianSnapshots()[0].position).toEqual(stopped.position);
    expect(Math.abs(scene.getTransformNodeByName(start.id + '-leg--1')!.rotation.x)).toBeLessThan(0.001);
  });
});
