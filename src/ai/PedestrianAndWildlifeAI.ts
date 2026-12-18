import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import type { EventBus } from '../engine/EventBus.ts';
import aiConfigJson from '../schemas/data/ai_config.json' with { type: 'json' };
import {
  vec3Distance,
  vec3Normalize,
  vec3Sub,
  worldToLocal,
  type AIConfigSpec,
  type IRoadGraphQuery,
  type PedestrianSnapshot,
  type PedestrianState,
  type Vec3,
  type WildlifeSnapshot,
  type WildlifeSpecies,
  type WildlifeState,
} from '../schemas/index.ts';
import { AIMeshFactory, type ArticulatedCreatureBundle } from './AIMeshFactory.ts';

interface PedestrianAgent {
  id: string;
  nodeId: string;
  homePos: Vec3;
  worldPos: Vec3;
  yawRad: number;
  gaitPhase: number;
  patrolOffset: Vec3;
  patrolPhase: number;
  state: PedestrianState;
  fleeDir: Vec3;
  fleeTimerS: number;
  bundle: ArticulatedCreatureBundle | null;
}

interface WildlifeAgent {
  id: string;
  species: WildlifeSpecies;
  homePos: Vec3;
  wallAwayDir: Vec3;
  worldPos: Vec3;
  yawRad: number;
  gaitPhase: number;
  wanderPhase: number;
  state: WildlifeState;
  fleeTimerS: number;
  bundle: ArticulatedCreatureBundle | null;
}

const VILLAGE_NODE_IDS = ['node-baltal-depot', 'node-mid-shelter', 'node-summit-village'];
const JACKET_COLORS = ['#dc2626', '#d97706', '#2563eb', '#059669', '#9333ea', '#ca8a04'];
const DEFAULT_CONFIG = aiConfigJson as AIConfigSpec;

export interface PedestrianWildlifeContext {
  playerWorldPos: Vec3;
  playerHornActive: boolean;
  aiWorldPositions: readonly Vec3[];
}

export class PedestrianAndWildlifeAI {
  private readonly scene: Scene | null;
  private readonly roadGraph: IRoadGraphQuery;
  private readonly config: AIConfigSpec;
  private readonly meshFactory: AIMeshFactory | null;
  private readonly pedestrians: PedestrianAgent[] = [];
  private readonly wildlife: WildlifeAgent[] = [];
  private originOffset: Vec3 = { x: 0, y: 0, z: 0 };
  private unsubscribeRebase: (() => void) | null = null;
  private disposed = false;

  constructor(
    scene: Scene | null,
    roadGraph: IRoadGraphQuery,
    eventBus?: EventBus,
    config: AIConfigSpec = DEFAULT_CONFIG,
    initialOriginOffset?: Vec3,
  ) {
    this.scene = scene;
    this.roadGraph = roadGraph;
    this.config = config;
    this.originOffset = initialOriginOffset ? { ...initialOriginOffset } : { x: 0, y: 0, z: 0 };
    this.meshFactory = this.scene ? new AIMeshFactory(this.scene) : null;

    if (eventBus) {
      this.unsubscribeRebase = eventBus.on('origin:rebase', (evt) => {
        this.setOriginOffset(evt.newOriginOffset);
      });
    }

    this.spawnPedestrians();
    this.spawnWildlife();
  }

  public setOriginOffset(newOriginOffset: Vec3): void {
    this.originOffset = { ...newOriginOffset };
    for (const p of this.pedestrians) {
      this.syncBundleTransform(p.bundle, p.worldPos, p.yawRad);
    }
    for (const w of this.wildlife) {
      this.syncBundleTransform(w.bundle, w.worldPos, w.yawRad);
    }
  }

  public update(dt: number, ctx: PedestrianWildlifeContext): void {
    if (this.disposed) return;
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    if (safeDt <= 0) return;

    const hornRadiusM = 46;
    const vehicleReactRadiusM = 20;

    // Update village pedestrians
    for (const p of this.pedestrians) {
      const prevX = p.worldPos.x, prevZ = p.worldPos.z;
      const playerDist = vec3Distance(p.worldPos, ctx.playerWorldPos);
      let threatPos: Vec3 | null = null;
      let bestDist = Infinity;

      if (
        (ctx.playerHornActive && playerDist <= hornRadiusM) ||
        playerDist <= vehicleReactRadiusM
      ) {
        threatPos = ctx.playerWorldPos;
        bestDist = playerDist;
      }

      for (const aiPos of ctx.aiWorldPositions) {
        const d = vec3Distance(p.worldPos, aiPos);
        if (d <= vehicleReactRadiusM && d < bestDist) {
          bestDist = d;
          threatPos = aiPos;
        }
      }

      if (threatPos) {
        p.state = 'fleeing';
        p.fleeTimerS = 2.4;
        const away = vec3Normalize(
          {
            x: p.worldPos.x - threatPos.x,
            y: 0,
            z: p.worldPos.z - threatPos.z,
          },
          { x: 1, y: 0, z: 0 },
        );
        p.fleeDir = away;
      } else if (p.fleeTimerS > 0) {
        p.fleeTimerS = Math.max(0, p.fleeTimerS - safeDt);
        if (p.fleeTimerS <= 0) {
          p.state = 'walking';
        }
      }

      if (p.state === 'fleeing') {
        const speedMs = 2.9;
        const distFromHome = vec3Distance(p.worldPos, p.homePos);
        if (distFromHome < 12) {
          p.worldPos.x += p.fleeDir.x * speedMs * safeDt;
          p.worldPos.z += p.fleeDir.z * speedMs * safeDt;
        }
        p.yawRad = Math.atan2(p.fleeDir.x, p.fleeDir.z);
      } else {
        p.patrolPhase += safeDt * 0.48;
        const cycle = Math.sin(p.patrolPhase);
        const moving = Math.abs(Math.cos(p.patrolPhase)) > 0.25;
        p.state = moving ? 'walking' : 'idle';
        const targetX = p.homePos.x + p.patrolOffset.x * cycle;
        const targetZ = p.homePos.z + p.patrolOffset.z * cycle;
        const dx = targetX - p.worldPos.x;
        const dz = targetZ - p.worldPos.z;
        const dist = Math.hypot(dx, dz);
        if (moving && dist > 0.05) {
          const step = Math.min(dist, 1.15 * safeDt);
          p.worldPos.x += (dx / dist) * step;
          p.worldPos.z += (dz / dist) * step;
          p.yawRad = Math.atan2(dx, dz);
        }
      }

      const travelM = Math.hypot(p.worldPos.x - prevX, p.worldPos.z - prevZ);
      if (travelM === 0 && p.state === 'walking') p.state = 'idle';
      this.updateGait(p, travelM, safeDt, p.state === 'fleeing' ? 1.9 : 1.45);
      this.syncBundleTransform(p.bundle, p.worldPos, p.yawRad);
    }

    // Update Himalayan wildlife
    for (const w of this.wildlife) {
      const prevX = w.worldPos.x, prevZ = w.worldPos.z;
      const playerDist = vec3Distance(w.worldPos, ctx.playerWorldPos);
      let startled =
        (ctx.playerHornActive && playerDist <= hornRadiusM + 8) ||
        playerDist <= vehicleReactRadiusM + 4;

      if (!startled) {
        for (const aiPos of ctx.aiWorldPositions) {
          if (vec3Distance(w.worldPos, aiPos) <= vehicleReactRadiusM) {
            startled = true;
            break;
          }
        }
      }

      if (startled) {
        w.state = 'fleeing';
        w.fleeTimerS = 3.2;
      } else if (w.fleeTimerS > 0) {
        w.fleeTimerS = Math.max(0, w.fleeTimerS - safeDt);
        if (w.fleeTimerS <= 0) {
          w.state = 'idle';
        }
      }

      if (w.state === 'fleeing') {
        const distFromHome = vec3Distance(w.worldPos, w.homePos);
        if (distFromHome < 16) {
          const fleeSpeed = w.species === 'mountain_goat' ? 4.2 : 3.2;
          w.worldPos.x += w.wallAwayDir.x * fleeSpeed * safeDt;
          w.worldPos.y += 0.35 * fleeSpeed * safeDt;
          w.worldPos.z += w.wallAwayDir.z * fleeSpeed * safeDt;
        }
        w.yawRad = Math.atan2(w.wallAwayDir.x, w.wallAwayDir.z);
      } else {
        w.wanderPhase += safeDt * 0.35;
        const moving = Math.sin(w.wanderPhase) > 0.15;
        w.state = moving ? 'walking' : 'idle';
        const wanderRadius = 2.6;
        const targetX = w.homePos.x + Math.cos(w.wanderPhase * 0.7) * wanderRadius;
        const targetZ = w.homePos.z + Math.sin(w.wanderPhase * 0.7) * wanderRadius;
        const dx = targetX - w.worldPos.x;
        const dz = targetZ - w.worldPos.z;
        const dist = Math.hypot(dx, dz);
        if (moving && dist > 0.05) {
          const step = Math.min(dist, 0.85 * safeDt);
          w.worldPos.x += (dx / dist) * step;
          w.worldPos.z += (dz / dist) * step;
          // Gently relax elevation back to homePos.y
          w.worldPos.y += (w.homePos.y - w.worldPos.y) * Math.min(1, safeDt * 1.5);
          w.yawRad = Math.atan2(dx, dz);
        }
      }

      const travelM = Math.hypot(w.worldPos.x - prevX, w.worldPos.z - prevZ);
      if (travelM === 0 && w.state === 'walking') w.state = 'idle';
      const strideM = w.species === 'yak' ? 1.9 : w.species === 'snow_dog' ? 0.95 : 1.25;
      this.updateGait(w, travelM, safeDt, w.state === 'fleeing' ? strideM * 1.35 : strideM);
      this.syncBundleTransform(w.bundle, w.worldPos, w.yawRad);
    }
  }

  public getPedestrianSnapshots(): PedestrianSnapshot[] {
    return this.pedestrians.map((p) => ({
      id: p.id,
      nodeId: p.nodeId,
      position: { ...p.worldPos },
      state: p.state,
    }));
  }

  public getWildlifeSnapshots(): WildlifeSnapshot[] {
    return this.wildlife.map((w) => ({
      id: w.id,
      species: w.species,
      position: { ...w.worldPos },
      state: w.state,
    }));
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribeRebase?.();
    this.unsubscribeRebase = null;
    for (const p of this.pedestrians) p.bundle?.dispose();
    for (const w of this.wildlife) w.bundle?.dispose();
    this.pedestrians.length = 0;
    this.wildlife.length = 0;
  }

  private spawnPedestrians(): void {
    const graph = this.roadGraph.getGraph();
    const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
    const perVillage = Math.max(1, this.config.pedestriansPerVillage);

    let counter = 1;
    for (const nodeId of VILLAGE_NODE_IDS) {
      const node = nodeById.get(nodeId);
      if (!node) continue;
      const sample = this.roadGraph.findClosestSample(node.position);

      for (let i = 0; i < perVillage; i++) {
        const id = `ped-${String(counter).padStart(2, '0')}`;
        const sideSign = i % 2 === 0 ? -1 : 1;
        // Place along village road shoulders (outside main driving lane)
        const latOffset = sideSign * (sample.widthM * 0.5 + 1.9 + (i % 2) * 0.8);
        const alongOffset = (i - (perVillage - 1) * 0.5) * 4.5;
        const homePos: Vec3 = {
          x: node.position.x + sample.right.x * latOffset + sample.tangent.x * alongOffset,
          y: node.position.y,
          z: node.position.z + sample.right.z * latOffset + sample.tangent.z * alongOffset,
        };

        const jacket = JACKET_COLORS[(counter - 1) % JACKET_COLORS.length];
        const bundle = this.meshFactory
          ? this.meshFactory.createPedestrianMesh(id, jacket)
          : null;

        const agent: PedestrianAgent = {
          id,
          nodeId,
          homePos: { ...homePos },
          worldPos: { ...homePos },
          yawRad: Math.atan2(sample.tangent.x, sample.tangent.z),
          patrolOffset: {
            x: sample.tangent.x * 3.5,
            y: 0,
            z: sample.tangent.z * 3.5,
          },
          gaitPhase: counter * 1.15,
          patrolPhase: counter * 1.15,
          state: 'walking',
          fleeDir: { x: sideSign * sample.right.x, y: 0, z: sideSign * sample.right.z },
          fleeTimerS: 0,
          bundle,
        };

        this.syncBundleTransform(agent.bundle, agent.worldPos, agent.yawRad);
        this.pedestrians.push(agent);
        counter++;
      }
    }
  }

  private spawnWildlife(): void {
    const graph = this.roadGraph.getGraph();
    if (graph.segments.length === 0) return;

    const total = Math.max(4, this.config.wildlifeCount);
    const speciesRotation: WildlifeSpecies[] = ['mountain_goat', 'yak', 'mountain_goat', 'snow_dog'];

    for (let i = 0; i < total; i++) {
      const seg = graph.segments[i % graph.segments.length];
      const sNorm = 0.2 + ((i * 0.23) % 0.62);
      const sample = this.roadGraph.sampleSegment(seg.id, sNorm);
      const species = speciesRotation[i % speciesRotation.length];

      // Place on the inner mountain wall / alpine meadow side away from sheer cliff
      const wallSign = sample.cliffSide === 'right' ? -1 : 1;
      const offsetDist = sample.widthM * 0.5 + (species === 'yak' ? 6.5 : 5.0);
      const elevationGain = species === 'mountain_goat' ? 1.8 : 0.6;
      const homePos: Vec3 = {
        x: sample.worldPos.x + sample.right.x * wallSign * offsetDist,
        y: sample.worldPos.y + elevationGain,
        z: sample.worldPos.z + sample.right.z * wallSign * offsetDist,
      };
      const wallAwayDir = vec3Normalize(
        vec3Sub(homePos, sample.worldPos),
        { x: sample.right.x * wallSign, y: 0, z: sample.right.z * wallSign },
      );

      const id = `wild-${String(i + 1).padStart(2, '0')}`;
      const bundle = this.meshFactory
        ? this.meshFactory.createWildlifeMesh(id, species)
        : null;

      const agent: WildlifeAgent = {
        id,
        species,
        homePos: { ...homePos },
        wallAwayDir: { x: wallAwayDir.x, y: 0, z: wallAwayDir.z },
        worldPos: { ...homePos },
        yawRad: i * 0.9,
        gaitPhase: i * 1.4,
        wanderPhase: i * 1.4,
        state: 'idle',
        fleeTimerS: 0,
        bundle,
      };

      this.syncBundleTransform(agent.bundle, agent.worldPos, agent.yawRad);
      this.wildlife.push(agent);
    }
  }

  private updateGait(
    agent: PedestrianAgent | WildlifeAgent,
    travelM: number,
    dt: number,
    strideM: number,
  ): void {
    const rig = agent.bundle;
    if (!rig) return;
    let swing: number;
    if (travelM > 0) {
      const tau = Math.PI * 2;
      agent.gaitPhase = (agent.gaitPhase + tau * travelM / strideM) % tau;
      const speedMps = travelM / dt;
      const amplitude = Math.min(agent.state === 'fleeing' ? 0.55 : 0.32, speedMps * 0.28);
      swing = Math.sin(agent.gaitPhase) * amplitude;
    } else {
      // Threat can remain active at the edge of a refuge. Rest the feet
      // when the actor stops translating instead of running on the spot.
      swing = rig.limbs[0].rotation.x;
      if (swing === 0) return;
      swing *= Math.exp(-18 * dt);
      if (Math.abs(swing) < 1e-4) swing = 0;
    }
    // Human rig: left/right legs, then left/right arms; quadrupeds:
    // front left/right, then hind left/right. Both use opposing pairs.
    for (let i = 0; i < rig.limbs.length; i++) {
      rig.limbs[i].rotation.x = i === 0 || i === 3 ? swing : -swing;
    }
  }

  private syncBundleTransform(
    bundle: ArticulatedCreatureBundle | null,
    worldPos: Vec3,
    yawRad: number,
  ): void {
    if (!bundle) return;
    const local = worldToLocal(worldPos, this.originOffset);
    bundle.root.position.set(local.x, local.y, local.z);
    if (!bundle.root.rotationQuaternion) {
      bundle.root.rotationQuaternion = new Quaternion();
    }
    Quaternion.FromEulerAnglesToRef(0, yawRad, 0, bundle.root.rotationQuaternion);
  }
}
