"""Диаграмма Ганта: чистые функции из static/gantt.js (нужен node, иначе пропуск)."""
import json
import os
import shutil
import subprocess
import unittest
from pathlib import Path

JS = Path(__file__).resolve().parent.parent / "lazyop" / "static" / "gantt.js"
NODE = shutil.which("node")
RUN = """
const fs = require("fs"), vm = require("vm");
const ctx = { input: JSON.parse(fs.readFileSync(0, "utf8")) };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[1], "utf8") + ";var out;" + process.argv[2], ctx);
console.log(JSON.stringify(ctx.out));
"""


@unittest.skipUnless(NODE, "нет node")
class Gantt(unittest.TestCase):
    def js(self, code, tz="Europe/Moscow", **data):
        p = subprocess.run([NODE, "-e", RUN, str(JS), code], input=json.dumps(data), capture_output=True,
                           text=True, encoding="utf-8", timeout=30, env={**os.environ, "TZ": tz})
        self.assertEqual(p.returncode, 0, p.stderr)
        return json.loads(p.stdout)

    def test_days_do_not_depend_on_time_zone(self):
        code = """out = [ganttDayNum("2027-03-29") - ganttDayNum("2027-03-27"), ganttIso(ganttDayNum("2027-03-28")),
          ganttWeekday(ganttDayNum("2026-12-21")), ganttWeek(ganttDayNum("2026-12-31")), ganttWeek(ganttDayNum("2027-01-03")),
          ganttWeek(ganttDayNum("2027-01-04"))];"""
        for tz in ("Europe/Berlin", "America/Havana", "Pacific/Auckland"):
            self.assertEqual(self.js(code, tz), [2, "2027-03-28", 0, 53, 53, 1], tz)

    def test_pixels_and_kind(self):
        self.assertEqual(self.js("out = [ganttX(15, 10, 28), ganttDay(140, 10, 28), ganttDay(139.9, 10, 28),"
                                 " Object.values(GANTT_ZOOM).map(ganttKind)];"),
                         [140, 15, 14, ["days", "weeks", "months", "quarters"]])

    def test_range(self):
        code = "out = ganttRange(input.days, 1000, input.w, input.view, input.keep);"
        r = self.js(code, days=[900, 1100], w=3.4, view=800, keep=None)
        self.assertLess(r["from"], 900)
        self.assertGreater(r["to"], 1101)
        # пусто: «сегодня» можно поставить в первой трети, поле занято целиком
        r = self.js(code, days=[], w=28, view=900, keep=None)
        self.assertLessEqual(r["from"], 1000 - 900 / 3 / 28)
        self.assertGreaterEqual((r["to"] - r["from"]) * 28, 900)
        r = self.js(code, days=[], w=10, view=500, keep={"a": 10, "b": 5000})
        self.assertEqual(r, {"from": 10, "to": 5000})

    def test_scale(self):
        code = """const a = ganttDayNum("2026-12-30"), b = ganttDayNum("2027-01-06");
          out = ["days", "weeks", "months", "quarters"].map(k => ganttScale(k, a, b, k === "months" ? 3.4 : 1.25)
            .map(l => l.cells.map(c => c.text)));"""
        days, weeks, months, quarters = self.js(code)
        self.assertEqual(days[0], ["Декабрь 2026", "Январь 2027"])
        self.assertEqual(days[1], ["30", "31", "1", "2", "3", "4", "5"])
        self.assertEqual(days[2][:3], ["ср", "чт", "пт"])
        self.assertEqual((weeks[1], weeks[2]), (["нед 53", "нед 1"], ["28", "4"]))
        self.assertEqual(months, [["2026", "2027"], ["Декабрь", "Январь"]])
        self.assertEqual(quarters, [["2026", "2027"], ["IV кв.", "I кв."], ["дек", "янв"]])

    def test_shape(self):
        code = "out = input.cases.map(c => { const s = ganttShape(...c); return s.a === undefined ? [s.shape]" \
               " : [s.shape, ganttIso(s.a), s.b - s.a]; });"
        got = self.js(code, cases=[["2027-01-10", "2027-01-12", False], ["2027-01-10", "2027-01-10", False],
                                   ["2027-01-10", None, False], [None, "2027-01-12", False],
                                   ["2027-01-10", "2027-01-10", True], [None, None, False]])
        self.assertEqual(got, [["bar", "2027-01-10", 3], ["bar", "2027-01-10", 1], ["start", "2027-01-10", 1],
                               ["due", "2027-01-12", 1], ["diamond", "2027-01-10", 1], ["none"]])

    def test_span(self):
        code = """const get = i => input.items[i], kids = i => Object.keys(input.items).filter(k => input.items[k].parent == i);
          const s = ganttSpan(input.id, get, kids); out = s && [ganttIso(s.a), ganttIso(s.b - 1)];"""
        items = {"1": {}, "2": {"parent": 1}, "3": {"parent": 2, "start": "2027-01-02", "due": "2027-01-05"},
                 "4": {"parent": 1, "due": "2027-01-20"}, "5": {}}
        self.assertEqual(self.js(code, items=items, id="1"), ["2027-01-02", "2027-01-20"])
        self.assertIsNone(self.js(code, items=items, id="5"))
        items["1"] = {"derivedStart": "2026-12-01", "derivedDue": "2026-12-03"}   # что сказал OpenProject — главнее
        self.assertEqual(self.js(code, items=items, id="1"), ["2026-12-01", "2026-12-03"])

    def test_drag(self):
        code = "out = input.cases.map(([s, d, m, mode, n]) => { const r = ganttDrag({start: s, due: d, milestone: m}, mode, n);" \
               " return [r.start, r.due]; });"
        a, b = "2027-01-10", "2027-01-20"
        got = self.js(code, cases=[
            [a, b, False, "move", 3], [a, b, False, "l", -2], [a, b, False, "r", 2],
            [a, b, False, "l", 30], [a, b, False, "r", -30],                       # окончание не раньше начала
            [a, None, False, "move", 1], [a, None, False, "l", 1], [a, None, False, "r", 4], [a, None, False, "r", -4],
            [None, b, False, "move", -1], [None, b, False, "r", -1], [None, b, False, "l", -4], [None, b, False, "l", 4],
            [a, a, True, "move", 5]])
        self.assertEqual(got, [
            ["2027-01-13", "2027-01-23"], ["2027-01-08", b], [a, "2027-01-22"],
            [b, b], [a, a],
            ["2027-01-11", None], ["2027-01-11", None], [a, "2027-01-14"], [a, a],
            [None, "2027-01-19"], [None, "2027-01-19"], ["2027-01-16", b], [b, b],
            ["2027-01-15", "2027-01-15"]])

    def path(self, a, b, opt="{}"):
        return self.js(f"out = ganttPath({json.dumps(a)}, {json.dumps(b)}, 30, {opt});")

    def test_path_neighbours(self):
        # вплотную: из правого края вбок и сразу вниз — один угол, без возвратов
        a = {"x": 100, "w": 60, "row": 0}
        self.assertEqual(self.path(a, {"x": 160, "w": 60, "row": 1}), [[160, 16], [166, 16], [166, 39]])
        self.assertEqual(self.path(a, {"x": 160, "w": 60, "row": 3}, "{trunk: true}"), [[160, 16], [166, 16], [166, 99]])
        # короткий преемник и ромб — в середину
        self.assertEqual(self.path(a, {"x": 161, "w": 14, "row": 2}), [[160, 16], [168, 16], [168, 69]])

    def test_path_far_above_and_backwards(self):
        a = {"x": 100, "w": 60, "row": 1}
        for b, end in (({"x": 300, "w": 60, "row": 4}, [306, 129]),      # далеко
                       ({"x": 300, "w": 60, "row": 0}, [306, 23]),       # преемник выше — снизу
                       ({"x": 40, "w": 60, "row": 3}, [46, 99])):        # начало раньше конца
            pts = self.path(a, b)
            self.assertEqual(pts[0], [154, 53 if b["row"] > 1 else 39])   # из кромки у конца
            self.assertEqual(pts[-1], end)
            self.assertEqual(len(pts), 4)                                 # не больше двух углов
            self.assertTrue(all(p[0] == q[0] or p[1] == q[1] for p, q in zip(pts, pts[1:])))
            self.assertEqual(pts[1][1] % 30, 1)                           # горизонталь — между строками
        # почти друг под другом — одна вертикаль
        self.assertEqual(self.path(a, {"x": 150, "w": 60, "row": 3}), [[156, 53], [156, 99]])

    def test_path_avoids_busy_column_and_trunk(self):
        a, b = {"x": 100, "w": 60, "row": 0}, {"x": 300, "w": 60, "row": 4}
        busy = "{busy: x => x < 200 ? 3 : 0}"
        self.assertEqual(self.path(a, b, busy)[1], [154, 31])     # у предшественника мешают — горизонталь у него
        self.assertEqual(self.path(a, b)[1], [154, 121])          # свободно — общий ствол, горизонталь у преемника
        self.assertEqual(self.path(a, b, "{trunk: true, busy: x => x < 200 ? 3 : 0}")[1], [154, 121])

    def test_round_radius_fits_short_segment(self):
        d = self.js("out = [ganttRound([[0,0],[20,0],[20,20]]), ganttRound([[0,0],[4,0],[4,40]])];")
        self.assertEqual(d, ["M0.0,0.0 L14.0,0.0 Q20.0,0.0 20.0,6.0 L20.0,20.0", "M0.0,0.0 L2.0,0.0 Q4.0,0.0 4.0,2.0 L4.0,40.0"])

    def test_ink_is_readable_on_the_type_colour(self):
        self.assertEqual(self.js('out = ["#f5a836", "#1a67a3", "1a67a3", "", "rgb(1,2,3)"].map(ganttInk)'),
                         ["#1d1300", "#fff", "#fff", "#fff", "#fff"])


if __name__ == "__main__":
    unittest.main()
