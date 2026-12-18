#!/usr/bin/env python3
"""Bake the ORIGINAL native strip into Unity metres; no engine or packages required."""
import argparse
import hashlib
import json
from pathlib import Path
import runpy
import struct

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
NATIVE = runpy.run_path(str(ROOT / 'scripts/build-ue5-parity-spike.py'))
FIXTURE_HASH = '8b2323b96f2234ae2f02617b015cb94c288ed95c0956049e92908bce9a490ead'
NATIVE_GLB_HASH = '4046015a7c7f61def8ddca4f29e1e292febab3533d2493019956889fda123a86'
BLOB = HERE / 'Assets/Editor/LowerGorgeMesh.json'


def vector(x, y, z):
    return dict(x=x, y=y, z=z)


def ue_to_unity(p):
    forward, right, up = p
    return vector(right / 100, up / 100, forward / 100)


def make_payload(raw):
    if hashlib.sha256(raw).hexdigest() != FIXTURE_HASH:
        raise ValueError('Source fixture changed: review parity and update the pinned revision first.')
    fixture = json.loads(raw)
    glb, route = NATIVE['build_route'](fixture)
    if hashlib.sha256(glb).hexdigest() != NATIVE_GLB_HASH:
        raise ValueError('Original road GLB differs from approved native parity revision.')
    gltf = NATIVE['parse_glb'](glb)
    primitive = gltf['meshes'][0]['primitives'][0]
    payload_start = 28 + struct.unpack_from('<I', glb, 12)[0]

    def elements(which, fmt):
        accessor = gltf['accessors'][which]
        view = gltf['bufferViews'][accessor['bufferView']]
        offset = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        count = accessor['count']
        layout = struct.Struct(fmt)
        # Only our pinned, densely packed original strip is supported.
        if view.get('byteStride', layout.size) != layout.size or view['byteLength'] != count * layout.size:
            raise ValueError('Unexpected native GLB layout')
        return list(layout.iter_unpack(glb[payload_start + offset:payload_start + offset + count*layout.size]))

    vertices = [vector(x, y, -z) for x, y, z in elements(primitive['attributes']['POSITION'], '<3f')]
    indices = [i for i, in elements(primitive['indices'], '<I')]
    # Reflect the RH glTF Z and reverse each triangle to keep its front face upward.
    triangles = [index for a,b,c in zip(indices[::3],indices[1::3],indices[2::3]) for index in (a,c,b)]
    result = dict(schema=1, segmentId=route['segmentId'], fixtureSha=FIXTURE_HASH,
                  sourceMeshSha=NATIVE_GLB_HASH, lengthM=route['lengthM'],
                  vertexCount=len(vertices), triangleCount=len(triangles)//3, vertices=vertices,
                  triangles=triangles, spawnM=ue_to_unity(route['spawnUeCm']),
                  spawnYawDeg=route['spawnYawDeg'], fordStartM=route['fordFirstStationM'],
                  fordEndM=route['fordLastStationM'], fordMaxDepthM=route['fordDesignDepthCm']/100)
    for i in range(0,len(triangles),3):
        a,b,c = (vertices[j] for j in triangles[i:i+3])
        if not (b['z']-a['z'])*(c['x']-a['x'])-(b['x']-a['x'])*(c['z']-a['z']) > 0:
            raise ValueError('Face has no upward normal')
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('fixture',type=Path,nargs='?',default=ROOT/'tests/artifacts/native/parity-fixture-v1.json')
    p.add_argument('--out',type=Path,default=BLOB)
    args=p.parse_args()
    blob = make_payload(args.fixture.read_bytes())
    args.out.parent.mkdir(parents=True,exist_ok=True)
    args.out.write_bytes((json.dumps(blob,allow_nan=False,separators=(',',':'))+'\n').encode('utf-8'))
    print(f"{blob['segmentId']}: {blob['lengthM']} m, {blob['vertexCount']} vertices, {blob['triangleCount']} triangles")


if __name__ == '__main__':
    main()
