"""Размер окна между запусками (lazyop/winstate.py) и ярлык в установщике."""

import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from lazyop import winstate as ws

ROOT = Path(__file__).resolve().parent.parent
AREA = (0, 0, 1920, 1040)


class Event(list):
    def __iadd__(self, f):
        self.append(f)
        return self


class Window:
    native = None

    def __init__(self):
        self.events = type("E", (), {n: Event() for n in ("resized", "moved", "maximized", "minimized", "restored", "closing")})()


class WinState(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / "data" / "window.json"

    def tearDown(self):
        self.dir.cleanup()

    def test_first_run_and_broken_file(self):
        self.assertEqual(ws.window_args(ws.read(self.path)), {"width": 1180, "height": 800})
        self.path.parent.mkdir()
        for bad in ("", "[]", "null", '{"w": 5, "h": 5}', '{"w": "x", "h": 700}', '{"w": 900}', '{"w": 1e999, "h": 700}'):
            self.path.write_text(bad, encoding="utf-8")
            self.assertEqual(ws.read(self.path), {}, bad)

    def test_round_trip_keeps_size(self):
        # pywebview: int(размер * масштаб) — размер не должен «таять» от запуска к запуску
        for scale in (1, 1.25, 1.5, 1.75, 2):
            for v in (1001, 1333, 1919):
                a = ws.window_args({"x": -5, "y": 33, "w": v, "h": 777, "max": True}, scale, AREA)
                self.assertEqual([int(a[k] * scale) for k in ("width", "height", "x", "y")], [v, 777, -5, 33])
                self.assertTrue(a["maximized"])

    def test_monitor_gone_or_smaller(self):
        s = {"x": 2500, "y": 100, "w": 1200, "h": 900, "max": True}
        a = ws.window_args(s, 1, None)
        self.assertNotIn("x", a)
        self.assertTrue(a["maximized"])
        f = ws.fit({"x": 1900, "y": -300, "w": 4000, "h": 3000, "max": False}, AREA)
        self.assertEqual((f["x"], f["y"], f["w"], f["h"]), (1720, -8, 1936, 1056))

    def keeper(self):
        with mock.patch.object(ws, "WIN", False):
            return ws.Keeper(self.path, Window())

    def test_events(self):
        with mock.patch.object(ws, "WIN", False), mock.patch.object(ws.Keeper, "later", lambda *_: None):
            k = self.keeper()
            k.on_resized(1000, 700)
            k.save()
            self.assertEqual(ws.read(self.path), {"w": 1000, "h": 700, "max": False})
            k.on_max()
            k.on_resized(1920, 1040)
            k.on_min()
            k.on_restored()   # из свёрнутого — снова развёрнутое
            k.on_closing()
            self.assertEqual(json.loads(self.path.read_text()), {"w": 1000, "h": 700, "max": True})
            k.on_restored()
            k.on_resized(900, 650)
            k.on_closing()
            self.assertEqual(ws.read(self.path), {"w": 900, "h": 650, "max": False})

    def test_installer_keeps_shortcut(self):
        iss = (ROOT / "installer" / "LazyOP.iss").read_text(encoding="utf-8-sig")
        line = next(x for x in iss.splitlines() if x.startswith('Name: "{autodesktop}'))
        self.assertIn("Check: NeedDesktopIcon", line)


if __name__ == "__main__":
    unittest.main()
