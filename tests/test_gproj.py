"""«Включить проекты» на диаграмме Ганта: чистые функции из static/gproj.js (нужен node, иначе пропуск)."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

JS = Path(__file__).resolve().parent.parent / "lazyop" / "static" / "gproj.js"
NODE = shutil.which("node")
RUN = """
const fs = require("fs"), vm = require("vm");
const ctx = { d: JSON.parse(fs.readFileSync(0, "utf8")) };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[1], "utf8") + ";var out;" + process.argv[2], ctx);
console.log(JSON.stringify(ctx.out));
"""


@unittest.skipUnless(NODE, "нет node")
class GanttProjects(unittest.TestCase):
    def js(self, code, **data):
        p = subprocess.run([NODE, "-e", RUN, str(JS), code], input=json.dumps(data), capture_output=True,
                           text=True, encoding="utf-8", timeout=30)
        self.assertEqual(p.returncode, 0, p.stderr)
        return json.loads(p.stdout)

    def merge(self, base, boards, open_):
        return self.js("out = gprojMerge(d.base, new Map(d.boards), d.open).map(x => [x.id, x.pid || 0, x.v || 0])",
                       base=base, boards=boards, open=open_)

    def test_subprojects_that_are_not_included_are_dropped(self):
        base = [{"id": 1, "projectId": 78}, {"id": 2, "projectId": 99}, {"id": 3, "projectId": 94}]
        self.assertEqual(self.merge(base, [], 78), [[1, 0, 0]])
        # своя доска 99 ещё не пришла: задача уже видна и записана за своим проектом
        self.assertEqual(self.merge(base, [[99, []]], 78), [[1, 0, 0], [2, 99, 0]])

    def test_own_board_wins_and_nothing_repeats(self):
        base = [{"id": 2, "projectId": 99, "v": 1}]
        self.assertEqual(self.merge(base, [[99, [{"id": 2, "projectId": 99, "v": 2}]]], 78), [[2, 99, 2]])
        # открыт подпроект, включён его родитель: у родителя те же задачи и чужие
        parent = [{"id": 2, "projectId": 99, "v": 9}, {"id": 1, "projectId": 78}, {"id": 3, "projectId": 94}]
        self.assertEqual(self.merge(base, [[78, parent]], 99), [[2, 0, 1], [1, 78, 0]])

    def test_board_without_project_number(self):
        self.assertEqual(self.merge([{"id": 5}], [[99, [{"id": 6}]]], 78), [[5, 0, 0], [6, 99, 0]])

    def test_subprojects_of_any_depth(self):
        tree = [{"id": 1, "depth": 0}, {"id": 2, "depth": 1}, {"id": 3, "depth": 2}, {"id": None, "depth": 1}, {"id": 4, "depth": 0}]
        self.assertEqual(self.js("out = [gprojSubs(d.t, 1), gprojSubs(d.t, 2), gprojSubs(d.t, 4), gprojSubs(d.t, 7)]", t=tree),
                         [[2, 3], [3], [], []])


if __name__ == "__main__":
    unittest.main()
