"""Точка входа LazyOP в Linux: своё окно (pywebview + WebKitGTK), а если его нет — браузер.

Запускает команда lazyop, которую ставит installer/linux/install.sh. Папка данных — в переменной LAZYOP_HOME.
Ключ --browser: сразу открыть в браузере.
"""

import json
import os
import sys
import urllib.request
import webbrowser


def window_problem():
    """Почему окно открыть нельзя; пустая строка — можно."""
    if not (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")):
        return "нет графического экрана"
    try:
        import gi
        gi.require_version("Gtk", "3.0")
        try:
            gi.require_version("WebKit2", "4.1")
        except ValueError:
            gi.require_version("WebKit2", "4.0")
        from gi.repository import GLib, Gtk, WebKit2   # noqa: F401
        GLib.set_prgname("lazyop")   # по этому имени система находит значок программы
        import webview   # noqa: F401
    except (ImportError, ValueError) as e:
        return str(e)
    return ""


def running_url(port):
    """Адрес уже запущенного LazyOP или None: без окна прежняя копия могла остаться работать в фоне."""
    url = f"http://127.0.0.1:{port}/"
    req = urllib.request.Request(url + "api/changelog?since=", headers={"X-LazyOP": "1"})
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req, timeout=2) as r:
            return url if "current" in json.load(r) else None
    except (OSError, ValueError):
        return None


def main():
    why = "ключ --browser" if "--browser" in sys.argv else window_problem()
    if not why:
        os.environ.setdefault("PYWEBVIEW_GUI", "gtk")
        from lazyop.desktop import main as desktop
        return desktop()
    print(f"LazyOP откроется в браузере: {why}", flush=True)
    from lazyop import server
    port = int((server.load_config() or {}).get("port", server.DEFAULT_PORT))
    url = running_url(port)
    if url:
        webbrowser.open(url)
        return None
    return server.main()


if __name__ == "__main__":
    main()
