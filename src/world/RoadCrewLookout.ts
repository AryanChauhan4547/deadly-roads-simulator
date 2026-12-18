import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { RoadSample, WorkOrder } from '../schemas/index.ts';

type RGB = readonly [number, number, number];
const navy: RGB = [0.055, 0.105, 0.15];
const orange: RGB = [0.98, 0.28, 0.035];
const reflective: RGB = [0.81, 0.85, 0.74];
const skin: RGB = [0.47, 0.27, 0.17];
const boot: RGB = [0.07, 0.055, 0.045];

/** Original two-mesh signaller. Shares one vertex-color material across body and moving arm. */
export class RoadCrewLookout {
  private readonly root: TransformNode;
  private readonly arm: Mesh;
  private readonly fabric: StandardMaterial;

  constructor(scene: Scene, parent: TransformNode) {
    this.root = new TransformNode('crew-lookout', scene);
    this.root.parent = parent;
    this.root.setEnabled(false);
    this.fabric = new StandardMaterial('crew-lookout-fabric', scene);
    this.fabric.specularColor.set(0.08, 0.08, 0.08);

    const body: Mesh[] = [], sleeve: Mesh[] = [];
    const piece = (parts: Mesh[], mesh: Mesh, x: number, y: number, z: number, color: RGB) => {
      mesh.position.set(x, y, z);
      const colors: number[] = [];
      for (let i = 0; i < mesh.getTotalVertices(); i++) colors.push(...color, 1);
      mesh.setVerticesData(VertexBuffer.ColorKind, colors);
      parts.push(mesh);
      return mesh;
    };
    const oval = (parts: Mesh[], x: number, y: number, z: number, w: number, h: number, d: number, color: RGB) => {
      const m = piece(parts, MeshBuilder.CreateSphere('crew-part', { segments: 6, diameter: 1 }, scene), x, y, z, color);
      m.scaling.set(w, h, d);
      return m;
    };
    const cylinder = (parts: Mesh[], x: number, y: number, z: number, bottom: number, top: number, h: number, color: RGB) =>
      piece(parts, MeshBuilder.CreateCylinder('crew-part', { diameterBottom: bottom, diameterTop: top, height: h, tessellation: 9 }, scene), x, y, z, color);
    for (const side of [-1, 1]) {
      oval(body, side * 0.11, 0.1, 0.04, 0.18, 0.2, 0.32, boot);
      oval(body, side * 0.11, 0.53, 0, 0.18, 0.89, 0.22, navy);
    }
    oval(body, 0, 1.09, 0, 0.43, 0.65, 0.27, orange);
    const band = cylinder(body, 0, 1.07, 0, 0.42, 0.42, 0.05, reflective);
    band.scaling.z = 0.67;
    oval(body, 0, 1.55, 0, 0.23, 0.29, 0.23, skin);
    cylinder(body, 0, 1.67, 0.012, 0.31, 0.30, 0.035, reflective);
    oval(body, 0, 1.69, 0, 0.27, 0.17, 0.27, reflective);
    oval(body, -0.25, 1.13, 0, 0.14, 0.46, 0.16, navy);
    oval(body, -0.25, 0.89, 0, 0.11, 0.15, 0.12, skin);
    oval(sleeve, 0, -0.13, 0, 0.14, 0.32, 0.16, orange);
    oval(sleeve, 0, -0.32, 0.025, 0.11, 0.2, 0.13, navy);
    oval(sleeve, 0, -0.44, 0.035, 0.105, 0.15, 0.1, skin);
    const torso = Mesh.MergeMeshes(body, true)!;
    torso.name = 'crew-lookout-body';
    torso.parent = this.root;
    torso.material = this.fabric;
    this.arm = Mesh.MergeMeshes(sleeve, true)!;
    this.arm.name = 'crew-lookout-signal';
    this.arm.parent = this.root;
    this.arm.position.set(0.23, 1.37, 0);
    this.arm.material = this.fabric;
  }

  update(pose: RoadSample, work: WorkOrder): void {
    const onSite = work.phase === 'clearance' || work.phase === 'inspection';
    this.root.setEnabled(onSite);
    if (!onSite) return;
    // Crane is 2.2 m wide. Keep the spotter on the uphill side, clear of the sling.
    const shoulder = Math.max(1.42, Math.min(2.3, pose.widthM / 2 - 0.35));
    this.root.position.set((pose.cliffSide === 'left' ? 1 : -1) * shoulder, 0, -2.5);
    this.root.rotation.y = Math.PI; // faces traffic approaching from the depot
    this.arm.rotation.z = work.phase === 'clearance'
      ? 2.15 + Math.sin(work.seconds * 2.6) * 0.26
      : 0.4 + Math.sin(work.seconds) * 0.09;
  }

  dispose(): void { this.root.dispose(); this.fabric.dispose(); }
}
