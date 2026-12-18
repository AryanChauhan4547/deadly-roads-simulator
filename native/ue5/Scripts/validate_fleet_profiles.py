#!/usr/bin/env python3
"""Validate the offline native fleet seed; it cannot authorize a driveable vehicle."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import sys

DEFAULT = Path(__file__).resolve().parents[1] / 'Data/fleet-profiles.v1.json'
# Identity and art scope of exact, separately inspected exports; not Unreal runtime rig data.
MODELS = {
    'ridgeglass-34': ('bus', 530, '8cba02d608e0c436b4f075d54f52c18de784850b',
                     'SK_Ridgeglass34_r02_fit.fbx', '318c86e7af1436dc88b5e27f9ca8f30e6abd9226710ca72e63bfc19c7ad5e2c7',
                     {'designSeated': 34, 'placement': 'seat-geometry-only', 'runtimeActors': 'unverified'}),
    'ledgewing-22': ('bus', 360, 'b9b6dc7d32d105d0cd8d72e49a279b916d2f48de',
                     'ledgewing22-hero.glb', 'f5799fd35412c06c0f613fd1be9589bd00b8459bd740ef0d9ef1feb2def7e2eb',
                     {'designSeated': 22, 'placement': 'named-source-anchor-candidates', 'runtimeActors': 'unverified'}),
    'spurline-r4': ('truck', 336, '51e7caeac15de6183e9133344255aadca450d551',
                    'spurline-r4-lod0-mirror-fit.fbx', '50b05a4e66cb2eef96ba369c2321f4101ed57d8ad7b9ef418c59fb3d3176b618',
                    None),
}
SPURLINE_COUPLING = {
    'kind': 'recovery-art-anchors-only', 'anchors': ['Front_Tow_Socket', 'Underlift_Hinge', 'Winch_Axis'],
    'hitchInterface': None, 'loadedTrailerMassKg': None, 'tongueLoadKg': None, 'axleLoadLimitsKg': None,
}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def fields(obj, keys, scope):
    require(isinstance(obj, dict) and obj.keys() == set(keys.split()), f'{scope}: unexpected or missing fields')


def unique_fields(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, f'Duplicate JSON field: {key}')
        result[key] = value
    return result


def check_variants(variants, lane):
    require(isinstance(variants, list), f'{lane}: expected a list independent of models')
    keys = set()
    for variant in variants:
        fields(variant, 'id modelId status definition', lane)
        require(all(isinstance(value, str) and value.strip() for value in variant.values()), f'{lane}: empty field')
        key = (variant['modelId'], variant['id'].strip().casefold())
        require(variant['modelId'] in MODELS and key not in keys and variant['status'] == 'design-only',
                f'{lane}: variants need an existing model, a distinct local ID and no release status')
        keys.add(key)


def validate(doc):
    fields(doc, 'schemaVersion distinctModelTargets models transmissionConfigurations materialVariants futureCategories', 'fleet')
    require(type(doc['schemaVersion']) is int and doc['schemaVersion'] == 1, 'Only offline fleet v1 is supported')
    require(doc['distinctModelTargets'] == {'truck': 50, 'bus': 50}
            and all(type(n) is int for n in doc['distinctModelTargets'].values()), '50/50 is the target, not the current inventory')
    require(isinstance(doc['models'], list) and len(doc['models']) == len(MODELS), 'Expected only three verified source models')
    known = set()
    counts = {'truck': 0, 'bus': 0}
    for model in doc['models']:
        fields(model, 'id name category bodyRole wheelbaseCm source passengers coupling', 'model')
        key = model['id']
        require(isinstance(key, str) and key in MODELS and key not in known, 'Unknown or duplicate model identity')
        known.add(key)
        category, wheelbase, checkpoint, filename, digest, passengers = MODELS[key]
        require(type(model['wheelbaseCm']) is int and (model['category'], model['wheelbaseCm']) == (category, wheelbase),
                f'{key}: category or exact source wheelbase differs')
        fields(model['source'], 'status origin checkpoint exportFile sha256', key)
        require(model['source'] == {'status': 'offline-source-verified', 'origin': 'original-blender',
                                   'checkpoint': checkpoint, 'exportFile': filename, 'sha256': digest},
                f'{key}: source provenance differs; no unverified, borrowed or licensed seed asset')
        require(model['passengers'] == passengers, f'{key}: seat art is not active passengers or a runtime seat rig')
        require(model['coupling'] == (SPURLINE_COUPLING if key == 'spurline-r4' else None),
                f'{key}: visual recovery anchors are not a hitch, trailer mass or axle load proof')
        require(all(isinstance(model[field], str) and model[field].strip() for field in ('name', 'bodyRole')),
                f'{key}: display name or body role missing')
        counts[category] += 1
    for lane in ('transmissionConfigurations', 'materialVariants'):
        check_variants(doc[lane], lane)
    future = doc['futureCategories']
    fields(future, 'utilityTractor', 'future categories')
    tractor = future['utilityTractor']
    fields(tractor, 'status style hitch trailerMass', 'utility tractor')
    require(tractor == {'status': 'design-target-only',
                        'style': 'original nonbranded international-style heavy utility/agricultural tractor',
                        'hitch': 'rear-drawbar', 'trailerMass': 'physical-coupling-and-loaded-trailer-required'},
            'The future tractor needs a drawbar and actual coupled trailer mass but is not an authored model')
    return {
        'status': 'offline-fleet-catalog-validated',
        'distinctModelTargets': dict(doc['distinctModelTargets']),
        'sourceVerifiedModels': counts,
        'nativeDriveableModels': {'truck': 0, 'bus': 0},
        'registeredLicensedModels': 0,
        'separateFutureCategories': ['utility-tractor'],
    }


def verify_source_exports(args):
    checked = []
    for entry in args:
        key, sep, raw_path = entry.partition('=')
        require(sep and raw_path and key in MODELS and key not in checked, 'Supply each source export as unique MODEL_ID=PATH')
        path = Path(raw_path)
        require(path.is_file(), f'{key}: source export not found')
        with path.open('rb') as artifact:
            digest = sha256()
            for chunk in iter(lambda: artifact.read(1024 * 1024), b''):
                digest.update(chunk)
        require(digest.hexdigest() == MODELS[key][4], f'{key}: source export SHA-256 differs')
        checked.append(key)
    return checked


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--catalog', type=Path, default=DEFAULT)
    parser.add_argument('--source-export', metavar='MODEL_ID=PATH', action='append', default=[])
    args = parser.parse_args(argv)
    try:
        doc = json.loads(args.catalog.read_text(encoding='utf-8'), object_pairs_hook=unique_fields)
        report = validate(doc)
        report['hashedSourceExports'] = verify_source_exports(args.source_export)
    except (OSError, ValueError) as exc:
        print(json.dumps({'status': 'failed', 'error': str(exc)}), file=sys.stderr)
        return 1
    print(json.dumps(report, indent=2))
    return 0


if __name__ == '__main__':
    sys.exit(main())
