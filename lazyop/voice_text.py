"""Текст после распознавания речи: знаки препинания, сказанные вслух, и словарь слов.

Основа — voice_text.py из pcb2step_converter v2.9. join(text, left, words, line) -> (сколько стереть слева, что вставить);
left — текст поля слева от курсора: от него зависят пробел и заглавная буква. words — «Мои слова» из настроек
[{"write": "Discharge Panel", "heard": ["дисчардж панель"]}], они важнее встроенных TERMS. line — поле в одну строку
(название, поиск): без переносов и без точки, которую модель ставит в конце сама.
"""

import re

TERMS = """
асси, айсай, ассай, ассей, асай, asi, assi = ASSI
симукс, симокс, симункс, cmox, cimux, simux, symux, simonx, cmux = CMUX
вцду, vcdu = VCDU
вцу, vcu = VCU
бспд, bspd = BSPD
асб, asb = ASB
брейк лайт, brake light = Brake Light
стм, stm = STM
стм 32, stm 32 = STM32
вдд, vdd = VDD
вcc, всс, vss = VSS
гнд, gnd = GND
лдо, ldo = LDO
кан хай, can hi, can high, kan hi = CAN High
кан лоу, can lo, can low, kan low = CAN Low
кан, can = CAN
усб, usb = USB
юарт, уарт, uart = UART
спи, spi = SPI
мгтф = МГТФ
дрц, дрси, drc = DRC
ерц, erc = ERC
пи си би, писиби, pcb = PCB
ди си ди си, диси диси, dcdc, dc dc, dc-dc = DC-DC
в альтиум, вальтиум, вальтим, valtium = в Altium
альтиум, altium = Altium
гербер, кербер, gerber, kerber = Gerber
стэп, step = STEP
гитхаб, github = GitHub
виа, via = via
термал пад, термал пэд, thermal pad = thermal pad
нет лейбл, нетлейбл, net label = net label
солдер маск, solder mask = Solder Mask
шокография, широкография = шелкография
нанофорат, нанофорад, нанофарат, нанофорада, нанофората = нанофарад
"""

# знак -> как его произносят. «Точка с запятой» раньше «точки»: длинные варианты проверяются первыми
SIGNS = [
    (";", "точка с запятой"), ("?", "знак вопроса|вопросительный знак"), ("!", "восклицательный знак"),
    ("\n\n", "новый абзац|с нового абзаца"), ("\n", "новая строка|с новой строки"),
    ("(", "открыть скобку|скобка открывается|открывающая скобка"),
    (")", "закрыть скобку|скобка закрывается|закрывающая скобка"),
    (":", "двоеточие"), (",", "запятая"), ("—", "тире"), ("-", "дефис"), ("/", "слэш|слеш|дробь"),
    (".", "точка"),
]
# «контрольная точка», «точка подключения» — это слово, а не знак
POINT_BEFORE = ("контрольная|тестовая|опорная|нулевая|общая|средняя|рабочая|крайняя|паяная|каждая|любая|одна|эта|та|"
                "первая|вторая|третья|последняя|следующая|вся|моя|ваша|наша|главная|начальная|конечная")
POINT_AFTER = "подключения|соединения|пайки|доступа|зрения|отсчёта|отсчета|измерения|привязки|росы|плавления|заземления"

_SIGN = {n: sign for sign, names in SIGNS for n in names.split("|")}
# сказанный знак вместе с пробелами и знаками, которые модель сама поставила вокруг него
_SIGN_RX = re.compile(r"[ \t]*[.,:;!?…—]*[ \t]*(?<!\w)(%s)(?!\w)[ \t]*[.,:;!?…]*"
                      % "|".join(sorted(_SIGN, key=len, reverse=True)), re.I)


def terms():
    """Встроенные: [(как слышится, как писать)]."""
    out = []
    for row in TERMS.strip().splitlines():
        a, b = row.split("=", 1)
        out += [(v.strip(), b.strip()) for v in a.split(",") if v.strip()]
    return out


def _key(s):
    """Для сравнения: без регистра, «ё» и знаков, которые модель расставляет сама."""
    s = re.sub(r"[.,:;!?…«»\"]+(?=\s|$)|(?<!\S)[«\"]+", "", str(s).lower().replace("ё", "е"))
    return re.sub(r"[\s-]+", " ", s).strip()


def clean_words(words):
    """Список «Моих слов» без пустого, лишнего и повторов."""
    out = []
    for w in words if isinstance(words, list) else []:
        if not isinstance(w, dict):
            continue
        write = re.sub(r"\s+", " ", str(w.get("write") or "")).strip()[:120]
        heard, seen = [], set()
        for h in w.get("heard") or []:
            h = re.sub(r"\s+", " ", str(h)).strip(" .,:;!?…")[:120]
            if h and _key(h) and _key(h) not in seen:
                seen.add(_key(h))
                heard.append(h)
        if write and heard:
            out.append({"write": write, "heard": heard[:20]})
    return out[:500]


def _near(a, b, limit):
    """Отличаются не больше чем на limit букв (замена, пропуск, лишняя)."""
    if abs(len(a) - len(b)) > limit:
        return False
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        old, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            old, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, old + (x != y))
    return row[-1] <= limit


def apply_near(text, words):
    """Свои длинные слова (от 10 букв): внутри фразы модель слышит их чуть иначе, чем отдельно, и с окончаниями.
    Допускаем одну ошибку на каждые 7 букв, первая буква — та же."""
    flat = lambda s: _key(s).replace(" ", "").replace("э", "е")
    keys = [(flat(h), len(_key(h).split(" ")), w["write"]) for w in words for h in w["heard"] if len(flat(h)) >= 10]
    parts = re.split(r"([^\w]+)", text)   # слова на чётных местах, между ними пробелы и знаки
    i, out = 0, []
    while i < len(parts):
        for key, n, write in sorted(keys, key=lambda k: -len(k[0])) if i % 2 == 0 and parts[i] else []:
            hit = next((m for m in {n, n + 1, max(1, n - 1)} if i + 2 * m - 1 <= len(parts)
                        and all(re.fullmatch(r"[\s-]+", g) for g in parts[i + 1:i + 2 * m - 2:2])
                        and parts[i][:1].lower().replace("э", "е") == key[0]
                        and _near(flat("".join(parts[i:i + 2 * m - 1])), key, len(key) // 7)), 0)
            if hit:
                out.append(write)
                i += 2 * hit - 1
                break
        else:
            out.append(parts[i])
            i += 1
    return "".join(out)


def apply_terms(text, words=()):
    rules = {_key(a): b for a, b in terms()}
    for w in words:                           # свои слова затирают встроенные с тем же звучанием
        rules[_key(w["write"])] = w["write"]  # и сами пишутся так, как вы ввели (регистр)
    for w in words:
        for h in w["heard"]:
            rules[_key(h)] = w["write"]
    # одно выражение на все правила, длинные впереди: «стм 32» раньше «стм»
    alt = "|".join(r"[\s-]*".join(re.escape(p).replace("е", "[её]") for p in k.split(" "))
                   for k in sorted(rules, key=len, reverse=True) if k)
    joined = {k.replace(" ", ""): v for k, v in rules.items()}
    return re.sub(r"(?<![\w.])(?:%s)(?!\w|\.\w)" % alt,
                  lambda m: joined.get(_key(m.group(0)).replace(" ", ""), m.group(0)), apply_near(text, words), flags=re.I)


def apply_signs(text):
    # числа: «3 точка 3» -> 3.3; «0 запятая 6» -> 0,6
    text = re.sub(r"(\d) точка (\d)", r"\1.\2", text, flags=re.I)
    text = re.sub(r"(\d) запятая (\d)", r"\1,\2", text, flags=re.I)

    def put(m):
        sign = _SIGN[m.group(1).lower()]
        if sign == "." and (re.search(r"(?<!\w)(?:%s) $" % POINT_BEFORE, text[:m.start(1)], re.I)
                            or re.match(r" (?:%s)(?!\w)" % POINT_AFTER, text[m.end(1):], re.I)):
            return m.group(0)
        own = ""
        if sign in "\n\n(":                   # «…первый. Новая строка» — точку модели оставить
            own = re.match(r"[ \t]*([.:;!?…]?)", m.group(0)).group(1)
        # модель закончила предложение, а сказана запятая: продолжаем со строчной
        low = "\x03" if sign == ":" or sign in ",;—-/" and re.search(r"[.!?]", m.group(0)) else ""
        return "%s\x02%s\x02%s" % (own, sign, low)
    text = _spaces(_SIGN_RX.sub(put, text))
    text = re.sub(r"\x03(\s*)([А-ЯЁ])(?=[а-яё]*(?!\w))", lambda m: m.group(1) + m.group(2).lower(), text)
    return re.sub(r"[ \t]+\n", "\n", text.replace("\x03", ""))


def _spaces(text):
    """\x02знак\x02 -> знак с правильными пробелами."""
    text = re.sub(r"\s*\x02([.,:;!?)])\x02(\x03?)\s*", r"\1 \2", text)
    text = re.sub(r"\s*\x02—\x02(\x03?)\s*", r" — \1", text)
    text = re.sub(r"\s*\x02([-/])\x02(\x03?)\s*", r"\1\2", text)
    text = re.sub(r"\s*\x02\(\x02\s*", " (", text)
    text = re.sub(r"[ \t]*\x02(\n+)\x02[ \t]*", r"\1", text)
    text = re.sub(r"[ \t]+([.,:;!?)])", r"\1", text)
    text = re.sub(r"\([ \t]+", "(", text)
    return re.sub(r"[ \t]{2,}", " ", text)


def _capitals(text, left):
    """Заглавные после точки. Слово с заглавной посреди предложения не трогаем: это может быть имя."""
    s = left.rstrip(" \t")
    start = not s or s[-1] in ".!?\n"
    dot, out = bool(s) and s[-1] in ".!?", []
    for ch in text:
        if start and ch.isalpha():
            ch, start = ch.upper(), False
        elif start and ch.isdigit():
            start = False
        out.append(ch)
        if ch == "\n" or ch.isspace() and dot:   # точка внутри числа или имени файла — не конец предложения
            start = True
        dot = ch in ".!?"
    return "".join(out)


def join(text, left="", words=(), line=False):
    """(сколько символов убрать слева от курсора, что вставить). Убираются пробелы и знак, который модель
    поставила в конце прошлого куска, если следующий начинается со сказанного знака."""
    new = process(text, left, words)
    if line:
        new = re.sub(r"\s*\n\s*", " ", new).rstrip()
        if new.endswith(".") and not new.endswith(".."):
            new = new[:-1]
    if not re.match(r"[.,:;!?]", new):
        return 0, new
    tail = re.search(r"[ \t]*[.,:;…]?[ \t]*$", left).group(0)
    return len(tail), new


def process(text, left="", words=()):
    text = re.sub(r"\s+", " ", text or "").strip()
    if not text:
        return ""
    text = apply_signs(text)
    text = apply_terms(text, words)
    text = re.sub(r"(\d) ?ом(?!\w)", r"\1 Ом", text)
    text = text.strip(" \t")
    if left.rstrip(" \t")[-1:] not in tuple("\n.!?…") + ("",):   # продолжаем начатое предложение
        text = re.sub(r"^[А-ЯЁ](?=[а-яё]*(?!\w))", lambda m: m.group(0).lower(), text)
    text = _capitals(text, left)
    if left and not left[-1].isspace() and left[-1] not in "(/«" and not re.match(r"[.,:;!?)\n/-]", text):
        text = " " + text
    return text
