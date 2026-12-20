"""Тесты разбора быстрого ввода. Запуск из корня проекта: py -m unittest discover -s tests"""

import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from lazyop.parser import parse, parse_date, Ref  # noqa: E402

META = {
    "users": [
        {"id": 1, "name": "Иван Петров", "login": "petrov"},
        {"id": 2, "name": "Пётр Сидоров", "login": "sidorov"},
        {"id": 3, "name": "Анна Петренко", "login": "apetrenko"},
    ],
    "types": [{"id": 1, "name": "Задача"}, {"id": 2, "name": "Веха"}, {"id": 3, "name": "Ошибка"}],
    "priorities": [
        {"id": 7, "name": "Низкий"}, {"id": 8, "name": "Нормальный"},
        {"id": 9, "name": "Высокий"}, {"id": 10, "name": "Немедленный"},
    ],
}
TODAY = date(2026, 12, 20)


class TestDates(unittest.TestCase):
    def test_formats(self):
        self.assertEqual(parse_date("25.12", TODAY), date(2026, 12, 25))
        self.assertEqual(parse_date("05.01", TODAY), date(2027, 1, 5))  # прошло -> след. год
        self.assertEqual(parse_date("05.01.26", TODAY), date(2026, 1, 5))
        self.assertEqual(parse_date("2027-02-03", TODAY), date(2027, 2, 3))
        self.assertEqual(parse_date("+3", TODAY), date(2026, 12, 23))
        self.assertEqual(parse_date("+2н", TODAY), date(2027, 1, 3))
        self.assertEqual(parse_date("завтра", TODAY), date(2026, 12, 21))

    def test_bad(self):
        with self.assertRaises(ValueError):
            parse_date("послезавтра", TODAY)


class TestParse(unittest.TestCase):
    def test_full_line(self):
        [t] = parse("Развести плату BMS @sidorov !выс до:25.12 после:412 тип:задача // схема v2", META, TODAY)
        self.assertEqual(t.subject, "Развести плату BMS")
        self.assertEqual(t.assignee["id"], 2)
        self.assertEqual(t.priority["id"], 9)
        self.assertEqual(t.due, date(2026, 12, 25))
        self.assertEqual(t.follows, [Ref("existing", 412)])
        self.assertEqual(t.type["id"], 1)
        self.assertEqual(t.description, "схема v2")
        self.assertEqual(t.errors, [])

    def test_english_priority_alias(self):
        [t] = parse("X !high", META, TODAY)
        self.assertEqual(t.priority["id"], 9)

    def test_ambiguous_user(self):
        [t] = parse("X @петр", META, TODAY)  # Иван Петров / Пётр Сидоров / Анна Петренко
        self.assertIsNone(t.assignee)
        self.assertIn("неоднозначно", t.errors[0])

    def test_user_by_surname(self):
        [t] = parse("X @Петренко", META, TODAY)
        self.assertEqual(t.assignee["id"], 3)

    def test_indent_and_chain(self):
        text = "Плата BMS\n  Схема @petrov\n  Разводка после:^\nДругое\n"
        a, b, c, d = parse(text, META, TODAY)
        self.assertIsNone(a.parent)
        self.assertEqual(b.parent, Ref("line", 0))
        self.assertEqual(c.parent, Ref("line", 0))
        self.assertEqual(c.follows, [Ref("line", 1)])
        self.assertIsNone(d.parent)

    def test_unknown_key_stays_in_subject(self):
        [t] = parse("Итог: собрать стенд", META, TODAY)
        self.assertEqual(t.subject, "Итог: собрать стенд")

    def test_errors(self):
        [t] = parse("@petrov до:31.02", META, TODAY)
        self.assertTrue(any("тем" in e for e in t.errors))
        [t] = parse("X после:^", META, TODAY)
        self.assertTrue(t.errors)

    def test_server_like_meta(self):
        # Как на реальном сервере: имена латиницей, приоритеты по-английски.
        meta = {
            "users": [{"id": 101, "name": "Mikhail Kuznetsov"},
                      {"id": 102, "name": "Mariya Volkova"},
                      {"id": 103, "name": "Vasiliy Fedorov"}],
            "types": [{"id": 1, "name": "Задача"}, {"id": 2, "name": "Контрольная точка"}],
            "priorities": [{"id": 7, "name": "Low"}, {"id": 8, "name": "Normal"},
                           {"id": 9, "name": "High"}, {"id": 10, "name": "Immediate"}],
        }
        [t] = parse("X @кузнецов !выс тип:контр", meta, TODAY)
        self.assertEqual((t.assignee["id"], t.priority["id"], t.type["id"]), (101, 9, 2))
        [t] = parse("X @мария !срочно", meta, TODAY)
        self.assertEqual((t.assignee["id"], t.priority["id"]), (102, 10))
        [t] = parse("X @Фёдоров !low", meta, TODAY)
        self.assertEqual((t.assignee["id"], t.priority["id"]), (103, 7))
        [t] = parse("X !супер", meta, TODAY)
        self.assertTrue(t.errors)

    def test_existing_line(self):
        a, b, c = parse("#412 // Схема BMS\n  Разводка\nЗаказ после:^", META, TODAY)
        self.assertEqual((a.existing_id, a.subject, a.errors), (412, "Схема BMS", []))
        self.assertEqual(b.parent, Ref("line", 0))
        self.assertEqual(c.follows, [Ref("line", 1)])

    def test_comments_and_blank(self):
        self.assertEqual(len(parse("// заметка\n\nX\n", META, TODAY)), 1)


if __name__ == "__main__":
    unittest.main()
