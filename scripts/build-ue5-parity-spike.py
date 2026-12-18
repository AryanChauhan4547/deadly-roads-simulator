#!/usr/bin/env python3
"""Validate original coach and generate a GLB road strip for Unreal import."""
import argparse
from hashlib import sha256
import json
import math
from pathlib import Path
import struct


def require(ok, message):
    if not ok:
        raise ValueError(message)


def point(row):
    p = tuple(float(row[k]) for k in 'xyz')
    require(all(map(math.isfinite, p)), 'Non-finite route position')
    return p


def to_gltf(ue_cm):
    x, y, z = ue_cm
    return y / 100, z / 100, -x / 100


def to_ue(gltf_m):
    x, y, z = gltf_m
    return -100*z, 100*x, 100*y


def parse_glb(raw):
    require(len(raw) >= 20, 'Truncated GLB')
    magic, version, length, size, kind = struct.unpack_from('<4sIIII', raw)
    require((magic, version, length, kind) == (b'glTF', 2, len(raw), 0x4E4F534A),
            'Expected GLB v2 with JSON first')
    require(size > 0 and size % 4 == 0 and 20 + size <= length, 'Bad GLB JSON chunk')
    return json.loads(raw[20:20+size])


def coach_contract(raw, coach):
    data = parse_glb(raw)
    nodes = {n['name']: (i, n) for i, n in enumerate(data['nodes'])}
    root = nodes['Ridgeglass34'][1]
    for name in ('Driver_Eye', 'Cab_SteeringWheel', 'DriverConsole',
                 'Steer_FL', 'Steer_FR', 'Roll_RL', 'Roll_RR'):
        require(nodes[name][0] in root['children'], f'Missing direct coach child {name}')
    eye = nodes['Driver_Eye'][1]
    ex, ey, ez = eye['translation']
    x, y, z, w = eye['rotation']
    direction = (-2*(x*z+y*w), -2*(y*z-x*w), -(1-2*(x*x+y*y)))
    fov = eye['extras']['horizontalFovDeg']
    require(abs(ex-.625)<.002 and 1.9<ey<2.4 and ez<-3 and direction[2]<-.8 and 75<fov<110,
            'Driver_Eye does not look forward from RHD seat')
    wheels = {}
    for index, tag in enumerate(('F', 'R')):
        axle = coach['axles'][index]
        for sign, side in ((-1, 'L'), (1, 'R')):
            name = f'Roll_{tag}{side}'
            roll_id, pivot = nodes[name]
            if index == 0:
                steer = nodes['Steer_F'+side][1]
                require(roll_id in steer['children'] and
                        math.dist(pivot.get('translation', [0,0,0]), (0,0,0)) <= .002,
                        f'{name} is not centred beneath its steering pivot')
                pivot = steer
            target = (sign*axle['trackWidthM']/2, axle['wheelRadiusM'], -axle['zOffsetM'])
            require(math.dist(pivot['translation'], target) <= .002, f'Wheel alignment: {name}')
            wheels[name] = to_ue(pivot['translation'])
    count = 0
    for mesh in data['meshes']:
        for prim in mesh['primitives']:
            n = data['accessors'][prim['indices']]['count']
            require(prim.get('mode', 4) == 4 and n % 3 == 0, 'Expected indexed triangles')
            count += n//3
    return {'sha256':sha256(raw).hexdigest(), 'sizeBytes':len(raw), 'triangles':count,
            'driverEyeOffsetUeCm':to_ue(eye['translation']),
            'driverDirectionUe':tuple(v/100 for v in to_ue(direction)),
            'horizontalFovDeg':fov, 'wheelPivotsUeCm':wheels,
            'collisionBodyWidthCm':coach['widthM']*100}


def pad4(buf, b=b'\x00'):
    return buf + b * (-len(buf) % 4)


def to_glb(vertices, triangles):
    geometry = b''.join(struct.pack('<3f', *v) for v in vertices)
    indices = b''.join(struct.pack('<3I', *tri) for tri in triangles)
    payload = pad4(geometry+indices)
    gltf = {'asset':{'version':'2.0','generator':'Deadly Roads native parity spike'},
            'scene':0, 'scenes':[{'nodes':[0]}],
            'nodes':[{'name':'SM_Parity_LowerGorge','mesh':0}],
            'meshes':[{'primitives':[{'attributes':{'POSITION':0},'indices':1,'material':0}]}],
            'materials':[{'name':'Parity gravel','pbrMetallicRoughness':{
                'baseColorFactor':[.24,.20,.16,1],'roughnessFactor':.88,'metallicFactor':0}}],
            'buffers':[{'byteLength':len(payload)}],
            'bufferViews':[{'buffer':0,'byteLength':len(geometry),'target':34962},
                           {'buffer':0,'byteOffset':len(geometry),'byteLength':len(indices),'target':34963}],
            'accessors':[{'bufferView':0,'componentType':5126,'count':len(vertices),'type':'VEC3',
                          'min':[min(x) for x in zip(*vertices)],'max':[max(x) for x in zip(*vertices)]},
                         {'bufferView':1,'componentType':5125,'count':3*len(triangles),'type':'SCALAR'}]}
    header = pad4(json.dumps(gltf, separators=(',',':')).encode(), b' ')
    return (struct.pack('<4sIIII', b'glTF', 2, 28+len(header)+len(payload),len(header),0x4E4F534A)
            + header + struct.pack('<II',len(payload),0x004e4942) + payload)


def build_route(fixture):
    rows = fixture['samples']
    require(len(rows)>=3 and rows[0]['sM']==0 and rows[-1]['sM']==fixture['lengthM'],
            'Invalid route endpoints')
    require(all(a['sM']<b['sM'] for a,b in zip(rows, rows[1:])), 'Unordered route stations')
    require(all(r['cliffSide'] in ('none','left','right') for r in rows), 'Unknown cliff side')
    stations = [(point(r['leftEdgeCm']),point(r['rightEdgeCm'])) for r in rows]
    require(all(abs(math.dist(l,r)-row['widthCm'])<=.5 for row,(l,r) in zip(rows, stations)),
            'Road width disagrees with its measured edges')
    vertices = [to_gltf(p) for edge in stations for p in edge]
    triangles = []
    for i in range(0,len(vertices)-2,2):
        for a,b,c in ((i,i+1,i+2),(i+1,i+3,i+2)):
            va,vb,vc = (vertices[k] for k in (a,b,c))
            area = (vb[2]-va[2])*(vc[0]-va[0]) - (vb[0]-va[0])*(vc[2]-va[2])
            require(abs(area)>1e-8, f'Degenerate road face near vertex {i}')
            triangles.append((a,b,c) if area>0 else (a,c,b))
    route = to_glb(vertices,triangles)
    ford = [r for r in rows if r['fordDesignDepthCm']>0]
    require(ford, 'Missing original shallow ford design')
    i = min(range(1,len(rows)-1), key=lambda j: abs(rows[j]['sM']-.015*fixture['lengthM']))
    before,start,after = rows[i-1:i+2]
    d = tuple(y-x for x,y in zip(point(before['centerCm']),point(after['centerCm'])))
    return route, {'segmentId':fixture['segmentId'], 'lengthM':rows[-1]['sM'],
                   'stationCount':len(rows),'vertices':len(vertices),'triangles':len(triangles),
                   'boundsUeCm':{name:[fn(p[i] for station in stations for p in station) for i in range(3)]
                                 for name,fn in [('min',min),('max',max)]},
                   'spawnNearestStationM':start['sM'],'spawnUeCm':point(start['centerCm']),
                   'spawnYawDeg':math.degrees(math.atan2(d[1],d[0])),
                   'fordFirstStationM':ford[0]['sM'],'fordLastStationM':ford[-1]['sM'],
                   'fordDesignDepthCm':max(r['fordDesignDepthCm'] for r in ford),
                   'routeGlbSha256':sha256(route).hexdigest()}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('fixture',type=Path)
    p.add_argument('coach',type=Path)
    p.add_argument('--out',type=Path,default=Path('tests/artifacts/native/spike'))
    p.add_argument('--coach-sha256')
    p.add_argument('--check-only',action='store_true')
    args = p.parse_args()
    fixture_raw = args.fixture.read_bytes()
    fixture = json.loads(fixture_raw)
    require((fixture['schemaVersion'],fixture['kind'],fixture['segmentId'],fixture['coach']['id']) ==
            (1,'native-parity-fixture','seg-main-01','himachal-sherpa-420'),'Unexpected canonical fixture')
    route, route_contract = build_route(fixture)
    coach_raw = args.coach.read_bytes()
    if args.coach_sha256:
        require(sha256(coach_raw).hexdigest()==args.coach_sha256.lower(), 'Coach file hash mismatch')
    report = {'kind':'ue5-native-parity-import-inputs-v1','status':'inputs-validated',
              'notVerified':['Unreal import','terrain beyond road strip','water or collision parity',
                             'runtime live instruments','Apple Silicon or FPS'],
              'fixtureSha256':sha256(fixture_raw).hexdigest(),'route':route_contract,
              'coach':coach_contract(coach_raw,fixture['coach']),'scene':fixture['scene']}
    result = json.dumps(report,indent=2)+'\n'
    if not args.check_only:
        args.out.mkdir(parents=True,exist_ok=True)
        (args.out/'SM_Parity_LowerGorge.glb').write_bytes(route)
        (args.out/'ue5-parity-import.json').write_text(result,encoding='utf-8')
    print(result,end='')


if __name__=='__main__':
    main()
