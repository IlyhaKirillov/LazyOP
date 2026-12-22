"""Профиль человека (без сети): почта, проекты, задачи из всех проектов, отказы сервера."""
import threading
import unittest

from lazyop.board import person_email, person_items, person_projects
from lazyop.op_client import OpenProjectError
from lazyop.server import App

FIELDS = {"assignee": {"key": "customField2", "multi": True, "name": "Исполнитель"},
          "reviewer": {"key": "customField5", "multi": False, "name": "Проверяющий"}}


def wp(i, project=99, parent=None, title=""):
    return {"id": i, "subject": f"Задача {i}", "lockVersion": 0, "startDate": "2026-12-01", "dueDate": "2026-12-05",
            "_links": {"type": {"href": "/api/v3/types/1", "title": "Задача"},
                       "status": {"href": "/api/v3/statuses/12", "title": "Выполнена"},
                       "project": {"href": f"/api/v3/projects/{project}", "title": f"Проект {project}"},
                       "parent": {"href": f"/api/v3/work_packages/{parent}" if parent else None, "title": title}}}


MS = [{"_links": {"project": {"href": "/api/v3/projects/99", "title": "Отдел"}, "roles": [{"title": "Member"}]}},
      {"_links": {"project": {"href": "/api/v3/projects/99", "title": "Отдел"}, "roles": [{"title": "Member"}, {"title": "Admin"}]}},
      {"_links": {"project": {"href": None}, "roles": [{"title": "Глобальная"}]}}]


class _Client:
    base_url = "https://op.example"

    def __init__(self, fail=()):
        self.fail, self.asked = fail, []

    def _maybe(self, what, value):
        if what in self.fail:
            raise OpenProjectError(403, "нет прав")
        return value

    def principal(self, kind, pid):
        return self._maybe("user", {"name": "Иван Тестов", "email": "ivan@example.test"})

    def principal_memberships(self, pid):
        return self._maybe("ms", MS)

    def work_packages_by_person(self, key, pid, project=None):
        self.asked.append(key)
        if project:
            if project in self.fail:
                raise OpenProjectError(400, "нет такого поля")
            return [wp(project * 10, project)] if key == "customField2" else []
        return self._maybe("wps", [wp(1), wp(2, 78, 5, "Фаза")] if key == "customField2" else [wp(1)])


def _app(fail=()):
    app = App.__new__(App)
    app.cfg, app.client, app._lock = {}, _Client(fail), threading.Lock()
    app.meta = lambda pid: {"fields": FIELDS, "types": [{"id": 1, "name": "Задача", "color": "#123456"}]}
    app._statuses = [{"id": 12, "name": "Выполнена", "isClosed": True}]
    return app


class PersonTest(unittest.TestCase):
    def test_email(self):
        self.assertEqual(person_email({"email": "a@b.test"}), "a@b.test")
        self.assertEqual(person_email({"email": None, "login": "a@b.test"}), "a@b.test")
        self.assertEqual(person_email({"login": "ivan"}), "")   # адрес по логину не выдумываем
        self.assertEqual(person_email({}), "")

    def test_projects_merged_without_global_roles(self):
        self.assertEqual(person_projects(MS), [{"id": 99, "name": "Отдел", "roles": ["Member", "Admin"]}])

    def test_items_roles_and_parent(self):
        r = {i["id"]: i for i in _app().person("users", 7, 99)["items"]}
        self.assertEqual(r[1]["roles"], ["assignees", "reviewers"])
        self.assertEqual((r[2]["projectId"], r[2]["parent"], r[2]["parentTitle"], r[2]["roles"]), (78, 5, "Фаза", ["assignees"]))
        self.assertTrue(r[1]["status"]["closed"])

    def test_fields_from_schema(self):
        app = _app()
        app.person("users", 7, 99)
        self.assertEqual(app.client.asked, ["customField2", "customField5"])

    def test_refusals_do_not_break_profile(self):
        p = _app(("user", "ms", "wps")).person("users", 7, 99)
        self.assertEqual(p, {"name": "", "email": "", "projects": None, "items": None, "unknown": []})
        self.assertEqual(_app(("wps",)).person("users", 7, 99)["email"], "ivan@example.test")

    def test_fallback_by_project(self):
        app = _app(("wps", 78))   # общий поиск не принят, в проекте 78 поля нет
        app.client.principal_memberships = lambda pid: MS + [
            {"_links": {"project": {"href": "/api/v3/projects/78", "title": "Болид"}, "roles": []}}]
        p = app.person("users", 7, 99)
        self.assertEqual([i["id"] for i in p["items"]], [990])
        self.assertEqual(p["unknown"], [78])

    def test_kind_checked(self):
        with self.assertRaises(ValueError):
            _app().person("../projects", 7, 99)


if __name__ == "__main__":
    unittest.main()
