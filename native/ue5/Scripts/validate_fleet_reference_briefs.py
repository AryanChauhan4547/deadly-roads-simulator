#!/usr/bin/env python3
"""Validate offline design coverage without promoting any model or route to runtime."""
import argparse
from collections import Counter
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

from validate_fleet_profiles import DEFAULT as SOURCE_DEFAULT, unique_fields, validate as validate_sources

DEFAULT = Path(__file__).resolve().parents[1] / 'Data/fleet-reference-briefs.v1.json'
ROUTES = {'lower-gorge', 'snowline-pass', 'washed-out-valley', 'regional-roads'}
COUPLINGS = {'drawbar', 'fifth-wheel', 'log-pivot'}
SLOT_SEEDS = {'TR-01': 'spurline-r4', 'BU-01': 'ridgeglass-34', 'BU-02': 'ledgewing-22'}
OFFICIAL_HOSTS = {
    'www.focus-entmt.com', 'www.aerosoft.com', 'www.scssoft.com', 'blog.scssoft.com',
    'www.beamng.com', 'www.astragon.com', 'neu.tml-studios.de', 'manuals.giants-software.com',
}
STUDY_GAMES = {
    'snowrunner': 'snowrunner', 'roadcraft': 'roadcraft', 'expeditions': 'expeditions',
    'heavy-duty': 'heavy-duty', 'ats': 'ats', 'ets2-special': 'ets2', 'beamng': 'beamng',
    'bus21': 'bus21', 'bus21-school': 'bus21', 'the-bus': 'the-bus', 'fernbus': 'fernbus',
    'tourist-bus': 'tourist-bus', 'ets2-coaches': 'ets2', 'farming25': 'farming25',
}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def fields(obj, keys, scope):
    require(isinstance(obj, dict) and obj.keys() == set(keys.split()), f'{scope}: unexpected or missing fields')


def nonempty(value, label):
    require(isinstance(value, str) and bool(value.strip()), f'{label}: expected text')
    return value


def norm(value):
    return ' '.join(re.findall(r'[a-z0-9]+', value.casefold()))


def index_rows(rows, scope, key_shapes):
    require(isinstance(rows, list) and bool(rows), f'{scope}: expected nonempty list')
    catalog = {}
    for row in rows:
        fields(row, key_shapes, scope)
        id_ = nonempty(row['id'], scope)
        require(re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', id_) and id_ not in catalog,
                f'{scope}: invalid or duplicate ID {id_}')
        catalog[id_] = row
    return catalog


def validate(doc, sources):
    fields(doc, 'schemaVersion status targets referenceUsage routes references truckBriefs busBriefs trailers outsideTarget',
           'reference catalog')
    require(type(doc['schemaVersion']) is int and doc['schemaVersion'] == 1 and doc['status'] == 'design-briefs-only',
            'Reference plans never certify a model, vehicle count, route, or runtime asset')
    source_receipt = validate_sources(sources)
    require(doc['targets'] == sources['distinctModelTargets'] == {'truck': 50, 'bus': 50},
            'Design quotas must match source inventory targets')
    nonempty(doc['referenceUsage'], 'reference usage')

    routes = index_rows(doc['routes'], 'routes', 'id name gate')
    require(set(routes) == ROUTES, 'Unknown road/route candidate; regional roads are a future road class only')
    for route in routes.values():
        nonempty(route['name'], 'route name')
        nonempty(route['gate'], 'route qualification')

    refs = index_rows(doc['references'], 'references', 'id title publisher url takeaway')
    require(set(refs) == set(STUDY_GAMES), 'Reference keys must match the reviewed publisher/developer study set')
    urls = set()
    for ref in refs.values():
        for field in ('title', 'publisher', 'takeaway'):
            nonempty(ref[field], field)
        url = nonempty(ref['url'], 'official URL')
        parsed = urlsplit(url)
        require(parsed.scheme == 'https' and parsed.netloc in OFFICIAL_HOSTS
                and parsed.path not in ('', '/') and url not in urls, f'{ref["id"]}: unofficial or repeated source')
        urls.add(url)

    source_by_id = {model['id']: model for model in sources['models']}
    slots = {}
    names = set()
    missions = set()
    counts = {}
    for lane, prefix, category, detail in [
        ('truckBriefs', 'TR', 'truck', 'body couplingIntent'),
        ('busBriefs', 'BU', 'bus', 'seatedTarget boardingAndInterior'),
    ]:
        briefs = doc[lane]
        require(isinstance(briefs, list) and len(briefs) == doc['targets'][category],
                f'{category}: expected exactly {doc["targets"][category]} distinct brief slots')
        signatures = set()
        refs_for_category = set()
        routes_for_category = set()
        for number, row in enumerate(briefs, start=1):
            fields(row, f'slot name category chassis {detail} missionTest routeCandidate references seedProfile', lane)
            slot = f'{prefix}-{number:02d}'
            require(row['slot'] == slot and row['category'] == category, f'{lane}: ordered slot/category mismatch')
            require(row['seedProfile'] == SLOT_SEEDS.get(slot), f'{slot}: unknown, repeated or misplaced source seed')
            name = nonempty(row['name'], slot)
            mission = nonempty(row['missionTest'], slot)
            chassis = nonempty(row['chassis'], slot)
            require(norm(name) not in names and norm(mission) not in missions,
                    f'{slot}: repeated name or mission, not a distinct vehicle brief')
            names.add(norm(name))
            missions.add(norm(mission))
            if category == 'truck':
                details = nonempty(row['body'], slot)
                require(row['couplingIntent'] in COUPLINGS | {'none'}, f'{slot}: unknown coupling')
            else:
                details = nonempty(row['boardingAndInterior'], slot)
                require(type(row['seatedTarget']) is int and 4 <= row['seatedTarget'] <= 100,
                        f'{slot}: invalid seated-design count (not runtime occupancy)')
            fingerprint = (norm(chassis), norm(details))
            require(fingerprint not in signatures, f'{slot}: repeated geometry brief regardless of paint, mission or name')
            signatures.add(fingerprint)
            candidate = row['routeCandidate']
            require(isinstance(candidate, str) and candidate in routes, f'{slot}: unknown route candidate')
            routes_for_category.add(candidate)
            row_refs = row['references']
            require(isinstance(row_refs, list) and bool(row_refs)
                    and all(isinstance(key, str) and key in refs for key in row_refs)
                    and len(set(row_refs)) == len(row_refs), f'{slot}: invalid reference IDs')
            refs_for_category.update(STUDY_GAMES[key] for key in row_refs)
            if row['seedProfile']:
                source = source_by_id[row['seedProfile']]
                require(source['category'] == category and source['name'] == name, f'{slot}: linked seed differs')
                if category == 'bus':
                    require(source['passengers']['designSeated'] == row['seatedTarget'], f'{slot}: seat count differs from seed')
            slots[slot] = row
        require(len(refs_for_category) >= 5 and routes_for_category == ROUTES,
                f'{lane}: need a diverse study set and duty environment coverage')
        counts[category] = len(briefs)

    trailers = index_rows(doc['trailers'], 'trailers', 'id coupling body acceptance truckSlots')
    assigned = Counter()
    for trailer in trailers.values():
        coupling = trailer['coupling']
        require(isinstance(coupling, str) and coupling in COUPLINGS, f'{trailer["id"]}: unknown coupling')
        nonempty(trailer['body'], 'trailer body')
        nonempty(trailer['acceptance'], 'trailer acceptance')
        compatible = trailer['truckSlots']
        require(isinstance(compatible, list) and bool(compatible) and all(isinstance(slot, str) for slot in compatible)
                and len(compatible) == len(set(compatible)), f'{trailer["id"]}: invalid truck binding')
        for slot in compatible:
            require(slot in slots and slots[slot]['category'] == 'truck' and slots[slot]['couplingIntent'] == coupling,
                    f'{trailer["id"]}: coupling or vehicle kind mismatch for {slot}')
            assigned[slot] += 1
    require(set(assigned) == {slot for slot, row in slots.items() if row.get('couplingIntent', 'none') != 'none'},
            'Every coupling proposal needs a separate compatible trailer brief')
    fields(doc['outsideTarget'], 'utilityTractor', 'outside target')
    other = doc['outsideTarget']['utilityTractor']
    fields(other, 'status brief reference', 'utility tractor')
    require(other['status'] == 'design-only' and other['reference'] == 'farming25', 'Utility tractor remains a separate brief')
    nonempty(other['brief'], 'tractor brief')
    return {
        'status': 'design-briefs-validated-not-runtime',
        'briefCounts': counts,
        'sourceVerifiedModels': source_receipt['sourceVerifiedModels'],
        'nativeDriveableModels': source_receipt['nativeDriveableModels'],
        'trailersDesignOnly': len(trailers),
        'tractorDesignOnlyOutsideQuotas': 1,
        'publisherDeveloperReferencePages': len(refs),
        'distinctReferenceGames': len(set(STUDY_GAMES.values())),
        'runtimeChanges': 0,
    }


def load_json(path):
    return json.loads(path.read_text(encoding='utf-8'), object_pairs_hook=unique_fields)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--briefs', type=Path, default=DEFAULT)
    parser.add_argument('--sources', type=Path, default=SOURCE_DEFAULT)
    args = parser.parse_args()
    try:
        print(json.dumps(validate(load_json(args.briefs), load_json(args.sources)), indent=2))
    except (OSError, ValueError) as exc:
        parser.exit(1, f'Fleet reference catalog failed: {exc}\n')


if __name__ == '__main__':
    main()
