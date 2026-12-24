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


class AutoUpdate(unittest.TestCase):
    """Обновление одной кнопкой: фоновая загрузка в свою папку, установка — только целым файлом и по кнопке."""
    DATA = b"12345"

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        r = release("v99.0.0")
        r["assets"][0].update(digest="sha256:" + hashlib.sha256(self.DATA).hexdigest(), size=len(self.DATA))
        self.u = Updater(fetch=lambda url: r, folder=self.dir, auto=True)
        self.u.quit = mock.Mock()
        self.file = self.dir / "LazyOP-Setup-99.0.0.exe"

    def ready(self):
        with mock.patch.object(self.u, "start_download"):
            info = self.u.check()
        with mock.patch.object(updates.urllib.request, "urlopen", return_value=io.BytesIO(self.DATA)) as net, \
                mock.patch.object(updates, "run_installer") as run:
            self.u._download(info["asset"])
        run.assert_not_called()   # сам, без кнопки, ничего не запускает
        self.assertEqual(self.u.dl["state"], "ready", self.u.dl)
        return net

    def test_check_starts_download_once(self):
        with mock.patch.object(self.u, "_download") as down:
            self.u.check()
            self.u.check(force=True)
        self.assertEqual(down.call_count, 1)

    def test_whole_file_is_not_downloaded_again(self):
        self.ready().assert_called_once()
        self.u.dl = {"state": "idle"}
        self.ready().assert_not_called()

    def test_damaged_file_is_not_installed(self):
        self.ready()
        self.file.write_bytes(b"54321")
        with mock.patch.object(updates, "start_update") as start:
            self.assertEqual(self.u.install()["state"], "error")
        start.assert_not_called()

    def test_second_window_blocks_install(self):
        self.ready()
        with mock.patch.object(updates, "other_windows", return_value=2), self.assertRaises(ValueError):
            self.u.install()

    def test_closes_only_after_installer_signal(self):
        self.ready()
        with mock.patch.object(updates, "start_update", side_effect=lambda path, ready, log: ready.write_text("ok")):
            self.u._install(self.file)
        self.u.quit.assert_called_once()

    def test_stays_open_without_signal(self):
        self.ready()
        with mock.patch.object(updates, "start_update", return_value=None):
            self.u._install(self.file, wait=0.2)
        self.u.quit.assert_not_called()
        self.assertEqual(self.u.dl["state"], "ready")
        self.assertIn("не началась", self.u.dl["error"])

    def test_cleanup_keeps_newer_only(self):
        for n in ("LazyOP-Setup-0.1.0.exe", "LazyOP-Setup-99.0.0.exe", "LazyOP-Setup-99.0.0.part", "ready", "install.log"):
            (self.dir / n).write_bytes(b"x")
        self.u.cleanup()
        self.assertEqual(sorted(p.name for p in self.dir.iterdir()), ["LazyOP-Setup-99.0.0.exe", "install.log"])

    def test_arguments_quote_paths(self):
        s = updates.update_args("C:/Мои файлы/s.exe", "C:/Мои файлы/ready", "C:/l.log", "C:/Мои файлы", 7)
        self.assertIn('/DIR="C:/Мои файлы"', s)
        self.assertIn("/UPDATEPID=7", s)
        self.assertTrue(s.startswith('"C:/Мои файлы/s.exe" /SILENT'))


class InstallerEnv(unittest.TestCase):
    def test_pyinstaller_variables_do_not_leak(self):
        env = updates.installer_env({"PATH": "x", "_PYI_ARCHIVE_FILE": "a", "_PYI_APPLICATION_HOME_DIR": "b"})
        self.assertEqual(env, {"PATH": "x", "PYINSTALLER_RESET_ENVIRONMENT": "1"})


if __name__ == "__main__":
    unittest.main()
