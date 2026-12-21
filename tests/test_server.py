"""Проверки App из server.py без сети: клиент OpenProject подменён заглушкой."""
import unittest

from lazyop.op_client import OpenProjectError
from lazyop.server import App


class _StubClient:
    """Отвечает как сервер BRT в проекте, где у пользователя права только на просмотр."""

    def __init__(self, assignees_status=None):
        self.assignees_status = assignees_status

    def priorities(self):
        return [{"id": 8, "name": "Normal", "isDefault": True}]

    def types(self, project_id):
        return [{"id": 1, "name": "Задача", "color": None, "isMilestone": False}]

    def people_fields(self, project_id, type_id):
        return {"assignee": {"key": "customField2", "multi": True, "name": "Исполнитель"},
                "reviewer": {"key": "customField5", "multi": False, "name": "Проверяющий"}}

    def assignees(self, project_id):
        if self.assignees_status:
            raise OpenProjectError(self.assignees_status, "Вы не авторизованы для доступа к этому ресурсу.")
        return [{"id": 5, "name": "Test User", "login": None, "kind": "User"}]


def _app(client):
    app = App.__new__(App)   # без __init__: настоящий клиент и config.json не нужны
    app.cfg, app.client = {}, client
    app._meta, app._priorities, app._statuses, app._avatars = {}, None, None, {}
    import threading
    app._lock = threading.Lock()
    return app


class MetaTest(unittest.TestCase):
    def test_no_right_to_assign_still_opens_project(self):
        # Mechatronics (id 98): available_assignees -> 403, задачи читаются
        meta = _app(_StubClient(assignees_status=403)).meta(98)
        self.assertEqual(meta["users"], [])
        self.assertIn("нет права", meta["usersNote"])
        self.assertEqual(meta["types"][0]["name"], "Задача")

    def test_normal_project_has_users(self):
        meta = _app(_StubClient()).meta(99)
        self.assertEqual(len(meta["users"]), 1)
        self.assertIsNone(meta["usersNote"])

    def test_other_errors_are_not_hidden(self):
        with self.assertRaises(OpenProjectError):
            _app(_StubClient(assignees_status=500)).meta(99)


class _PatchClient:
    def __init__(self):
        self.calls = []

    def update_work_package(self, wp_id, lock_version, changes):
        self.calls.append((wp_id, lock_version, changes))
        return {"id": wp_id}


class SetFieldsTest(unittest.TestCase):
    def _run(self, body):
        client = _PatchClient()
        app = _app(client)
        app._norm = lambda project_id, wp: wp
        app.set_fields(99, {"id": 7, "lockVersion": 3, **body})
        return client.calls[0]

    def test_description_only(self):
        wp_id, lock, changes = self._run({"description": "Строка 1\nСтрока 2"})
        self.assertEqual((wp_id, lock), (7, 3))
        self.assertEqual(changes, {"description": {"format": "markdown", "raw": "Строка 1\nСтрока 2"}})

    def test_empty_description_clears(self):
        _, _, changes = self._run({"description": ""})
        self.assertEqual(changes["description"]["raw"], "")

    def test_status_without_description(self):
        _, _, changes = self._run({"status": 12})
        self.assertNotIn("description", changes)
        self.assertEqual(changes["_links"]["status"]["href"], "/api/v3/statuses/12")

    def test_percent_done(self):
        _, _, changes = self._run({"percentDone": 40})
        self.assertEqual(changes, {"percentageDone": 40})

    def test_percent_done_zero_is_sent(self):
        _, _, changes = self._run({"percentDone": 0})
        self.assertEqual(changes["percentageDone"], 0)

    def test_percent_done_out_of_range(self):
        with self.assertRaises(ValueError):
            self._run({"percentDone": 120})

    def test_subject_trimmed(self):
        _, _, changes = self._run({"subject": "  Новое название  "})
        self.assertEqual(changes, {"subject": "Новое название"})

    def test_empty_subject_rejected(self):
        with self.assertRaises(ValueError):
            self._run({"subject": "   "})

    def test_nothing_to_change(self):
        with self.assertRaises(ValueError):
            self._run({})


if __name__ == "__main__":
    unittest.main()
