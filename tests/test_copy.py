"""Копирование нескольких задач: чистые функции static/copy.js (нужен node, иначе пропуск)."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

JS = Path(__file__).resolve().parent.parent / "lazyop" / "static" / "copy.js"
NODE = shutil.which("node")
RUN = """
const fs = require("fs"), vm = require("vm");
const input = JSON.parse(fs.readFileSync(0, "utf8"));
const ctx = { document: { addEventListener() {} }, input };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[1], "utf8") + ";globalThis.out = (" + input.code + ");", ctx);
console.log(JSON.stringify(ctx.out));
"""


def js(code, **data):
    p = subprocess.run([NODE, "-e", RUN, str(JS)], input=json.dumps({"code": code, **data}), capture_output=True, text=True, encoding="utf-8", timeout=30)
    if p.returncode:
        raise AssertionError(p.stderr)
    return json.loads(p.stdout)


# 1 → 2 → 3, 1 → 4; 5 отдельно
TREE = {"2": 1, "3": 2, "4": 1}
FN = "const P = input.tree, up = id => P[id] || null, kids = id => Object.keys(P).map(Number).filter(k => P[k] === id);"


@unittest.skipUnless(NODE, "нет node")
class Copy(unittest.TestCase):
    def rows(self, ids, deep):
        return js("(() => { " + FN + " return copyRows(input.ids, up, kids, input.deep).map(r => [r.id, r.depth, r.up]); })()", tree=TREE, ids=ids, deep=deep)

    def test_roots_skip_nested(self):
        self.assertEqual(js("(() => { " + FN + " return copyRoots(input.ids, up); })()", tree=TREE, ids=[3, 1, 5]), [1, 5])

    def test_with_nested(self):
        self.assertEqual(self.rows([1, 5], True), [[1, 0, -1], [2, 1, 0], [3, 2, 1], [4, 1, 0], [5, 0, -1]])

    def test_only_selected_keep_nearest_selected_parent(self):
        self.assertEqual(self.rows([1], False), [[1, 0, -1]])
        self.assertEqual(self.rows([1, 3], False), [[1, 0, -1], [3, 1, 0]])

    def test_only_word(self):
        out = js("input.t.map(onlyWord)", t=["Фаза", "Задача", "Контрольная точка", "Мероприятие", "Отчёт"])
        self.assertEqual(out, ["саму фазу", "саму задачу", "саму контрольную точку", "само мероприятие", "само выделенное (отчёт)"])

    def test_dates(self):
        self.assertEqual(js('[copyShift("2026-12-30", 3), copyShift(null, 3), copyShift("2027-01-01", 0), copyGap("2026-12-30", "2027-01-02"), copyGap(null, "2027-01-02")]'),
                         ["2027-01-02", None, "2027-01-01", 3, 0])


if __name__ == "__main__":
    unittest.main()
