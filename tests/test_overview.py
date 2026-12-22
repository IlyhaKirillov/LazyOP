"""normalize_overview: данные панели «Обзор» без сети."""
import unittest

from lazyop.board import DEFAULT_WIDGETS, normalize_overview

PROJECT = {
    "id": 99, "identifier": "test-dept", "name": "Тестовый отдел",
    "description": {"raw": "![плата](https://example.org/a.gif)"},
    "statusExplanation": {"raw": "# Всё по плану"},
    "_links": {"status": {"href": "/api/v3/project_statuses/on_track", "title": "По плану"}},
}


def _member(uid, name, *roles):
    return {"_links": {"principal": {"href": f"/api/v3/users/{uid}", "title": name},
                       "roles": [{"title": r} for r in roles]}}


class OverviewTest(unittest.TestCase):
    def test_widgets_in_grid_order(self):
        grid = {"widgets": [
            {"identifier": "members", "startRow": 2, "startColumn": 2, "options": {"name": "Участники"}},
            {"identifier": "project_description", "startRow": 1, "startColumn": 1, "options": {"name": "Описание"}},
            {"identifier": "project_status", "startRow": 1, "startColumn": 2, "options": {}},
        ]}
        o = normalize_overview(PROJECT, grid, [], "https://op.example")
        self.assertEqual([w["id"] for w in o["widgets"]], ["project_description", "project_status", "members"])
        self.assertEqual(o["widgets"][1]["name"], "project_status")   # без названия — идентификатор

    def test_no_grid_gives_default_widgets(self):
        o = normalize_overview(PROJECT, None, [], "https://op.example")
        self.assertEqual([w["id"] for w in o["widgets"]], [i for i, _ in DEFAULT_WIDGETS])

    def test_project_fields(self):
        o = normalize_overview(PROJECT, None, [], "https://op.example")
        self.assertEqual(o["status"], {"code": "on_track", "name": "По плану"})
        self.assertEqual(o["statusExplanation"], "# Всё по плану")
        self.assertIn("example.org/a.gif", o["description"])
        self.assertEqual(o["url"], "https://op.example/projects/test-dept")
        self.assertFalse(o["canEdit"])   # нет ссылки update — правки нет

    def test_can_edit_with_update_link(self):
        p = {**PROJECT, "_links": {**PROJECT["_links"], "update": {"href": "/api/v3/projects/99/form"}}}
        self.assertTrue(normalize_overview(p, None, [], "https://op.example")["canEdit"])

    def test_members_grouped_by_role(self):
        ms = [_member(1, "Пётр Тестов", "Member"), _member(2, "Иван Тестов", "Project admin", "Member"),
              {"_links": {"roles": [{"title": "Member"}]}}]   # без человека — пропускаем
        o = normalize_overview(PROJECT, None, ms, "https://op.example")
        by = {g["role"]: [p["name"] for p in g["people"]] for g in o["members"]}
        self.assertEqual(by["Member"], ["Иван Тестов", "Пётр Тестов"])
        self.assertEqual(by["Project admin"], ["Иван Тестов"])


if __name__ == "__main__":
    unittest.main()
