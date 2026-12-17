import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { IRoadGraphQuery, RoadSample, AIConfigSpec, RockfallRuntimeState, RescueCall } from '../schemas/index.ts';
import type { FloatingOriginManager } from '../world/FloatingOriginManager.ts';
import { AIMeshFactory, type AIVehicleMeshBundle } from './AIMeshFactory.ts';
import fleet from '../schemas/data/ai_config.json' with { type: 'json' };
import { WEATHER_CATALOG } from '../world/WeatherAndDisasterSystem.ts';

export class RescueDispatch {
  private unit?: AIVehicleMeshBundle;
  public call?: RescueCall;
  constructor(private graph: IRoadGraphQuery, private origin: FloatingOriginManager,
    private scene?: Scene, saved?: RescueCall) {
    this.call = saved && {...saved};
  }

  public request(site: RoadSample, mechanical: boolean, passengers: number) {
    if (this.call) return;
    const start = site.sNorm < 0.5 ? 0 : 1;
    this.call = {
      segment: site.segmentId, start, s: start, goal: site.sNorm,
      phase: 'responding', serviceS: 0, passengers,
      role: mechanical ? 'Mechanic' : passengers ? 'Rescue coach' : 'Rescue team',
    };
  }

  public step(dt: number, closures: RockfallRuntimeState[], storm: boolean): boolean {
    const c = this.call;
    if (!c) return false;
    const segment = this.graph.getGraph().segments.find(s => s.id === c.segment);
    if (!segment) { this.dispose(); return false; }
    const ds = (storm ? 3 : 7) * dt / segment.lengthM;
    const dir = c.start === 0 ? 1 : -1;
    const remaining = Math.abs(c.goal-c.s)*segment.lengthM;
    const blocked = closures.some(r => {
      if (r.segmentId !== c.segment || !['blocking','falling'].includes(r.status)) return false;
      const location = WEATHER_CATALOG.rockfallZones.find(z => z.id === r.id)?.sNorm;
      return location !== undefined && (location-c.s)*dir >= 0 && (location-c.goal)*dir <= 0;
    });
    const prev = c.s;
    let arrived = false;
    if (c.phase !== 'on scene') {
      if (blocked) c.phase = 'waiting for clearance';
      else if (remaining > 9.001) {
        c.phase = 'responding';
        c.s += dir * Math.min(ds,(remaining-9)/segment.lengthM);
      } else {
        c.phase = 'on scene';
        arrived = true;
      }
    } else c.serviceS += dt;
    if (this.scene) {
      if (!this.unit) {
        const template = (fleet as AIConfigSpec).fleetTemplates.find(t => t.role === (c.passengers ? 'bus' : 'car'))!;
        this.unit = new AIMeshFactory(this.scene).createVehicleMesh('rescue',{...template,primaryColor:'#e54228'});
      }
      const pose = this.graph.sampleSegment(c.segment,c.s);
      const pos = this.origin.worldToLocal(pose.worldPos);
      const unit = this.unit;
      unit.root.position.set(pos.x,pos.y,pos.z);
      unit.root.rotation.y = Math.atan2(dir*pose.tangent.x,dir*pose.tangent.z);
      unit.root.rotation.x = -dir*pose.slopeRad;
      for (const w of unit.wheelPivots) w.rotation.x += Math.abs(c.s-prev)*segment.lengthM/unit.wheelRadiusM;
      for (const light of unit.hazardLightMaterials) {
        light.emissiveColor = Math.floor(this.scene.getFrameId()/12)%2 ? new Color3(1,0.37,0) : Color3.Black();
      }
    }
    return arrived;
  }
  public dispose() { this.unit?.dispose(); this.unit = undefined; this.call = undefined; }
}
