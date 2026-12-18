import { RoadCrewLookout } from './RoadCrewLookout.ts';
import type { Scene } from '@babylonjs/core/scene';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { IRoadGraphQuery, RockfallZoneSpec, Vec3, WorkOrder } from '../schemas/index.ts';
import type { FloatingOriginManager } from './FloatingOriginManager.ts';

export function dispatch(): WorkOrder {
  return { phase: 'dispatch', distanceM: 0, seconds: 0, removed: 0 };
}

// The crew starts at the upstream junction. Clearance depends on observed
// boulder positions, including rocks displaced by collisions or gravity.
export function workStep(order: WorkOrder, dt: number, graph: IRoadGraphQuery,
  spec: RockfallZoneSpec, rocks: Vec3[], delay: number, storm: boolean) {
  const length = graph.getGraph().segments.find(s => s.id === spec.segmentId)!.lengthM;
  const stop = Math.max(0, spec.sNorm * length - 10);
  const site = graph.sampleSegment(spec.segmentId,spec.sNorm);
  const velocity = storm ? 3 : 5;
  // Treat long timber conservatively: clearing its center is not enough.
  // Leave the full trunk (and short broken limbs) outside the carriageway.
  const extraHalfSpan = spec.timber ? spec.timber.lengthM * 0.5 + spec.timber.radiusM : 0;
  const change = (phase: WorkOrder['phase']) => { order.phase = phase; order.seconds = 0; };
  order.seconds += dt;
  let target: Vec3 | undefined;
  const rock = rocks[order.removed];
  switch (order.phase) {
    case 'dispatch':
      if (order.seconds >= delay) change('approach');
      break;
    case 'approach':
      order.distanceM = Math.min(stop,order.distanceM + dt * velocity);
      if (order.distanceM === stop) change('clearance');
      break;
    case 'clearance':
      if (!rock) { change('inspection'); break; }
      {
        const dx = rock.x-site.worldPos.x, dz = rock.z-site.worldPos.z;
        const side = site.cliffSide === 'left' ? -1 : 1;
        const lateral = side * (dx*site.right.x + dz*site.right.z - (site.shelfOffsetM ?? 0));
        if (rock.y < site.worldPos.y - 6-extraHalfSpan || lateral > site.widthM/2+4+extraHalfSpan) {
          order.removed++;
          order.seconds = 0;
          break;
        }
        if (order.seconds < 5) break; // attach sling
        const lift = Math.max(0,site.worldPos.y + 5 - rock.y);
        const rise = Math.min(lift,dt * 0.65);
        const swing = lift < 0.05 ? dt * side * 0.75 : 0;
        target = { x: rock.x + site.right.x*swing, y: rock.y+rise, z: rock.z+site.right.z*swing };
      }
      break;
    case 'inspection':
      if (order.seconds >= 45) {
        const obstruction = rocks.findIndex(p => p.y > site.worldPos.y-4-extraHalfSpan &&
          Math.abs((p.x-site.worldPos.x)*site.right.x+(p.z-site.worldPos.z)*site.right.z - (site.shelfOffsetM ?? 0)) < site.widthM/2+2+extraHalfSpan);
        if (obstruction >= 0) { order.removed = obstruction; change('clearance'); }
        else change('return');
      }
      break;
    case 'return':
      order.distanceM = Math.max(0,order.distanceM-dt*velocity);
      if (!order.distanceM) change('reopened');
      break;
  }
  return { target, pose: graph.sampleSegment(spec.segmentId,order.distanceM/length) };
}

export class CraneView {
  private root: TransformNode;
  private lookout: RoadCrewLookout;
  private boom: TransformNode;
  private paint: StandardMaterial;
  private rubber: StandardMaterial;
  private wheels: TransformNode[] = [];
  constructor(scene: Scene) {
    this.root = new TransformNode('mobile-crane',scene);
    this.lookout = new RoadCrewLookout(scene, this.root);
    this.paint = new StandardMaterial('maintenance-ochre',scene);
    this.paint.diffuseColor = new Color3(1,0.52,0.035);
    this.rubber = new StandardMaterial('crane-trim',scene);
    this.rubber.diffuseColor = new Color3(0.07,0.09,0.12);
    const box = (width:number,height:number,depth:number,y:number,z:number) => {
      const m = MeshBuilder.CreateBox('crane',{width,height,depth},scene);
      m.parent = this.root;
      m.position.set(0,y,z);
      m.material = this.paint;
      return m;
    };
    box(2.2,0.7,6,1,0);
    box(2,1.3,1.6,1.95,2).material = this.rubber;
    box(2.2,0.16,1.8,2.65,2);
    box(1.9,1,2,1.7,-1.5);
    this.boom = box(0.42,0.42,1,0,0);
    for (const x of [-1,1]) for (const z of [-2,-0.6,2]) {
      const tire = MeshBuilder.CreateCylinder('crane-wheel',{diameter:1,height:0.35,tessellation:12},scene);
      tire.parent = this.root;
      tire.material = this.rubber;
      tire.position.set(x,0.5,z);
      tire.rotation.z = Math.PI/2;
      this.wheels.push(tire);
    }
  }
  update(origin: FloatingOriginManager, step: ReturnType<typeof workStep>, order: WorkOrder) {
    this.lookout.update(step.pose, order);
    const p = origin.worldToLocal(step.pose.worldPos);
    this.root.position.set(p.x,p.y,p.z);
    this.root.rotation.y = Math.atan2(step.pose.tangent.x,step.pose.tangent.z);
    this.root.rotation.x = -step.pose.slopeRad;
    for (const w of this.wheels) w.rotation.x = order.distanceM*2;
    const base = new Vector3(0,2.3,-1.5);
    const end = new Vector3(0,3.2,3);
    if (step.target) {
      const q = origin.worldToLocal(step.target);
      Vector3.TransformCoordinatesToRef(new Vector3(q.x,q.y+0.8,q.z),
        this.root.computeWorldMatrix(true).clone().invert(),end);
    }
    this.boom.position.copyFrom(base.add(end).scale(0.5));
    this.boom.scaling.z = Vector3.Distance(base,end);
    this.boom.lookAt(end);
  }
  dispose() { this.lookout.dispose(); this.root.dispose(); this.paint.dispose(); this.rubber.dispose(); }
}
