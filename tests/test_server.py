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


if __name__ == "__main__":
    unittest.main()
