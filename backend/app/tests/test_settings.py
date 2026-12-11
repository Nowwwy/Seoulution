import tempfile
import unittest
from pathlib import Path

from app.settings import load_env_file, parse_env_file, read_settings

# 모든 값은 직접 만든 가짜 문자열이다.
FAKE = "fake-key-123"


class ParseEnvFileTest(unittest.TestCase):
    def test_reads_values_and_ignores_comments(self):
        text = "# 주석\n\nODSay_API_KEY=" + FAKE + "\nBROKEN LINE\nEMPTY=\n"
        self.assertEqual(parse_env_file(text), {"ODSay_API_KEY": FAKE, "EMPTY": ""})

    def test_strips_quotes_export_and_inline_comment(self):
        text = 'export A="x y"\nB=\'z\'\nC=v # 설명\n'
        self.assertEqual(parse_env_file(text), {"A": "x y", "B": "z", "C": "v"})

    def test_case_sensitive_names(self):
        self.assertIn("ODSay_API_KEY", parse_env_file("ODSay_API_KEY=a"))
        self.assertNotIn("ODSAY_API_KEY", parse_env_file("ODSay_API_KEY=a"))


class LoadEnvFileTest(unittest.TestCase):
    def test_does_not_override_existing_environment_and_accepts_bom(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / ".env"
            path.write_text("﻿ODSay_API_KEY=from-file\nSEOUL_SUBWAY_API_KEY=" + FAKE + "\n", encoding="utf-8")
            environ = {"ODSay_API_KEY": "from-shell"}
            load_env_file(path, environ)
            self.assertEqual(environ, {"ODSay_API_KEY": "from-shell", "SEOUL_SUBWAY_API_KEY": FAKE})

    def test_missing_file_is_ignored(self):
        environ: dict[str, str] = {}
        load_env_file(Path("does-not-exist.env"), environ)
        self.assertEqual(environ, {})


class SettingsTest(unittest.TestCase):
    def test_configured_reports_presence_only(self):
        settings = read_settings({"ODSay_API_KEY": FAKE, "SEOUL_OPEN_DATA_API_KEY": "   "})
        self.assertEqual(settings.configured(), {
            "odsay": True, "seoulOpenData": False, "seoulSubway": False, "publicData": False, "openai": False,
        })
        self.assertEqual(settings.key("odsay"), FAKE)
        self.assertIsNone(settings.key("seoulOpenData"))

    def test_repr_never_contains_key(self):
        settings = read_settings({"ODSay_API_KEY": FAKE})
        self.assertNotIn(FAKE, repr(settings))
        self.assertNotIn(FAKE, str(settings))

    def test_policy_defaults_and_invalid_values(self):
        defaults = read_settings({})
        self.assertEqual((defaults.request_timeout_seconds, defaults.max_retries), (15, 2))
        self.assertTrue(defaults.live_api_test_enabled)
        self.assertFalse(defaults.odsay_paid_enabled)
        broken = read_settings({"API_REQUEST_TIMEOUT_SECONDS": "abc", "API_MAX_RETRIES": "-1", "ODSAY_PAID_ENABLED": "maybe"})
        self.assertEqual((broken.request_timeout_seconds, broken.max_retries, broken.odsay_paid_enabled), (15, 2, False))


class HealthTest(unittest.TestCase):
    def test_health_has_no_key_values(self):
        from app.main import health
        from app.settings import PROVIDER_KEYS, settings

        body = health()
        self.assertEqual(set(body["providers"]), set(PROVIDER_KEYS))
        self.assertTrue(all(isinstance(value, bool) for value in body["providers"].values()))
        for provider in PROVIDER_KEYS:
            secret = settings.key(provider)
            if secret:
                self.assertNotIn(secret, repr(body))


if __name__ == "__main__":
    unittest.main()
