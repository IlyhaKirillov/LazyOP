"""Проверка обновлений LazyOP по релизам GitHub, скачивание и запуск установщика.

Только стандартная библиотека. Токен OpenProject сюда не попадает: GitHub видит лишь анонимный запрос.
Список изменений берётся из CHANGELOG.md, который лежит внутри программы (работает без интернета).
"""

import hashlib
import json
import os
import re
import sys
import tempfile
import threading
import time
import urllib.request
from pathlib import Path

from . import APP_VERSION

REPO = "IlyhaKirillov/LazyOP"
# LAZYOP_UPDATE_URL — только для проверки на тестовом сервере
LATEST_URL = os.environ.get("LAZYOP_UPDATE_URL") or f"https://api.github.com/repos/{REPO}/releases/latest"
# Скачиваем только файлы из релизов этого репозитория
ASSET_PREFIX = os.environ.get("LAZYOP_UPDATE_PREFIX") or f"https://github.com/{REPO}/releases/download/"   # подмена — тоже для проверки
CHECK_EVERY = 3600      # с, раз в час (решение пользователя)
RETRY_AFTER = 600       # с, повтор после ошибки сети
TIMEOUT = 8             # с, на запрос к GitHub
FROZEN = getattr(sys, "frozen", False)


def parse_version(text):
    """«v1.7.0» → (1, 7, 0); не похоже на версию → None."""
    m = re.fullmatch(r"v?(\d+)\.(\d+)(?:\.(\d+))?", (text or "").strip())
    if not m:
        return None
    return tuple(int(g or 0) for g in m.groups())


def is_newer(latest, current=APP_VERSION):
    a, b = parse_version(latest), parse_version(current)
    return bool(a and b and a > b)


def pick_asset(release):
    """Установщик из релиза: LazyOP-Setup-<версия>.exe по адресу этого репозитория, иначе None.
    В Linux тоже None: ставить .exe там нельзя, полоса даёт ссылку на страницу релиза с архивом."""
    if sys.platform != "win32":
        return None
    ver = (release.get("tag_name") or "").lstrip("v")
    want = f"LazyOP-Setup-{ver}.exe"
    for a in release.get("assets") or []:
        url = a.get("browser_download_url") or ""
        if a.get("name") == want and url.startswith(ASSET_PREFIX):
            digest = a.get("digest") or ""   # «sha256:…», если GitHub его отдаёт
            return {"name": want, "url": url, "size": int(a.get("size") or 0),
                    "sha256": digest[7:].lower() if digest.startswith("sha256:") else ""}
    return None


# ---------- список изменений ----------

def changelog_path():
    base = Path(sys._MEIPASS) if FROZEN else Path(__file__).resolve().parent.parent
    return base / "CHANGELOG.md"


def parse_changelog(text):
    """Разделы «## 1.8.0 …» → [(версия, текст раздела)] в порядке файла (новые сверху)."""
    out, ver, buf = [], None, []
    for line in text.splitlines():
        m = re.match(r"##\s+v?(\d+\.\d+(?:\.\d+)?)\b", line)
        if m:
            if ver:
                out.append((ver, "\n".join(buf).strip()))
            ver, buf = m.group(1), []
        elif ver:
            buf.append(line)
    if ver:
        out.append((ver, "\n".join(buf).strip()))
    return out


def changes_since(since, current=APP_VERSION, text=None):
    """Разделы новее since и не новее current. since пустой — только текущая версия."""
    if text is None:
        p = changelog_path()
        text = p.read_text(encoding="utf-8") if p.exists() else ""
    cur, old = parse_version(current), parse_version(since or "")
    res = []
    for ver, body in parse_changelog(text):
        v = parse_version(ver)
        if not v or v > cur:
            continue
        if (old and v > old) or (not old and v == cur):
            res.append({"version": ver, "text": body})
    return res


# ---------- проверка ----------

def _get_json(url):
    req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json",
                                               "User-Agent": f"LazyOP/{APP_VERSION}"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return json.loads(r.read().decode("utf-8"))


def app_dir():
    return Path(sys.executable).resolve().parent


def is_installed():
    """LazyOP стоит через установщик (рядом его удалятор): такую копию можно обновить без вопросов.
    Exe, запущенный просто из папки, сам себя не заменяет — для него обычный установщик."""
    return FROZEN and (app_dir() / "unins000.exe").exists()


class Updater:
    """Проверка, фоновая загрузка и установка (1.19.0). Установленная копия качает новую версию сама; ставит — по кнопке."""

    def __init__(self, fetch=_get_json, folder=None, auto=None):
        self.fetch = fetch
        self.lock = threading.Lock()
        self.info = None        # последний ответ check()
        self.next_at = 0.0      # когда снова спрашивать GitHub
        self.dl = {"state": "idle"}   # idle / downloading / ready / installing / closing / done / error
        self.auto = is_installed() if auto is None else auto
        self.folder = Path(folder) if folder else app_dir() / "updates"
        self.quit = None        # как закрыть программу — задаёт desktop.py
        self.after = None       # чем закончилось прошлое обновление: {"state": "updated"|"failed", "log": …}

    def check(self, force=False):
        with self.lock:
            if not force and self.info is not None and time.time() < self.next_at:
                return self.info
            try:
                rel = self.fetch(LATEST_URL)
                tag = rel.get("tag_name") or ""
                info = {"current": APP_VERSION, "latest": tag.lstrip("v"), "newer": is_newer(tag), "auto": self.auto,
                        "page": rel.get("html_url") or f"https://github.com/{REPO}/releases",
                        "notes": rel.get("body") or "", "asset": pick_asset(rel)}
                self.next_at = time.time() + CHECK_EVERY
            except Exception as e:   # нет сети, лимит GitHub и т. п. — молча, повторим позже
                info = {"current": APP_VERSION, "newer": False, "auto": self.auto, "error": str(e)[:200]}
                self.next_at = time.time() + RETRY_AFTER
                if self.info and self.info.get("newer"):   # найденную раньше версию сбой сети не отменяет
                    self.info = {**self.info, "error": info["error"]}
                    return self.info
            self.info = info
        if self.auto and info["newer"] and info["asset"] and self.dl["state"] not in ("downloading", "installing", "closing") \
                and not (self.dl["state"] == "ready" and self.dl.get("version") == info["latest"]):
            self.start_download()
        return info

    def status(self):
        return {**self.dl, "after": self.after} if self.after else self.dl

    def seen_after(self):
        """Итог прошлого обновления показан — больше не напоминать."""
        self.after = None
        return {"ok": True}

    def watch(self):
        """Фоновая проверка: вскоре после запуска и дальше раз в час, даже если окно свёрнуто."""
        def loop():
            self.cleanup()
            time.sleep(2)
            while True:
                self.check()
                time.sleep(max(30.0, self.next_at - time.time()))
        threading.Thread(target=loop, daemon=True).start()

    def cleanup(self):
        """Убрать недокачанное и установщики уже поставленных версий."""
        if not self.folder.is_dir():
            return
        for f in self.folder.iterdir():
            m = re.fullmatch(r"LazyOP-Setup-(\d+\.\d+(?:\.\d+)?)\.(exe|part)", f.name)
            if f.name == "ready" or (m and (m.group(2) == "part" or not is_newer(m.group(1)))):
                try:
                    f.unlink()
                except OSError:
                    pass   # установщик ещё закрывается — уберём в следующий раз

    # ---------- скачивание ----------

    def start_download(self):
        info = self.info or self.check()
        asset = info.get("asset")
        if not info.get("newer") or not asset:
            raise ValueError("нет новой версии для скачивания")
        with self.lock:
            if self.dl["state"] in ("downloading", "installing", "closing"):
                return self.dl
            self.dl = {"state": "downloading", "got": 0, "size": asset["size"], "version": info["latest"]}
        threading.Thread(target=self._download, args=(asset,), daemon=True).start()
        return self.dl

    def _download(self, asset):
        self.dl.update(state="downloading", got=0, size=asset["size"])
        part = None
        try:
            folder = self.folder if self.auto else downloads_dir()
            folder.mkdir(parents=True, exist_ok=True)
            dest = folder / asset["name"]
            if not (self.auto and self._whole(dest, asset)):   # уже скачан и цел — второй раз не качаем
                part = dest.with_suffix(".part")
                req = urllib.request.Request(asset["url"], headers={"User-Agent": f"LazyOP/{APP_VERSION}"})
                h = hashlib.sha256()
                with urllib.request.urlopen(req, timeout=30) as r, open(part, "wb") as f:
                    while True:
                        chunk = r.read(256 * 1024)
                        if not chunk:
                            break
                        f.write(chunk)
                        h.update(chunk)
                        self.dl["got"] += len(chunk)
                if asset["size"] and self.dl["got"] != asset["size"]:
                    raise IOError(f"скачано {self.dl['got']} байт вместо {asset['size']}")
                if asset["sha256"] and h.hexdigest() != asset["sha256"]:
                    raise IOError("контрольная сумма не совпала с указанной на GitHub")
                os.replace(part, dest)
            if self.auto:
                self.dl.update(state="ready", path=str(dest), asset=asset)
            else:
                self.dl.update(state="done", path=str(dest))
                run_installer(dest)
        except Exception as e:
            if part is not None:
                part.unlink(missing_ok=True)   # недокачанный или испорченный файл не оставляем
            self.dl.update(state="error", error=str(e)[:300])

    @staticmethod
    def _whole(path, asset):
        if not path.is_file() or (asset["size"] and path.stat().st_size != asset["size"]):
            return False
        if not asset["sha256"]:
            return bool(asset["size"])
        with open(path, "rb") as f:
            return hashlib.file_digest(f, "sha256").hexdigest() == asset["sha256"]

    # ---------- установка одной кнопкой ----------

    def install(self):
        """Кнопка «Установить»: дальше всё само. Установщик подтверждает запуск, LazyOP закрывается,
        установщик меняет exe и открывает новую версию."""
        with self.lock:
            if self.dl["state"] != "ready":
                raise ValueError("обновление ещё не скачано")
            path, asset = Path(self.dl["path"]), self.dl["asset"]
            if not self._whole(path, asset):
                self.dl = {"state": "error", "error": "скачанный установщик повреждён, скачайте ещё раз", "version": self.dl.get("version")}
                return self.dl
            if other_windows():
                raise ValueError("LazyOP открыт ещё в одном окне. Закройте его и нажмите «Установить» ещё раз")
            self.dl = {**self.dl, "state": "installing"}
        threading.Thread(target=self._install, args=(path,), daemon=True).start()
        return self.dl

    def _install(self, path, wait=30.0):
        ready, log = self.folder / "ready", self.folder / "install.log"
        try:
            ready.unlink(missing_ok=True)
            proc = start_update(path, ready, log)
            end = time.time() + wait
            while not ready.exists():
                if proc is not None and proc.poll() is not None:
                    raise IOError(f"установщик закрылся, не начав работу (код {proc.returncode})")
                if time.time() > end:
                    raise IOError("установщик не ответил за 30 секунд (мог помешать антивирус)")
                time.sleep(0.1)
            self.dl = {**self.dl, "state": "closing"}
            time.sleep(0.7)   # окно успеет показать «Закрываюсь…»
            if self.quit:
                self.quit()
        except Exception as e:
            self.dl = {**self.dl, "state": "ready", "error": f"Установка не началась: {str(e)[:250]}"}


def downloads_dir():
    """Папка «Загрузки» пользователя (с учётом переноса на другой диск), иначе временная папка."""
    if sys.platform == "win32":
        try:
            import ctypes
            from ctypes import wintypes
            guid = (ctypes.c_byte * 16).from_buffer_copy(
                bytes.fromhex("90e24d373f126545916439c4925e467b"))   # FOLDERID_Downloads
            buf = wintypes.LPWSTR()
            if ctypes.windll.shell32.SHGetKnownFolderPath(guid, 0, None, ctypes.byref(buf)) == 0:
                path = Path(buf.value)
                ctypes.windll.ole32.CoTaskMemFree(buf)
                if path.is_dir():
                    return path
        except Exception:
            pass
    p = Path.home() / "Downloads"
    return p if p.is_dir() else Path(tempfile.gettempdir())


def installer_env(env):
    """Окружение для установщика: без служебных переменных PyInstaller. Иначе новый LazyOP.exe, открытый
    установщиком, берёт страницы из временной папки старого (до 1.18.1 так и было)."""
    clean = {k: v for k, v in env.items() if not k.upper().startswith("_PYI_")}
    clean["PYINSTALLER_RESET_ENVIRONMENT"] = "1"
    return clean


def run_installer(path):
    """Запускает установщик отдельно от LazyOP. Он сам закроет LazyOP (taskkill в [Code] установщика).

    Через промежуточный cmd, который сразу завершается: родителем установщика становится уже
    несуществующий процесс, и закрытие LazyOP (раньше taskkill /T — «с потомками») его не задевает.
    Файл скачан из релиза этого же репозитория и сверен по размеру и digest."""
    if sys.platform != "win32":
        return
    import subprocess
    env = installer_env(os.environ)
    flags = 0x00000008 | 0x00000200 | 0x08000000   # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW
    try:
        subprocess.Popen(["cmd.exe", "/d", "/c", "start", "", str(path)], creationflags=flags | 0x01000000,  # + BREAKAWAY_FROM_JOB
                         env=env, close_fds=True, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError:
        try:   # job-объект не разрешает выход — без этого флага
            subprocess.Popen(["cmd.exe", "/d", "/c", "start", "", str(path)], creationflags=flags, env=env, close_fds=True,
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except OSError:
            os.startfile(str(path))   # noqa: S606


def _detached(args, env):
    """Отдельный процесс, который не закроется вместе с LazyOP."""
    import subprocess
    flags = 0x00000008 | 0x00000200   # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
    kw = {"env": env, "close_fds": True, "stdin": subprocess.DEVNULL, "stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL}
    try:
        return subprocess.Popen(args, creationflags=flags | 0x01000000, **kw)   # + CREATE_BREAKAWAY_FROM_JOB
    except PermissionError:
        return subprocess.Popen(args, creationflags=flags, **kw)   # job-объект не разрешает выход


def update_args(path, ready, log, folder, pid):
    """Строка запуска: только полоса прогресса, без вопросов, в ту же папку. Кавычки — как их ждёт Inno Setup."""
    return (f'"{path}" /SILENT /SUPPRESSMSGBOXES /NOCANCEL /NORESTART /DIR="{folder}" /LOG="{log}" '
            f'/UPDATEPID={pid} /UPDATEREADY="{ready}"')


def start_update(path, ready, log):
    return _detached(update_args(path, ready, log, app_dir(), os.getpid()), installer_env(os.environ))


def other_windows():
    """Сколько ещё процессов работает из этого же exe. Свои два (загрузчик PyInstaller и сама программа) не в счёт."""
    if sys.platform != "win32" or not FROZEN:
        return 0
    import ctypes
    from ctypes import wintypes
    k32, psapi = ctypes.WinDLL("kernel32"), ctypes.WinDLL("psapi")
    k32.OpenProcess.restype = wintypes.HANDLE
    k32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    k32.CloseHandle.argtypes = [wintypes.HANDLE]
    k32.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
    pids, got = (wintypes.DWORD * 8192)(), wintypes.DWORD()
    if not psapi.EnumProcesses(pids, ctypes.sizeof(pids), ctypes.byref(got)):
        return 0
    mine, own, n = str(Path(sys.executable).resolve()).lower(), {os.getpid(), os.getppid()}, 0
    for pid in pids[:got.value // ctypes.sizeof(wintypes.DWORD)]:
        h = None if pid in own else k32.OpenProcess(0x1000, False, pid)   # PROCESS_QUERY_LIMITED_INFORMATION
        if not h:
            continue
        buf, size = ctypes.create_unicode_buffer(1024), wintypes.DWORD(1024)
        if k32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size)) and buf.value.lower() == mine:
            n += 1
        k32.CloseHandle(h)
    return n
