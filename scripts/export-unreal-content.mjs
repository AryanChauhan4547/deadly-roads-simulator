import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceDirectory = resolve(repoRoot, 'src/schemas/data');

function assertFinite(value, path) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${path} must be a finite number`);
  }
}

function assertVector(value, path) {
  if (!value || typeof value !== 'object') throw new TypeError(`${path} must be a vector`);
  for (const axis of ['x', 'y', 'z']) assertFinite(value[axis], `${path}.${axis}`);
}

function metersToCentimeters(meters) {
  assertFinite(meters, 'lengthM');
  return Math.round(meters * 100 * 1_000_000) / 1_000_000;
}

function toUnrealPositionCm(positionM, originM = { x: 0, y: 0, z: 0 }) {
  assertVector(positionM, 'positionM');
  assertVector(originM, 'originM');
  // Canonical/Babylon coordinates are +X right, +Y up, +Z forward.
  // Unreal coordinates are +X forward, +Y right, +Z up. Rebase the
  // route at Baltal while keeping the true anchor elevation in the manifest.
  return {
    x: metersToCentimeters(positionM.z - originM.z),
    y: metersToCentimeters(positionM.x - originM.x),
    z: metersToCentimeters(positionM.y - originM.y),
  };
}

function toUnrealLocalOffsetCm(offsetM) {
  assertVector(offsetM, 'offsetM');
  return {
    x: metersToCentimeters(offsetM.z),
    y: metersToCentimeters(offsetM.x),
    z: metersToCentimeters(offsetM.y),
  };
}

export function convertToUnrealContent(route, vehicleCatalog) {
  if (route?.schemaVersion !== 1) throw new Error('Route schemaVersion 1 is required');
  if (!Array.isArray(route.nodes) || route.nodes.length === 0) {
    throw new Error('Route must contain at least one node');
  }
  if (!Array.isArray(route.segments) || route.segments.length === 0) {
    throw new Error('Route must contain at least one segment');
  }
  if (vehicleCatalog?.schemaVersion !== 1 || !Array.isArray(vehicleCatalog.vehicles)) {
    throw new Error('Vehicle catalog schemaVersion 1 is required');
  }
  if (vehicleCatalog.vehicles.length === 0) throw new Error('Vehicle catalog must not be empty');

  const anchor = route.nodes.find((node) => node.kind === 'terminal') ?? route.nodes[0];
  assertVector(anchor.position, `nodes.${anchor.id}.position`);

  const nodes = route.nodes.map((node) => {
    assertVector(node.position, `nodes.${node.id}.position`);
    assertFinite(node.elevationM, `nodes.${node.id}.elevationM`);
    return {
      id: node.id,
      name: node.name,
      kind: node.kind,
      positionCm: toUnrealPositionCm(node.position, anchor.position),
      elevationM: node.elevationM,
    };
  });

  const segments = route.segments.map((segment) => {
    if (!Array.isArray(segment.controlPoints) || segment.controlPoints.length < 2) {
      throw new Error(`Segment ${segment.id} must have at least two control points`);
    }
    for (const [index, point] of segment.controlPoints.entries()) {
      assertVector(point, `segments.${segment.id}.controlPoints[${index}]`);
    }
    return {
      id: segment.id,
      fromNodeId: segment.fromNodeId,
      toNodeId: segment.toNodeId,
      name: segment.name,
      isAlternateRoute: segment.isAlternateRoute,
      allowTraffic: segment.allowTraffic,
      cliffSide: segment.cliffSide,
      controlPointsCm: segment.controlPoints.map((point) =>
        toUnrealPositionCm(point, anchor.position),
      ),
      lengthCm: metersToCentimeters(segment.lengthM),
      widthMinCm: metersToCentimeters(segment.widthMinM),
      widthMaxCm: metersToCentimeters(segment.widthMaxM),
      widthProfileCm: segment.widthProfile.map(metersToCentimeters),
      surfaceProfile: segment.surfaceProfile,
      passingBays: segment.passingBays.map((bay) => ({
        ...bay,
        bayWidthCm: metersToCentimeters(bay.bayWidthM),
        lengthCm: metersToCentimeters(bay.lengthM),
        bayWidthM: undefined,
        lengthM: undefined,
      })),
      blindCornerZones: segment.blindCornerZones,
      rockfallZoneIds: segment.rockfallZoneIds,
    };
  });

  const vehicles = vehicleCatalog.vehicles.map((vehicle) => {
    assertVector(vehicle.centerOfMassOffset, `vehicles.${vehicle.id}.centerOfMassOffset`);
    return {
      id: vehicle.id,
      name: vehicle.name,
      category: vehicle.category,
      drivetrain: vehicle.drivetrain,
      defaultDriveHand: vehicle.defaultDriveHand,
      powerHp: vehicle.powerHp,
      torqueNm: vehicle.torqueNm,
      idleRpm: vehicle.idleRpm,
      peakTorqueRpm: vehicle.peakTorqueRpm,
      redlineRpm: vehicle.redlineRpm,
      curbWeightKg: vehicle.curbWeightKg,
      maxPayloadKg: vehicle.maxPayloadKg,
      passengerCapacity: vehicle.passengerCapacity,
      dimensionsCm: {
        length: metersToCentimeters(vehicle.lengthM),
        width: metersToCentimeters(vehicle.widthM),
        height: metersToCentimeters(vehicle.heightM),
        wheelbase: metersToCentimeters(vehicle.wheelbaseM),
      },
      centerOfMassOffsetCm: toUnrealLocalOffsetCm(vehicle.centerOfMassOffset),
      gearing: {
        reverseGearRatio: vehicle.reverseGearRatio,
        forwardGearRatios: vehicle.forwardGearRatios,
        finalDriveRatio: vehicle.finalDriveRatio,
        lowRangeMultiplier: vehicle.lowRangeMultiplier,
      },
      fuelCapacityL: vehicle.fuelCapacityL,
      airTankCapacityPsi: vehicle.airTankCapacityPsi,
      axles: vehicle.axles.map((axle) => ({
        longitudinalOffsetCm: metersToCentimeters(axle.zOffsetM),
        trackWidthCm: metersToCentimeters(axle.trackWidthM),
        steerable: axle.steerable,
        driven: axle.driven,
        dualTires: axle.dualTires,
        wheelRadiusCm: metersToCentimeters(axle.wheelRadiusM),
        wheelWidthCm: metersToCentimeters(axle.wheelWidthM),
        suspensionRestLengthCm: metersToCentimeters(axle.suspensionRestLengthM),
        springStiffnessNPerM: axle.springStiffnessNPerM,
        damperNsPerM: axle.damperNsPerM,
      })),
    };
  });

  return {
    format: 'deadly-roads-unreal-content',
    formatVersion: 1,
    sourceSchemaVersion: 1,
    targetEngine: 'Unreal Engine 5',
    coordinateSystem: {
      lengthUnit: 'centimeter',
      forwardAxis: '+X',
      rightAxis: '+Y',
      upAxis: '+Z',
      anchorNodeId: anchor.id,
      anchorPositionM: anchor.position,
      anchorElevationM: anchor.elevationM,
      routePositionsAreRelativeToAnchor: true,
      springAndDamperValuesRemainInSI: true,
    },
    roadGraph: {
      routeId: route.routeId,
      name: route.name,
      region: route.region,
      totalMainLengthCm: metersToCentimeters(route.totalMainLengthM),
      nodes,
      segments,
    },
    vehicles,
  };
}

export async function exportUnrealContent(outputFile) {
  const [routeText, vehiclesText] = await Promise.all([
    readFile(resolve(sourceDirectory, 'himalayan_route.json'), 'utf8'),
    readFile(resolve(sourceDirectory, 'vehicles.json'), 'utf8'),
  ]);
  const converted = convertToUnrealContent(JSON.parse(routeText), JSON.parse(vehiclesText));
  const absoluteOutput = resolve(outputFile);
  await mkdir(dirname(absoluteOutput), { recursive: true });
  await writeFile(absoluteOutput, `${JSON.stringify(converted, null, 2)}\n`, 'utf8');
  return absoluteOutput;
}

async function runCli() {
  const outputIndex = process.argv.indexOf('--out');
  const outputFile = process.argv[outputIndex + 1];
  if (outputIndex < 0 || !outputFile || outputFile.startsWith('--')) {
    throw new Error('Usage: node scripts/export-unreal-content.mjs --out <output-file.json>');
  }
  const savedFile = await exportUnrealContent(outputFile);
  process.stdout.write(`Exported Unreal content data to ${savedFile}\n`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  runCli().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
