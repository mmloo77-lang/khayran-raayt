import importlib.util
import json
from pathlib import Path
import plistlib
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('prepare_ios_cloud', ROOT / 'scripts/prepare_ios_cloud.py')
cloud = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cloud)

class CloudPreparation(unittest.TestCase):
    def environment(self, **values):
        return {'CI_XCODE_CLOUD': 'TRUE', 'CI_BUNDLE_ID': 'app.tastekin.beta', 'CI_TEAM_ID': 'AB12345678', 'CI_BUILD_NUMBER': '42', 'APP_BACKEND_HOST': 'khayran.company.com', **values}

    def ready(self, url):
        return {'app': 'khayran-raayt', 'bundleId': 'app.tastekin.beta', 'status': 'ok'} if url.endswith('/api/health') else {'account': None}

    def test_actual_cloud_values_and_backend_identity_are_required(self):
        for values in [{'CI_BUNDLE_ID': 'com.example.other'}, {'CI_TEAM_ID': ''}, {'CI_BUILD_NUMBER': '0'}, {'CI_BUILD_NUMBER': '1\nOTHER=value'}, {'CI_XCODE_CLOUD': 'FALSE'}, {'APP_BACKEND_HOST': ''}]:
            with self.subTest(values=values), tempfile.TemporaryDirectory() as folder:
                target = Path(folder) / 'generated.xcconfig'
                with self.assertRaises(ValueError):
                    cloud.prepare(self.environment(**values), target, self.ready)
                self.assertFalse(target.exists())

    def test_private_placeholder_and_injectable_hosts_are_rejected(self):
        for host in ['localhost', '127.0.0.1', 'app.test', 'app.invalid', 'https://app.company.com', 'app.company.com/path', 'app.company.com:443', 'app.company.com\nOTHER=value', 'a..company.com', '-app.company.com']:
            with self.subTest(host=host), self.assertRaises(ValueError):
                cloud.hostname(host)

    def test_wrong_app_or_unready_accounts_cannot_prepare_archive(self):
        for response in [{'app': 'other-app'}, {'account': {'id': 'unexpected'}}, {}]:
            with self.subTest(response=response), tempfile.TemporaryDirectory() as folder:
                target = Path(folder) / 'generated.xcconfig'
                with self.assertRaises(ValueError):
                    cloud.prepare(self.environment(), target, lambda _url: response)
                self.assertFalse(target.exists())

    def test_generated_settings_are_atomic_and_include_no_signing_secrets(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / 'generated.xcconfig'
            result = cloud.prepare(self.environment(), target, self.ready)
            self.assertEqual(result['appleId'], '6844977919')
            self.assertIn('DEVELOPMENT_TEAM = AB12345678', target.read_text())
            self.assertIn('CURRENT_PROJECT_VERSION = 42', target.read_text())
            self.assertNotIn('PRIVATE KEY', target.read_text())
            self.assertEqual(len(list(Path(folder).iterdir())), 1)

    def test_checked_in_native_identity_and_shared_archive_scheme(self):
        project = (ROOT / 'ios/KhayranRaayt.xcodeproj/project.pbxproj').read_text()
        self.assertEqual(project.count('PRODUCT_BUNDLE_IDENTIFIER = app.tastekin.beta;'), 2)
        self.assertEqual(project.count('CODE_SIGN_STYLE = Automatic;'), 2)
        config = (ROOT / 'ios/TestFlight.xcconfig').read_text()
        self.assertIn('#include? "Build.generated.xcconfig"', config)
        info = plistlib.loads((ROOT / 'ios/KhayranRaayt/Info.plist').read_bytes())
        self.assertEqual(info['CFBundleIdentifier'], '$(PRODUCT_BUNDLE_IDENTIFIER)')
        self.assertFalse(info['ITSAppUsesNonExemptEncryption'])
        scheme = (ROOT / 'ios/KhayranRaayt.xcodeproj/xcshareddata/xcschemes/KhayranRaayt.xcscheme').read_text()
        self.assertIn('buildForArchiving="YES"', scheme)
        self.assertTrue((ROOT / 'ios/ci_scripts/ci_post_clone.sh').stat().st_mode & 0o111)

if __name__ == '__main__':
    unittest.main()
