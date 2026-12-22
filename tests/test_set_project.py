"""Правка «Обзора» проекта: какой PATCH уходит в OpenProject (без сети)."""
import threading
import unittest

from lazyop.server import App


class _Client:
    def __init__(self):
        self.calls = []

    def update_project(self, pid, fields):
        self.calls.append((pid, fields))
        return {}


def _app():
    app = App.__new__(App)
    app.cfg, app.client = {}, _Client()
    app._meta, app._priorities, app._statuses, app._avatars = {}, None, None, {}
    app._lock = threading.Lock()
    app.overview = lambda pid: {"pid": pid}
    return app


class SetProjectTest(unittest.TestCase):
    def test_description(self):
        app = _app()
        self.assertEqual(app.set_project({"project": "99", "description": "Отдел"}), {"pid": 99})
        self.assertEqual(app.client.calls, [(99, {"description": {"format": "markdown", "raw": "Отдел"}})])

    def test_status_and_explanation(self):
        app = _app()
        app.set_project({"project": 99, "status": "at_risk", "statusExplanation": "Ждём платы"})
        _, f = app.client.calls[0]
        self.assertEqual(f["_links"], {"status": {"href": "/api/v3/project_statuses/at_risk"}})
        self.assertEqual(f["statusExplanation"]["raw"], "Ждём платы")

    def test_status_cleared(self):
        app = _app()
        app.set_project({"project": 99, "status": ""})
        self.assertEqual(app.client.calls[0][1]["_links"], {"status": {"href": None}})

    def test_unknown_status_rejected(self):
        app = _app()
        with self.assertRaises(ValueError):
            app.set_project({"project": 99, "status": "../users/1"})
        self.assertEqual(app.client.calls, [])

    def test_nothing_to_change(self):
        with self.assertRaises(ValueError):
            _app().set_project({"project": 99})


if __name__ == "__main__":
    unittest.main()
