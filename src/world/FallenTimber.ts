import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../schemas/index.ts';

/** Local +Y points from the broken base toward the crown. One merged mesh per event. */
export function createWindthrownTrunk(name: string, length: number, radius: number, scene: Scene): Mesh {
  const parts: Mesh[] = [MeshBuilder.CreateCylinder(name + '-stem', {
    height: length, diameterBottom: radius * 2, diameterTop: radius * 0.95, tessellation: 11,
  }, scene)];
  // The splintered butt and short jutting limbs give the downed stem contact
  // patches: it should not roll like a perfectly smooth pipe on a sloping road.
  for (let i = 0; i < 3; i++) {
    const root = MeshBuilder.CreateCylinder(name + '-root', {
      height: radius * 3.4, diameterBottom: radius * 0.9, diameterTop: radius * 0.2, tessellation: 7,
    }, scene);
    const yaw = i * Math.PI * 2 / 3;
    root.rotationQuaternion = Quaternion.FromEulerAngles(0, yaw, -1.25);
    root.position.set(Math.cos(yaw) * radius * 1.3, -length * 0.5 + radius * 0.52, -Math.sin(yaw) * radius * 1.3);
    parts.push(root);
  }
  for (let i = 0; i < 4; i++) {
    const stub = MeshBuilder.CreateCylinder(name + '-limb', {
      height: radius * 2.6, diameterBottom: radius * 0.63, diameterTop: radius * 0.25, tessellation: 6,
    }, scene);
    const yaw = i * 2.4;
    stub.rotationQuaternion = Quaternion.FromEulerAngles(0, yaw, -0.97);
    stub.position.set(Math.cos(yaw) * radius * 1.35, (-0.26 + i * 0.15) * length, -Math.sin(yaw) * radius * 1.35);
    parts.push(stub);
  }
  const trunk = Mesh.MergeMeshes(parts, true, false, undefined, false, false)!;
  trunk.name = name;
  return trunk;
}

/** Lean from upright toward the road; the live case then tumbles under Havok. */
export function timberOrientation(towardRoad: Vec3, angleRad: number): Quaternion {
  const tiltAxis = new Vector3(towardRoad.z, 0, -towardRoad.x).normalize();
  return Quaternion.RotationAxis(tiltAxis, angleRad);
}
