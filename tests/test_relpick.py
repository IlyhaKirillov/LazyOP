"""Выбор второй задачи для связи: чистая функция из static/relpick.js (нужен node, иначе пропуск)."""
import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

JS = Path(__file__).resolve().parent.parent / "lazyop" / "static" / "relpick.js"
NODE = shutil.which("node")
RUN = """
const fs = require("fs"), vm = require("vm");
const ctx = { d: JSON.parse(fs.readFileSync(0, "utf8")) };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[1], "utf8") + ";var out;" + process.argv[2], ctx);
console.log(JSON.stringify(ctx.out));
"""


@unittest.skipUnless(NODE, "нет node")
class RelPick(unittest.TestCase):
    def js(self, code, **data):
        p = subprocess.run([NODE, "-e", RUN, str(JS), code], input=json.dumps(data), capture_output=True,
                           text=True, encoding="utf-8", timeout=30)
        self.assertEqual(p.returncode, 0, p.stderr)
        return json.loads(p.stdout)

    def test_match(self):
        code = "out = d.q.map(q => d.t.filter(t => relMatch(t, q)).map(t => t.id))"
        tasks = [{"id": 5861, "subject": "Разводка платы CMUX"}, {"id": 12, "subject": "Плата 5861"}, {"id": 158, "subject": "Жгут"}]
        self.assertEqual(self.js(code, t=tasks, q=["", "#5861", "плат cmux", "58", "ЖГУТ", "нет"]),
                         [[5861, 12, 158], [5861, 12], [5861], [5861, 12], [158], []])


class HelpScenes(unittest.TestCase):
    def test_every_help_row_has_a_scene(self):
        static = JS.parent
        page = (static / "board.html").read_text(encoding="utf-8")
        howto = (static / "howto.js").read_text(encoding="utf-8")
        body = page[page.index("const GANTT_HELP"):]
        gantt = re.findall(r'^  \["(\w+)", ', body[:body.index("].map(r => hgRow")], re.M)
        self.assertIn("rel", gantt)
        self.assertEqual([k for k in gantt if f'"hg-{k}":' not in howto], [])
        board = re.findall(r'LazyOPsetHelp\.q\("hw-(\w+)"\)', page)
        self.assertIn("rel", board)
        self.assertEqual([k for k in board if not re.search(rf"^\s+{k}: |^  S\.{k} = |^    {k}\(", howto, re.M)], [])


if __name__ == "__main__":
    unittest.main()
