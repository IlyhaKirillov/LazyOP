"""% завершения родителей по вложенным: чистая функция rollCalc из static/rollup.js (нужен node, иначе пропуск)."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

JS = Path(__file__).resolve().parent.parent / "lazyop" / "static" / "rollup.js"
NODE = shutil.which("node")
RUN = """
const fs = require("fs"), vm = require("vm");
const input = JSON.parse(fs.readFileSync(0, "utf8"));
const ctx = { document: { addEventListener() {} }, input };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[1], "utf8") +
  ";globalThis.out = Object.fromEntries(rollCalc(input.items, it => input.edits[it.id]));", ctx);
console.log(JSON.stringify(ctx.out));
"""


def item(id, parent=None, pct=None, status="Открыта", draft=False):
    return {"id": id, "parent": parent, "percentDone": pct, "draft": draft,
            "status": {"name": status, "closed": status in ("Выполнена", "Отклонена")}}


@unittest.skipUnless(NODE, "нет node")
class RollCalc(unittest.TestCase):
    def calc(self, *items, edits=None):
        p = subprocess.run([NODE, "-e", RUN, str(JS)], input=json.dumps({"items": items, "edits": edits or {}}),
                           capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(p.returncode, 0, p.stderr)
        return {int(k): v for k, v in json.loads(p.stdout).items()}

    def test_average_empty_is_zero_and_closed_counts(self):
        self.assertEqual(self.calc(item(1), item(2, 1, 100, "Выполнена"), item(3, 1, 100, "Выполнена"),
                                   item(4, 1), item(5, 1), item(6, 1)), {1: 40})

    def test_nested_parent_uses_its_total_not_own_value(self):
        got = self.calc(item(1, pct=10), item(2, 1, 100, "Выполнена"), item(3, 1, 20), item(4, 1, 20), item(5, 3), item(6, 4))
        self.assertEqual(got, {1: 33, 3: 0, 4: 0})

    def test_rejected_is_excluded(self):
        self.assertEqual(self.calc(item(1), item(2, 1, 50), item(3, 1, 0, "Отклонена")), {1: 50})
        self.assertEqual(self.calc(item(1, pct=30), item(2, 1, 0, "Отклонена")), {})

    def test_draft_is_excluded_and_new_task_lowers_ratio(self):
        self.assertEqual(self.calc(item(1), item(2, 1, 50), item(-1, 1, draft=True)), {1: 50})
        self.assertEqual(self.calc(item(1), item(2, 1, 50), item(3, 1)), {1: 25})

    def test_closed_parent_is_not_recalculated(self):
        self.assertEqual(self.calc(item(1), item(2, 1, 100, "Выполнена"), item(3, 2, 0)), {1: 100})

    def test_edits(self):
        base = [item(1), item(2, 1, 0), item(3, 1, 0), item(9)]
        self.assertEqual(self.calc(*base, edits={2: {"percentDone": 80}}), {1: 40})
        self.assertEqual(self.calc(*base, edits={2: {"parent": 9, "percentDone": 80}}), {1: 0, 9: 80})

    def test_loop_does_not_hang(self):
        self.assertEqual(set(self.calc(item(1, 2), item(2, 1))), {1, 2})


if __name__ == "__main__":
    unittest.main()
