import re
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

import make_linux   # noqa: E402
import run_linux   # noqa: E402
from lazyop import APP_VERSION, server, updates   # noqa: E402


class Archive(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        out = make_linux.build(cls.tmp.name)
        cls.top = f"LazyOP-{APP_VERSION}-linux/"
        with tarfile.open(out) as t:
            cls.modes = {m.name: m.mode for m in t.getmembers()}
            cls.files = {m.name.removeprefix(cls.top): t.extractfile(m).read() for m in t.getmembers()}

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_contents(self):
        self.assertTrue(all(n.startswith(self.top) for n in self.modes))
        for n in ("install.sh", "uninstall.sh", "УСТАНОВКА.txt", "run_linux.py", "CHANGELOG.md", "lazyop/server.py",
                  "lazyop/static/board.html", "lazyop/static/vendor/codemirror.js", "lazyop/static/img/app.png"):
            self.assertIn(n, self.files)

    def test_nothing_private(self):
        for n in self.files:
            self.assertNotRegex(n, r"config\.json|voice_words|lazyop_data|__pycache__|\.exe$|^style/")

    def test_scripts_run_in_linux(self):
        for n in ("install.sh", "uninstall.sh"):
            self.assertEqual(self.modes[self.top + n], 0o755)
            self.assertNotIn(b"\r", self.files[n])
            self.assertTrue(self.files[n].startswith(b"#!/usr/bin/env bash\n"))

    def test_guide_has_version(self):
        text = self.files["УСТАНОВКА.txt"].decode("utf-8")
        self.assertNotIn("@VERSION@", text)
        self.assertIn(f"tar -xzf LazyOP-{APP_VERSION}-linux.tar.gz && bash LazyOP-{APP_VERSION}-linux/install.sh", text)

    def test_same_pywebview_as_windows(self):
        want = re.search(r"pywebview==[\d.]+", (ROOT / "build.ps1").read_text(encoding="utf-8-sig")).group(0)
        self.assertIn(want, self.files["install.sh"].decode("utf-8"))


class Linux(unittest.TestCase):
    def test_data_folder(self):
        with mock.patch.dict("os.environ", {"LAZYOP_HOME": "/home/ivan/data"}):
            self.assertEqual(server.app_dir(), Path("/home/ivan/data"))

    def test_no_exe_offered(self):
        rel = {"tag_name": "v9.0.0", "assets": [{"name": "LazyOP-Setup-9.0.0.exe", "size": 5,
                                                "browser_download_url": updates.ASSET_PREFIX + "v9.0.0/LazyOP-Setup-9.0.0.exe"}]}
        with mock.patch.object(updates.sys, "platform", "linux"):
            self.assertIsNone(updates.pick_asset(rel))

    def test_browser_when_no_screen(self):
        with mock.patch.dict("os.environ", clear=True):
            self.assertEqual(run_linux.window_problem(), "нет графического экрана")

    def test_running_copy_is_reused(self):
        import threading
        srv = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        port = srv.server_address[1]
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            self.assertEqual(run_linux.running_url(port), f"http://127.0.0.1:{port}/")
        finally:
            srv.shutdown()
            srv.server_close()
        self.assertIsNone(run_linux.running_url(port))


if __name__ == "__main__":
    unittest.main()
