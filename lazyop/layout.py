"""Расположение плиток в учётке OpenProject: общее для всех устройств одного аккаунта (1.19.3).

Хранится в поле options личной «Моей страницы» (GET/PATCH /api/v3/grids), на экране OpenProject его не видно:
    options.lazyop = {"v": 1, "layout": {"<id проекта>": {"rev": "...", "at": "...Z", "data": "<json>"}}}
data — готовый текст: сервер не трогает в нём ключи и числа. Виджеты страницы и чужие ключи options не меняем.
rev — случайный номер записи: по нему видно, что расположение сменило другое устройство (часам не доверяем).
"""

import datetime
import json
import secrets
import threading

KEYS = ("order", "place", "size", "edges", "relview")
MAX_DATA = 1_000_000   # символов на проект; настоящее расположение — десятки килобайт
_LOCK = threading.Lock()


def check_data(text) -> str:
    """Проверяет присланное страницей расположение. Возвращает его же или бросает ValueError."""
    if not isinstance(text, str) or len(text) > MAX_DATA:
        raise ValueError("расположение слишком большое или не того вида")
    data = json.loads(text)
    if not isinstance(data, dict) or any(k not in KEYS or not isinstance(v, dict) for k, v in data.items()):
        raise ValueError("незнакомый вид расположения")
    return text


def _own(options) -> dict:
    own = (options or {}).get("lazyop")
    return own if isinstance(own, dict) else {}


def read_entry(options, project_id: int):
    """Запись проекта {rev, at, data} или None (нет или испорчена)."""
    layouts = _own(options).get("layout")
    e = layouts.get(str(int(project_id))) if isinstance(layouts, dict) else None
    if not isinstance(e, dict) or not e.get("rev"):
        return None
    try:
        return {"rev": str(e["rev"]), "at": str(e.get("at") or ""), "data": check_data(e.get("data"))}
    except ValueError:
        return None


def with_entry(options, project_id: int, entry: dict) -> dict:
    """Новые options: меняется только запись этого проекта."""
    own = _own(options)
    layouts = own.get("layout") if isinstance(own.get("layout"), dict) else {}
    return {**(options or {}), "lazyop": {**own, "v": 1, "layout": {**layouts, str(int(project_id)): entry}}}


def load(client, project_id: int) -> dict:
    page = client.my_page()
    return {"page": bool(page), "entry": read_entry(page.get("options"), project_id) if page else None}


def save(client, project_id: int, text, base) -> dict:
    """Записывает расположение, если в учётке всё ещё запись base (None — ничего нет).
    Иначе ничего не пишет и возвращает чужую запись: решает пользователь."""
    check_data(text)
    with _LOCK:
        page = client.my_page()
        if not page:
            return {"page": False, "entry": None, "saved": False}
        now = read_entry(page.get("options"), project_id)
        if now and now["rev"] != base:
            return {"page": True, "entry": now, "saved": False}
        entry = {"rev": secrets.token_hex(8), "data": text,
                 "at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
        client.save_page_options(page["id"], with_entry(page.get("options"), project_id, entry))
        return {"page": True, "entry": entry, "saved": True}
