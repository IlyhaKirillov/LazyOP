"""Все правки задачи одним запросом: какой PATCH уходит в OpenProject (без сети)."""
import threading
import unittest

from lazyop.server import App


class _Client:
    def __init__(self):
        self.calls = []

    def update_work_package(self, wp_id, lock, fields):
        self.calls.append((wp_id, lock, fields))
        return {}


def _app():
    app = App.__new__(App)
    app.cfg, app.client = {}, _Client()
    app._lock = threading.Lock()
    app.meta = lambda pid: {"fields": {
        "assignee": {"key": "customField2", "multi": True}, "reviewer": {"key": "customField5", "multi": False}}}
    app._norm = lambda pid, wp: wp
    return app


BASE = {"id": 13, "lockVersion": 4}


class SetAllTest(unittest.TestCase):
    def test_everything_in_one_patch(self):
        app = _app()
        app.set_all(99, {**BASE, "fields": {"subject": "Стенд", "status": 12, "priority": 9, "percentDone": 100, "description": "Готово"},
                         "dates": {"start": "2026-11-16", "due": "2026-12-22", "manual": True},
                         "people": {"assignees": ["/api/v3/users/1", "/api/v3/users/2"], "reviewers": ["/api/v3/users/3"]},
                         "parent": {"parent": 7}})
        self.assertEqual(len(app.client.calls), 1)
        wp_id, lock, f = app.client.calls[0]
        self.assertEqual((wp_id, lock), (13, 4))
        self.assertEqual(set(f["_links"]), {"status", "priority", "customField2", "customField5", "parent"})
        self.assertEqual(f["_links"]["status"], {"href": "/api/v3/statuses/12"})
        self.assertEqual(f["_links"]["parent"], {"href": "/api/v3/work_packages/7"})
        self.assertEqual((f["percentageDone"], f["subject"], f["startDate"], f["dueDate"], f["scheduleManually"]),
                         (100, "Стенд", "2026-11-16", "2026-12-22", True))
        self.assertEqual(f["description"]["raw"], "Готово")

    def test_only_what_changed(self):
        app = _app()
        app.set_all(99, {**BASE, "fields": {"status": 12, "percentDone": 0}})
        self.assertEqual(app.client.calls[0][2], {"percentageDone": 0, "_links": {"status": {"href": "/api/v3/statuses/12"}}})

    def test_milestone_and_top_level(self):
        app = _app()
        app.set_all(99, {**BASE, "milestone": True, "dates": {"start": "2026-12-25", "due": "2026-12-25"}, "parent": {"parent": None}})
        self.assertEqual(app.client.calls[0][2], {"date": "2026-12-25", "_links": {"parent": {"href": None}}})

    def test_bad_value_sends_nothing(self):
        app = _app()
        with self.assertRaises(ValueError):
            app.set_all(99, {**BASE, "fields": {"status": 12, "percentDone": 120}})
        with self.assertRaises(ValueError):
            app.set_all(99, BASE)
        self.assertEqual(app.client.calls, [])


if __name__ == "__main__":
    unittest.main()
