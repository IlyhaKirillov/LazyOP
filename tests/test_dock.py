"""Боковые панели: чистые функции static/dock.js (нужен node, иначе пропуск)."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

JS = Path(__file__).resolve().parent.parent / "lazyop" / "static" / "dock.js"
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


@unittest.skipUnless(NODE, "нет node")
class Dock(unittest.TestCase):
    def test_edge(self):
        out = js("input.p.map(([x, y]) => dockEdge(x, y, 1000, 90, 700))",
                 p=[[0, 300], [-5, 300], [999, 300], [1004, 300], [500, 300], [0, 40], [999, 750]])
        self.assertEqual(out, ["l", "l", "r", "r", None, None, None])

    def test_move(self):
        out = js("input.p.map(([inside, field, hold, busy]) => dockMove({ inside, field, hold, busy }))",
                 p=[[True, False, True, False], [False, True, False, False], [False, True, True, False], [False, True, False, True], [False, False, False, False]])
        self.assertEqual(out, ["enter", "hide", "stay", "stay", "stay"])


if __name__ == "__main__":
    unittest.main()
