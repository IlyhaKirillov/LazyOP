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
ASSET_PREFIX = f"https://github.com/{REPO}/releases/download/"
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
    """Установщик из релиза: LazyOP-Setup-<версия>.exe по адресу этого репозитория, иначе None."""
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


class Updater:
    def __init__(self, fetch=_get_json):
        self.fetch = fetch
        self.lock = threading.Lock()
        self.info = None        # последний ответ check()
        self.next_at = 0.0      # когда снова спрашивать GitHub
        self.dl = {"state": "idle"}   # idle / downloading / done / error

    def check(self, force=False):
        with self.lock:
            if not force and self.info is not None and time.time() < self.next_at:
                return self.info
            try:
                rel = self.fetch(LATEST_URL)
                tag = rel.get("tag_name") or ""
                info = {"current": APP_VERSION, "latest": tag.lstrip("v"), "newer": is_newer(tag),
                        "page": rel.get("html_url") or f"https://github.com/{REPO}/releases",
                        "notes": rel.get("body") or "", "asset": pick_asset(rel)}
                self.next_at = time.time() + CHECK_EVERY
            except Exception as e:   # нет сети, лимит GitHub и т. п. — молча, повторим позже
                info = {"current": APP_VERSION, "newer": False, "error": str(e)[:200]}
                self.next_at = time.time() + RETRY_AFTER
                if self.info and self.info.get("newer"):   # найденную раньше версию сбой сети не отменяет
                    self.info = {**self.info, "error": info["error"]}
                    return self.info
            self.info = info
            return info

    # ---------- скачивание и запуск ----------

    def start_download(self):
        info = self.info or self.check()
        asset = info.get("asset")
        if not info.get("newer") or not asset:
            raise ValueError("нет новой версии для скачивания")
        with self.lock:
            if self.dl["state"] == "downloading":
                return self.dl
            self.dl = {"state": "downloading", "got": 0, "size": asset["size"], "version": info["latest"]}
        threading.Thread(target=self._download, args=(asset,), daemon=True).start()
        return self.dl

    def _download(self, asset):
        self.dl.update(state="downloading", got=0, size=asset["size"])
        part = None
        try:
            dest = downloads_dir() / asset["name"]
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
            self.dl.update(state="done", path=str(dest))
            run_installer(dest)
        except Exception as e:
            if part is not None:
                part.unlink(missing_ok=True)   # недокачанный или испорченный файл не оставляем
            self.dl.update(state="error", error=str(e)[:300])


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
