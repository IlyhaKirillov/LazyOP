"""Минимальный клиент OpenProject API v3 на стандартной библиотеке (без pip install).

Авторизация: Basic, логин "apikey", пароль = API-токен пользователя.
Эндпоинты сверены с https://www.openproject.org/docs/api/ (декабрь 2026).
В новых версиях /projects/{id}/... помечены устаревшими в пользу /workspaces/{id}/...,
поэтому для таких запросов есть запасной путь.
"""

import base64
import http.client
import json
import re
import ssl
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor


class OpenProjectError(Exception):
    def __init__(self, status, message):
        super().__init__(f"HTTP {status}: {message}")
        self.status = status
        self.message = message


def _image_type(data: bytes):
    """MIME-тип картинки по сигнатуре файла или None, если это не картинка."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


class OpenProjectClient:
    def __init__(self, base_url: str, api_token: str, verify_ssl: bool = True, timeout: float = 20):
        self.base_url = base_url.rstrip("/")
        token = base64.b64encode(f"apikey:{api_token}".encode()).decode()
        self._auth = f"Basic {token}"
        self.timeout = timeout
        self._ssl = None if verify_ssl else ssl._create_unverified_context()

    # ---------- низкий уровень ----------

    def _request(self, method: str, path: str, params=None, body=None):
        url = self.base_url + path
        if params:
            url += "?" + urllib.parse.urlencode(params)
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(url, data=data, method=method)
        req.add_header("Authorization", self._auth)
        req.add_header("Accept", "application/hal+json")
        if data is not None:
            req.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(req, timeout=self.timeout, context=self._ssl) as resp:
                raw = resp.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            raise OpenProjectError(e.code, _error_text(e.read())) from None
        except urllib.error.URLError as e:
            raise OpenProjectError(0, f"нет связи с сервером: {e.reason}") from None
        except (OSError, http.client.HTTPException) as e:
            # таймаут или обрыв уже во время чтения ответа — URLError сюда не заворачивается
            raise OpenProjectError(0, f"нет связи с сервером: {e or type(e).__name__}") from None

    def _get_all(self, path: str, params=None):
        """Собирает все страницы коллекции."""
        params = dict(params or {})
        params.setdefault("pageSize", 200)
        page, items = 1, []
        while True:
            params["offset"] = page
            data = self._request("GET", path, params)
            elements = data.get("_embedded", {}).get("elements", [])
            items.extend(elements)
            total = data.get("total", len(items))
            if not elements or len(items) >= total:
                return items
            page += 1

    def _get_all_fallback(self, project_id: int, tail: str):
        """Сначала /projects/{id}/tail, при 404 — /workspaces/{id}/tail."""
        try:
            return self._get_all(f"/api/v3/projects/{project_id}/{tail}")
        except OpenProjectError as e:
            if e.status != 404:
                raise
            return self._get_all(f"/api/v3/workspaces/{project_id}/{tail}")

    # ---------- справочники ----------

    def root_info(self):
        """Имя инстанса и версия (coreVersion видна только администраторам)."""
        data = self._request("GET", "/api/v3")
        return {"instanceName": data.get("instanceName"), "coreVersion": data.get("coreVersion")}

    def me(self):
        data = self._request("GET", "/api/v3/users/me")
        return {"id": data.get("id"), "name": data.get("name"), "login": data.get("login")}

    def projects(self):
        items = self._get_all("/api/v3/projects")
        out = []
        for p in items:
            parent = p.get("_links", {}).get("parent") or {}
            num = re.search(r"/(?:projects|workspaces)/(\d+)$", parent.get("href") or "")
            out.append({"id": p["id"], "identifier": p.get("identifier"), "name": p.get("name"),
                        "parent": parent.get("title"), "parentId": int(num.group(1)) if num else None,
                        "active": p.get("active", True)})
        return out

    def assignees(self, project_id: int):
        items = self._get_all_fallback(project_id, "available_assignees")
        return [{"id": u["id"], "name": u.get("name", ""), "login": u.get("login"),
                 "kind": u.get("_type")} for u in items]

    def types(self, project_id: int):
        items = self._get_all_fallback(project_id, "types")
        return [{"id": t["id"], "name": t.get("name", ""), "color": t.get("color"),
                 "isMilestone": t.get("isMilestone", False)} for t in items]

    def statuses(self):
        items = self._get_all("/api/v3/statuses")
        return [{"id": s["id"], "name": s.get("name", ""), "isClosed": s.get("isClosed", False),
                 "color": s.get("color")} for s in items]

    def people_fields(self, project_id: int, type_id: int):
        """Какие поля формы означают «Исполнитель» и «Проверяющий».

        На сервере BRT это дополнительные поля (customField2 — несколько человек, customField5 — один),
        а стандартные assignee/responsible не заполняются. Ищем по названию в схеме формы;
        если таких полей нет, берём стандартные.
        """
        schema = self._request("GET", f"/api/v3/work_packages/schemas/{project_id}-{type_id}")
        found = {}
        for key, val in schema.items():
            if not key.startswith("customField") or not isinstance(val, dict):
                continue
            if val.get("type") not in ("User", "[]User"):
                continue
            name = (val.get("name") or "").lower()
            multi = val.get("type") == "[]User"
            if "assignee" not in found and (name.startswith("исполн") or "assignee" in name):
                found["assignee"] = {"key": key, "multi": multi, "name": val.get("name")}
            elif "reviewer" not in found and (name.startswith("провер") or "review" in name):
                found["reviewer"] = {"key": key, "multi": multi, "name": val.get("name")}
        found.setdefault("assignee", {"key": "assignee", "multi": False, "name": "Назначенный"})
        found.setdefault("reviewer", {"key": "responsible", "multi": False, "name": "Ответственный"})
        return found

    def project_work_packages(self, project_id: int):
        """Все пакеты работ проекта, включая закрытые (filters=[] снимает фильтр «только открытые»)."""
        return self._get_all(f"/api/v3/projects/{project_id}/work_packages", {"filters": "[]"})

    def relations_for(self, ids):
        """Связи, в которых участвует хотя бы один из пакетов ids."""
        out, ids = [], [str(i) for i in ids]
        parts = [ids[k:k + 100] for k in range(0, len(ids), 100)]   # не раздуваем URL
        def get(part):
            return self._get_all("/api/v3/relations", {"filters": json.dumps([{"involved": {"operator": "=", "values": part}}])})
        with ThreadPoolExecutor(max_workers=4) as pool:   # части — одновременно
            for got in pool.map(get, parts):
                out.extend(got)
        seen, uniq = set(), []
        for r in out:
            if r["id"] not in seen:
                seen.add(r["id"])
                uniq.append(r)
        return uniq

    def avatar(self, user_id: int):
        """Картинка аватарки: (content_type, bytes) или None, если её точно нет (404).

        /api/v3/users/{id}/avatar отвечает переадресацией: на Gravatar или, если картинку загрузили
        в сам OpenProject, на вложение на нашем же сервере.
        Временная ошибка (нет связи, 5xx) — OpenProjectError: такой ответ не запоминаем.
        """
        got = self._fetch(f"/api/v3/users/{int(user_id)}/avatar", 2_000_000)
        if not got:
            return None
        ctype, data = got
        if ctype.startswith("image/"):
            return ctype, data
        # Хранилище вложений BRT (Yandex Cloud) отдаёт JPEG как application/octet-stream:
        # тип узнаём по первым байтам файла
        sniffed = _image_type(data)
        return (sniffed, data) if sniffed else None

    def attachment_content(self, att_id: int, limit: int = 25_000_000):
        """Файл вложения: (content_type, bytes) или None (нет доступа / не найден)."""
        got = self._fetch(f"/api/v3/attachments/{int(att_id)}/content", limit)
        if not got:
            return None
        ctype, data = got
        if not ctype or ctype.startswith("application/octet-stream"):
            ctype = _image_type(data) or "application/octet-stream"
        return ctype, data

    def _fetch(self, path: str, limit: int):
        """GET файла с переадресациями: (content_type, bytes) или None при 401/403/404/410.

        Переадресации проходим сами, по одной, и заголовок Authorization отправляем только своему
        серверу — чтобы токен не ушёл на чужой сайт (стандартный urllib при переадресации переносит
        его куда угодно). Чужие адреса — только https.
        """
        class _NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *args, **kwargs):
                return None

        opener = urllib.request.build_opener(_NoRedirect, urllib.request.HTTPSHandler(context=self._ssl))
        own = urllib.parse.urlsplit(self.base_url)
        url = self.base_url + path
        for _ in range(4):   # не больше трёх переадресаций
            dst = urllib.parse.urlsplit(url)
            if dst.scheme != "https" and (dst.scheme, dst.netloc) != (own.scheme, own.netloc):
                return None
            req = urllib.request.Request(url)
            if (dst.scheme, dst.netloc) == (own.scheme, own.netloc):
                req.add_header("Authorization", self._auth)
            try:
                with opener.open(req, timeout=self.timeout) as resp:
                    return resp.headers.get("Content-Type", ""), resp.read(limit)
            except urllib.error.HTTPError as e:
                if 300 <= e.code < 400 and e.headers.get("Location"):
                    url = urllib.parse.urljoin(url, e.headers["Location"])
                    continue
                if e.code in (401, 403, 404, 410):
                    return None   # у Gravatar default=404: картинки нет
                raise OpenProjectError(e.code, "файл недоступен") from None
            except urllib.error.URLError as e:
                raise OpenProjectError(0, f"нет связи: {e.reason}") from None
        return None

    # ---------- совещания (на нашем сервере API отдаёт только чтение: время, место, вложения) ----------

    # ---------- «Обзор» проекта ----------

    def project(self, project_id: int):
        return self._request("GET", f"/api/v3/projects/{project_id}")

    def update_project(self, project_id: int, fields: dict):
        """PATCH проекта (описание, статус, пояснение к статусу). У проекта нет lockVersion."""
        return self._request("PATCH", f"/api/v3/projects/{int(project_id)}", body=fields)

    def overview_grid(self, identifier: str):
        """Сетка виджетов страницы «Обзор» проекта (None, если её нет)."""
        flt = [{"scope": {"operator": "=", "values": [f"/projects/{identifier}"]}}]
        data = self._request("GET", "/api/v3/grids", {"filters": json.dumps(flt)})
        els = (data or {}).get("_embedded", {}).get("elements", [])
        return els[0] if els else None

    def my_page(self):
        """Личная «Моя страница» владельца токена (None, если её ещё не открывали на сайте)."""
        flt = [{"scope": {"operator": "=", "values": ["/my/page"]}}]
        data = self._request("GET", "/api/v3/grids", {"filters": json.dumps(flt)})
        els = (data or {}).get("_embedded", {}).get("elements", [])
        return els[0] if els else None

    def save_page_options(self, grid_id: int, options: dict):
        """Служебное поле options страницы. Виджеты в запросе не передаём — сервер их не трогает."""
        return self._request("PATCH", f"/api/v3/grids/{int(grid_id)}", body={"options": options})

    def memberships(self, project_id: int):
        flt = [{"project": {"operator": "=", "values": [str(project_id)]}}]
        return self._get_all("/api/v3/memberships", {"filters": json.dumps(flt)})

    # ---------- профиль человека ----------

    def principal(self, kind: str, pid: int):
        """Пользователь, группа или заглушка. Почту OP отдаёт, только если она не скрыта и хватает прав."""
        return self._request("GET", f"/api/v3/{kind}/{int(pid)}")

    def principal_memberships(self, pid: int):
        flt = [{"principal": {"operator": "=", "values": [str(int(pid))]}}]
        return self._get_all("/api/v3/memberships", {"filters": json.dumps(flt)})

    def work_packages_by_person(self, field_key: str, pid: int, project_id=None):
        """Задачи (с закрытыми), где человек стоит в поле field_key: одного проекта или всех сразу."""
        flt = [{field_key: {"operator": "=", "values": [str(int(pid))]}}]
        path = f"/api/v3/projects/{int(project_id)}/work_packages" if project_id else "/api/v3/work_packages"
        return self._get_all(path, {"filters": json.dumps(flt)})

    def meetings(self, project_id: int):
        flt = [{"project_id": {"operator": "=", "values": [str(int(project_id))]}}]
        return self._get_all("/api/v3/meetings", {"filters": json.dumps(flt)})

    def meeting_attachments(self, meeting_id: int):
        return self._get_all(f"/api/v3/meetings/{int(meeting_id)}/attachments")

    def get_work_package(self, wp_id: int):
        return self._request("GET", f"/api/v3/work_packages/{wp_id}")

    def create_raw(self, body: dict):
        """POST готового тела пакета работ (для копий)."""
        return self._request("POST", "/api/v3/work_packages", body=body)

    def update_work_package(self, wp_id: int, lock_version: int, fields: dict):
        """PATCH пакета работ. lockVersion обязателен: защищает от затирания чужих правок."""
        body = {"lockVersion": lock_version, **fields}
        return self._request("PATCH", f"/api/v3/work_packages/{wp_id}", body=body)

    def delete_work_package(self, wp_id: int):
        """Удаление навсегда. Вызывать только после подтверждения пользователя."""
        return self._request("DELETE", f"/api/v3/work_packages/{int(wp_id)}")

    def priorities(self):
        items = self._get_all("/api/v3/priorities")
        return [{"id": p["id"], "name": p.get("name", ""), "isDefault": p.get("isDefault", False)}
                for p in items if p.get("isActive", True)]

    def allowed_statuses(self, wp_id: int, lock_version: int):
        """Статусы, в которые можно перевести задачу (зависят от типа, роли и текущего статуса).

        Берутся из формы задачи: POST .../form только проверяет данные и ничего не сохраняет.
        """
        form = self._request("POST", f"/api/v3/work_packages/{int(wp_id)}/form",
                             body={"lockVersion": lock_version})
        schema = form.get("_embedded", {}).get("schema", {})
        status = schema.get("status", {})
        values = status.get("_embedded", {}).get("allowedValues") or []
        out = [{"id": v["id"], "name": v.get("name", "")} for v in values if "id" in v]
        if not out:   # бывает, что приходят только ссылки
            for link in status.get("_links", {}).get("allowedValues", []):
                href = link.get("href", "")
                if href.rstrip("/").split("/")[-1].isdigit():
                    out.append({"id": int(href.rstrip("/").split("/")[-1]), "name": link.get("title", "")})
        return out

    def search_work_packages(self, query: str, project_id=None, limit: int = 15):
        """Поиск задач по теме или номеру (с закрытыми). Без project_id — по всему OpenProject."""
        filters = [{"subjectOrId": {"operator": "**", "values": [query]}}]
        if project_id:
            filters.append({"project": {"operator": "=", "values": [str(project_id)]}})
        data = self._request("GET", "/api/v3/work_packages",
                             {"filters": json.dumps(filters), "pageSize": limit,
                              "sortBy": json.dumps([["updatedAt", "desc"]])})
        return [self._brief(w) for w in data.get("_embedded", {}).get("elements", [])]

    @staticmethod
    def _brief(w):
        """Задача вне открытого проекта: только то, что нужно в списке поиска и у связи."""
        links = w.get("_links", {})
        proj = links.get("project") or {}
        num = (proj.get("href") or "").rstrip("/").split("/")[-1]
        return {
            "id": w["id"], "subject": w.get("subject", ""),
            "type": (links.get("type") or {}).get("title", ""),
            "status": (links.get("status") or {}).get("title", ""),
            "projectId": int(num) if num.isdigit() else None,
            "project": proj.get("title", ""),
            "start": w.get("startDate") or w.get("date"), "due": w.get("dueDate") or w.get("date"),
        }

    def work_packages_brief(self, ids):
        """Задачи по номерам, из любых проектов. Недоступные сервер просто не отдаёт."""
        out, ids = [], [str(i) for i in ids]
        for k in range(0, len(ids), 100):
            out += self._get_all("/api/v3/work_packages", {"filters": json.dumps([{"id": {"operator": "=", "values": ids[k:k + 100]}}])})
        return [self._brief(w) for w in out]

    # ---------- запись ----------

    def create_work_package(self, project_id: int, subject: str, description: str = "",
                            type_id=None, assignee_id=None, assignee_kind=None,
                            priority_id=None, parent_id=None,
                            start=None, due=None, assignee_field=None):
        body = {"subject": subject, "_links": {"project": {"href": f"/api/v3/projects/{project_id}"}}}
        if description:
            body["description"] = {"format": "markdown", "raw": description}
        if start:
            body["startDate"] = start
        if due:
            body["dueDate"] = due
        links = body["_links"]
        if type_id:
            links["type"] = {"href": f"/api/v3/types/{type_id}"}
        if assignee_id:
            # Исполнителем может быть и группа: у неё ссылка /groups/{id} (не проверено на вашем сервере).
            kind = "groups" if assignee_kind == "Group" else "users"
            link = {"href": f"/api/v3/{kind}/{assignee_id}"}
            # assignee_field из people_fields(): на сервере BRT это customField2 (список людей).
            field = assignee_field or {"key": "assignee", "multi": False}
            links[field["key"]] = [link] if field["multi"] else link
        if priority_id:
            links["priority"] = {"href": f"/api/v3/priorities/{priority_id}"}
        if parent_id:
            links["parent"] = {"href": f"/api/v3/work_packages/{parent_id}"}
        data = self._request("POST", "/api/v3/work_packages", body=body)
        return {"id": data["id"], "subject": data.get("subject")}

    def create_relation(self, from_id: int, to_id: int, rel_type: str = "follows"):
        """from_id <rel_type> to_id. Для follows: from_id начинается после to_id."""
        body = {"type": rel_type, "_links": {"to": {"href": f"/api/v3/work_packages/{to_id}"}}}
        return self._request("POST", f"/api/v3/work_packages/{from_id}/relations", body=body)

    def delete_relation(self, rel_id: int):
        """Удалить связь. Сами задачи не меняются."""
        return self._request("DELETE", f"/api/v3/relations/{int(rel_id)}")

    def work_package_url(self, wp_id: int) -> str:
        return f"{self.base_url}/work_packages/{wp_id}"


def _error_text(raw: bytes) -> str:
    """Достаёт человекочитаемое сообщение из ответа-ошибки OpenProject."""
    try:
        data = json.loads(raw)
    except (ValueError, TypeError):
        return raw[:300].decode("utf-8", "replace") if raw else "пустой ответ"
    inner = data.get("_embedded", {}).get("errors")
    if inner:
        return "; ".join(e.get("message", "") for e in inner)
    return data.get("message", str(data)[:300])
