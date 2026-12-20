"""Тесты lazyop/board.py: разбор задач и связей для конструктора, тело копии. Без сети."""
import unittest

from lazyop.board import build_board, copy_body, new_body, normalize_relation, people_links

FIELDS = {"assignee": {"key": "customField2", "multi": True, "name": "Исполнитель"},
          "reviewer": {"key": "customField5", "multi": False, "name": "Проверяющий"}}
TYPES = [{"id": 1, "name": "Задача", "color": "#1A67A3", "isMilestone": False},
         {"id": 2, "name": "Контрольная точка", "color": "#35C53F", "isMilestone": True}]
STATUSES = [{"id": 1, "name": "Открыта", "isClosed": False}, {"id": 12, "name": "Выполнена", "isClosed": True}]


def wp(id, **kw):
    links = {"type": {"href": f"/api/v3/types/{kw.get('type', 1)}", "title": "Задача"},
             "status": {"href": f"/api/v3/statuses/{kw.get('status', 1)}", "title": "Открыта"},
             "parent": {"href": f"/api/v3/work_packages/{kw['parent']}" if kw.get("parent") else None},
             "customField2": [{"href": "/api/v3/users/5", "title": "Ivan Petrov"}],
             "customField5": {"href": None}}
    w = {"id": id, "subject": f"Задача {id}", "lockVersion": 3, "scheduleManually": kw.get("manual", True),
         "description": {"format": "markdown", "raw": "текст", "html": "<p>текст</p>"}, "_links": links}
    if kw.get("type") == 2:
        w["date"] = "2026-12-25"
    else:
        w["startDate"], w["dueDate"] = "2026-12-01", "2026-12-05"
    return w


class BoardTest(unittest.TestCase):
    def test_items(self):
        b = build_board([wp(1), wp(2, parent=1, manual=False, status=12), wp(3, type=2)], [],
                        FIELDS, STATUSES, TYPES, "https://op.example")
        it = {i["id"]: i for i in b["items"]}
        self.assertEqual(it[1]["assignees"], [{"href": "/api/v3/users/5", "name": "Ivan Petrov"}])
        self.assertEqual(it[1]["reviewers"], [])
        self.assertEqual(it[2]["parent"], 1)
        self.assertFalse(it[2]["manual"])
        self.assertTrue(it[2]["status"]["closed"])
        self.assertTrue(it[3]["milestone"])
        self.assertEqual((it[3]["start"], it[3]["due"]), ("2026-12-25", "2026-12-25"))
        self.assertEqual(it[1]["url"], "https://op.example/work_packages/1")
        self.assertEqual(b["fields"], {"assignee": "Исполнитель", "reviewer": "Проверяющий"})

    def rel(self, rtype, frm, to):
        return normalize_relation({"id": 9, "type": rtype, "_links": {
            "from": {"href": f"/api/v3/work_packages/{frm}"}, "to": {"href": f"/api/v3/work_packages/{to}"}}})

    def test_relation_direction(self):
        # «10 follows 20» — 10 начинается после 20: стрелка 20 -> 10
        r = self.rel("follows", 10, 20)
        self.assertEqual((r["kind"], r["src"], r["dst"]), ("order", 20, 10))
        r = self.rel("precedes", 10, 20)
        self.assertEqual((r["kind"], r["src"], r["dst"]), ("order", 10, 20))
        # «10 blocked 20» — 10 нельзя закрыть, пока не закрыта 20: стрелка 20 -> 10
        r = self.rel("blocked", 10, 20)
        self.assertEqual((r["kind"], r["src"], r["dst"]), ("block", 20, 10))
        self.assertEqual(self.rel("relates", 1, 2)["kind"], "relates")
        self.assertEqual(self.rel("partof", 1, 2)["label"], "включает")
        # «1 duplicated 2» — 2 дублирует 1: подпись читается от src к dst
        d = self.rel("duplicated", 1, 2)
        self.assertEqual((d["kind"], d["src"], d["dst"], d["label"]), ("other", 2, 1, "дублирует"))
        # незнакомый тип не теряется: рисуется как прочая связь с подписью-типом
        u = self.rel("somenewtype", 1, 2)
        self.assertEqual((u["kind"], u["label"]), ("other", "somenewtype"))
        self.assertEqual((r["fromId"], r["toId"]), (10, 20))

    def test_people_links(self):
        self.assertEqual(people_links(FIELDS["assignee"], ["/u/1", "/u/2"]), [{"href": "/u/1"}, {"href": "/u/2"}])
        self.assertEqual(people_links(FIELDS["reviewer"], []), {"href": None})
        self.assertEqual(people_links(FIELDS["reviewer"], ["/u/7"]), {"href": "/u/7"})

    def test_copy_body(self):
        src = wp(1)
        src["customField1"] = "Лаборатория"
        src["customField9"] = {"format": "markdown", "raw": "x", "html": "<p>x</p>"}
        src["_links"]["priority"] = {"href": "/api/v3/priorities/9"}
        src["_links"]["status"] = {"href": "/api/v3/statuses/12"}
        body = copy_body(src, 99, "Новая", "описание", 50, "2027-01-01", "2027-01-05", False,
                         FIELDS, ["/api/v3/users/8"], None)
        L = body["_links"]
        self.assertEqual(body["subject"], "Новая")
        self.assertEqual(body["description"]["raw"], "описание")
        self.assertEqual((body["startDate"], body["dueDate"]), ("2027-01-01", "2027-01-05"))
        self.assertEqual(L["parent"], {"href": "/api/v3/work_packages/50"})
        self.assertEqual(L["priority"], {"href": "/api/v3/priorities/9"})
        self.assertEqual(L["customField2"], [{"href": "/api/v3/users/8"}])   # люди из окна копии
        self.assertNotIn("customField5", L)                                    # пустая ссылка не копируется
        self.assertNotIn("status", L)                                          # статус у копии новый
        self.assertEqual(body["customField1"], "Лаборатория")
        self.assertEqual(body["customField9"], {"format": "markdown", "raw": "x"})
        self.assertNotIn("lockVersion", body)
        self.assertNotIn("id", body)

    def test_copy_milestone(self):
        body = copy_body(wp(3, type=2), 99, "КТ", "", None, "2027-02-01", "2027-02-01", True)
        self.assertEqual(body["date"], "2027-02-01")
        self.assertNotIn("startDate", body)
        self.assertNotIn("parent", body["_links"])


class NewBodyTest(unittest.TestCase):
    def test_task_in_phase(self):
        b = new_body(99, 1, "Схема", "опис", 5859, "2026-12-21", "2026-12-25", False, 9,
                     FIELDS, ["/api/v3/users/5"], ["/api/v3/users/7"])
        self.assertEqual(b["_links"]["type"]["href"], "/api/v3/types/1")
        self.assertEqual(b["_links"]["parent"]["href"], "/api/v3/work_packages/5859")
        self.assertEqual(b["_links"]["priority"]["href"], "/api/v3/priorities/9")
        self.assertEqual(b["_links"]["customField2"], [{"href": "/api/v3/users/5"}])
        self.assertEqual(b["_links"]["customField5"], {"href": "/api/v3/users/7"})
        self.assertTrue(b["scheduleManually"])
        self.assertEqual((b["startDate"], b["dueDate"]), ("2026-12-21", "2026-12-25"))

    def test_milestone_without_people(self):
        b = new_body(99, 2, "Стенд", start="2026-12-30", milestone=True, fields=FIELDS)
        self.assertEqual(b["date"], "2026-12-30")
        self.assertNotIn("startDate", b)
        self.assertNotIn("parent", b["_links"])
        self.assertNotIn("customField2", b["_links"])


if __name__ == "__main__":
    unittest.main()
