"""Тесты проверки обновлений: версии, выбор установщика, список изменений, скачивание (без сети)."""

import hashlib
import io
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from lazyop import updates
from lazyop.updates import Updater, changes_since, is_newer, parse_changelog, parse_version, pick_asset

PREFIX = updates.ASSET_PREFIX

CHANGELOG = """# Что нового

Вступление.

## 1.8.0

- **Обновления.** Раз в час.
  - вложенный пункт

## 1.7.0 — 2026-12-20

- Конструктор.

## 1.6.0

- Стрелки.
"""


def release(tag, assets=None):
    return {"tag_name": tag, "html_url": "https://example.test/rel", "body": "- новое",
            "assets": assets if assets is not None else [
                {"name": f"LazyOP-Setup-{tag.lstrip('v')}.exe", "size": 5,
                 "browser_download_url": f"{PREFIX}{tag}/LazyOP-Setup-{tag.lstrip('v')}.exe"}]}


class VersionTest(unittest.TestCase):
    def test_parse(self):
        self.assertEqual(parse_version("v1.7.0"), (1, 7, 0))
        self.assertEqual(parse_version("1.10"), (1, 10, 0))
        self.assertIsNone(parse_version("latest"))

    def test_newer(self):
        self.assertTrue(is_newer("v1.10.0", "1.9.3"))   # сравнение числами, а не строками
        self.assertFalse(is_newer("v1.7.0", "1.7.0"))
        self.assertFalse(is_newer("v1.6.1", "1.7.0"))
        self.assertFalse(is_newer("nightly", "1.7.0"))


class AssetTest(unittest.TestCase):
    def test_pick_setup(self):
        a = pick_asset(release("v1.9.0"))
        self.assertEqual(a["name"], "LazyOP-Setup-1.9.0.exe")
        self.assertEqual(a["sha256"], "")

    def test_digest(self):
        r = release("v1.9.0")
        r["assets"][0]["digest"] = "sha256:ABCDEF"
        self.assertEqual(pick_asset(r)["sha256"], "abcdef")

    def test_foreign_url_rejected(self):
        r = release("v1.9.0", [{"name": "LazyOP-Setup-1.9.0.exe", "size": 5,
                                "browser_download_url": "https://evil.test/LazyOP-Setup-1.9.0.exe"}])
        self.assertIsNone(pick_asset(r))

    def test_other_files_ignored(self):
        r = release("v1.9.0", [{"name": "LazyOP.exe", "size": 5, "browser_download_url": PREFIX + "v1.9.0/LazyOP.exe"}])
        self.assertIsNone(pick_asset(r))


class ChangelogTest(unittest.TestCase):
    def test_sections(self):
        secs = parse_changelog(CHANGELOG)
        self.assertEqual([v for v, _ in secs], ["1.8.0", "1.7.0", "1.6.0"])
        self.assertIn("вложенный пункт", secs[0][1])

    def test_since_previous(self):
        got = changes_since("1.6.0", "1.8.0", CHANGELOG)
        self.assertEqual([i["version"] for i in got], ["1.8.0", "1.7.0"])

    def test_unknown_since_shows_current(self):
        self.assertEqual([i["version"] for i in changes_since("", "1.8.0", CHANGELOG)], ["1.8.0"])

    def test_future_sections_hidden(self):
        self.assertEqual([i["version"] for i in changes_since("1.6.0", "1.7.0", CHANGELOG)], ["1.7.0"])

    def test_bundled_changelog_has_current_version(self):
        self.assertTrue(changes_since("", updates.APP_VERSION), "в CHANGELOG.md нет раздела текущей версии")


class CheckTest(unittest.TestCase):
    def test_cached_for_an_hour(self):
        calls = []
        u = Updater(fetch=lambda url: calls.append(url) or release("v99.0.0"))
        self.assertTrue(u.check()["newer"])
        u.check()
        self.assertEqual(len(calls), 1)
        u.check(force=True)
        self.assertEqual(len(calls), 2)

    def test_network_error_is_quiet(self):
        def boom(url):
            raise OSError("нет сети")
        info = Updater(fetch=boom).check()
        self.assertFalse(info["newer"])
        self.assertIn("нет сети", info["error"])

    def test_error_keeps_found_version(self):
        answers = [release("v99.0.0"), OSError("нет сети")]

        def fetch(url):
            a = answers.pop(0)
            if isinstance(a, Exception):
                raise a
            return a
        u = Updater(fetch=fetch)
        u.check()
        info = u.check(force=True)
        self.assertTrue(info["newer"])
        self.assertIn("нет сети", info["error"])
        self.assertIsNotNone(u.info["asset"])

    def test_download_checks_and_runs(self):
        data = b"12345"
        r = release("v99.0.0")
        r["assets"][0]["digest"] = "sha256:" + hashlib.sha256(data).hexdigest()
        u = Updater(fetch=lambda url: r)
        u.check()
        with tempfile.TemporaryDirectory() as d, \
                mock.patch.object(updates, "downloads_dir", return_value=Path(d)), \
                mock.patch.object(updates.urllib.request, "urlopen", return_value=io.BytesIO(data)), \
                mock.patch.object(updates, "run_installer") as run:
            u._download(u.info["asset"])
            self.assertEqual(u.dl["state"], "done", u.dl)
            self.assertTrue((Path(d) / "LazyOP-Setup-99.0.0.exe").exists())
            run.assert_called_once()

    def test_download_bad_checksum_not_run(self):
        r = release("v99.0.0")
        r["assets"][0]["digest"] = "sha256:" + "0" * 64
        u = Updater(fetch=lambda url: r)
        u.check()
        with tempfile.TemporaryDirectory() as d, \
                mock.patch.object(updates, "downloads_dir", return_value=Path(d)), \
                mock.patch.object(updates.urllib.request, "urlopen", return_value=io.BytesIO(b"12345")), \
                mock.patch.object(updates, "run_installer") as run:
            u._download(u.info["asset"])
            self.assertEqual(u.dl["state"], "error")
            run.assert_not_called()
            self.assertFalse((Path(d) / "LazyOP-Setup-99.0.0.exe").exists())

    def test_no_download_without_newer(self):
        u = Updater(fetch=lambda url: release("v0.1.0"))
        u.check()
        with self.assertRaises(ValueError):
            u.start_download()


class InstallerEnv(unittest.TestCase):
    def test_pyinstaller_variables_do_not_leak(self):
        env = updates.installer_env({"PATH": "x", "_PYI_ARCHIVE_FILE": "a", "_PYI_APPLICATION_HOME_DIR": "b"})
        self.assertEqual(env, {"PATH": "x", "PYINSTALLER_RESET_ENVIRONMENT": "1"})


if __name__ == "__main__":
    unittest.main()
