"""Голосовой ввод без интернета: скачиваемый пакет и связь с помощником voice.exe.

Пакет (voice.exe + модель GigaAM v4) общий с pcb2step_converter: релиз voice-1 того репозитория. Ставится в
%LOCALAPPDATA%\\LazyOP\\voice\\<начало SHA-256>, обновления LazyOP его не трогают. Микрофон слушает сам voice.exe,
странице разрешение на микрофон не нужно. Экран — static/voice.js, обработка текста — voice_text.py.
"""

import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

from . import APP_VERSION, voice_text

PACKAGE = {
    "name": "pcb2step_voice_1.zip", "size": 227259375, "unpacked": 356098883,
    "sha256": "2ea474339f836559abf673db529e9cae7246d6cc829f5d542049113ac889d866",
    "url": "https://github.com/IlyhaKirillov/pcb2step_converter/releases/download/voice-1/pcb2step_voice_1.zip",
}
IDLE = 300        # помощник держит ~0,5 ГБ памяти: без дела закрываем
LOST = 20         # страница столько секунд не спрашивает события — окна уже нет, запись останавливаем
KEEP = 400        # сколько последних событий помним


class VoiceError(ValueError):
    """Понятный пользователю текст (сервер отдаёт его как есть)."""


class Cancelled(Exception):
    pass


def default_folder():
    # LAZYOP_VOICE_DIR — своя папка для проверок
    own = os.environ.get("LAZYOP_VOICE_DIR")
    return Path(own) if own else Path(os.environ.get("LOCALAPPDATA", tempfile.gettempdir())) / "LazyOP" / "voice"


def file_ok(path, pkg):
    """Размер и SHA-256 файла совпадают с нужными."""
    try:
        if os.path.getsize(path) != pkg["size"]:
            return False
        h = hashlib.sha256()
        with open(path, "rb") as f:
            for block in iter(lambda: f.read(1 << 20), b""):
                h.update(block)
        return h.hexdigest() == pkg["sha256"]
    except OSError:
        return False


def error_text(e):
    if isinstance(e, VoiceError):
        return str(e)
    if isinstance(e, urllib.error.HTTPError):
        return f"GitHub ответил ошибкой {e.code}. Попробуйте позже."
    if getattr(e, "winerror", None) == 112 or getattr(e, "errno", None) == 28:
        return "Не хватает места на диске."
    if isinstance(e, PermissionError):
        return "Нет доступа к папке голосового ввода (возможно, её проверяет антивирус)."
    if isinstance(e, zipfile.BadZipFile):
        return "Файл голосового ввода повреждён. Попробуйте скачать ещё раз."
    if isinstance(e, OSError) or type(e).__module__ == "http.client":
        return "Нет связи с GitHub. Проверьте интернет (может понадобиться VPN) и нажмите ещё раз: загрузка продолжится."
    return f"{type(e).__name__}: {e}"


def rmtree(path):
    """Удалить папку; занятые файлы (антивирус, закрывающийся помощник) — подождать."""
    for _ in range(20):
        shutil.rmtree(path, ignore_errors=True)
        if not os.path.exists(path):
            return
        time.sleep(0.25)
    raise VoiceError("Папка голосового ввода занята другой программой.")


class Installer:
    """state: idle, loading (percent), unpacking (percent), error (error — текст)."""

    def __init__(self, folder, pkg=PACKAGE):
        self.folder, self.pkg = Path(folder), pkg
        self.state, self.percent, self.error = "idle", 0, ""
        self._stop, self._lock = threading.Event(), threading.Lock()

    @property
    def home(self):
        return self.folder / self.pkg["sha256"][:12]

    def installed(self):
        return (self.home / "complete").exists() and (self.home / "voice.exe").exists()   # метка пишется последней

    def busy(self):
        return self.state in ("loading", "unpacking")

    def start(self):
        with self._lock:
            if self.busy():
                return
            self._stop.clear()
            self.state, self.percent, self.error = "loading", 0, ""
        threading.Thread(target=self.run, daemon=True).start()

    def cancel(self):
        self._stop.set()   # скачанное остаётся: в следующий раз загрузка продолжится

    def remove(self):
        if self.busy():
            raise VoiceError("Дождитесь конца загрузки или отмените её.")
        if self.folder.is_dir():
            rmtree(self.folder)
        self.state, self.error = "idle", ""

    def run(self):
        try:
            self.folder.mkdir(parents=True, exist_ok=True)
            need = self.pkg["unpacked"] + self.pkg["size"] + (50 << 20)
            if shutil.disk_usage(self.folder).free < need:
                raise VoiceError(f"Не хватает места на диске: нужно {need >> 20} МБ.")
            src = self._download()
            self.state, self.percent = "unpacking", 0
            self._unpack(src)
            os.remove(src)
            for d in self.folder.iterdir():   # прежние пакеты и обрывки
                if d.is_dir() and d != self.home:
                    shutil.rmtree(d, ignore_errors=True)
            self.state = "idle"
        except Cancelled:
            self.state = "idle"
        except Exception as e:  # noqa: BLE001 — причина уходит на экран
            self.error = error_text(e)
            self.state = "error"

    def _download(self):
        pkg, part = self.pkg, self.folder / (self.pkg["sha256"][:12] + ".part")
        for _ in range(2):
            have = part.stat().st_size if part.exists() else 0
            if have > pkg["size"]:
                part.unlink()
                have = 0
            if have < pkg["size"]:
                req = urllib.request.Request(pkg["url"], headers={"User-Agent": f"LazyOP/{APP_VERSION}"})
                if have:
                    req.add_header("Range", f"bytes={have}-")
                with urllib.request.urlopen(req, timeout=20) as r:
                    if have and r.status != 206:   # сервер отдаёт с начала
                        have = 0
                    with open(part, "ab" if have else "wb") as f:
                        for block in iter(lambda: r.read(1 << 18), b""):
                            if self._stop.is_set():
                                raise Cancelled()
                            have += len(block)
                            if have > pkg["size"]:
                                break
                            f.write(block)
                            self.percent = int(100 * have / pkg["size"])
            if have < pkg["size"]:
                raise VoiceError("Связь прервалась. Нажмите ещё раз: загрузка продолжится с того же места.")
            if file_ok(part, pkg):
                return part
            part.unlink()   # испорчен: один раз скачать заново
        raise VoiceError("Файл голосового ввода скачался с ошибкой. Попробуйте ещё раз.")

    def _unpack(self, src):
        new, done = self.home.with_name(self.home.name + ".new"), 0
        rmtree(new)
        new.mkdir(parents=True)
        with zipfile.ZipFile(src) as z:
            for i in z.infolist():
                if self._stop.is_set():
                    raise Cancelled()
                z.extract(i, new)
                done += i.file_size
                self.percent = min(100, int(100 * done / max(1, self.pkg["unpacked"])))
        (new / "complete").touch()
        rmtree(self.home)
        for _ in range(20):
            try:
                return os.rename(new, self.home)
            except PermissionError:   # антивирус ещё проверяет новые файлы
                time.sleep(0.25)
        raise VoiceError("Не удалось закончить установку: файлы проверяет антивирус. Попробуйте ещё раз.")


def launch(folder, log_path):
    """Запускает voice.exe. Переменные и папка DLL из нашего exe ему мешают — убираем их."""
    import ctypes
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("_PYI") and k.upper() != "_MEIPASS2"}
    kernel, mei = ctypes.windll.kernel32, getattr(sys, "_MEIPASS", None)
    kernel.SetDllDirectoryW(None)
    try:
        with open(log_path, "wb") as log:
            return subprocess.Popen([str(folder / "voice.exe")], env=env, cwd=str(folder.parent), stdin=subprocess.PIPE,
                                    stdout=subprocess.PIPE, stderr=log, creationflags=0x08000000)   # CREATE_NO_WINDOW
    except OSError as e:
        raise VoiceError(f"Голосовой ввод не запустился: {e}") from e
    finally:
        if mei:
            kernel.SetDllDirectoryW(mei)


class Voice:
    """Помощник и лента его событий. Страница спрашивает events(after) и ждёт новых."""

    def __init__(self, words_path, folder=None, pkg=PACKAGE, start_process=launch):
        self.inst = Installer(folder or default_folder(), pkg)
        self.words_path = Path(words_path)
        self._launch = start_process
        self.p = None
        self.ready = self.recording = False
        self.seq, self.log = 0, []
        self.asked = self.used = time.monotonic()
        self.cond = threading.Condition()
        self._cmd = threading.Lock()

    # ---------- состояние ----------
    supported = sys.platform == "win32"

    def status(self):
        i = self.inst
        return {"supported": self.supported, "installed": i.installed(), "state": i.state, "percent": i.percent,
                "error": i.error, "size": i.pkg["size"], "unpacked": i.pkg["unpacked"], "words": self.words()}

    def install(self, again=False):
        if again:
            self.close()
            self.inst.remove()
        self.inst.start()
        return self.status()

    def cancel_install(self):
        self.inst.cancel()
        return self.status()

    def remove(self):
        self.close()
        self.inst.remove()
        return self.status()

    # ---------- свои слова ----------
    def words(self):
        try:
            return voice_text.clean_words(json.loads(self.words_path.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            return []

    def save_words(self, words):
        words = voice_text.clean_words(words)
        tmp = self.words_path.with_suffix(".new")
        tmp.write_text(json.dumps(words, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, self.words_path)
        return {"words": words}

    def join(self, text, left="", line=False):
        cut, new = voice_text.join(str(text), str(left), self.words(), bool(line))
        return {"cut": cut, "text": new}

    # ---------- помощник ----------
    def _put(self, ev):
        with self.cond:
            if ev.get("ev") == "level" and self.log and self.log[-1][1].get("ev") == "level":
                self.log.pop()   # громкость нужна только последняя
            self.seq += 1
            self.log.append((self.seq, ev))
            del self.log[:-KEEP]
            self.cond.notify_all()

    def _read(self, p):
        for line in p.stdout:
            try:
                ev = json.loads(line)
            except ValueError:
                continue
            if ev.get("ev") == "ready":
                self.ready = True
            if ev.get("ev") in ("done", "error"):
                self.recording = False
            self.used = time.monotonic()
            self._put(ev)
        if self.p is p:   # закрылся сам, а не по close()
            self.p, self.ready, self.recording = None, False, False
            self._put({"ev": "closed"})

    def _watch(self, p):
        while self.p is p:
            time.sleep(2)
            now = time.monotonic()
            if self.recording and now - self.asked > LOST:
                self.command("cancel")
            elif not self.recording and now - self.used > IDLE:
                self.close()

    def _send(self, cmd):
        try:
            self.p.stdin.write(json.dumps({"cmd": cmd}).encode() + b"\n")
            self.p.stdin.flush()
        except (OSError, ValueError, AttributeError) as e:
            raise VoiceError("Голосовой ввод закрылся. Попробуйте ещё раз.") from e

    def command(self, cmd):
        """start | stop | cancel. Возвращает номер события, после которого слушать."""
        if cmd not in ("start", "stop", "cancel"):
            raise VoiceError("неизвестная команда")
        with self._cmd:
            self.asked = self.used = time.monotonic()
            if cmd == "start":
                if not self.inst.installed():
                    raise VoiceError("Голосовой ввод не установлен.")
                if self.p is None or self.p.poll() is not None:
                    self.ready = self.recording = False
                    self.p = self._launch(self.inst.home, self.inst.folder / "voice.log")
                    threading.Thread(target=self._read, args=(self.p,), daemon=True).start()
                    threading.Thread(target=self._watch, args=(self.p,), daemon=True).start()
                elif self.recording:   # прошлая запись не закончена (страницу перезагрузили)
                    self._send("cancel")
                after = self.seq
                self._send("start")
                self.recording = True
                return {"after": after, "ready": self.ready}
            if self.p is not None and self.recording:
                self._send(cmd)
                if cmd == "cancel":
                    self.recording = False
            return {"after": self.seq}

    def events(self, after, wait=15.0):
        """События новее after; пока их нет, ждёт до wait секунд."""
        end = time.monotonic() + wait
        with self.cond:
            while True:
                self.asked = time.monotonic()
                new = [{**ev, "n": n} for n, ev in self.log if n > after]
                left = end - time.monotonic()
                if new or left <= 0:
                    return {"events": new}
                self.cond.wait(min(left, 5))

    def close(self):
        """Закрыть помощника; сам не вышел за 2 с — завершить (это наш процесс)."""
        p, self.p = self.p, None
        self.ready = self.recording = False
        if p is None:
            return
        try:
            p.stdin.write(b'{"cmd": "quit"}\n')
            p.stdin.close()
        except (OSError, ValueError):
            pass
        try:
            p.wait(2)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait(5)
