from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock

import bootstrap_lower_gorge as boot

generator_source = Path(__file__).resolve().parents[3] / 'scripts' / 'build-ue5-parity-spike.py'
generator = {'__name__':'road_generator_test'}
exec(compile(generator_source.read_bytes(),str(generator_source),'exec'),generator)


class OfflineAndGuards(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name)
        raw = generator['to_glb'](
            [generator['to_gltf'](p) for p in [(0,-2,0),(0,2,0),(2000,-2,50),(2000,2,50),
                                              (117000,-2,10800),(117000,2,10800)]],
            [(0,1,2),(1,3,2),(2,3,4),(3,5,4)])
        self.manifest = {
            'kind':'ue5-native-parity-import-inputs-v1','status':'inputs-validated','fixtureSha256':'1'*64,
            'route':{'segmentId':'seg-main-01','lengthM':1195,'stationCount':3,'vertices':6,'triangles':4,
                     'routeGlbSha256':sha256(raw).hexdigest(),
                     'boundsUeCm':{'min':[0,-2,0],'max':[117000,2,10800]},
                     'spawnUeCm':[1991,0,78],'spawnNearestStationM':20,'spawnYawDeg':90},
            'coach':{'driverEyeOffsetUeCm':[363.5,62.5,221.5], 'driverDirectionUe':[1,0,0],
                     'horizontalFovDeg':94.3,'sha256':'2'*64},
        }
        (self.path / boot.ROAD).write_bytes(raw)
        self.write_manifest()

    def write_manifest(self):
        (self.path/boot.MANIFEST).write_text(json.dumps(self.manifest))

    def run_cli(self,*args):
        return subprocess.run([sys.executable,'-S',str(Path(boot.__file__)),'--inputs',str(self.path),
                               '--report',str(self.path/'report.json'),*args],text=True,capture_output=True)

    def test_canonical_plan_positions(self):
        plan = boot.build_plan(self.path)
        self.assertEqual(plan['roadTrianglesSource'],4)
        self.assertEqual(plan['playerStartUeCm'],(1991,0,198))
        self.assertAlmostEqual(plan['driverEyeUeCm'][0],1928.5)
        self.assertAlmostEqual(plan['driverEyeUeCm'][1],363.5)
        self.assertAlmostEqual(plan['driverEyeUeCm'][2],299.5)
        self.assertAlmostEqual(plan['driverEyeRotationDeg']['yaw'],90)

    def test_wrong_input_hash(self):
        with (self.path/boot.ROAD).open('ab') as f:
            f.write(b'mismatch')
        with self.assertRaisesRegex(ValueError,'SHA-256'):
            boot.build_plan(self.path)

    def test_wrong_imported_scale(self):
        with self.assertRaisesRegex(ValueError,'scale'):
            boot.check_bounds(boot.build_plan(self.path)['boundsUeCm'],{'min':[0,-2,0],'max':[1170,2,108]})

    def test_wrong_driver_hand(self):
        self.manifest['coach']['driverEyeOffsetUeCm'][1] *= -1
        self.write_manifest()
        self.assertNotEqual(self.run_cli('--check-only').returncode,0)
        self.assertIn('right-hand',json.loads((self.path/'report.json').read_text())['error'])

    def test_offline_cli_writes_plan_not_content(self):
        result = self.run_cli('--check-only')
        self.assertEqual(result.returncode,0,result.stderr)
        self.assertEqual(json.loads(result.stdout)['status'],'offline-plan-validated')
        self.assertFalse((self.path/'Content').exists())

    def test_unavailable_editor_fails_nonzero(self):
        self.assertNotEqual(self.run_cli().returncode,0)
        report = json.loads((self.path/'report.json').read_text())
        self.assertEqual((report['status'],report['stage']),('failed','editor-startup'))

    def editor(self,dirty):
        (self.path/'DeadlyRoadsParity.uproject').touch()
        return SimpleNamespace(
            Paths=SimpleNamespace(project_dir=lambda:str(self.path),convert_relative_path_to_full=lambda p:p),
            EditorLoadingAndSavingUtils=SimpleNamespace(get_dirty_map_packages=lambda:dirty),
            EditorAssetSubsystem=object(),get_editor_subsystem=Mock(),AssetImportTask=Mock())

    def test_preserves_dirty_level(self):
        unreal = self.editor(['dirty'])
        with self.assertRaisesRegex(ValueError,'Save any current'):
            boot.editor_bootstrap(unreal,self.path,boot.build_plan(self.path),{})
        unreal.AssetImportTask.assert_not_called()

    def test_preserves_existing_generated_assets(self):
        unreal = self.editor([])
        (self.path/'Content'/'DRParityGenerated').mkdir(parents=True)
        with self.assertRaisesRegex(ValueError,'already present'):
            boot.editor_bootstrap(unreal,self.path,boot.build_plan(self.path),{})
        unreal.AssetImportTask.assert_not_called()


class EditorCapabilities(unittest.TestCase):
    def mock_editor(self, version, remove=()):
        unreal = SimpleNamespace(SystemLibrary=SimpleNamespace(get_engine_version=lambda: version))
        for path in (*boot.EDITOR_METHODS, *boot.EDITOR_SYMBOLS):
            if path in remove:
                continue
            node = unreal
            *parents, key = path.split('.')
            for name in parents:
                if not hasattr(node,name):
                    setattr(node,name,SimpleNamespace())
                node = getattr(node,name)
            if not hasattr(node, key):
                setattr(node, key, Mock() if path in boot.EDITOR_METHODS else SimpleNamespace())
        return unreal

    def test_590_confirms_real_reported_version_and_reflected_apis(self):
        report = {}
        version = '5.9.0-123456+++UE5+Release-5.9'
        boot.check_editor_capabilities(self.mock_editor(version),report)
        self.assertEqual(report['editorVersion'],version)
        self.assertEqual(report['editorCapabilityLine'],'5.9')
        self.assertEqual(report['missingEditorCapabilities'],[])

    def test_56_remains_available_but_not_unsupported_line(self):
        report = {}
        boot.check_editor_capabilities(self.mock_editor('5.6.1-1000+++UE5+Release-5.6'),report)
        self.assertEqual(report['editorCapabilityLine'],'5.6')
        for version in ['5.8.0-1000','5.90.0','preview','6.0.0']:
            with self.subTest(version=version):
                with self.assertRaisesRegex(ValueError,'Unsupported editor'):
                    boot.check_editor_capabilities(self.mock_editor(version),{})

    def test_590_missing_glb_import_or_level_creation_is_rejected(self):
        report = {}
        absent = ('AssetImportTask.get_objects','LevelEditorSubsystem.new_level')
        with self.assertRaisesRegex(ValueError,'capability check failed'):
            boot.check_editor_capabilities(self.mock_editor('5.9.0',absent),report)
        self.assertEqual(report['editorVersion'],'5.9.0')
        self.assertEqual(set(report['missingEditorCapabilities']),set(absent))
        self.assertNotIn('editorCapabilityLine',report)


if __name__ == '__main__':
    unittest.main()
