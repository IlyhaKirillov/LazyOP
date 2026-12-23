"""Два списка проектов: parentId в клиенте и дерево projectTree из static/projects.js (для дерева нужен node, иначе пропуск)."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

from lazyop.op_client import OpenProjectClient

JS = Path(__file__).resolve().parent.parent / "lazyop" / "static" / "projects.js"
NODE = shutil.which("node")
RUN = """
const fs = require("fs"), vm = require("vm");
const ctx = { input: JSON.parse(fs.readFileSync(0, "utf8")) };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[1], "utf8") + ";var out = projectTree(input);", ctx);
console.log(JSON.stringify({ mains: ctx.out.mains, mainOf: [...ctx.out.mainOf] }));
"""


class ParentId(unittest.TestCase):
    def test_parent_id(self):
        links = [{"href": "/api/v3/projects/5", "title": "A"}, {"href": "/api/v3/workspaces/7", "title": "B"},
                 {"href": None}, {}, {"href": "urn:openproject-org:api:v3:undisclosed", "title": "Скрыт"}]
        client = OpenProjectClient.__new__(OpenProjectClient)
        client._get_all = lambda path: [{"id": i, "name": str(i), "_links": {"parent": x}} for i, x in enumerate(links)]
        got = client.projects()
        self.assertEqual([p["parentId"] for p in got], [5, 7, None, None, None])
        self.assertEqual([p["parent"] for p in got], ["A", "B", None, None, "Скрыт"])


def proj(id, name, parent_id=None, parent=None):
    return {"id": id, "name": name, "parentId": parent_id, "parent": parent}


@unittest.skipUnless(NODE, "нет node")
class Tree(unittest.TestCase):
    def tree(self, projects):
        p = subprocess.run([NODE, "-e", RUN, str(JS)], input=json.dumps(projects),
                           capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(p.returncode, 0, p.stderr)
        got = json.loads(p.stdout)
        mains = [(m["key"], m["id"], m["name"], [(s["id"], s["depth"]) for s in m["subs"]]) for m in got["mains"]]
        return mains, dict(got["mainOf"])

    def test_levels_and_order(self):
        mains, of = self.tree([proj(1, "Ясень"), proj(2, "Бета", 1, "Ясень"), proj(3, "Альфа", 1, "Ясень"),
                               proj(4, "Гамма", 2, "Бета"), proj(5, "Дуб")])
        self.assertEqual(mains, [("5", 5, "Дуб", []), ("1", 1, "Ясень", [(3, 0), (2, 0), (4, 1)])])
        self.assertEqual(of, {"1": "1", "2": "1", "3": "1", "4": "1", "5": "5"})

    def test_hidden_parent(self):
        mains, of = self.tree([proj(2, "Рама", 90, "Скрытый"), proj(3, "Кузов", 90, "Скрытый"), proj(4, "Мотор", 2, "Рама")])
        self.assertEqual(mains, [("x90", None, "Скрытый", [(3, 0), (2, 0), (4, 1)])])
        self.assertEqual(of, {"2": "x90", "3": "x90", "4": "x90"})

    def test_old_cache_by_name(self):
        old = [{"id": 1, "name": "Корень", "parent": None}, {"id": 2, "name": "Ветка", "parent": "Корень"},
               {"id": 3, "name": "Лист", "parent": "Нет такого"}]
        mains, _ = self.tree(old)
        self.assertEqual(mains, [("1", 1, "Корень", [(2, 0)]), ("x:Нет такого", None, "Нет такого", [(3, 0)])])

    def test_cycles(self):
        mains, _ = self.tree([proj(1, "Раз", 2, "Два"), proj(2, "Два", 1, "Раз"), proj(3, "Сам", 3, "Сам"),
                              proj(4, "Хвост", 2, "Два")])
        self.assertEqual(mains, [("1", 1, "Раз", [(2, 0), (4, 1)]), ("3", 3, "Сам", [])])


if __name__ == "__main__":
    unittest.main()
