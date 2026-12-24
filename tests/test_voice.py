"""Тесты голосового ввода: словарь и знаки, установка пакета, лента событий (без сети и микрофона)."""

import hashlib
import io
import json
import queue
import tempfile
import time
import unittest
import zipfile
from pathlib import Path
from unittest import mock

from lazyop import voice, voice_text
from lazyop.voice import Installer, Voice, VoiceError

WORDS = [{"write": "Discharge Panel", "heard": ["дисчардж панель", "дис чардж панел"]}]


class Text(unittest.TestCase):
    def test_signs_and_terms(self):
        cut, t = voice_text.join("Проверить асси запятая потом симукс точка")
        self.assertEqual((cut, t), (0, "Проверить ASSI, потом CMUX."))

    def test_my_words(self):
        for said in ("Дисчардж панель.", "дис-чардж панел", "discharge panel"):
            self.assertEqual(voice_text.join(said, words=WORDS, line=True)[1], "Discharge Panel")
        self.assertEqual(voice_text.join("Купить дисчардж, панель", words=WORDS)[1], "Купить дисчардж, панель")

    def test_near(self):
        w = [{"write": "Discharge Panel", "heard": ["Диердж-панель"]}, {"write": "ДАТЧИК", "heard": ["датчик"]}]
        for said, want in (("Проверить диэрдж-панель, потом", "Проверить Discharge Panel, потом"), ("нет диердж панели.", "Нет Discharge Panel."),
                           ("у диерджпанель", "У Discharge Panel"), ("панель управления", "Панель управления"), ("датчики", "Датчики"),
                           ("диердж, панель", "Диердж, панель")):
            self.assertEqual(voice_text.join(said, words=w)[1], want)

    def test_mine_beat_builtin(self):
        self.assertEqual(voice_text.join("асси", words=[{"write": "АССИ", "heard": ["асси"]}], line=True)[1], "АССИ")

    def test_line(self):
        self.assertEqual(voice_text.join("КД.", line=True)[1], "КД")
        self.assertEqual(voice_text.join("Первое новая строка второе.", line=True)[1], "Первое Второе")
        self.assertEqual(voice_text.join("плата", left="Заказать", line=True)[1], " плата")

    def test_clean_words(self):
        got = voice_text.clean_words([{"write": " Плата  БМС ", "heard": ["плата бмс.", "Плата БМС", "", "п б"]},
                                      {"write": "", "heard": ["x"]}, {"write": "y", "heard": []}, 5])
        self.assertEqual(got, [{"write": "Плата БМС", "heard": ["плата бмс", "п б"]}])
        self.assertEqual(voice_text.clean_words("нет"), [])


def package():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("voice.exe", b"exe" * 1000)
        z.writestr("model/a.bin", b"m")
    data = buf.getvalue()
    return data, {"name": "p.zip", "size": len(data), "unpacked": 3001, "sha256": hashlib.sha256(data).hexdigest(),
                  "url": "https://example.test/p.zip"}


class Reply(io.BytesIO):
    status = 200


class Install(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name) / "voice"
        self.data, self.pkg = package()
        self.asked = []

    def run_with(self, body, status=200):
        def open_(req, timeout):
            self.asked.append(req.get_header("Range"))
            r = Reply(body(req) if callable(body) else body)
            r.status = status
            return r
        inst = Installer(self.dir, self.pkg)
        with mock.patch("lazyop.voice.urllib.request.urlopen", open_):
            inst.run()
        return inst

    def test_ok_and_remove(self):
        inst = self.run_with(self.data)
        self.assertEqual((inst.state, inst.error), ("idle", ""))
        self.assertTrue(inst.installed())
        self.assertEqual([p.name for p in self.dir.iterdir()], [inst.home.name])
        inst.remove()
        self.assertFalse(self.dir.exists())

    def test_resume(self):
        inst = self.run_with(self.data[:50])
        self.assertEqual(inst.state, "error")
        self.assertIn("продолжится", inst.error)
        self.assertTrue(self.run_with(self.data[50:], 206).installed())
        self.assertEqual(self.asked, [None, "bytes=50-"])

    def test_damaged(self):
        inst = self.run_with(b"x" * len(self.data))
        self.assertEqual((inst.state, inst.installed()), ("error", False))
        self.assertEqual(len(self.asked), 2)


class FakeProcess:
    def __init__(self, *_):
        self.lines, self.got = queue.Queue(), []
        self.stdout = iter(self.lines.get, None)
        self.stdin = self

    def write(self, b):
        self.got.append(json.loads(b)["cmd"])

    def say(self, **ev):
        self.lines.put(json.dumps(ev).encode())

    def flush(self): pass
    def poll(self): return None
    def wait(self, _t): return 0
    def close(self): self.lines.put(None)


class Events(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.p = FakeProcess()
        self.v = Voice(Path(tmp.name) / "w.json", Path(tmp.name) / "voice", start_process=lambda *_: self.p)
        self.v.inst.installed = lambda: True
        self.addCleanup(self.v.close)

    def test_session(self):
        after = self.v.command("start")["after"]
        for i in range(5):
            self.p.say(ev="level", v=i)
        self.p.say(ev="text", text="привет")
        got, end = [], time.monotonic() + 5
        while not any(e["ev"] == "text" for e in got) and time.monotonic() < end:
            got += self.v.events(after, 1)["events"]
            after = got[-1]["n"] if got else after
        self.assertEqual(got[-1]["text"], "привет")
        self.v.command("stop")
        self.assertEqual(self.p.got, ["start", "stop"])
        self.assertEqual(self.v.events(after, 0)["events"], [])

    def test_restart_cancels_old(self):
        self.v.command("start")
        self.v.command("start")
        self.assertEqual(self.p.got, ["start", "cancel", "start"])

    def test_not_installed(self):
        self.v.inst.installed = lambda: False
        with self.assertRaises(VoiceError):
            self.v.command("start")

    def test_words_file(self):
        self.assertEqual(self.v.words(), [])
        self.v.save_words(WORDS)
        self.assertEqual(self.v.words(), WORDS)
        self.assertEqual(self.v.join("дисчардж панель", "", True), {"cut": 0, "text": "Discharge Panel"})


if __name__ == "__main__":
    unittest.main()
