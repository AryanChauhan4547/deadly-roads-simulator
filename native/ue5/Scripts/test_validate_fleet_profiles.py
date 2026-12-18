import json
from pathlib import Path
import tempfile
import unittest

import validate_fleet_profiles as fleet


class FleetTests(unittest.TestCase):
    def setUp(self):
        self.doc = json.loads(fleet.DEFAULT.read_text(encoding='utf-8'))

    def test_seed_counts_distinct_assets_but_no_driveable_release(self):
        result = fleet.validate(self.doc)
        self.assertEqual(result['distinctModelTargets'], {'truck': 50, 'bus': 50})
        self.assertEqual(result['sourceVerifiedModels'], {'truck': 1, 'bus': 2})
        self.assertEqual(result['nativeDriveableModels'], {'truck': 0, 'bus': 0})
        self.assertEqual(result['registeredLicensedModels'], 0)
        self.assertEqual(result['separateFutureCategories'], ['utility-tractor'])

    def test_transmission_and_material_do_not_increase_model_count(self):
        self.doc['transmissionConfigurations'].append({
            'id': 'test-low-range', 'modelId': 'spurline-r4', 'status': 'design-only', 'definition': 'test ratios'})
        self.doc['materialVariants'].append({
            'id': 'test-palette', 'modelId': 'ridgeglass-34', 'status': 'design-only', 'definition': 'test pigment'})
        self.assertEqual(fleet.validate(self.doc)['sourceVerifiedModels'], {'truck': 1, 'bus': 2})

    def test_reject_variant_with_unverified_runtime_or_fake_model(self):
        variant = {'id': 'x', 'modelId': 'actual-model-99', 'status': 'design-only', 'definition': 'x'}
        self.doc['materialVariants'].append(variant)
        with self.assertRaisesRegex(ValueError, 'existing model'):
            fleet.validate(self.doc)
        variant.update(modelId='spurline-r4', status='driveable')
        with self.assertRaisesRegex(ValueError, 'release status'):
            fleet.validate(self.doc)

    def test_reject_duplicate_or_machine_generated_model_identity(self):
        self.doc['models'][0] = self.doc['models'][1]
        with self.assertRaisesRegex(ValueError, 'duplicate model'):
            fleet.validate(self.doc)
        self.doc['models'][0] = {**self.doc['models'][1], 'id': 'ledgewing-22-green-recolor'}
        with self.assertRaisesRegex(ValueError, 'Unknown or duplicate'):
            fleet.validate(self.doc)

    def test_reject_wheelbase_drift_source_revision_and_native_status(self):
        model = self.doc['models'][0]
        model['wheelbaseCm'] = 529
        with self.assertRaisesRegex(ValueError, 'exact source wheelbase'):
            fleet.validate(self.doc)
        model['wheelbaseCm'] = 530
        model['source']['origin'] = 'unknown-download'
        with self.assertRaisesRegex(ValueError, 'source provenance'):
            fleet.validate(self.doc)
        model['source']['origin'] = 'original-blender'
        model['driveable'] = True
        with self.assertRaisesRegex(ValueError, 'unexpected or missing'):
            fleet.validate(self.doc)

    def test_never_claim_runtime_seats_or_loaded_hitch_from_art(self):
        self.doc['models'][1]['passengers']['runtimeActors'] = 'shipped'
        with self.assertRaisesRegex(ValueError, 'seat art is not active passengers'):
            fleet.validate(self.doc)
        self.doc['models'][1]['passengers']['runtimeActors'] = 'unverified'
        self.doc['models'][2]['coupling']['loadedTrailerMassKg'] = 5000
        with self.assertRaisesRegex(ValueError, 'visual recovery anchors'):
            fleet.validate(self.doc)

    def test_tractor_is_future_category_not_a_model_or_target(self):
        self.doc['distinctModelTargets']['utilityTractor'] = 1
        with self.assertRaisesRegex(ValueError, '50/50 is the target'):
            fleet.validate(self.doc)
        del self.doc['distinctModelTargets']['utilityTractor']
        self.doc['futureCategories']['utilityTractor']['status'] = 'driveable'
        with self.assertRaisesRegex(ValueError, 'not an authored model'):
            fleet.validate(self.doc)

    def test_reject_wrong_original_art_export_hash(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'wrong.fbx'
            path.write_bytes(b'This is a negative fixture.')
            with self.assertRaisesRegex(ValueError, 'SHA-256 differs'):
                fleet.verify_source_exports([f'ridgeglass-34={path}'])

    def test_duplicate_json_field_refuses_to_override_status(self):
        with self.assertRaisesRegex(ValueError, 'Duplicate JSON field'):
            json.loads('{"status":"driveable","status":"offline"}', object_pairs_hook=fleet.unique_fields)
