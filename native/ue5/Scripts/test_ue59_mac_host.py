from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

import ue59_mac_host as host
from bootstrap_lower_gorge import ASSET_DIR, MAP


class HostGate(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name)
        self.root = self.path / 'Engine install with spaces'
        self.project = self.path / 'Game with spaces' / 'DeadlyRoadsParity.uproject'
        self.project.parent.mkdir()
        self.project.touch()
        self.build_version = self.root / host.VERSION_REL
        self.build_version.parent.mkdir(parents=True)
        self.set_version(5, 9, 0)
        self.output = self.path / 'new-import.json'
        self.inputs = self.path / 'art input'
        self.inputs.mkdir()
        self.plan = {'roadSha256': '4' * 64}
        self.report = {'engine': {'hasMacEditor': True, 'hasMacBuildTool': True},
                       'toolchain': {'xcode': {'ok': True}, 'macOSSDK': {'ok': True}}}
        self.mock_editor_report = {
            'kind': 'ue5-native-level-bootstrap-v1',
            'status': 'editor-level-saved',
            'editorVersion': '5.9.0-60351404+++UE5+Release-5.9',
            'plan': {**self.plan, 'map': MAP},
            'roadAsset': ASSET_DIR + '/Road.Road',
        }

    def set_version(self, major, minor, patch_version):
        self.build_version.write_text(json.dumps({'MajorVersion': major, 'MinorVersion': minor,
                                                  'PatchVersion': patch_version, 'Changelist': 60351404}))

    def test_report_real_version_line_without_launching_editor(self):
        for minor, accepted in ((9, 0), (6, 1), (10, 1)):
            with self.subTest(minor=minor):
                self.set_version(5, minor, 0)
                output = StringIO()
                with redirect_stdout(output):
                    result = host.main(['report', '--ue-root', str(self.root)])
                info = json.loads(output.getvalue())
                self.assertEqual(result, accepted)
                self.assertEqual(info['engine']['version'], f'5.{minor}.0')
                self.assertNotIn('editorVersion', info)

    def test_reject_bad_installed_metadata(self):
        self.set_version(5, 9, False)
        with self.assertRaisesRegex(ValueError, 'Invalid Build.version fields'):
            host.version_info(self.root)

    def test_foreign_host_does_not_call_compiler(self):
        with patch.object(host.platform, 'system', return_value='Linux'), \
                patch.object(host, 'compile_editor') as mock:
            with redirect_stdout(StringIO()):
                self.assertEqual(host.main(['compile-editor', '--ue-root', str(self.root)]), 1)
            mock.assert_not_called()

    def test_missing_developer_directory_does_not_probe_xcode_or_sdk(self):
        with patch.object(host.platform, 'system', return_value='Darwin'), \
                patch.object(host, 'tool_probe', return_value={'ok': False, 'output': 'not selected'}) as probe:
            report = {}
            host.capture_host(self.root, report)
            probe.assert_called_once_with(['/usr/bin/xcode-select', '-p'])
            self.assertFalse(report['toolchain']['macOSSDK']['ok'])

    def test_never_compile_without_toolchain(self):
        runner = Mock()
        self.report['toolchain']['xcode']['ok'] = False
        with self.assertRaisesRegex(ValueError, 'Xcode and macOS SDK'):
            host.compile_editor(self.root, self.project, self.report, run=runner)
        runner.assert_not_called()

    def test_compile_explicit_arm64_editor_target_and_spaces(self):
        runner = Mock()
        host.compile_editor(self.root, self.project, self.report, run=runner)
        runner.assert_called_once_with(
            [str(self.root / host.BUILD_REL), host.EDITOR_TARGET, 'Mac', 'Development',
             f'-Project={self.project}', '-architecture=arm64', '-NoHotReload'], check=True)
        self.assertEqual(self.report['target']['arch'], 'arm64')

    def test_stale_receipt_refused_before_editor(self):
        self.output.touch()
        runner = Mock()
        with self.assertRaisesRegex(ValueError, 'new --import-report'):
            host.import_road(self.root, self.project, self.inputs, self.output, (5, 9, 0), self.report, run=runner)
        runner.assert_not_called()

    def test_zero_exit_without_report_is_not_success(self):
        with patch.object(host.bootstrap, 'build_plan', return_value=self.plan):
            with self.assertRaisesRegex(ValueError, 'without the required bootstrap report'):
                host.import_road(self.root, self.project, self.inputs, self.output, (5, 9, 0), self.report, run=Mock())

    def test_report_requires_matching_imported_outputs(self):
        self.output.write_text(json.dumps(self.mock_editor_report))
        with self.assertRaisesRegex(ValueError, 'no matching generated map'):
            host.verify_import(self.output, self.project, self.plan, (5, 9, 0))
        level = self.project.parent / host.LEVEL_FILE
        level.parent.mkdir(parents=True)
        level.touch()
        with self.assertRaisesRegex(ValueError, 'no matching generated road'):
            host.verify_import(self.output, self.project, self.plan, (5, 9, 0))
        road = level.parent / 'Road/Road.uasset'
        road.parent.mkdir()
        road.touch()
        self.assertEqual(host.verify_import(self.output, self.project, self.plan, (5, 9, 0)), self.mock_editor_report)
        with self.assertRaisesRegex(ValueError, 'Loaded Editor version'):
            host.verify_import(self.output, self.project, self.plan, (5, 9, 1))
        with self.assertRaisesRegex(ValueError, 'target map'):
            host.verify_import(self.output, self.project, {'roadSha256': 'different'}, (5, 9, 0))

    def test_full_editor_launch_passes_explicit_script_and_checks_fresh_receipt(self):
        def editor(args, check, env):
            self.assertTrue(check)
            self.assertEqual(args[:2], [str(self.root / host.EDITOR_REL), str(self.project)])
            self.assertEqual(args[2], f'-ExecutePythonScript={self.project.parent / "Scripts/bootstrap_lower_gorge.py"}')
            self.assertEqual(env['DR_UE5_INPUTS'], str(self.inputs))
            self.assertEqual(env['DR_UE5_REPORT'], str(self.output))
            self.output.write_text(json.dumps(self.mock_editor_report))
            level = self.project.parent / host.LEVEL_FILE
            road = level.parent / 'Road/Road.uasset'
            road.parent.mkdir(parents=True)
            road.write_text('offline fixture only')
            level.write_text('offline fixture only')

        with patch.object(host.bootstrap, 'build_plan', return_value=self.plan):
            host.import_road(self.root, self.project, self.inputs, self.output, (5, 9, 0), self.report, run=editor)
        self.assertEqual(self.report['roadSha256'], self.plan['roadSha256'])
        self.assertEqual(self.report['map'], MAP)

    def test_descriptor_enables_full_editor_only_import_dependencies(self):
        descriptor = json.loads(host.PROJECT.read_text())
        self.assertEqual(descriptor['EngineAssociation'], '5.9')
        plugins = {item['Name']: item for item in descriptor['Plugins']}
        for name in ('PythonScriptPlugin', 'EditorScriptingUtilities'):
            self.assertTrue(plugins[name]['Enabled'])
            self.assertEqual(plugins[name]['TargetAllowList'], ['Editor'])
        self.assertEqual([module['Name'] for module in descriptor['Modules']], ['DeadlyRoadsRuntime'])


if __name__ == '__main__':
    unittest.main()
