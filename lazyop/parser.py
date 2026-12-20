"""Разбор быстрого ввода задач.

Одна строка = одна задача. Пример:
    Развести плату BMS @petrov !выс до:25.12 после:412 // ссылка на схему в описании

Отступ (2 пробела или Tab) делает строку подзадачей ближайшей строки выше с меньшим отступом.
Строки, начинающиеся с "//", и пустые строки пропускаются.
Строка "#412" означает уже существующую задачу: её не создаём, но на неё можно
ссылаться отступом (подзадачи) и через «после:^».

Модуль не ходит в сеть: на вход получает текст и справочники (люди, типы, приоритеты),
на выход отдаёт список ParsedTask с найденными значениями и ошибками.
"""

import re
from dataclasses import dataclass, field
from datetime import date, timedelta

# Ключи вида "ключ:значение". Русский и английский вариант равноправны.
KEY_DUE = {"до", "due", "срок"}
KEY_START = {"с", "start", "от"}
KEY_TYPE = {"тип", "type"}
KEY_AFTER = {"после", "after"}
KEY_PARENT = {"род", "parent", "в"}

# Синонимы приоритетов. Названия на сервере могут быть по-английски (Low/High)
# или по-русски, поэтому пробуем все слова из группы.
PRIORITY_GROUPS = [
    ["low", "низ"],
    ["normal", "норм", "обыч"],
    ["high", "выс"],
    ["immediate", "urgent", "сроч", "немед"],
]

# Транслитерация: имена в OpenProject записаны латиницей, а писать удобнее по-русски.
_TRANSLIT = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ж": "zh", "з": "z",
    "и": "i", "й": "y", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o", "п": "p",
    "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "kh", "ц": "ts", "ч": "ch",
    "ш": "sh", "щ": "shch", "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya",
}


@dataclass
class Ref:
    """Ссылка на задачу: либо существующую в OpenProject, либо на строку этого же ввода."""
    kind: str      # "existing" или "line"
    value: int     # id задачи в OpenProject или номер строки (индекс в списке задач)


@dataclass
class ParsedTask:
    line_no: int                  # номер строки во введённом тексте (с 1)
    indent: int
    subject: str = ""
    description: str = ""
    assignee: dict | None = None  # {"id":..., "name":...}
    type: dict | None = None
    priority: dict | None = None
    start: date | None = None
    due: date | None = None
    parent: Ref | None = None
    follows: list = field(default_factory=list)  # список Ref
    errors: list = field(default_factory=list)
    existing_id: int | None = None  # строка вида "#412": уже существующая задача, не создаётся

    def to_json(self):
        def ref_json(r):
            return None if r is None else {"kind": r.kind, "value": r.value}
        return {
            "line_no": self.line_no,
            "indent": self.indent,
            "subject": self.subject,
            "description": self.description,
            "assignee": self.assignee,
            "type": self.type,
            "priority": self.priority,
            "start": self.start.isoformat() if self.start else None,
            "due": self.due.isoformat() if self.due else None,
            "parent": ref_json(self.parent),
            "follows": [ref_json(r) for r in self.follows],
            "errors": self.errors,
            "existing_id": self.existing_id,
        }


def _norm(s: str) -> str:
    return s.lower().replace("ё", "е").replace("_", " ").strip()


def _skeleton(s: str) -> str:
    """Латинский «скелет» строки, чтобы «Мария», «Mariya» и «Mariia» совпадали."""
    s = "".join(_TRANSLIT.get(ch, ch) for ch in _norm(s))
    for a, b in (("kh", "h"), ("ts", "c"), ("x", "ks"), ("j", "y"), ("y", "i"), ("ii", "i")):
        s = s.replace(a, b)
    return s


def find_one(query: str, items: list, what: str, extra_keys=("login",)):
    """Ищет один элемент по подстроке в name (и login для людей).

    Возвращает (элемент, ошибка). Сначала точное совпадение, потом начало слова, потом подстрока.
    """
    if not _norm(query):
        return None, f"пустое значение для «{what}»"

    candidates = []
    # Сначала сравниваем как есть, потом через транслитерацию.
    for conv in (_norm, _skeleton):
        q = conv(query)

        def texts(it):
            out = [conv(it.get("name", ""))]
            for k in extra_keys:
                if it.get(k):
                    out.append(conv(it[k]))
            return out

        exact = [it for it in items if q in texts(it)]
        word_start = [it for it in items
                      if any(w.startswith(q) for t in texts(it) for w in t.split())]
        sub = [it for it in items if any(q in t for t in texts(it))]
        for found in (exact, word_start, sub):
            if len(found) == 1:
                return found[0], None
        candidates = candidates or exact or word_start or sub

    if not candidates:
        return None, f"{what} «{query}» не найден"
    names = ", ".join(it["name"] for it in candidates[:5])
    more = "…" if len(candidates) > 5 else ""
    return None, f"{what} «{query}» неоднозначно: {names}{more}"


def parse_date(text: str, today: date):
    """Понимает: 25.12, 25.12.2026, 25.12.26, 2026-12-25, +3 (дней), +3д, +2н (недели),
    сегодня, завтра. Дата без года в прошлом переносится на следующий год."""
    t = _norm(text)
    if t in ("сегодня", "today"):
        return today
    if t in ("завтра", "tomorrow"):
        return today + timedelta(days=1)

    m = re.fullmatch(r"\+(\d+)\s*(д|d|н|w)?", t)
    if m:
        n = int(m.group(1))
        unit = m.group(2) or "д"
        return today + timedelta(days=n * (7 if unit in ("н", "w") else 1))

    m = re.fullmatch(r"(\d{4})-(\d{1,2})-(\d{1,2})", t)
    if m:
        return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))

    m = re.fullmatch(r"(\d{1,2})\.(\d{1,2})(?:\.(\d{2}|\d{4}))?", t)
    if m:
        d, mo = int(m.group(1)), int(m.group(2))
        if m.group(3):
            y = int(m.group(3))
            if y < 100:
                y += 2000
            return date(y, mo, d)
        result = date(today.year, mo, d)
        if result < today:
            result = date(today.year + 1, mo, d)
        return result

    raise ValueError(f"не понял дату «{text}»")


def parse_date_safe(text: str, today: date):
    """То же, что parse_date, но несуществующая дата (31.02) даёт понятную ошибку."""
    try:
        return parse_date(text, today)
    except ValueError as e:
        if "не понял" in str(e):
            raise
        raise ValueError(f"такой даты нет: «{text}»") from None


def _parse_ref(value: str, prev_index):
    """'412' или '#412' -> существующая задача; '^' -> предыдущая строка ввода."""
    v = value.strip()
    if v == "^":
        if prev_index is None:
            raise ValueError("«^» в первой строке: ссылаться не на что")
        return Ref("line", prev_index)
    v = v.lstrip("#")
    if v.isdigit():
        return Ref("existing", int(v))
    raise ValueError(f"не понял ссылку на задачу «{value}» (нужен номер, #номер или ^)")


def _indent_of(line: str) -> int:
    expanded = line.replace("\t", "  ")
    return len(expanded) - len(expanded.lstrip(" "))


def parse(text: str, meta: dict, today: date | None = None) -> list:
    """Разбирает весь введённый текст.

    meta = {"users": [...], "types": [...], "priorities": [...]}, элементы вида {"id", "name", ...}.
    """
    today = today or date.today()
    tasks: list[ParsedTask] = []
    stack = []  # (indent, index) открытых родителей по отступам

    for line_no, raw in enumerate(text.splitlines(), start=1):
        if not raw.strip() or raw.strip().startswith("//"):
            continue

        task = ParsedTask(line_no=line_no, indent=_indent_of(raw))
        index = len(tasks)
        prev_index = index - 1 if index > 0 else None

        # Описание: всё после " // "
        body = raw.strip()
        if " // " in body:
            body, task.description = body.split(" // ", 1)
            task.description = task.description.strip()

        # Строка "#412" (можно с " // комментарием") — ссылка на существующую задачу.
        # Её можно сделать родителем через отступ или целью для «после:^».
        m = re.fullmatch(r"#(\d+)", body.strip())
        if m:
            task.existing_id = int(m.group(1))
            task.subject = task.description
            task.description = ""
            while stack and stack[-1][0] >= task.indent:
                stack.pop()
            stack.append((task.indent, index))
            tasks.append(task)
            continue

        subject_words = []
        for token in body.split():
            try:
                if token.startswith("@") and len(token) > 1:
                    task.assignee, err = find_one(token[1:], meta.get("users", []), "исполнитель")
                    if err:
                        task.errors.append(err)
                    continue

                if token.startswith("!") and len(token) > 1:
                    q = _norm(token[1:])
                    # Пробуем сам запрос, затем синонимы из его группы (выс -> high).
                    tries = [q] + next((g for g in PRIORITY_GROUPS
                                        if any(w.startswith(q) or q.startswith(w) for w in g)), [])
                    for attempt in tries:
                        task.priority, err = find_one(attempt, meta.get("priorities", []), "приоритет", ())
                        if task.priority:
                            break
                    if not task.priority:
                        task.errors.append(f"приоритет «{token[1:]}» не найден")
                    continue

                if ":" in token:
                    key, value = token.split(":", 1)
                    key = _norm(key)
                    if key in KEY_DUE:
                        task.due = parse_date_safe(value, today)
                        continue
                    if key in KEY_START:
                        task.start = parse_date_safe(value, today)
                        continue
                    if key in KEY_TYPE:
                        task.type, err = find_one(value, meta.get("types", []), "тип", ())
                        if err:
                            task.errors.append(err)
                        continue
                    if key in KEY_AFTER:
                        for part in value.split(","):
                            if part:
                                task.follows.append(_parse_ref(part, prev_index))
                        continue
                    if key in KEY_PARENT:
                        task.parent = _parse_ref(value, prev_index)
                        continue
                    # Неизвестный ключ: это обычное слово темы, например «Итог:».
            except ValueError as e:
                task.errors.append(str(e))
                continue

            subject_words.append(token)

        task.subject = " ".join(subject_words)
        if not task.subject:
            task.errors.append("нет темы задачи")

        # Родитель по отступу (если не задан явно через род:)
        while stack and stack[-1][0] >= task.indent:
            stack.pop()
        if task.parent is None and stack:
            task.parent = Ref("line", stack[-1][1])
        stack.append((task.indent, index))

        if task.start and task.due and task.start > task.due:
            task.errors.append("дата начала позже срока")

        tasks.append(task)

    return tasks
