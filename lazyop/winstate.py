"""Размер, место и разворот окна между запусками (1.19.4, просьба пользователя).

Лежит в lazyop_data/window.json, свой на каждом компьютере. В Windows — в точках экрана (GetWindowPlacement:
у развёрнутого окна там же и обычный размер), в Linux — по событиям окна, только размер и разворот.
"""

import ctypes
import json
import os
import sys
import threading

WIDTH, HEIGHT, MIN = 1180, 800, (720, 520)
WIN = sys.platform == "win32"


def read(path):
    """{"w", "h", "max"[, "x", "y"]} или {}, если файла нет или он испорчен."""
    try:
        d = json.loads(path.read_text(encoding="utf-8"))
        out = {k: int(d[k]) for k in ("w", "h", "x", "y") if k in d}
        if not {"w", "h"} <= out.keys() or out["w"] < 200 or out["h"] < 200:
            return {}
        return {**out, "max": d.get("max") is True}
    except (OSError, ValueError, TypeError, KeyError, AttributeError, OverflowError):
        return {}


def write(path, state):
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_name(path.name + ".tmp")
        tmp.write_text(json.dumps(state), encoding="utf-8")
        os.replace(tmp, path)
    except OSError:
        pass   # не записалось — в следующий раз окно откроется как раньше


def fit(s, area):
    """Подогнать окно под рабочую область монитора (l, t, r, b): не больше неё, заголовок всегда можно схватить."""
    left, top, right, bottom = area
    w, h = min(s["w"], right - left + 16), min(s["h"], bottom - top + 16)   # 16 — невидимые края окна Windows
    return {**s, "w": w, "h": h, "x": min(max(s["x"], left - w + 200), right - 200), "y": min(max(s["y"], top - 8), bottom - 80)}


def window_args(s, scale=1.0, area=None):
    """Параметры create_window. area=None — монитора, где стояло окно, больше нет: открываем по центру."""
    if not s:
        return {"width": WIDTH, "height": HEIGHT}
    if "x" in s and area:
        s = fit(s, area)
    # pywebview умножает на масштаб и отбрасывает дробь; полпикселя — чтобы окно не уменьшалось с каждым запуском
    px = (lambda v: (v + (0.5 if v >= 0 else -0.5)) / scale) if scale != 1 else int
    out = {"width": px(s["w"]), "height": px(s["h"]), "maximized": s["max"]}
    if "x" in s and area:
        out.update(x=px(s["x"]), y=px(s["y"]))
    return out


# ---------- Windows ----------

def _win():
    from ctypes import wintypes as t

    class Placement(ctypes.Structure):
        _fields_ = [("length", t.UINT), ("flags", t.UINT), ("show", t.UINT), ("min", t.POINT), ("max", t.POINT), ("rect", t.RECT)]

    class Monitor(ctypes.Structure):
        _fields_ = [("size", t.DWORD), ("all", t.RECT), ("work", t.RECT), ("flags", t.DWORD)]

    u = ctypes.WinDLL("user32")
    u.GetWindowPlacement.argtypes = [t.HWND, ctypes.POINTER(Placement)]
    u.MonitorFromRect.argtypes, u.MonitorFromRect.restype = [ctypes.POINTER(t.RECT), t.DWORD], t.HMONITOR
    u.GetMonitorInfoW.argtypes = [t.HMONITOR, ctypes.POINTER(Monitor)]
    return u, t, Placement, Monitor


def placement(hwnd):
    u, _t, Placement, _m = _win()
    p = Placement()
    p.length = ctypes.sizeof(p)
    if not u.GetWindowPlacement(hwnd, ctypes.byref(p)):
        return None
    r = p.rect
    # свёрнутое окно: 3 — развёрнуто, 2 — свёрнуто, флаг 2 — «из свёрнутого вернётся развёрнутым»
    big = p.show == 3 or (p.show == 2 and bool(p.flags & 2))
    return {"x": r.left, "y": r.top, "w": r.right - r.left, "h": r.bottom - r.top, "max": big}


def work_area(s):
    u, t, _p, Monitor = _win()
    m = u.MonitorFromRect(ctypes.byref(t.RECT(s["x"], s["y"], s["x"] + s["w"], s["y"] + s["h"])), 0)
    info = Monitor()
    info.size = ctypes.sizeof(info)
    if not m or not u.GetMonitorInfoW(m, ctypes.byref(info)):
        return None
    return info.work.left, info.work.top, info.work.right, info.work.bottom


def start_args(path):
    s = read(path)
    if not (WIN and s):
        s.pop("x", None)
        return window_args(s)
    try:
        ctypes.windll.user32.SetProcessDPIAware()   # то же делает pywebview, но позже; без этого размеры экрана не настоящие
        return window_args(s, ctypes.windll.user32.GetDpiForSystem() / 96, work_area(s) if "x" in s and "y" in s else None)
    except (OSError, AttributeError):
        return window_args({})


class Keeper:
    """Следит за окном и записывает его размер через полсекунды после изменения и при закрытии."""

    def __init__(self, path, window):
        self.path, self.window = path, window
        self.last = read(path)
        self.size, self.big, self.mini = None, self.last.get("max", False), False
        self.timer, self.lock = None, threading.Lock()
        ev = window.events
        ev.resized += self.on_resized
        ev.moved += self.later
        ev.maximized += self.on_max
        ev.minimized += self.on_min
        ev.restored += self.on_restored
        ev.closing += self.on_closing

    def on_resized(self, width, height):
        self.size = (int(width), int(height))
        self.later()

    def on_max(self):
        self.big = True
        self.later()

    def on_min(self):
        self.mini = True

    def on_restored(self):
        # «восстановлено» приходит и после свёрнутого, и после развёрнутого окна
        if self.mini:
            self.mini = False
        else:
            self.big = False
        self.later()

    def later(self, *_):
        with self.lock:
            if self.timer:
                self.timer.cancel()
            self.timer = threading.Timer(.5, self.save)
            self.timer.daemon = True
            self.timer.start()

    def state(self):
        if WIN:
            form = getattr(self.window, "native", None)
            return placement(form.Handle.ToInt64()) if form else None
        size = (self.last.get("w", WIDTH), self.last.get("h", HEIGHT)) if self.big else self.size
        return {"w": size[0], "h": size[1], "max": self.big} if size else None

    def save(self):
        try:
            s = self.state()
        except Exception:   # окно уже закрыто
            return
        with self.lock:
            if s and s["w"] >= 200 and s["h"] >= 200 and s != self.last:
                self.last = s
                write(self.path, s)

    def on_closing(self):
        with self.lock:
            if self.timer:
                self.timer.cancel()
        self.save()
