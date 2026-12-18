#!/usr/bin/env python3
"""Report first; explicitly compile or import on an authorized Mac with UE 5.9 installed."""
import argparse
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys

import bootstrap_lower_gorge as bootstrap

PROJECT = Path(__file__).resolve().parents[1] / 'DeadlyRoadsParity.uproject'
EDITOR_TARGET = 'DeadlyRoadsParityEditor'
VERSION_LINE = (5, 9)
VERSION_REL = Path('Engine/Build/Build.version')
EDITOR_REL = Path('Engine/Binaries/Mac/UnrealEditor.app/Contents/MacOS/UnrealEditor')
BUILD_REL = Path('Engine/Build/BatchFiles/Mac/Build.sh')
LEVEL_FILE = Path('Content/DRParityGenerated/L_Parity_LowerGorge.umap')
STATUS = {
    'report': 'host-reported',
    'compile-editor': 'editor-build-command-succeeded',
    'import-road': 'road-map-import-confirmed',
}
NOT_VERIFIED = ['native coach import and driving', 'packaged executable', 'physical frame timing']


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def version_info(root):
    path = root / VERSION_REL
    require(path.is_file(), f'No installed engine metadata at {path}')
    info = json.loads(path.read_text(encoding='utf-8'))
    values = tuple(info.get(key) for key in ('MajorVersion', 'MinorVersion', 'PatchVersion'))
    require(all(type(value) is int and value >= 0 for value in values), 'Invalid Build.version fields')
    return values, info.get('Changelist')


def tool_probe(args):
    try:
        result = subprocess.run(args, capture_output=True, text=True, check=False, timeout=20)
    except (OSError, subprocess.TimeoutExpired) as exc:
        return {'ok': False, 'output': str(exc)}
    return {'ok': result.returncode == 0, 'output': (result.stdout or result.stderr).strip()}


def capture_host(root, report):
    host = report['host'] = {'system': platform.system(), 'machine': platform.machine()}
    if host['system'] == 'Darwin':
        host['macOS'] = platform.mac_ver()[0]
        developer = tool_probe(['/usr/bin/xcode-select', '-p'])
        skipped = {'ok': False, 'output': 'Skipped until full Xcode is selected'}
        xcode = tool_probe(['/usr/bin/xcodebuild', '-version']) if (
            developer['ok'] and (Path(developer['output']) / 'usr/bin/xcodebuild').is_file()
        ) else skipped
        sdk = tool_probe(['/usr/bin/xcrun', '--sdk', 'macosx', '--show-sdk-version']) if xcode['ok'] else skipped
        report['toolchain'] = {'xcode': xcode, 'developerPath': developer, 'macOSSDK': sdk}
    version, changelist = version_info(root)
    report['engine'] = {
        'version': '.'.join(map(str, version)), 'changelist': changelist,
        'matchesRequestedLine': version[:2] == VERSION_LINE,
        'hasMacEditor': os.access(root / EDITOR_REL, os.X_OK) and (root / EDITOR_REL).is_file(),
        'hasMacBuildTool': os.access(root / BUILD_REL, os.X_OK) and (root / BUILD_REL).is_file(),
    }
    require(version[:2] == VERSION_LINE, 'Native production target requires actual Unreal 5.9.x')
    return version


def compile_editor(root, project, report, run=subprocess.run):
    require(report['engine']['hasMacBuildTool'], 'Missing executable Mac Build.sh in this Unreal installation')
    require(all(item['ok'] for item in report['toolchain'].values()),
            'Active Xcode and macOS SDK probes failed. No tools were downloaded or switched.')
    report['target'] = {'name': EDITOR_TARGET, 'configuration': 'Development', 'platform': 'Mac', 'arch': 'arm64'}
    # Use the installed engine's script; do not assume a standalone dotnet location.
    run([str(root / BUILD_REL), EDITOR_TARGET, 'Mac', 'Development', f'-Project={project}',
         '-architecture=arm64', '-NoHotReload'], check=True)


def verify_import(import_report, project, plan, version):
    result = json.loads(import_report.read_text(encoding='utf-8'))
    require(result.get('kind') == 'ue5-native-level-bootstrap-v1' and result.get('status') == 'editor-level-saved',
            'Editor did not report a completed, saved road import')
    reported_version = re.match(r'^([0-9]+)\.([0-9]+)\.([0-9]+)(?:[-+ ]|$)', result.get('editorVersion', ''))
    require(reported_version and tuple(map(int, reported_version.groups())) == version,
            'Loaded Editor version does not match the selected engine')
    saved = result.get('plan', {})
    require(saved.get('roadSha256') == plan['roadSha256'] and saved.get('map') == bootstrap.MAP,
            'Editor report does not match the previewed road hash and target map')
    require((project.parent / LEVEL_FILE).is_file(), 'Editor report has no matching generated map on disk')
    road = result.get('roadAsset', '')
    road_prefix = bootstrap.ASSET_DIR + '/'
    require(road.startswith(road_prefix), 'Editor has no matching validated road asset')
    road_name = road.removeprefix(road_prefix).split('.')[0]
    require(road_name.isidentifier()
            and (project.parent / 'Content/DRParityGenerated/Road' / f'{road_name}.uasset').is_file(),
            'Editor report has no matching generated road mesh on disk')
    return result


def import_road(root, project, inputs, import_report, version, report, run=subprocess.run):
    require(report['engine']['hasMacEditor'], 'Missing executable Unreal Editor in this Unreal installation')
    require(inputs is not None and import_report is not None, 'Provide --inputs and a new --import-report path')
    require(not import_report.exists() and not import_report.is_symlink(), 'Use a new --import-report path')
    require(not (project.parent / 'Content/DRParityGenerated').exists(),
            'Generated content already exists; import uses a clean worktree and never overwrites it')
    plan = bootstrap.build_plan(inputs)
    report['roadSha256'] = plan['roadSha256']
    env = {**os.environ, 'DR_UE5_INPUTS': str(inputs), 'DR_UE5_REPORT': str(import_report)}
    cmd = [str(root / EDITOR_REL), str(project),
           f'-ExecutePythonScript={project.parent / "Scripts/bootstrap_lower_gorge.py"}', '-log']
    run(cmd, check=True, env=env)
    require(import_report.is_file(), 'Editor exited without the required bootstrap report')
    result = verify_import(import_report, project, plan, version)
    report.update(editorVersion=result['editorVersion'], map=bootstrap.MAP, roadAsset=result['roadAsset'])


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('stage', choices=STATUS, default='report', nargs='?')
    parser.add_argument('--ue-root', type=Path, default=os.environ.get('UE_ROOT'),
                        required='UE_ROOT' not in os.environ)
    parser.add_argument('--inputs', type=Path)
    parser.add_argument('--import-report', type=Path)
    args = parser.parse_args(argv)
    report = {'kind': 'deadly-roads-ue59-mac-host-v1', 'stage': args.stage, 'notVerified': NOT_VERIFIED}
    try:
        root = args.ue_root.expanduser().resolve()
        version = capture_host(root, report)
        if args.stage != 'report':
            require(report['host']['system'] == 'Darwin' and report['host']['machine'] == 'arm64',
                    'Compile/import requires a native Apple Silicon macOS shell')
            require(PROJECT.is_file(), 'Dedicated Unreal project descriptor not found')
        if args.stage == 'compile-editor':
            compile_editor(root, PROJECT, report)
        elif args.stage == 'import-road':
            inputs = args.inputs.expanduser().resolve() if args.inputs else None
            # Keep the leaf unresolved so import_road can notice a dangling symlink.
            output = (args.import_report.parent.expanduser().resolve() / args.import_report.name
                      if args.import_report else None)
            import_road(root, PROJECT, inputs, output, version, report)
        report['status'] = STATUS[args.stage]
    except (ValueError, OSError, subprocess.CalledProcessError) as exc:
        report.update(status='failed', error=str(exc))
    print(json.dumps(report, indent=2))
    return int(report['status'] == 'failed')


if __name__ == '__main__':
    sys.exit(main())
