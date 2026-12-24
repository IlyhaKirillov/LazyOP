"""Общий черновик: чистые функции static/draft.js (нужен node, иначе пропуск)."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

JS = Path(__file__).resolve().parent.parent / "lazyop" / "static" / "draft.js"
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


def rel(id, a, b, type="follows"):
    return {"id": id, "fromId": a, "toId": b, "type": type}


@unittest.skipUnless(NODE, "нет node")
class Relations(unittest.TestCase):
    def test_direction(self):
        out = js("input.t.map(type => { const r = relFromSpec({ from: 1, to: 2, type }, -1); return [r.kind, r.src, r.dst]; })",
                 t=["follows", "precedes", "blocks", "blocked", "relates"])
        self.assertEqual(out, [["order", 2, 1], ["order", 1, 2], ["block", 1, 2], ["block", 2, 1], ["relates", 1, 2]])

    def test_same_reading_as_server(self):
        """Черновая связь обязана выглядеть так же, как её потом отдаст сервер."""
        from lazyop.board import normalize_relation
        for t in ("follows", "precedes", "blocks", "blocked", "relates", "duplicates", "duplicated", "includes", "partof", "requires", "required"):
            link = {"from": {"href": "/api/v3/work_packages/1", "title": "a"}, "to": {"href": "/api/v3/work_packages/2", "title": "b"}}
            srv = normalize_relation({"id": 5, "type": t, "_links": link})
            here = js("relFromSpec({ from: 1, to: 2, type: input.t }, 5)", t=t)
            self.assertEqual([here["kind"], here["src"], here["dst"]], [srv["kind"], srv["src"], srv["dst"]], t)

    def test_merge(self):
        out = js("relMerge(input.b, new Map([[-1, input.n]]), new Map([[7, input.b[0]]])).map(r => r.id)", b=[rel(7, 1, 2), rel(8, 2, 3)], n=rel(-1, 1, 2, "blocks"))
        self.assertEqual(out, [8, -1])

    def test_replacement_is_one_edit(self):
        """Между двумя задачами связь одна: новая и убранная в той же паре — одна правка, даже если концы переставлены."""
        out = js("relOps(new Map([[-1, input.n]]), new Map(input.d.map(r => [r.id, r]))).map(o => [o.key, o.dels.map(r => r.id)])",
                 n=rel(-1, 2, 1, "blocks"), d=[rel(7, 1, 2), rel(8, 2, 3)])
        self.assertEqual(out, [[-1, [7]], [8, [8]]])


@unittest.skipUnless(NODE, "нет node")
class Clash(unittest.TestCase):
    def clash(self, now, want, skip=False):
        return js("draftClash(input.now, input.want, input.skip)", now=now, want=want, skip=skip)

    def test_same_value_is_not_clash(self):
        self.assertFalse(self.clash({"fields": {"description": "a\r\nb\n"}, "people": {"assignees": ["2", "1"]}},
                                    {"fields": {"description": "a\nb"}, "people": {"assignees": ["1", "2"]}}))

    def test_changed_by_others(self):
        self.assertTrue(self.clash({"fields": {"percentDone": 40}}, {"fields": {"percentDone": 10}}))

    def test_dates_may_be_skipped(self):
        a, b = {"dates": {"start": "2027-01-02"}}, {"dates": {"start": "2027-01-01"}}
        self.assertTrue(self.clash(a, b))
        self.assertFalse(self.clash(a, b, True))

    def test_only_edited_fields_compared(self):
        it = {"subject": "Схема", "status": {"id": 1}, "description": None, "percentDone": None, "start": "2027-01-01", "assignees": [{"href": "/u/1"}]}
        out = js("draftNow(input.it, input.v, 8)", it=it, v={"fields": {"percentDone": 50}, "people": {"assignees": []}, "dates": {"start": None}})
        self.assertEqual(out, {"fields": {"percentDone": 0}, "people": {"assignees": ["/u/1"]}, "dates": {"start": "2027-01-01"}})


if __name__ == "__main__":
    unittest.main()
