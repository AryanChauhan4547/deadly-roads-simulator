#!/usr/bin/env python3
"""Build an Unreal Editor-only Lower Gorge level from validated local inputs."""
import argparse
from hashlib import sha256
import json
import math
import os
from pathlib import Path
import re
import struct

GENERATED = '/Game/DRParityGenerated'
ASSET_DIR = f'{GENERATED}/Road'
MAP = f'{GENERATED}/L_Parity_LowerGorge'
ROAD = 'SM_Parity_LowerGorge.glb'
MANIFEST = 'ue5-parity-import.json'
NOT_VERIFIED = [
    'original coach mesh hierarchy and independent wheel pivots in Unreal',
    'native driving and Chaos suspension',
    'road collision in Play In Editor or cooked game',
    'terrain, ford water, rain or live instrument parity',
    'packaged executable, Apple Silicon or FPS',
]


def require(condition, description):
    if not condition:
        raise ValueError(description)


def vec3(raw):
    require(isinstance(raw, (list, tuple)) and len(raw) == 3, 'Expected three components')
    value = tuple(float(i) for i in raw)
    require(all(math.isfinite(i) for i in value), 'Non-finite position or direction')
    return value


def gltf_to_ue(point):
    x, y, z = vec3(point)
    return -100*z, 100*x, 100*y


def check_bounds(expected, actual, tolerance=2):
    for key in ('min', 'max'):
        a, b = vec3(actual[key]), vec3(expected[key])
        require(all(abs(m-n) <= tolerance for m, n in zip(a,b)),
                f'Road {key} outside {tolerance} cm tolerance: actual {a}, expected {b}. '
                'Check glTF scale, forward axis, mesh pivot and import preset.')


def build_plan(input_dir):
    manifest = json.loads((input_dir / MANIFEST).read_text(encoding='utf-8'))
    require((manifest['kind'], manifest['status']) == ('ue5-native-parity-import-inputs-v1', 'inputs-validated'),
            'Unsupported or unvalidated native manifest')
    route, coach = manifest['route'], manifest['coach']
    require((route['segmentId'],route['lengthM']) == ('seg-main-01',1195), 'Expected canonical Lower Gorge')
    blob = (input_dir / ROAD).read_bytes()
    road_hash = sha256(blob).hexdigest()
    require(road_hash == route['routeGlbSha256'], 'Road GLB SHA-256 differs from the manifest')
    require(len(blob) >= 20, 'Truncated road GLB')
    magic, version, total, size, chunk = struct.unpack_from('<4sIIII', blob)
    require((magic, version, total, chunk) == (b'glTF', 2, len(blob), 0x4E4F534A) and
            size > 0 and size % 4 == 0 and 20 + size <= total, 'Invalid road GLB v2 header')
    model = json.loads(blob[20:20+size])
    require(model['scenes'] == [{'nodes':[0]}] and model['nodes'] == [{'name':'SM_Parity_LowerGorge','mesh':0}],
            'Expected one road mesh at the world origin with no node transform')
    primitive = model['meshes'][0]['primitives'][0]
    require(len(model['meshes']) == 1 and len(model['meshes'][0]['primitives']) == 1 and
            primitive.get('mode', 4) == 4, 'Road GLB is not a single indexed triangle surface')
    positions = model['accessors'][primitive['attributes']['POSITION']]
    index = model['accessors'][primitive['indices']]
    require((positions['type'], positions['count'], index['type'], index['count']) ==
            ('VEC3', route['vertices'], 'SCALAR', route['triangles']*3), 'Road geometry counts differ from the manifest')
    require(route['vertices'] == route['stationCount']*2 and route['triangles'] == 2*(route['stationCount']-1),
            'Road is not a connected two-edge strip')
    bounds = [gltf_to_ue(positions[key]) for key in ('min','max')]
    raw_bounds = {key:[fn(component) for component in zip(*bounds)] for key,fn in [('min',min),('max',max)]}
    check_bounds(route['boundsUeCm'], raw_bounds, 0.05)
    origin = vec3(route['spawnUeCm'])
    require(all(a <= b <= c for a,b,c in zip(raw_bounds['min'],origin,raw_bounds['max'])) and
            0 < route['spawnNearestStationM'] < route['lengthM'], 'Spawn is outside canonical road bounds')
    yaw = float(route['spawnYawDeg'])
    require(math.isfinite(yaw) and -180 <= yaw <= 180, 'Invalid spawn heading')
    eye = vec3(coach['driverEyeOffsetUeCm'])
    direction = vec3(coach['driverDirectionUe'])
    fov = float(coach['horizontalFovDeg'])
    require(min(eye)>0 and direction[0]>0.8 and abs(math.hypot(*direction)-1)<0.02 and 75<=fov<=110,
            'Invalid forward right-hand driver-eye reference')
    co, si = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    delta = (eye[0]*co-eye[1]*si, eye[0]*si+eye[1]*co, eye[2])
    camera = tuple(a+b for a,b in zip(origin, delta))
    pitch = math.degrees(math.atan2(direction[2], math.hypot(direction[0],direction[1])))
    eye_yaw = yaw + math.degrees(math.atan2(direction[1],direction[0]))
    return {
        'map': MAP, 'roadAssetDirectory': ASSET_DIR, 'roadSha256': road_hash,
        'roadTrianglesSource': route['triangles'], 'boundsUeCm': raw_bounds,
        'groundReferenceUeCm': origin, 'vehicleHeadingYawDeg': yaw,
        # PlayerStart has clearance above the rig origin retained separately.
        'playerStartUeCm': (origin[0],origin[1],origin[2]+120),
        'driverEyeUeCm': camera, 'driverEyeRotationDeg': {'pitch':pitch,'yaw':eye_yaw,'roll':0},
        'driverHorizontalFovDeg': fov, 'coachSourceSha256': coach['sha256'],
        'fixtureSha256': manifest['fixtureSha256'],
    }


SUPPORTED_EDITOR_LINES = {(5, 6), (5, 9)}
EDITOR_METHODS = (
    'get_editor_subsystem',
    'Paths.project_dir', 'Paths.convert_relative_path_to_full',
    'EditorLoadingAndSavingUtils.get_dirty_map_packages',
    'EditorAssetSubsystem.does_directory_exist', 'EditorAssetSubsystem.set_dirty_flag',
    'EditorAssetSubsystem.save_directory',
    'AssetToolsHelpers.get_asset_tools', 'AssetTools.import_asset_tasks', 'AssetImportTask.get_objects',
    'AssetImportTask.set_editor_property',
    'StaticMesh.get_bounding_box', 'StaticMeshComponent.set_static_mesh',
    'StaticMeshComponent.set_collision_profile_name',
    'LevelEditorSubsystem.new_level', 'LevelEditorSubsystem.save_current_level',
    'EditorActorSubsystem.spawn_actor_from_class', 'CameraComponent.set_field_of_view',
)
EDITOR_SYMBOLS = ('Vector','Rotator','StaticMeshActor','PlayerStart','CameraActor','DirectionalLight',
                  'EditorAssetSubsystem','LevelEditorSubsystem','EditorActorSubsystem','StaticMesh','StaticMeshComponent',
                  'CameraComponent','CollisionTraceFlag.CTF_USE_COMPLEX_AS_SIMPLE')


def check_editor_capabilities(u, report):
    def resolve(path):
        node = u
        for part in path.split('.'):
            node = getattr(node, part, None)
        return node
    get_version = resolve('SystemLibrary.get_engine_version')
    require(callable(get_version), 'Unreal Editor cannot report its engine version')
    version = str(get_version()).strip()
    report['editorVersion'] = version
    match = re.match(r'^(\d+)\.(\d+)\.(\d+)(?:[-+ ]|$)', version)
    require(match and (int(match[1]), int(match[2])) in SUPPORTED_EDITOR_LINES,
            f'Unsupported editor version {version!r}; accepted API lines are 5.6.x and 5.9.x')
    missing = [key for key in EDITOR_METHODS if not callable(resolve(key))]
    missing.extend(key for key in EDITOR_SYMBOLS if resolve(key) is None)
    report['missingEditorCapabilities'] = missing
    require(not missing, 'Editor capability check failed: ' + ', '.join(missing))
    report['editorCapabilityLine'] = f'{match[1]}.{match[2]}'


def editor_bootstrap(u, input_dir, plan, report):
    project_dir = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()))
    require((project_dir / 'DeadlyRoadsParity.uproject').is_file(), 'Open the dedicated DeadlyRoadsParity project')
    require(not u.EditorLoadingAndSavingUtils.get_dirty_map_packages(), 'Save any current editor level before bootstrap')
    assets = u.get_editor_subsystem(u.EditorAssetSubsystem)
    require(not (project_dir / 'Content' / 'DRParityGenerated').exists()
            and not assets.does_directory_exist(GENERATED),
            f'{GENERATED} is already present; use a clean project copy. Nothing was overwritten.')
    report['stage'] = 'asset-import'
    task = u.AssetImportTask()
    for key,value in {'filename': str(input_dir / ROAD), 'destination_path': ASSET_DIR,
                      'automated': True, 'async_': False, 'replace_existing': False, 'save': False}.items():
        task.set_editor_property(key, value)
    u.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    objects = list(task.get_objects())
    meshes = [o for o in objects if isinstance(o,u.StaticMesh)]
    require(len(meshes) == 1, f'Expected exactly one imported road StaticMesh, got {len(meshes)}')
    require(all(o.get_path_name().startswith(ASSET_DIR + '/') for o in objects),
            'Import returned an asset outside its dedicated road directory')
    mesh = meshes[0]
    report['stage'] = 'imported-bounds'
    box = mesh.get_bounding_box()
    observed = {k:vec3((v.x,v.y,v.z)) for k,v in [('min',box.min),('max',box.max)]}
    report['importedBoundsUeCm'] = observed
    check_bounds(plan['boundsUeCm'], observed)
    body = mesh.get_editor_property('body_setup')
    require(body is not None, 'Road mesh did not provide a physics BodySetup')
    body.set_editor_property('collision_trace_flag', u.CollisionTraceFlag.CTF_USE_COMPLEX_AS_SIMPLE)
    assets.set_dirty_flag(mesh, True)
    require(assets.save_directory(ASSET_DIR, only_if_is_dirty=False), 'Cannot save validated road and materials')
    report['roadAsset'] = mesh.get_path_name()

    report['stage'] = 'new-level'
    levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
    actors = u.get_editor_subsystem(u.EditorActorSubsystem)
    require(levels.new_level(MAP,is_partitioned_world=False), f'Could not create blank level {MAP}')
    labels = []
    def actor(kind, label, position, **rotation):
        item = actors.spawn_actor_from_class(kind,u.Vector(*position),u.Rotator(**rotation))
        require(item is not None, f'Could not spawn {label}')
        item.set_actor_label(label)
        labels.append(label)
        return item
    road = actor(u.StaticMeshActor,'DR_LowerGorge_Road',(0,0,0))
    component = road.get_component_by_class(u.StaticMeshComponent)
    require(component is not None and component.set_static_mesh(mesh), 'Could not assign validated road mesh')
    component.set_collision_profile_name('BlockAll')
    actor(u.PlayerStart,'DR_LowerGorge_PlayerStart',plan['playerStartUeCm'],yaw=plan['vehicleHeadingYawDeg'])
    camera = actor(u.CameraActor,'DR_Coach_SeatReference',plan['driverEyeUeCm'],**plan['driverEyeRotationDeg'])
    camera.get_component_by_class(u.CameraComponent).set_field_of_view(plan['driverHorizontalFovDeg'])
    actor(u.DirectionalLight,'DR_Diagnostic_Daylight',(0,0,650),pitch=-45,yaw=-35)
    report['stage'] = 'save-level'
    require(levels.save_current_level(), f'Could not save generated map {MAP}')
    report['stagedActorLabels'] = labels
    report['collisionConfiguration'] = 'Static road: Use Complex As Simple + BlockAll. Gameplay collision not tested.'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--inputs', default=os.environ.get('DR_UE5_INPUTS'), type=Path)
    parser.add_argument('--report', default=os.environ.get('DR_UE5_REPORT'), type=Path)
    parser.add_argument('--check-only', action='store_true')
    args, _ = parser.parse_known_args()
    if args.inputs is None:
        parser.error('Provide --inputs or DR_UE5_INPUTS')
    report = {'kind':'ue5-native-level-bootstrap-v1','stage':'validate-inputs','notVerified':NOT_VERIFIED}
    failure = None
    try:
        path = args.inputs.resolve(strict=True)
        plan = report['plan'] = build_plan(path)
        if args.check_only:
            report['status'] = 'offline-plan-validated'
        else:
            report['stage'] = 'editor-startup'
            try:
                import unreal
            except ImportError as exc:
                raise ValueError('Unreal Editor Python is unavailable. Use --check-only outside the Editor.') from exc
            report['stage'] = 'editor-capabilities'
            check_editor_capabilities(unreal, report)
            editor_bootstrap(unreal,path,plan,report)
            report['status'] = 'editor-level-saved'
    except Exception as exc:  # Preserve reflected UE and offline failures in the report.
        report['status'],report['error'] = 'failed',str(exc)
        failure = exc
    text = json.dumps(report,indent=2,sort_keys=True,allow_nan=False)+'\n'
    if args.report:
        args.report.parent.mkdir(parents=True,exist_ok=True)
        args.report.write_text(text,encoding='utf-8')
    print(text,end='')
    if failure is not None:
        raise RuntimeError(f"Bootstrap did not finish ({report['stage']}): {failure}") from failure


if __name__ == '__main__':
    main()
