import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createServer } from 'vite';

const out = process.argv[2] ?? 'tests/artifacts/native/parity-fixture-v1.json';
const data = path => readFile(new URL(path, import.meta.url), 'utf8').then(JSON.parse);
const { vehicles } = await data('../src/schemas/data/vehicles.json');
const segmentId = 'seg-main-01';
const coach = vehicles.find(vehicle => vehicle.id === 'himachal-sherpa-420');
if (!coach || coach.axles.length !== 2) throw Error('Expected the original two-axle coach');

const server = await createServer({ configFile:false, appType:'custom', server:{ middlewareMode:true, hmr:false } });
try {
  const { createHimalayanRoadGraphSampler } = await server.ssrLoadModule('/src/world/RoadGraphSampler.ts');
  const graph = createHimalayanRoadGraphSampler();
  const segment = graph.getGraph().segments.find(segment => segment.id === segmentId);
  if (!segment) throw Error('Expected the existing first playable segment');
  const origin = graph.sampleSegment(segmentId, 0).worldPos;

  // Include both ends of every authored band as well as regular 5 m knots.
  const normalized = new Set([0, 1, ...segment.surfaceProfile.flatMap(band => [band.sStart, band.sEnd])]);
  for (let s = 0; s < segment.lengthM; s += 5) normalized.add(s / segment.lengthM);
  const round = n => Math.round(n * 1000) / 1000;
  const uePointCm = v => ({
    x:round(100 * (v.z-origin.z)), y:round(100 * (v.x-origin.x)), z:round(100 * (v.y-origin.y)),
  });
  const samples = [...normalized].sort((a,b)=>a-b).map(sNorm => {
    const s = graph.sampleSegment(segmentId, sNorm);
    const band = segment.surfaceProfile.find(b => sNorm >= b.sStart && sNorm <= b.sEnd);
    const shelf = s.shelfOffsetM ?? 0;
    const edgeOffset = side => {
      const lateral = shelf + side * s.widthM/2;
      return uePointCm({
        x:s.worldPos.x + s.right.x*lateral, y:s.worldPos.y + s.right.y*lateral,
        z:s.worldPos.z + s.right.z*lateral,
      });
    };
    return {
      sM:round(sNorm*segment.lengthM), centerCm:uePointCm(s.worldPos), widthCm:round(s.widthM*100),
      shelfOffsetCm:round(shelf*100), leftEdgeCm:edgeOffset(-1), rightEdgeCm:edgeOffset(1),
      cliffSide:s.cliffSide, surface:s.surface, fordDesignDepthCm:round((band?.fordDepthM ?? 0)*100),
    };
  });

  const fixture = {
    schemaVersion:1, kind:'native-parity-fixture', units:'UE centimetres for road; coach spec stays SI',
    axes:'UE X = Web Z (forward), UE Y = Web X (right), UE Z = Web Y (up)',
    sourceWorldOriginM:origin, segmentId, lengthM:segment.lengthM, samples,
    coach, scene:{ weather:'rain', timeHours:21, displayHz:60, renderPixels:[1280,720], warmupS:30, sampleS:150 },
    note:'The road samples reproduce the canonical envelope and design depth; this is not a terrain mesh, a built UE project or a hardware result.',
  };
  const body = JSON.stringify(fixture,null,2)+'\n';
  const sha256 = createHash('sha256').update(body).digest('hex');
  await mkdir(dirname(out), { recursive:true });
  await writeFile(out,body);
  console.log(JSON.stringify({ out,sha256, samples:samples.length, lengthM:segment.lengthM }));
} finally {
  await server.close();
}
