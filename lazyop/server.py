"""Локальный веб-сервер LazyOP: отдаёт страницу и проксирует запросы к OpenProject.

Запуск из корня проекта:  py -m lazyop.server   (или start.bat)
Слушает только 127.0.0.1, поэтому с других компьютеров недоступен.
"""

import json
import os
import sys
import threading
import webbrowser
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from .board import (IMAGE_TYPES, build_board, normalize_overview, copy_body, new_body, normalize_attachment, normalize_meeting,
                    normalize_relation, normalize_wp, people_links, person_email, person_items, person_projects,
                    split_meetings)
from .op_client import OpenProjectClient, OpenProjectError
from .parser import parse
from . import APP_VERSION, layout
from .updates import Updater, changes_since
from .voice import Voice, VoiceError

UPDATER = Updater()   # проверка новых версий на GitHub (раз в час), не зависит от токена OpenProject

FROZEN = getattr(sys, "frozen", False)  # True внутри exe, собранного PyInstaller


def app_dir() -> Path:
    """Папка, где лежат config.json и данные: LAZYOP_HOME (Linux), рядом с exe или корень проекта."""
    if os.environ.get("LAZYOP_HOME"):
        return Path(os.environ["LAZYOP_HOME"])
    if FROZEN:
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent.parent


# Внутри exe файлы интерфейса распакованы во временную папку sys._MEIPASS.
STATIC = (Path(sys._MEIPASS) / "lazyop" / "static") if FROZEN else Path(__file__).resolve().parent / "static"
# Путь к конфигу можно переопределить переменной LAZYOP_CONFIG (удобно для тестов).
CONFIG_PATH = Path(os.environ.get("LAZYOP_CONFIG", app_dir() / "config.json"))
STATIC_TYPES = {
    ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
    ".png": "image/png", ".ico": "image/x-icon", ".svg": "image/svg+xml",
}
# «Мои слова» голосового ввода лежат рядом с настройками и переживают переустановку пакета
VOICE = Voice(CONFIG_PATH.with_name("voice_words.json"))
DEFAULT_BASE_URL = "https://project.baumanracing.ru"
DEFAULT_PORT = 8765

# Браузер не даст чужому сайту отправить такой заголовок без CORS-разрешения,
# которого мы не выдаём. Это защищает от создания задач со сторонней страницы.
CSRF_HEADER = "X-LazyOP"


def load_config():
    """Возвращает настройки или None, если токена ещё нет (тогда показываем страницу настройки)."""
    if not CONFIG_PATH.exists():
        return None
    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    if not cfg.get("api_token") or "ВСТАВЬТЕ" in cfg["api_token"]:
        return None
    return cfg


def save_config(base_url: str, api_token: str):
    """Проверяет токен запросом к серверу и сохраняет config.json. Возвращает (cfg, имя пользователя)."""
    base_url = (base_url or DEFAULT_BASE_URL).strip().rstrip("/")
    api_token = (api_token or "").strip()
    if not api_token:
        raise ValueError("токен пустой")
    me = OpenProjectClient(base_url, api_token).me()   # бросит OpenProjectError, если токен неверный
    cfg = {}
    if CONFIG_PATH.exists():
        cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    cfg.update({"base_url": base_url, "api_token": api_token})
    cfg.setdefault("verify_ssl", True)
    cfg.setdefault("default_project", "electrics-and-electronics")
    cfg.setdefault("port", DEFAULT_PORT)
    CONFIG_PATH.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")
    return cfg, me["name"]


class App:
    """Состояние приложения: клиент и кэш справочников по проектам."""

    def __init__(self, cfg):
        self.cfg = cfg
        self.client = OpenProjectClient(cfg["base_url"], cfg["api_token"], cfg.get("verify_ssl", True))
        self._meta = {}
        self._priorities = None
        self._statuses = None
        self._avatars = {}   # id пользователя -> (content_type, bytes) или None
        self._lock = threading.Lock()

    def avatar(self, user_id: int):
        if user_id not in self._avatars:
            try:
                self._avatars[user_id] = self.client.avatar(user_id)
            except OpenProjectError:
                return None   # временная ошибка: не запоминаем, при следующем показе попробуем снова
        return self._avatars[user_id]

    def meetings(self, project_id: int):
        """Совещания проекта: предстоящие и прошедшие (время в UTC, как отдаёт OpenProject)."""
        import datetime
        base = self.client.base_url
        items = [normalize_meeting(m, project_id, base) for m in self.client.meetings(project_id)]
        now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")
        up, past = split_meetings(items, now)
        return {"upcoming": up, "past": past}

    def overview(self, project_id: int):
        """«Обзор» проекта как в OP: виджеты сетки, описание, статус, участники.
        Сетку и участников сервер может не отдать (нет прав) — тогда показываем без них."""
        project = self.client.project(project_id)
        try:
            grid = self.client.overview_grid(project.get("identifier") or str(project_id))
        except OpenProjectError:
            grid = None
        try:
            members = self.client.memberships(project_id)
        except OpenProjectError:
            members = []
        return normalize_overview(project, grid, members, self.client.base_url)

    PERSON_KINDS = ("users", "groups", "placeholder_users")

    def person(self, kind: str, pid: int, project_id: int):
        """Профиль: имя, почта, проекты и задачи человека во всех проектах. Чего сервер не отдал — None
        (проекты, задачи) или пустая строка (почта): остальное показываем."""
        if kind not in self.PERSON_KINDS:
            raise ValueError("неизвестный вид участника")
        meta = self.meta(project_id)

        def attempt(fn):
            try:
                return fn()
            except OpenProjectError:
                return None
        user = attempt(lambda: self.client.principal(kind, pid)) or {}
        ms = attempt(lambda: self.client.principal_memberships(pid))
        fields = meta["fields"]
        roles = (("assignees", "assignee"), ("reviewers", "reviewer"))

        def tasks(project=None):
            got = {}
            for role, f in roles:
                got[role] = attempt(lambda: self.client.work_packages_by_person(fields[f]["key"], pid, project))
                if got[role] is None:
                    return None
            return got
        projects = None if ms is None else person_projects(ms)
        got, unknown = tasks(), []
        if got is None and projects:
            # Поиск по всем проектам сразу сервер может не принять (поле включено не везде) — спрашиваем по одному
            ids = [p["id"] for p in projects]
            with ThreadPoolExecutor(max_workers=4) as pool:
                parts = dict(zip(ids, pool.map(tasks, ids)))
            unknown = [i for i in ids if parts[i] is None]
            if len(unknown) < len(ids):
                got = {role: [w for p in parts.values() if p for w in p[role]] for role, _ in roles}
        items = None
        if got is not None:
            items = person_items(got, fields, self.statuses(), meta["types"], self.client.base_url)
        return {"name": user.get("name") or "", "email": person_email(user),
                "projects": projects, "items": items, "unknown": unknown}

    # Статусы проекта OP (проверено на сервере 2026-12-21: все шесть отвечают 200)
    PROJECT_STATUSES = ("on_track", "at_risk", "off_track", "not_started", "finished", "discontinued")

    def set_project(self, body: dict):
        """Правка «Обзора»: описание, статус (код или пусто = «не задан»), пояснение к статусу."""
        pid = int(body["project"])
        patch = {}
        if "description" in body:
            patch["description"] = {"format": "markdown", "raw": str(body["description"] or "")}
        if "statusExplanation" in body:
            patch["statusExplanation"] = {"format": "markdown", "raw": str(body["statusExplanation"] or "")}
        if "status" in body:
            code = body["status"] or None
            if code is not None and code not in self.PROJECT_STATUSES:
                raise ValueError("неизвестный статус проекта")
            patch["_links"] = {"status": {"href": f"/api/v3/project_statuses/{code}" if code else None}}
        if not patch:
            raise ValueError("нечего менять")
        self.client.update_project(pid, patch)
        return self.overview(pid)

    def meeting_attachments(self, meeting_id: int):
        base = self.client.base_url
        return {"items": [normalize_attachment(a, base) for a in self.client.meeting_attachments(meeting_id)]}

    def meta(self, project_id: int, refresh=False):
        with self._lock:
            if refresh:
                self._meta.pop(project_id, None)
                self._priorities = None
                self._statuses = None
            if self._priorities is None:
                self._priorities = self.client.priorities()
            if project_id not in self._meta:
                types = self.client.types(project_id)
                try:
                    fields = self.client.people_fields(project_id, types[0]["id"]) if types else None
                except OpenProjectError:
                    fields = None
                # Список «кого можно назначить» OpenProject отдаёт только тем, кто может править задачи
                # проекта. Без этого права (403) проект всё равно открываем — просто без списка людей.
                users_note = None
                try:
                    users = self.client.assignees(project_id)
                except OpenProjectError as e:
                    if e.status not in (401, 403):
                        raise
                    users = []
                    users_note = ("В этом проекте у вас нет права назначать людей (OpenProject отказал). "
                                  "Смотреть задачи можно, менять — вряд ли: попросите права у руководителя проекта.")
                self._meta[project_id] = {
                    "users": users,
                    "usersNote": users_note,
                    "types": types,
                    "fields": fields or self.client_default_fields(),
                }
            return {**self._meta[project_id], "priorities": self._priorities}

    @staticmethod
    def client_default_fields():
        return {"assignee": {"key": "assignee", "multi": False, "name": "Назначенный"},
                "reviewer": {"key": "responsible", "multi": False, "name": "Ответственный"}}

    def statuses(self):
        with self._lock:
            if self._statuses is None:
                self._statuses = self.client.statuses()
            return self._statuses

    def board(self, project_id: int):
        """Задачи и связи проекта для конструктора."""
        with ThreadPoolExecutor(max_workers=2) as pool:   # задачи и справочники — одновременно
            wait = pool.submit(self.client.project_work_packages, project_id)
            meta = self.meta(project_id)
            statuses = self.statuses()
            wps = wait.result()
        rels = self.client.relations_for([w["id"] for w in wps]) if wps else []
        board = build_board(wps, rels, meta["fields"], statuses, meta["types"], self.client.base_url)
        # Вторые концы связей из других проектов: название проекта — для значка на плитке
        far = {r[k] for r in board["relations"] for k in ("src", "dst") if r[k]} - {w["id"] for w in wps}
        try:
            board["far"] = self.client.work_packages_brief(sorted(far)) if far else []
        except OpenProjectError:
            board["far"] = []   # без названия проекта значок подпишется названием задачи
        return board

    def _patch(self, project_id: int, body: dict, changes: dict):
        if not changes:
            raise ValueError("нечего менять")
        wp = self.client.update_work_package(int(body["id"]), int(body["lockVersion"]), changes)
        return self._norm(project_id, wp)

    def set_all(self, project_id: int, body: dict):
        """Все правки задачи одним PATCH: сохранятся либо все, либо ни одной.

        body: fields / dates / people / parent — те же значения, что у set_fields, set_dates, set_people, set_parent.
        """
        changes, links = {}, {}
        parts = []
        if body.get("fields"):
            parts.append(self._field_changes(body["fields"]))
        if body.get("dates"):
            parts.append(self._date_changes({**body["dates"], "milestone": body.get("milestone")}))
        if body.get("people"):
            parts.append(self._people_changes(project_id, body["people"]))
        if body.get("parent"):
            parts.append(self._parent_changes(body["parent"]))
        for p in parts:
            links.update(p.pop("_links", {}))
            changes.update(p)
        if links:
            changes["_links"] = links
        return self._patch(project_id, body, changes)

    @staticmethod
    def _date_changes(body: dict) -> dict:
        fields = {}
        if body.get("milestone"):
            fields["date"] = body.get("start") or None
        else:
            fields["startDate"] = body.get("start") or None
            fields["dueDate"] = body.get("due") or None
        if body.get("manual") is not None:
            fields["scheduleManually"] = bool(body["manual"])
        return fields

    def set_dates(self, project_id: int, body: dict):
        """Меняет сроки одного пакета работ. Возвращает его новое состояние."""
        return self._patch(project_id, body, self._date_changes(body))

    def _people_changes(self, project_id: int, body: dict) -> dict:
        fields = self.meta(project_id)["fields"]
        links = {}
        if body.get("assignees") is not None:
            links[fields["assignee"]["key"]] = people_links(fields["assignee"], body["assignees"])
        if body.get("reviewers") is not None:
            links[fields["reviewer"]["key"]] = people_links(fields["reviewer"], body["reviewers"])
        return {"_links": links} if links else {}

    def set_people(self, project_id: int, body: dict):
        """Меняет исполнителей и проверяющего. assignees/reviewers — списки href людей проекта."""
        return self._patch(project_id, body, self._people_changes(project_id, body))

    def options(self, body: dict):
        """Что можно выбрать в шторках: допустимые статусы задачи и приоритеты."""
        try:
            statuses = self.client.allowed_statuses(int(body["id"]), int(body["lockVersion"]))
        except Exception:
            statuses = None   # форма недоступна: покажем все статусы с пометкой
        all_st = {s["id"]: s for s in self.statuses()}
        exact = statuses is not None
        ids = [s["id"] for s in statuses] if exact else list(all_st)
        out = [{"id": i, "name": all_st.get(i, {}).get("name") or next((s["name"] for s in statuses or [] if s["id"] == i), str(i)),
                "closed": all_st.get(i, {}).get("closed", False), "color": all_st.get(i, {}).get("color")} for i in ids]
        if self._priorities is None:
            self._priorities = self.client.priorities()
        return {"statuses": out, "exact": exact, "priorities": self._priorities}

    @staticmethod
    def _field_changes(body: dict) -> dict:
        """Название, статус, приоритет, описание (строка, пустая — стереть) и/или % завершения (0…100)."""
        links, changes = {}, {}
        if body.get("subject") is not None:
            subject = body["subject"].strip() if isinstance(body["subject"], str) else ""
            if not subject:
                raise ValueError("название не может быть пустым")
            changes["subject"] = subject
        if body.get("status"):
            links["status"] = {"href": f"/api/v3/statuses/{int(body['status'])}"}
        if body.get("priority"):
            links["priority"] = {"href": f"/api/v3/priorities/{int(body['priority'])}"}
        if links:
            changes["_links"] = links
        if body.get("description") is not None:
            if not isinstance(body["description"], str):
                raise ValueError("описание должно быть текстом")
            changes["description"] = {"format": "markdown", "raw": body["description"]}
        if body.get("percentDone") is not None:
            pct = int(body["percentDone"])
            if not 0 <= pct <= 100:
                raise ValueError("% завершения — от 0 до 100")
            changes["percentageDone"] = pct
        return changes

    def set_fields(self, project_id: int, body: dict):
        """Меняет поля одной задачи (см. _field_changes)."""
        return self._patch(project_id, body, self._field_changes(body))

    def create_one(self, project_id: int, body: dict):
        """Создать одну задачу (фазу, точку, мероприятие) из черновика на схеме."""
        meta = self.meta(project_id)
        subject = (body.get("subject") or "").strip()
        if not subject:
            raise ValueError("пустое название")
        wp = self.client.create_raw(new_body(
            project_id, int(body["type"]), subject, body.get("description", ""), body.get("parent"),
            body.get("start"), body.get("due"), bool(body.get("milestone")), body.get("priority"),
            meta["fields"], body.get("assignees"), body.get("reviewers")))
        return {"id": wp["id"], "item": self._norm(project_id, wp)}

    @staticmethod
    def _parent_changes(body: dict) -> dict:
        parent = body.get("parent")
        return {"_links": {"parent": {"href": f"/api/v3/work_packages/{int(parent)}" if parent else None}}}

    def set_parent(self, project_id: int, body: dict):
        """Перенести задачу в другую фазу (или на верхний уровень). Номер задачи не меняется."""
        return self._patch(project_id, body, self._parent_changes(body))

    def delete(self, body: dict):
        """Удалить навсегда. Задачу с вложенными задачами не удаляем: что API сделает с детьми,
        в документации не сказано, а молча потерять их нельзя."""
        wp = self.client.get_work_package(int(body["id"]))
        if wp.get("_links", {}).get("children"):
            raise ValueError("внутри есть задачи — сначала перенесите или удалите их")
        self.client.delete_work_package(int(body["id"]))
        return {"ok": True}

    # Связи, которые можно провести стрелкой на схеме (остальные типы OP только показываем)
    # Редкие (duplicates, includes, requires) на сроки не влияют; создание на реальном сервере не проверено
    REL_TYPES = ("precedes", "follows", "blocks", "blocked", "relates", "duplicates", "includes", "requires")

    def add_relation(self, body: dict):
        """Новая связь «from <type> to». Возвращает её в том же виде, что и /api/board."""
        a, b, rtype = int(body["from"]), int(body["to"]), body.get("type")
        if rtype not in self.REL_TYPES:
            raise ValueError("неизвестный тип связи")
        if a == b:
            raise ValueError("задачу нельзя связать с самой собой")
        return {"relation": normalize_relation(self.client.create_relation(a, b, rtype))}

    def delete_relation(self, body: dict):
        self.client.delete_relation(int(body["id"]))
        return {"ok": True}

    def _norm(self, project_id, wp):
        meta = self.meta(project_id)
        types = {t["id"]: t for t in meta["types"]}
        statuses = {s["id"]: s for s in self.statuses()}
        return normalize_wp(wp, meta["fields"], statuses, types, self.client.base_url)

    def copy(self, project_id: int, body: dict):
        """Копия пакета работ: те же настройки, новые название/описание/родитель/сроки, связи по списку.

        relations: [{"type": "follows", "to": 123}, ...] — с точки зрения новой задачи (она «from»).
        """
        src = self.client.get_work_package(int(body["source"]))
        rels = body.get("relations") or []
        new = copy_body(src, project_id, body["subject"].strip(), body.get("description", ""),
                        body.get("parent"), body.get("start"), body.get("due"), bool(body.get("milestone")),
                        self.meta(project_id)["fields"], body.get("assignees"), body.get("reviewers"))
        # Копия всегда в ручном режиме: остаются ровно те сроки, что выбрал пользователь
        # (в автоматическом режиме сервер мог бы сам их пересчитать или отказать в дате начала).
        new["scheduleManually"] = True
        created = self.client.create_raw(new)
        errors = []
        for r in rels:
            try:
                self.client.create_relation(created["id"], int(r["to"]), r["type"])
            except OpenProjectError as e:
                errors.append(f"связь «{r['type']}» с #{r['to']} не создана: {e.message}")
        return {"id": created["id"], "url": self.client.work_package_url(created["id"]), "errors": errors}

    def create(self, project_id: int, text: str):
        """Создаёт задачи по тексту. Если в разборе есть ошибки, не создаёт ничего."""
        meta = self.meta(project_id)
        tasks = parse(text, meta)
        if not any(t.existing_id is None for t in tasks):
            return {"ok": False, "error": "нечего создавать"}
        if any(t.errors for t in tasks):
            return {"ok": False, "error": "в тексте есть ошибки, исправьте их",
                    "tasks": [t.to_json() for t in tasks]}

        created = {}   # индекс строки -> id задачи в OpenProject
        results = []
        for i, t in enumerate(tasks):
            if t.existing_id is not None:
                created[i] = t.existing_id   # уже есть в OpenProject, только для ссылок
                continue
            parent_id = None
            if t.parent:
                parent_id = t.parent.value if t.parent.kind == "existing" else created.get(t.parent.value)
            try:
                wp = self.client.create_work_package(
                    project_id, t.subject, t.description,
                    type_id=t.type["id"] if t.type else None,
                    assignee_id=t.assignee["id"] if t.assignee else None,
                    assignee_kind=t.assignee.get("kind") if t.assignee else None,
                    priority_id=t.priority["id"] if t.priority else None,
                    parent_id=parent_id,
                    start=t.start.isoformat() if t.start else None,
                    due=t.due.isoformat() if t.due else None,
                    assignee_field=meta["fields"]["assignee"],
                )
                created[i] = wp["id"]
                results.append({"line_no": t.line_no, "id": wp["id"], "subject": t.subject,
                                "url": self.client.work_package_url(wp["id"]), "errors": []})
            except OpenProjectError as e:
                # Останавливаемся: дальше могут быть подзадачи и связи на эту задачу.
                results.append({"line_no": t.line_no, "id": None, "subject": t.subject,
                                "errors": [f"не создана: {e.message}"]})
                return {"ok": False, "error": "создание прервано на ошибке", "results": results}

        # Связи ставим после создания всех задач.
        by_line = {r["line_no"]: r for r in results}
        for i, t in enumerate(tasks):
            if t.existing_id is not None:
                continue
            for ref in t.follows:
                to_id = ref.value if ref.kind == "existing" else created.get(ref.value)
                try:
                    self.client.create_relation(created[i], to_id, "follows")
                except OpenProjectError as e:
                    by_line[t.line_no]["errors"].append(f"связь «после #{to_id}» не создана: {e.message}")

        ok = all(not r["errors"] for r in results)
        return {"ok": ok, "results": results}


class Handler(BaseHTTPRequestHandler):
    app: App = None  # задаётся при запуске

    def log_message(self, fmt, *args):
        sys.stderr.write("[LazyOP] " + fmt % args + "\n")

    # ---------- ответы ----------

    def _send(self, status, payload, content_type="application/json; charset=utf-8"):
        body = payload if isinstance(payload, bytes) else json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_static(self, rel: str):
        """Отдаёт файл из папки static, не выпуская за её пределы (защита от ../)."""
        base = STATIC.resolve()
        path = (base / rel).resolve()
        if base not in path.parents or not path.is_file():
            return self._send(404, {"error": "not found"})
        ctype = STATIC_TYPES.get(path.suffix.lower(), "application/octet-stream")
        self._send(200, path.read_bytes(), ctype)

    def _allowed(self):
        host = self.headers.get("Host", "")
        if not (host.startswith("127.0.0.1:") or host.startswith("localhost:")):
            self._send(403, {"error": "bad host"})
            return False
        if self.path.startswith("/api/") and self.headers.get(CSRF_HEADER) != "1":
            self._send(403, {"error": "missing header"})
            return False
        return True

    def _json_body(self):
        length = int(self.headers.get("Content-Length", 0))
        return json.loads(self.rfile.read(length) or b"{}")

    def _guard(self, fn):
        try:
            self._send(200, fn())
        except OpenProjectError as e:
            self._send(502, {"error": f"OpenProject: {e.message}", "status": e.status})
        except VoiceError as e:
            self._send(400, {"error": str(e)})
        except (ValueError, KeyError) as e:
            self._send(400, {"error": f"неверный запрос: {e}"})
        except Exception as e:  # noqa: BLE001 — иначе соединение рвётся и в окне только «Failed to fetch»
            sys.stderr.write(f"[LazyOP] ошибка обработчика: {e!r}\n")
            self._send(500, {"error": f"внутренняя ошибка LazyOP: {type(e).__name__}: {e}"})

    # ---------- маршруты ----------

    def do_GET(self):
        if not self._allowed():
            return
        url = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        app = self.app

        # Стили, скрипты и картинки интерфейса
        if url.path.startswith("/static/"):
            return self._send_static(url.path[len("/static/"):])
        # Без настроек любая страница ведёт на настройку токена.
        if url.path == "/setup" or (app is None and not url.path.startswith("/api/")):
            return self._send(200, (STATIC / "setup.html").read_bytes(), "text/html; charset=utf-8")
        if url.path == "/api/update/check":
            return self._guard(lambda: UPDATER.check(force=q.get("force") == "1"))
        if url.path == "/api/update/status":
            return self._send(200, UPDATER.status())
        if url.path == "/api/voice/status":
            return self._guard(VOICE.status)
        if url.path == "/api/voice/events":   # ждёт новых событий помощника до 15 с
            return self._guard(lambda: VOICE.events(int(q.get("after", 0))))
        if url.path == "/api/changelog":
            return self._guard(lambda: {"current": APP_VERSION, "items": changes_since(q.get("since", ""))})
        if url.path == "/api/setup_info":
            cfg = load_config() or {}
            return self._send(200, {"base_url": cfg.get("base_url", DEFAULT_BASE_URL),
                                    "configured": app is not None})
        if app is None:
            return self._send(409, {"error": "нужна настройка", "setup": True})
        # Главная страница — конструктор работ. Быстрый ввод убран из меню, но открывается по адресу /quick
        if url.path in ("/quick", "/index.html"):
            return self._send(200, (STATIC / "index.html").read_bytes(), "text/html; charset=utf-8")
        if url.path == "/meetings":   # заготовка раздела «Совещания»
            return self._send(200, (STATIC / "meetings.html").read_bytes(), "text/html; charset=utf-8")
        if url.path.startswith("/avatar/"):
            # Картинка для <img>: без заголовка X-LazyOP (img его не шлёт), только чтение.
            uid = url.path[len("/avatar/"):]
            img = app.avatar(int(uid)) if uid.isdigit() else None
            if not img:
                return self._send(404, {"error": "no avatar"})
            return self._send(200, img[1], img[0])
        if url.path.startswith("/attachment/"):
            # Картинка вложения для <img> (без X-LazyOP, только чтение). Отдаём только растровые картинки:
            # SVG/HTML из чужого файла на нашей странице могли бы выполнить скрипт.
            aid = url.path[len("/attachment/"):]
            try:
                got = app.client.attachment_content(int(aid)) if aid.isdigit() else None
            except OpenProjectError:
                got = None
            if not got or got[0] not in IMAGE_TYPES:
                return self._send(404, {"error": "no image"})
            self.send_response(200)
            self.send_header("Content-Type", got[0])
            self.send_header("Content-Length", str(len(got[1])))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cache-Control", "private, max-age=3600")
            self.end_headers()
            self.wfile.write(got[1])
            return
        if url.path == "/api/meetings":
            return self._guard(lambda: app.meetings(int(q["project"])))
        if url.path == "/api/overview":
            return self._guard(lambda: app.overview(int(q["project"])))
        if url.path == "/api/layout":   # расположение плиток из учётки (layout.py)
            return self._guard(lambda: layout.load(app.client, int(q["project"])))
        if url.path == "/api/person":
            return self._guard(lambda: app.person(q.get("kind", "users"), int(q["id"]), int(q["project"])))
        if url.path == "/api/meeting_attachments":
            return self._guard(lambda: app.meeting_attachments(int(q["id"])))
        if url.path in ("/", "/board", "/gantt"):   # /gantt — та же страница в режиме диаграммы (gantt.js)
            return self._send(200, (STATIC / "board.html").read_bytes(), "text/html; charset=utf-8")
        if url.path == "/api/board":
            return self._guard(lambda: app.board(int(q["project"])))
        if url.path == "/api/info":
            def info():
                return {"base_url": app.client.base_url, "me": app.client.me(),
                        "server": app.client.root_info(),
                        "default_project": app.cfg.get("default_project")}
            return self._guard(info)
        if url.path == "/api/projects":
            return self._guard(app.client.projects)
        if url.path == "/api/meta":
            return self._guard(lambda: app.meta(int(q["project"]), q.get("refresh") == "1"))
        if url.path == "/api/search":
            return self._guard(lambda: app.client.search_work_packages(
                q["q"], int(q["project"]) if q.get("project") else None))
        self._send(404, {"error": "not found"})

    def do_POST(self):
        if not self._allowed():
            return
        app = self.app
        if self.path == "/api/setup":
            def setup():
                body = self._json_body()
                cfg, name = save_config(body.get("base_url"), body.get("api_token"))
                Handler.app = App(cfg)
                return {"ok": True, "name": name}
            return self._guard(setup)
        if self.path == "/api/update/download":   # скачать; exe не из установщика — ещё и запустить установщик
            return self._guard(UPDATER.start_download)
        if self.path == "/api/update/install":    # «Установить»: LazyOP закроется и откроется новой версией
            return self._guard(UPDATER.install)
        if self.path == "/api/update/seen":
            return self._guard(UPDATER.seen_after)
        if self.path.startswith("/api/voice/"):
            act = self.path[len("/api/voice/"):]
            def voice():
                body = self._json_body()
                calls = {"install": lambda: VOICE.install(bool(body.get("again"))), "cancel": VOICE.cancel_install,
                         "remove": VOICE.remove, "cmd": lambda: VOICE.command(body.get("cmd")),
                         "join": lambda: VOICE.join(body.get("text", ""), body.get("left", ""), body.get("line")),
                         "words": lambda: VOICE.save_words(body.get("words"))}
                if act not in calls:
                    raise ValueError("неизвестное действие")
                return calls[act]()
            return self._guard(voice)
        if app is None:
            return self._send(409, {"error": "нужна настройка", "setup": True})
        if self.path == "/api/preview":
            def preview():
                body = self._json_body()
                tasks = parse(body["text"], app.meta(int(body["project"])))
                return {"tasks": [t.to_json() for t in tasks]}
            return self._guard(preview)
        if self.path == "/api/create":
            def create():
                body = self._json_body()
                return app.create(int(body["project"]), body["text"])
            return self._guard(create)
        if self.path == "/api/set_dates":
            def set_dates():
                body = self._json_body()
                return {"item": app.set_dates(int(body["project"]), body)}
            return self._guard(set_dates)
        if self.path == "/api/set_people":
            def set_people():
                body = self._json_body()
                return {"item": app.set_people(int(body["project"]), body)}
            return self._guard(set_people)
        if self.path == "/api/create_one":
            def create_one():
                body = self._json_body()
                return app.create_one(int(body["project"]), body)
            return self._guard(create_one)
        if self.path == "/api/set_parent":
            def set_parent():
                body = self._json_body()
                return {"item": app.set_parent(int(body["project"]), body)}
            return self._guard(set_parent)
        if self.path == "/api/delete":
            return self._guard(lambda: app.delete(self._json_body()))
        if self.path == "/api/add_relation":
            return self._guard(lambda: app.add_relation(self._json_body()))
        if self.path == "/api/delete_relation":
            return self._guard(lambda: app.delete_relation(self._json_body()))
        if self.path == "/api/options":
            return self._guard(lambda: app.options(self._json_body()))
        if self.path == "/api/set_fields":
            def set_fields():
                body = self._json_body()
                return {"item": app.set_fields(int(body["project"]), body)}
            return self._guard(set_fields)
        if self.path == "/api/set_all":
            def set_all():
                body = self._json_body()
                return {"item": app.set_all(int(body["project"]), body)}
            return self._guard(set_all)
        if self.path == "/api/set_project":
            return self._guard(lambda: app.set_project(self._json_body()))
        if self.path == "/api/layout_save":
            def layout_save():
                body = self._json_body()
                return layout.save(app.client, int(body["project"]), body.get("data"), body.get("base"))
            return self._guard(layout_save)
        if self.path == "/api/copy":
            def copy():
                body = self._json_body()
                if not (body.get("subject") or "").strip():
                    raise ValueError("пустое название")
                return app.copy(int(body["project"]), body)
            return self._guard(copy)
        self._send(404, {"error": "not found"})


class LocalServer(ThreadingHTTPServer):
    # Страница разом просит около 30 файлов, а очередь по умолчанию — 5: лишним Windows отказывала,
    # и окно открывалось без оформления (поймано 2026-12-28)
    request_queue_size = 128


def start_server():
    """Создаёт сервер (ещё не запущенный). Возвращает (server, url, cfg или None)."""
    cfg = load_config()
    Handler.app = App(cfg) if cfg else None
    port = int((cfg or {}).get("port", DEFAULT_PORT))
    try:
        server = LocalServer(("127.0.0.1", port), Handler)
    except OSError:
        # Порт занят (например, LazyOP уже запущен): берём любой свободный.
        server = LocalServer(("127.0.0.1", 0), Handler)
    url = f"http://127.0.0.1:{server.server_address[1]}/"
    return server, url, cfg


def main():
    server, url, cfg = start_server()
    print(f"LazyOP запущен: {url}  (остановить: Ctrl+C)")
    if (cfg or {}).get("open_browser", True):
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
