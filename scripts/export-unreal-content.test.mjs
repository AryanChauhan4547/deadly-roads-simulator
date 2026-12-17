import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { convertToUnrealContent, exportUnrealContent } from './export-unreal-content.mjs';

const route = JSON.parse(await readFile(new URL('../src/schemas/data/himalayan_route.json', import.meta.url)));
const vehicleCatalog = JSON.parse(await readFile(new URL('../src/schemas/data/vehicles.json', import.meta.url)));

test('maps the source route axes, units, and elevation anchor to Unreal coordinates', () => {
  const exported = convertToUnrealContent(route, vehicleCatalog);
  const eastJunction = exported.roadGraph.nodes.find((node) => node.id === 'node-junction-east');

  assert.equal(exported.coordinateSystem.forwardAxis, '+X');
  assert.equal(exported.coordinateSystem.rightAxis, '+Y');
  assert.equal(exported.coordinateSystem.upAxis, '+Z');
  assert.equal(exported.coordinateSystem.anchorElevationM, 2840);
  assert.deepEqual(eastJunction.positionCm, { x: 117000, y: 9500, z: 10800 });
  assert.equal(exported.roadGraph.totalMainLengthCm, 514700);
  assert.equal(exported.roadGraph.segments[0].widthMinCm, 340);
  assert.equal(exported.roadGraph.segments[0].controlPointsCm.length, route.segments[0].controlPoints.length);
});

test('exports both vehicles with mapped local offsets and centimeter dimensions', () => {
  const exported = convertToUnrealContent(route, vehicleCatalog);
  const truck = exported.vehicles.find((vehicle) => vehicle.id === 'garuda-k650');
  const bus = exported.vehicles.find((vehicle) => vehicle.id === 'himachal-sherpa-420');

  assert.equal(truck.dimensionsCm.length, 790);
  assert.equal(truck.dimensionsCm.width, 250);
  assert.equal(truck.centerOfMassOffsetCm.x, 15);
  assert.equal(truck.centerOfMassOffsetCm.z, 92);
  assert.equal(truck.axles[0].wheelRadiusCm, 56);
  assert.equal(truck.axles[0].springStiffnessNPerM, 138000);
  assert.equal(truck.axles.length, 3);
  assert.equal(bus.axles.length, 2);
  assert.equal(bus.passengerCapacity, 34);
});

test('rejects unsupported or malformed source schemas', () => {
  assert.throws(() => convertToUnrealContent({ ...route, schemaVersion: 2 }, vehicleCatalog), /schemaVersion 1/);
  const badRoute = structuredClone(route);
  badRoute.nodes[0].position.y = Number.NaN;
  assert.throws(() => convertToUnrealContent(badRoute, vehicleCatalog), /finite number/);
});

test('writes a deterministic JSON export at the requested path', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'deadly-roads-unreal-'));
  const outputFile = join(folder, 'generated', 'content.json');
  try {
    const savedFile = await exportUnrealContent(outputFile);
    const saved = JSON.parse(await readFile(savedFile, 'utf8'));
    assert.equal(saved.format, 'deadly-roads-unreal-content');
    assert.equal(saved.roadGraph.routeId, route.routeId);
    assert.equal(saved.vehicles.length, 2);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
