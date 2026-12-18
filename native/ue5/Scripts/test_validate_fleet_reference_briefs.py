"""Mutation tests: design briefs must not inflate runtime progress or fit."""
from copy import deepcopy
import unittest

from validate_fleet_reference_briefs import DEFAULT, SOURCE_DEFAULT, load_json, validate


class FleetReferenceBriefTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.briefs = load_json(DEFAULT)
        cls.seeds = load_json(SOURCE_DEFAULT)

    def fails(self, mutate, message):
        brief = deepcopy(self.briefs)
        mutate(brief)
        with self.assertRaisesRegex(ValueError, message):
            validate(brief, self.seeds)

    def test_true_counts_are_reported_separately(self):
        self.assertEqual(validate(self.briefs, self.seeds), {
            'status': 'design-briefs-validated-not-runtime',
            'briefCounts': {'truck': 50, 'bus': 50},
            'sourceVerifiedModels': {'truck': 1, 'bus': 2},
            'nativeDriveableModels': {'truck': 0, 'bus': 0},
            'trailersDesignOnly': 6,
            'tractorDesignOnlyOutsideQuotas': 1,
            'publisherDeveloperReferencePages': 14,
            'distinctReferenceGames': 12,
            'runtimeChanges': 0,
        })

    def test_reject_catalog_runtime_status(self):
        self.fails(lambda doc: doc.update(status='playable'), 'never certify')

    def test_reject_added_per_slot_playable_flag(self):
        self.fails(lambda doc: doc['truckBriefs'][0].update(playable=True), 'unexpected or missing')

    def test_reject_missing_brief_or_duplicate_slot(self):
        self.fails(lambda doc: doc['busBriefs'].pop(), 'expected exactly 50')
        self.fails(lambda doc: doc['truckBriefs'][1].update(slot='TR-01'), 'slot/category mismatch')

    def test_reject_recolor_geometry_duplicate(self):
        def recolor(doc):
            old, new = doc['truckBriefs'][:2]
            new.update(chassis=old['chassis'].upper(), body=old['body'] + '!')
        self.fails(recolor, 'repeated geometry')

    def test_reject_mislabeled_seed_or_seats(self):
        self.fails(lambda doc: doc['busBriefs'][1].update(seedProfile='ridgeglass-34'), 'source seed')
        self.fails(lambda doc: doc['busBriefs'][0].update(seatedTarget=35), 'seat count differs')

    def test_reject_nonofficial_reference_or_unknown_reference_id(self):
        self.fails(lambda doc: doc['references'][0].update(url='https://unknown.example/game'), 'unofficial')
        self.fails(lambda doc: doc['busBriefs'][0].update(references=['imaginary-reference']), 'invalid reference IDs')

    def test_reject_reference_diversity_collapse(self):
        def one_game(doc):
            for row in doc['truckBriefs']:
                row['references'] = ['snowrunner']
        self.fails(one_game, 'diverse study set')

    def test_reject_nonexistent_route(self):
        self.fails(lambda doc: doc['busBriefs'][0].update(routeCandidate='author-passing-bay'), 'unknown route candidate')

    def test_reject_bus_trailer_assignment_and_wrong_coupler(self):
        self.fails(lambda doc: doc['trailers'][0].update(truckSlots=['BU-01']), 'coupling or vehicle kind')
        self.fails(lambda doc: doc['trailers'][0].update(coupling='fifth-wheel'), 'coupling or vehicle kind')

    def test_reject_phantom_coupling_with_no_mate(self):
        self.fails(lambda doc: doc['truckBriefs'][0].update(couplingIntent='drawbar'), 'separate compatible trailer')

    def test_reject_tractor_in_quota(self):
        self.fails(lambda doc: doc['outsideTarget']['utilityTractor'].update(status='driveable'),
                   'remains a separate brief')


if __name__ == '__main__':
    unittest.main()
