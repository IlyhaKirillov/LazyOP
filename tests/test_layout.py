"""Синхронизация расположения плиток: запись в options «Моей страницы» и решения страницы (static/sync.js)."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

from lazyop import layout

ROOT = Path(__file__).resolve().parent.parent
JS = ROOT / "lazyop" / "static" / "sync.js"
NODE = shutil.which("node")
A = '{"place":{"1":{"pk":0,"x":12,"y":24}}}'
B = '{"place":{"1":{"pk":0,"x":240,"y":24}}}'


class FakeClient:
    def __init__(self, options=None, page=True):
        self.options, self.page, self.writes = options if options is not None else {}, page, 0

    def my_page(self):
        return {"id": 90, "options": json.loads(json.dumps(self.options))} if self.page else None

    def save_page_options(self, grid_id, options):
        assert grid_id == 90
        self.options, self.writes = options, self.writes + 1


class LayoutStore(unittest.TestCase):
    def test_save_and_load(self):
        c = FakeClient()
        got = layout.save(c, 99, A, None)
        self.assertTrue(got["saved"])
        self.assertEqual(layout.load(c, 99)["entry"], got["entry"])
        self.assertEqual(got["entry"]["data"], A)

    def test_other_projects_and_foreign_keys_survive(self):
        c = FakeClient({"chuzhoe": {"x": 1}, "lazyop": {"later": 5}})
        first = layout.save(c, 99, A, None)["entry"]
        layout.save(c, 78, B, None)
        self.assertEqual(c.options["chuzhoe"], {"x": 1})
        self.assertEqual(c.options["lazyop"]["later"], 5)
        self.assertEqual(layout.load(c, 99)["entry"], first)

    def test_other_device_is_not_overwritten(self):
        c = FakeClient()
        first = layout.save(c, 99, A, None)["entry"]
        second = layout.save(c, 99, B, first["rev"])["entry"]
        for base in (None, first["rev"]):
            got = layout.save(c, 99, A, base)
            self.assertFalse(got["saved"])
            self.assertEqual(got["entry"], second)
        self.assertEqual(c.writes, 2)

    def test_no_page(self):
        c = FakeClient(page=False)
        self.assertEqual(layout.load(c, 99), {"page": False, "entry": None})
        self.assertFalse(layout.save(c, 99, A, None)["saved"])

    def test_bad_data(self):
        c = FakeClient()
        for bad in (None, "x", "[]", '{"token":{}}', '{"place":[1]}', '{"place":{"1":"' + "x" * layout.MAX_DATA + '"}}'):
            with self.assertRaises(ValueError):
                layout.save(c, 99, bad, None)
        self.assertEqual(c.writes, 0)

    def test_broken_entry_is_ignored(self):
        for opts in (None, {"lazyop": 5}, {"lazyop": {"layout": []}}, {"lazyop": {"layout": {"99": {"rev": "a", "data": "{"}}}}):
            self.assertIsNone(layout.read_entry(opts, 99))


RUN = """
const fs = require("fs"), vm = require("vm");
const ctx = { document: { addEventListener() {} }, window: { addEventListener() {} }, setInterval() {}, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[1], "utf8") + ";globalThis.out = (" + fs.readFileSync(0, "utf8") + ")();", ctx);
console.log(JSON.stringify(ctx.out));
"""


@unittest.skipUnless(NODE, "нет node")
class SyncRules(unittest.TestCase):
    def js(self, body):
        p = subprocess.run([NODE, "-e", RUN, str(JS)], input="() => {" + body + "\n}", capture_output=True, text=True,
                           encoding="utf-8", timeout=30)
        self.assertEqual(p.returncode, 0, p.stderr)
        return json.loads(p.stdout)

    def test_pack_is_stable_and_skips_drafts(self):
        got = self.js("""return [
          syncPack({ place: { 7: { y: 1, x: 2, pk: 0 }, "-3": { x: 1 } }, size: {}, order: { 0: [7, -3, 8] }, edges: { "7-8": { m: [1, 2] }, "7--3": {}, "-3-7": {} } }),
          syncPack({ order: { 0: [7, 8] }, edges: { "7-8": { m: [1, 2] } }, place: { 7: { pk: 0, x: 2, y: 1 } } }),
          syncPack({ order: {}, place: { "-3": { x: 1 } } })]""")
        self.assertEqual(got[0], got[1])
        self.assertEqual(got[2], "{}")
        layout.check_data(got[0])

    def test_plan(self):
        got = self.js("""const e = { rev: "r1", data: "A" }, b = (rev, t) => ({ rev, sum: syncSum(t) });
          return [
            syncPlan("{}", null, null),          // нигде ничего
            syncPlan("A", null, null),           // первое устройство
            syncPlan("A", null, e),              // уже одинаково
            syncPlan("A", b("r1", "A"), e),      // сошлись раньше
            syncPlan("B", b("r1", "A"), e),      // двигали здесь
            syncPlan("A", b("r0", "A"), { rev: "r1", data: "B" }),   // двигали там
            syncPlan("C", b("r0", "A"), { rev: "r1", data: "B" }),   // двигали и там, и здесь
            syncPlan("{}", null, e),             // новое устройство
            syncPlan("B", b("r1", "B"), e),      // «Оставить как здесь»
            syncPlan("{}", b("r1", "A"), e)]     // сброс расположения""")
        self.assertEqual(got, ["none", "push", "adopt", "none", "push", "ask", "ask", "ask", "none", "push"])

    def test_page_wiring(self):
        html = (ROOT / "lazyop" / "static" / "board.html").read_text(encoding="utf-8")
        self.assertIn('"/api/layout_save"]', html)   # режим просмотра ничего не отправляет
        self.assertIn('confirmDialog("Сбросить расположение?"', html)
        for name in ("savePlace", "saveSize", "saveEdges"):
            line = next(x for x in html.splitlines() if x.startswith(f"function {name}("))
            self.assertIn("Sync.touch()", line)


if __name__ == "__main__":
    unittest.main()
