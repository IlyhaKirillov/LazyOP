"""Данные для конструктора: пакеты работ проекта и связи в простом виде для интерфейса.

Без сети: на вход ответы OpenProject API, на выход словари, которые рисует board.html.
"""


def _id_from_href(href):
    """'/api/v3/work_packages/5767' -> 5767; None, если ссылки нет."""
    if not href:
        return None
    try:
        return int(href.rstrip("/").rsplit("/", 1)[-1])
    except ValueError:
        return None


def _people(links, field):
    """Люди из поля (одиночного или списка): [{"href", "name"}]."""
    val = links.get(field["key"])
    if not val:
        return []
    if isinstance(val, dict):
        val = [val]
    return [{"href": v["href"], "name": v.get("title") or v["href"]} for v in val if v.get("href")]


def people_links(field, hrefs):
    """Значение _links для поля людей: список для множественного поля, иначе одна ссылка или пусто."""
    hrefs = [h for h in hrefs if h]
    if field["multi"]:
        return [{"href": h} for h in hrefs]
    return {"href": hrefs[0] if hrefs else None}


def normalize_wp(wp, fields, statuses, types, base_url):
    links = wp.get("_links", {})
    type_id = _id_from_href((links.get("type") or {}).get("href"))
    status_id = _id_from_href((links.get("status") or {}).get("href"))
    t = types.get(type_id, {})
    st = statuses.get(status_id, {})
    desc = wp.get("description") or {}
    milestone = bool(t.get("isMilestone")) or ("date" in wp and "startDate" not in wp)
    start = wp.get("date") if milestone else wp.get("startDate")
    due = wp.get("date") if milestone else wp.get("dueDate")
    return {
        "id": wp["id"],
        "subject": wp.get("subject", ""),
        "lockVersion": wp.get("lockVersion"),
        "type": {"id": type_id, "name": (links.get("type") or {}).get("title") or t.get("name", ""),
                 "color": t.get("color")},
        "milestone": milestone,
        "status": {"id": status_id, "name": (links.get("status") or {}).get("title") or st.get("name", ""),
                   "closed": bool(st.get("isClosed")), "color": st.get("color")},
        "start": start,
        "due": due,
        # false = автоматический режим: даты считаются по дочерним задачам и предшественникам
        "manual": wp.get("scheduleManually", True) is not False,
        "derivedStart": wp.get("derivedStartDate"),
        "derivedDue": wp.get("derivedDueDate"),
        "parent": _id_from_href((links.get("parent") or {}).get("href")),
        "assignees": _people(links, fields["assignee"]),
        "reviewers": _people(links, fields["reviewer"]),
        "priority": (links.get("priority") or {}).get("title"),
        "percentDone": wp.get("percentageDone"),
        "description": desc.get("raw") or "",
        # проект самой задачи: на диаграмме Ганта с несколькими проектами правки уходят в него
        "projectId": _id_from_href((links.get("project") or {}).get("href")),
        "url": f"{base_url}/work_packages/{wp['id']}",
    }


# Как читать связь «from <type> to»: кто стоит в начале стрелки и кто в конце.
# kind — как рисовать: order (сначала/потом, двигает даты), block (не закрыть, пока),
# relates (просто связаны), other (дубликат, включает, требует — для справки).
_DIRECTION = {
    "follows":    ("order", "to", "from"),    # from начинается после to: стрелка to -> from
    "precedes":   ("order", "from", "to"),
    "blocks":     ("block", "from", "to"),    # from не даёт закрыть to
    "blocked":    ("block", "to", "from"),
    "relates":    ("relates", "from", "to"),
    "duplicates": ("other", "from", "to"),
    "duplicated": ("other", "to", "from"),
    "includes":   ("other", "from", "to"),
    "partof":     ("other", "to", "from"),
    "requires":   ("other", "from", "to"),
    "required":   ("other", "to", "from"),
}

# Подпись редкой связи читается от src к dst: «A дублирует B», «A включает B», «A требует B»
_OTHER_LABEL = {"duplicates": "дублирует", "duplicated": "дублирует", "includes": "включает",
                "partof": "включает", "requires": "требует", "required": "требует"}


def normalize_relation(rel):
    links = rel.get("_links", {})
    ends = {"from": links.get("from") or {}, "to": links.get("to") or {}}
    rtype = rel.get("type")
    kind, a, b = _DIRECTION.get(rtype, ("other", "from", "to"))
    return {
        "id": rel.get("id"),
        "type": rtype,
        "kind": kind,
        # незнакомый тип (если OP добавит новый) — подписываем как есть, чтобы связь не потерялась
        "label": _OTHER_LABEL.get(rtype, "" if kind != "other" else (rtype or "связь")),
        "fromId": _id_from_href(ends["from"].get("href")),
        "toId": _id_from_href(ends["to"].get("href")),
        "src": _id_from_href(ends[a].get("href")), "srcTitle": ends[a].get("title", ""),
        "dst": _id_from_href(ends[b].get("href")), "dstTitle": ends[b].get("title", ""),
        "lag": rel.get("lag"),
    }


REVERSE = {"follows": "precedes", "precedes": "follows", "blocks": "blocked", "blocked": "blocks",
           "relates": "relates", "duplicates": "duplicated", "duplicated": "duplicates",
           "includes": "partof", "partof": "includes", "requires": "required", "required": "requires"}

# Что не переносим в копию: служебное, вычисляемое и то, что задаётся отдельно.
_SKIP_FIELDS = {"id", "lockVersion", "subject", "description", "startDate", "dueDate", "date",
                "derivedStartDate", "derivedDueDate", "derivedEstimatedTime", "derivedRemainingTime",
                "derivedPercentageDone", "createdAt", "updatedAt", "readonly", "duration",
                "spentTime", "remainingTime", "percentageDone"}
_COPY_LINKS = {"type", "priority", "category", "version", "assignee", "responsible"}


def copy_body(src, project_id, subject, description, parent_id, start, due, milestone,
              fields=None, assignees=None, reviewers=None):
    """Тело POST /work_packages для копии src: те же тип, люди, приоритет и доп. поля."""
    body = {"subject": subject,
            "description": {"format": "markdown", "raw": description or ""},
            "_links": {"project": {"href": f"/api/v3/projects/{project_id}"}}}
    for key, val in src.items():
        if key.startswith("_") or key in _SKIP_FIELDS:
            continue
        if key.startswith("customField") or key in ("scheduleManually", "estimatedTime", "ignoreNonWorkingDays"):
            if isinstance(val, dict) and "raw" in val:   # форматируемый текст: html сервер не принимает
                val = {"format": val.get("format", "markdown"), "raw": val.get("raw") or ""}
            body[key] = val
    links = src.get("_links", {})
    for key, val in links.items():
        if key in _COPY_LINKS or key.startswith("customField"):
            # пустые ссылки ({"href": null}) не передаём
            if isinstance(val, list):
                vals = [{"href": v["href"]} for v in val if v.get("href")]
                if vals:
                    body["_links"][key] = vals
            elif isinstance(val, dict) and val.get("href"):
                body["_links"][key] = {"href": val["href"]}
    # Люди, выбранные в окне копии, заменяют скопированных
    if fields and assignees is not None:
        body["_links"][fields["assignee"]["key"]] = people_links(fields["assignee"], assignees)
    if fields and reviewers is not None:
        body["_links"][fields["reviewer"]["key"]] = people_links(fields["reviewer"], reviewers)
    if parent_id:
        body["_links"]["parent"] = {"href": f"/api/v3/work_packages/{parent_id}"}
    if milestone:
        body["date"] = start
    else:
        body["startDate"] = start
        body["dueDate"] = due
    return body


def new_body(project_id, type_id, subject, description="", parent_id=None, start=None, due=None,
             milestone=False, priority_id=None, fields=None, assignees=None, reviewers=None):
    """Тело POST /work_packages для новой задачи из черновика на схеме. Создаётся в ручном режиме сроков."""
    body = {"subject": subject,
            "description": {"format": "markdown", "raw": description or ""},
            "scheduleManually": True,
            "_links": {"project": {"href": f"/api/v3/projects/{project_id}"},
                       "type": {"href": f"/api/v3/types/{type_id}"}}}
    if priority_id:
        body["_links"]["priority"] = {"href": f"/api/v3/priorities/{priority_id}"}
    if parent_id:
        body["_links"]["parent"] = {"href": f"/api/v3/work_packages/{parent_id}"}
    if fields and assignees:
        body["_links"][fields["assignee"]["key"]] = people_links(fields["assignee"], assignees)
    if fields and reviewers:
        body["_links"][fields["reviewer"]["key"]] = people_links(fields["reviewer"], reviewers)
    if milestone:
        if start:
            body["date"] = start
    else:
        if start:
            body["startDate"] = start
        if due:
            body["dueDate"] = due
    return body


def build_board(wps, rels, fields, statuses, types, base_url):
    st = {s["id"]: s for s in statuses}
    ty = {t["id"]: t for t in types}
    items = [normalize_wp(w, fields, st, ty, base_url) for w in wps]
    return {
        "items": items,
        "relations": [normalize_relation(r) for r in rels],
        "fields": {k: v["name"] for k, v in fields.items()},
    }


# ---------- профиль человека ----------

def person_email(user):
    """Почта из ответа /users/ID. Логин подходит, только если он сам похож на адрес."""
    for v in (user.get("email"), user.get("login")):
        if isinstance(v, str) and "@" in v:
            return v
    return ""


def person_projects(memberships):
    """[{id, name, roles}] — проекты человека; глобальные роли (без проекта) пропускаем."""
    out = {}
    for m in memberships or []:
        links = m.get("_links", {})
        proj = links.get("project") or {}
        pid = _id_from_href(proj.get("href"))
        if not pid:
            continue
        p = out.setdefault(pid, {"id": pid, "name": proj.get("title") or f"проект {pid}", "roles": []})
        for r in links.get("roles") or []:
            if r.get("title") and r["title"] not in p["roles"]:
                p["roles"].append(r["title"])
    return sorted(out.values(), key=lambda p: p["name"])


def person_items(by_role, fields, statuses, types, base_url):
    """Задачи человека из всех проектов: {"assignees": [wp…], "reviewers": [wp…]} → строки с ролями."""
    st = {s["id"]: s for s in statuses}
    ty = {t["id"]: t for t in types}
    out = {}
    for role, wps in by_role.items():
        for wp in wps:
            if wp["id"] not in out:
                it = normalize_wp(wp, fields, st, ty, base_url)
                links = wp.get("_links", {})
                proj = links.get("project") or {}
                out[wp["id"]] = {k: it[k] for k in ("id", "subject", "type", "milestone", "status", "start", "due", "parent")}
                out[wp["id"]].update(parentTitle=(links.get("parent") or {}).get("title") or "", roles=[],
                                     projectId=_id_from_href(proj.get("href")), project=proj.get("title") or "")
            out[wp["id"]]["roles"].append(role)
    return list(out.values())


# ---------- совещания (только чтение) ----------

def normalize_meeting(m, project_id, base_url):
    """Совещание для страницы «Совещания». На нашем сервере API отдаёт только время, место и вложения."""
    links = m.get("_links", {})
    dur = m.get("duration")
    return {
        "id": m["id"],
        "title": m.get("title") or "",
        "start": m.get("startTime"),
        "end": m.get("endTime"),
        "hours": float(dur) if isinstance(dur, (int, float)) else None,
        "location": m.get("location") or "",
        "updated": m.get("updatedAt"),
        "author": (links.get("author") or {}).get("title") or "",
        "url": f"{base_url.rstrip('/')}/projects/{int(project_id)}/meetings/{m['id']}",
    }


IMAGE_TYPES = ("image/png", "image/jpeg", "image/gif", "image/webp")


def normalize_attachment(a, base_url):
    """Вложение: картинки показываем у себя (/attachment/ID), остальное — ссылкой на сервер."""
    links = a.get("_links", {})
    ctype = (a.get("contentType") or "").lower()
    down = (links.get("downloadLocation") or {}).get("href") or f"/api/v3/attachments/{a['id']}/content"
    return {
        "id": a["id"],
        "name": a.get("fileName") or f"файл {a['id']}",
        "size": a.get("fileSize") or 0,
        "type": ctype,
        "image": ctype in IMAGE_TYPES,
        "created": a.get("createdAt"),
        "author": (links.get("author") or {}).get("title") or "",
        "description": ((a.get("description") or {}).get("raw") or "").strip(),
        "url": down if down.startswith("http") else base_url.rstrip("/") + down,
    }


def split_meetings(items, now_iso):
    """(предстоящие по возрастанию, прошедшие по убыванию); идущее сейчас — в предстоящих."""
    up = [m for m in items if (m.get("end") or m.get("start") or "") >= now_iso]
    past = [m for m in items if m not in up]
    up.sort(key=lambda m: m.get("start") or "")
    past.sort(key=lambda m: m.get("start") or "", reverse=True)
    return up, past


# Виджеты страницы «Обзор», которые LazyOP умеет показывать сам (остальные — названием и ссылкой в OP)
DEFAULT_WIDGETS = [("project_description", "Описание проекта"), ("project_status", "Статус проекта"),
                   ("work_packages_overview", "Обзор пакетов работ"), ("members", "Участники")]


def normalize_overview(project, grid, memberships, base_url):
    """Данные для панели «Обзор»: виджеты в порядке сетки OP, описание, статус, участники по ролям."""
    if grid and grid.get("widgets"):
        ws = sorted(grid["widgets"], key=lambda w: (w.get("startRow") or 0, w.get("startColumn") or 0))
        widgets = [{"id": w.get("identifier"), "name": (w.get("options") or {}).get("name") or w.get("identifier")}
                   for w in ws]
    else:
        widgets = [{"id": i, "name": n} for i, n in DEFAULT_WIDGETS]
    links = project.get("_links", {})
    status = links.get("status") or {}
    roles = {}
    for m in memberships or []:
        ml = m.get("_links", {})
        who = ml.get("principal") or ml.get("user") or {}
        if not who.get("href"):
            continue
        person = {"href": who["href"], "name": who.get("title") or who["href"]}
        for r in ml.get("roles") or [{"title": ""}]:
            roles.setdefault(r.get("title") or "", []).append(person)
    members = [{"role": k, "people": sorted(v, key=lambda p: p["name"])} for k, v in roles.items()]
    ident = project.get("identifier") or project.get("id")
    return {
        "widgets": widgets,
        "name": project.get("name", ""),
        "description": (project.get("description") or {}).get("raw") or "",
        "status": {"code": (status.get("href") or "").rsplit("/", 1)[-1] or None,
                   "name": status.get("title")},
        "statusExplanation": (project.get("statusExplanation") or {}).get("raw") or "",
        "members": members,
        "url": f"{base_url}/projects/{ident}",
        "canEdit": "update" in links,   # есть право менять проект (описание, статус)
    }
