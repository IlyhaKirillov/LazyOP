"""Описания в Markdown (static/mdedit.js) и чистые функции голосового ввода (static/voice.js). Нужен node, иначе пропуск."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

STATIC = Path(__file__).resolve().parent.parent / "lazyop" / "static"
NODE = shutil.which("node")
RUN = """
const fs = require("fs"), vm = require("vm");
const input = JSON.parse(fs.readFileSync(0, "utf8"));
const ctx = { input, console, window: { LazyOPsafeUrl: u => /^https?:/i.test(u) ? u.replace(/&/g, "&amp;").replace(/"/g, "&quot;") : null } };
vm.createContext(ctx);
const src = ["vendor/codemirror.js", "voice.js", "mdedit.js"].map(f => fs.readFileSync(process.argv[1] + "/" + f, "utf8")).join("\\n;");
vm.runInContext(src + ";globalThis.out = (" + input.code + ");", ctx);
console.log(JSON.stringify(ctx.out));
"""


def js(code, **data):
    p = subprocess.run([NODE, "-e", RUN, str(STATIC)], input=json.dumps({"code": code, **data}), capture_output=True, text=True, encoding="utf-8", timeout=30)
    if p.returncode:
        raise AssertionError(p.stderr)
    return json.loads(p.stdout)


@unittest.skipUnless(NODE, "нужен node")
class Show(unittest.TestCase):
    def html(self, *texts):
        return js("input.t.map(MdEdit.html)", t=texts)

    def test_inline(self):
        got = self.html("**a** *b* ~~c~~ `d<` \\- e", "[т](https://x.y/?a=1&b=2) [z](javascript:alert(1)) https://q.w", "a\nb")
        self.assertEqual(got[0], "<p><b>a</b> <i>b</i> <s>c</s> <code>d&lt;</code> - e</p>")
        self.assertEqual(got[1], '<p><a href="https://x.y/?a=1&amp;b=2" target="_blank" rel="noopener">т</a> z '
                                 '<a href="https://q.w" target="_blank" rel="noopener">https://q.w</a></p>')
        self.assertEqual(got[2], "<p>a<br>b</p>")

    def test_blocks(self):
        got = self.html("# З\n- a\n  - b\n- [x] c", "3. a\n4. b", "> a\n> b", "```\n<b>\n```", "|a|b|\n|-|-|\n|1|2|")
        self.assertEqual(got[0], '<div class="md-h md-h1" role="heading" aria-level="1">З</div><ul><li>a<ul><li>b</li></ul></li>'
                                 '<li class="md-task"><i class="md-cb on"></i>c</li></ul>')
        self.assertEqual(got[1], '<ol start="3"><li>a</li><li>b</li></ol>')
        self.assertEqual(got[2], "<blockquote><p>a<br>b</p></blockquote>")
        self.assertEqual(got[3], "<pre>&lt;b&gt;</pre>")
        self.assertEqual(got[4], '<table><tr class="th"><td>a</td><td>b</td></tr><tr><td>1</td><td>2</td></tr></table>')

    def test_no_html_from_text(self):
        """Чужая разметка не выполняется: ни теги, ни атрибуты."""
        got = self.html('<img src=x onerror=alert(1)> <script>alert(1)</script>', '<div onclick="x()">т</div>', '![a" onerror="x](https://q/p.png)',
                        'a <mention data-id="1">@Имя</mention><br>b')
        for h in got:
            self.assertNotRegex(h, r"<(script|div|img src=x)|onclick=\"")
            self.assertNotIn('" onerror="', h)
        self.assertEqual(got[3], "<p>a @Имя<br>b</p>")

    def test_plain(self):
        self.assertEqual(js("MdEdit.plainText(input.t)", t="# A\n\\- **b** & c\n- d"), "A - b & c d")


@unittest.skipUnless(NODE, "нужен node")
class Edit(unittest.TestCase):
    def test_enter(self):
        got = js("input.t.map(MdEdit.pure.nextPrefix)", t=["- a", "  9. b", "- [x] c", "> q", "- ", "текст", "-нет"])
        self.assertEqual(got, ["- ", "  10. ", "- [ ] ", "> ", "", None, None])

    def test_lines(self):
        op = lambda lines, kind: js("MdEdit.pure.lineOp(input.l, input.k)", l=lines, k=kind)
        self.assertEqual(op(["a", "", "b"], "ol"), ["1. a", "", "2. b"])
        self.assertEqual(op(["1. a", "2. b"], "ul"), ["- a", "- b"])
        self.assertEqual(op(["- a", "- b"], "ul"), ["a", "b"])
        self.assertEqual(op(["- a"], "task"), ["- [ ] a"])
        self.assertEqual(op(["## a"], "h1"), ["# a"])
        self.assertEqual(op([""], "ul"), ["- "])

    def test_spans(self):
        t = "- один\n два \n\nтри"
        got = js("MdEdit.pure.spans(input.t, 0, input.t.length)", t=t)
        self.assertEqual([t[a:b] for a, b in got], ["один", "два", "три"])


@unittest.skipUnless(NODE, "нужен node")
class Teach(unittest.TestCase):
    def test_repeats(self):
        got = js("input.t.map(VoiceInput.splitRepeats)", t=["Панель, панель, панель.", "а б а б", "Плата БМС.", "", "да да нет"])
        self.assertEqual(got, [["Панель"] + ["панель"] * 2, ["а б", "а б"], ["Плата БМС"], [], ["да да нет"]])

    def test_problems(self):
        words = [{"write": "BMS", "heard": ["бмс"]}]
        got = js("[VoiceInput.wordProblems('bms', ['x'], input.w), VoiceInput.wordProblems('ББ', ['БМС.', 'плата'], input.w),"
                 " VoiceInput.wordProblems('BMS', ['бмс'], input.w, 0)]", w=words)
        self.assertEqual([len(p["stop"]) for p in got], [1, 1, 0])
        self.assertIn("плата", got[1]["warn"][0])


if __name__ == "__main__":
    unittest.main()
