"""Окно «О проекте»: чистые функции infoStats и infoTreeRows из static/info.js (нужен node, иначе пропуск)."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

JS = Path(__file__).resolve().parent.parent / "lazyop" / "static" / "info.js"
NODE = shutil.which("node")
RUN = """
const fs = require("fs"), vm = require("vm");
const input = JSON.parse(fs.readFileSync(0, "utf8"));
const ctx = { input };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[1], "utf8") + ";" + process.argv[2], ctx);
console.log(JSON.stringify(ctx.out));
"""
STATS = "out = infoStats(input.items, input.types, it => it.late);"
PICK = "out = input.items.filter(infoMatch(input.sec, input.sub, it => it.late)).map(it => it.id);"
TREE = """const flat = a => a.map(n => [n.id, flat(n.kids)]);
out = flat(infoTree(input.items, infoMatch(input.sec, "all", () => 0), (p, ids) => ids.sort((a, b) => input.order.indexOf(a) - input.order.indexOf(b))));"""
ROWS = "out = infoTreeRows(input.roots, id => input.kids[id] || [], id => input.hidden.includes(id));"
TYPES = [{"id": 1, "name": "Задача"}, {"id": 3, "name": "Фаза"}, {"id": 2, "name": "Контрольная точка"}]


def item(type_id=1, status="Открыта", late=False, draft=False):
    return {"type": {"id": type_id, "name": next((t["name"] for t in TYPES if t["id"] == type_id), "Веха")},
            "status": {"name": status, "closed": status in ("Выполнена", "Отклонена")}, "late": late, "draft": draft}


@unittest.skipUnless(NODE, "нет node")
class Info(unittest.TestCase):
    def run_js(self, call, **data):
        p = subprocess.run([NODE, "-e", RUN, str(JS), call], input=json.dumps(data),
                           capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(p.returncode, 0, p.stderr)
        return json.loads(p.stdout)

    def test_stats(self):
        got = self.run_js(STATS, types=TYPES, items=[
            item(), item(status="Выполнена", late=True), item(late=True), item(3, "Отклонена"), item(8),
            item(draft=True, late=True)])
        self.assertEqual((got["total"], got["closed"], got["open"], got["overdue"]), (5, 2, 2, 1))
        self.assertEqual([(t["name"], t["total"], t["closed"]) for t in got["types"]],
                         [("Задача", 3, 1), ("Фаза", 1, 1), ("Контрольная точка", 0, 0), ("Веха", 1, 0)])
        self.assertEqual([(s["name"], s["n"]) for s in got["statuses"]], [("Открыта", 3), ("Выполнена", 1), ("Отклонена", 1)])

    def test_empty_and_percent(self):
        got = self.run_js(STATS, types=[], items=[])
        self.assertEqual((got["total"], got["types"], got["statuses"]), (0, [], []))
        self.assertEqual(self.run_js("out = [infoPct(0, 0), infoPct(1, 3), infoPct(199, 200), infoPct(5, 5)];"), [0, 33, 99, 100])

    def test_match(self):
        items = [{**item(**kw), "id": i} for i, kw in enumerate(
            [{}, {"late": True}, {"status": "Выполнена"}, {"status": "Отклонена", "type_id": 3}, {"draft": True}], 1)]
        pick = lambda sec, sub="all": self.run_js(PICK, items=items, sec=sec, sub=sub)
        self.assertEqual(pick("all"), [1, 2, 3, 4])
        self.assertEqual((pick("open"), pick("overdue"), pick("closed")), ([1], [2], [3, 4]))
        self.assertEqual((pick("type:3"), pick("type:1", "closed")), ([4], [3]))
        self.assertEqual((pick("status:Выполнена"), pick("status:Нет такого")), ([3], []))

    def test_tree(self):
        def task(id, parent=None, type_id=1, draft=False):
            return {**item(type_id, draft=draft), "id": id, "parent": parent}

        items = [task(1, type_id=3), task(2, 1), task(3, 2), task(4, 1), task(5), task(6, 99),
                 task(7, 1, draft=True), task(8, type_id=3)]
        tree = lambda sec, order: self.run_js(TREE, items=items, sec=sec, order=order)
        order = [8, 1, 4, 2, 3, 6, 5]
        # порядок соседей задан снаружи; черновика нет; родитель вне проекта — верхний уровень
        self.assertEqual(tree("all", order), [[8, []],
                                              [1, [[4, []], [2, [[3, []]]]]],
                                              [6, []], [5, []]])
        # предок вне раздела не показывается, его вложенные — уровнем выше, на его месте
        self.assertEqual(tree("type:1", order), [[4, []], [2, [[3, []]]], [6, []], [5, []]])
        self.assertEqual(tree("type:3", order), [[8, []], [1, []]])
        self.assertEqual(tree("status:Нет такого", order), [])

    def test_arcs(self):
        arcs = lambda *v: self.run_js("out = infoArcs(input.values);", values=list(v))
        small = 2 * (13 / 2 / 46 * 180 / 3.141592653589793) + 4
        self.assertEqual(arcs(0, 0, 0), [None, None, None])
        self.assertEqual(arcs(0, 7, 0), [None, {"start": 0, "span": 360, "from": 0, "to": 360, "full": True}, None])
        self.assertEqual([round(a["span"]) for a in arcs(1, 1, 2)], [90, 90, 180])
        for values in ([1, 487, 0], [487, 0, 1], [1, 1, 486], [486, 1, 1], [1, 1, 1], [5, 3, 2], [0, 1, 1000]):
            got = [a for a in arcs(*values) if a]
            self.assertEqual(len(got), sum(1 for v in values if v), values)
            self.assertAlmostEqual(sum(a["span"] for a in got), 360, msg=values)
            at = 0
            for a in got:   # по порядку, без наложений, не меньше минимума
                self.assertAlmostEqual(a["start"], at, msg=values)
                self.assertGreaterEqual(a["span"], small - 1e-9, values)
                self.assertTrue(a["start"] < a["from"] < a["to"] <= a["start"] + a["span"] - small / 2 + 0.2, values)
                at += a["span"]
        one = arcs(1, 487, 0)
        self.assertAlmostEqual(one[0]["span"], small)
        self.assertAlmostEqual(one[1]["span"], 360 - small)

    def test_rows(self):
        tree = {"roots": [1, 5], "kids": {"1": [2, 4], "2": [3]}}
        pairs = lambda hidden: [(r["id"], r["depth"]) for r in self.run_js(ROWS, hidden=hidden, **tree)]
        self.assertEqual(pairs([]), [(1, 0), (2, 1), (3, 2), (4, 1), (5, 0)])
        self.assertEqual(pairs([1]), [(2, 0), (3, 1), (4, 0), (5, 0)])
        self.assertEqual(pairs([2]), [(1, 0), (3, 1), (4, 1), (5, 0)])
        self.assertEqual(pairs([1, 2, 3, 4, 5]), [])


if __name__ == "__main__":
    unittest.main()
