// Окно «О проекте» слева над списком задач (1.17.0, просьба пользователя): статистика, отбор типов для списка слева
// и мини-окно с задачами раздела статистики. Поле плиток отбор не трогает. Файл подключается до скрипта board.html;
// его S, overdueDays, select, renderTree и прочее нужны только во время вызова, при загрузке файла DOM не читается.

// ---------- чистый расчёт (тест — tests/test_info.py) ----------
// items — задачи проекта, types — типы из meta (их порядок), overdueOf(it) → дней просрочки или 0. Черновики не считаются.
// «Открыто» — не закрыто и не просрочено: closed + open + overdue === total.
function infoStats(items, types, overdueOf) {
  const byType = new Map(types.map(t => [t.id, { id: t.id, name: t.name, color: t.color, total: 0, closed: 0 }]));
  const byStatus = new Map();
  const out = { total: 0, closed: 0, open: 0, overdue: 0 };
  for (const it of items) {
    if (it.draft) continue;
    const closed = !!it.status.closed;
    out.total++;
    out[closed ? "closed" : overdueOf(it) ? "overdue" : "open"]++;
    let t = byType.get(it.type.id);
    if (!t) byType.set(it.type.id, t = { id: it.type.id, name: it.type.name, color: it.type.color, total: 0, closed: 0 });
    t.total++;
    if (closed) t.closed++;
    let s = byStatus.get(it.status.name);
    if (!s) byStatus.set(it.status.name, s = { name: it.status.name, closed, n: 0 });
    s.n++;
  }
  out.types = [...byType.values()];
  out.statuses = [...byStatus.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "ru"));
  return out;
}
// % закрытых: 100 — только когда закрыто всё
const infoPct = (closed, total) => !total ? 0 : closed === total ? 100 : Math.min(99, Math.round(closed * 100 / total));
// Дуги кольца «Скруглённые дуги»: values — числа разделов по порядку → на каждый null (ноль) или { start, span, from, to, full }.
// Углы в градусах от верха по часовой. span — доля раздела (сумма 360), from…to — сама линия: короче на круглый конец
// и половину зазора с каждой стороны. Маленькому разделу отдаётся минимум (кружок и зазор), разница берётся у больших.
const ARC_CAP = 13 / 2 / 46 * 180 / Math.PI, ARC_GAP = 4;
function infoArcs(values) {
  const live = values.map((v, i) => i).filter(i => values[i] > 0), min = 2 * ARC_CAP + ARC_GAP, small = new Set();
  const out = values.map(() => null);
  if (live.length === 1) out[live[0]] = { start: 0, span: 360, from: 0, to: 360, full: true };
  if (live.length < 2) return out;
  let free, sum;
  const share = i => values[i] * free / sum;
  for (let again = true; again;) {
    free = 360 - min * small.size;
    sum = live.reduce((n, i) => n + (small.has(i) ? 0 : values[i]), 0);
    const low = live.filter(i => !small.has(i) && share(i) < min);
    low.forEach(i => small.add(i));
    again = low.length > 0;
  }
  let at = 0;
  for (const i of live) {
    const span = small.has(i) ? min : share(i), pad = ARC_CAP + ARC_GAP / 2;
    out[i] = { start: at, span, from: at + pad, to: at + Math.max(span - pad, pad + 0.1), full: false };
    at += span;
  }
  return out;
}
// Строки списка слева: порядок обхода прежний, скрытая задача пропускается, а её вложенные остаются;
// отступ считается только по показанным предкам. → [{ id, depth }]
function infoTreeRows(roots, kidsOf, isHidden) {
  const out = [];
  const add = (id, depth) => {
    const hidden = isHidden(id);
    if (!hidden) out.push({ id, depth });
    for (const c of kidsOf(id)) add(c, depth + (hidden ? 0 : 1));
  };
  for (const r of roots) add(r, 0);
  return out;
}

// Входит ли задача в раздел статистики. sec — "all" | "closed" | "open" | "overdue" | "type:<id>" | "status:<имя>";
// sub — то же отборное "all" | "closed" | "open" | "overdue" внутри раздела (переключатель у типа). Черновиков нет.
function infoMatch(sec, sub, overdueOf) {
  const state = it => it.status.closed ? "closed" : overdueOf(it) ? "overdue" : "open";
  const cut = sec.indexOf(":"), kind = cut < 0 ? sec : sec.slice(0, cut), key = sec.slice(cut + 1);
  return it => !it.draft && (!sub || sub === "all" || state(it) === sub) &&
    (kind === "type" ? String(it.type.id) === key : kind === "status" ? it.status.name === key : kind === "all" || state(it) === kind);
}
// Дерево мини-окна: строго только подходящие задачи (решение пользователя). Предок не из раздела пропускается, а его
// вложенные встают на его место уровнем выше.
// match(it) — входит ли; sort(parent, ids) — порядок соседей (ids можно менять на месте), верхний уровень — parent 0.
// → [{ ...задача, kids }]
function infoTree(items, match, sort) {
  const by = new Map();
  for (const it of items) if (!it.draft) by.set(it.id, it);
  const kids = new Map();
  for (const it of by.values()) {
    const p = it.parent && by.has(it.parent) ? it.parent : 0;
    if (!kids.has(p)) kids.set(p, []);
    kids.get(p).push(it.id);
  }
  const build = pid => sort(pid, [...(kids.get(pid) || [])]).flatMap(id => {
    const it = by.get(id), sub = build(id);
    return match(it) ? [{ ...it, kids: sub }] : sub;
  });
  return build(0);
}
// Дерево задач карточками — общее для мини-окон статистики и окна «Просмотр задач» человека (people.js).
// o: dim(n) — бледная строка без подробностей; attrs(n) — атрибуты карточки; title(n); tags(n) — метки справа; cls(n) — ещё классы.
function pwTreeHtml(nodes, o) {
  return `<div class="pw-tree">${nodes.map(n => {
    const dim = o.dim(n), od = n.status?.name && n.type?.name && !n.draft ? overdueDays(n) : 0;
    const sub = dim ? "" : [n.draft ? "черновик" : "#" + n.id, n.type.name, n.draft ? "" : n.status.name, datesText(n)].filter(Boolean).map(esc).join(" · ");
    return `<div class="pw-node"><div class="pw-it${dim ? " dim" : ""}${n.kids.length ? " par" : ""}${o.cls?.(n) || ""}" ${o.attrs(n)} style="--tc:${esc(n.type?.color || "#8a94a3")}"` +
      ` title="${o.title(n)}">` +
      `<span class="n"><b>${esc(n.subject)}</b>${sub ? `<span class="sub">${sub}${n.unsaved ? ' · <span class="uns">не сохранено</span>' : ""}</span>` : ""}` +
      (od ? `<span class="sub od">просрочена на ${od} ${plural(od, "день", "дня", "дней")}</span>` : "") + `</span>${o.tags?.(n) || ""}</div>` +
      (n.kids.length ? pwTreeHtml(n.kids, o) : "") + `</div>`;
  }).join("")}</div>`;
}

// ---------- окно ----------
const InfoBox = (() => {
  const CHARTS = ["ring", "types", "status"];
  const EYE = `<path d="M1.5 8S4 3.7 8 3.7 14.5 8 14.5 8 12 12.3 8 12.3 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>`;
  const TITLE = "О проекте: статистика и отбор списка";
  let open = false, chart = "ring", hide = new Set(), over = [], stats = null;
  let win = null;   // мини-окно: { sec, sub, pid, el, body, title }
  const NAMES = { all: "Все задачи", closed: "Закрыто", open: "Открыто", overdue: "Просрочено" };

  const put = (el, html) => { if (el._html !== html) { el.innerHTML = html; el._html = html; } };
  const types = () => stats?.types || [];

  // Точка дуги: угол в градусах от верха по часовой, поле 120×120, центр 60, радиус 46
  const point = a => `${(60 + 46 * Math.sin(a * Math.PI / 180)).toFixed(3)} ${(60 - 46 * Math.cos(a * Math.PI / 180)).toFixed(3)}`;
  function ringHtml(s) {
    const parts = [["c-done", "closed"], ["c-open", "open"], ["c-over", "overdue"]];
    const segs = infoArcs([s.closed, s.open, s.overdue]).map((a, i) => {
      if (!a) return "";
      const [cls, sec] = parts[i], attr = `class="${cls}" data-sec="${sec}"`;
      return a.full ? `<circle ${attr} cx="60" cy="60" r="46"/>`
        : `<path ${attr} d="M${point(a.from)}A46 46 0 ${a.to - a.from > 180 ? 1 : 0} 1 ${point(a.to)}"/>`;
    }).join("");
    const row = (cls, sec, name, n) => `<button type="button" class="ipick" data-sec="${sec}"${n ? ` title="${name}: показать задачи"` : " disabled"}>` +
      `<i class="${cls}"></i><span>${name}</span><b>${n}</b></button>`;
    return `<div class="iring"><svg viewBox="0 0 120 120" role="img" aria-label="Закрыто ${infoPct(s.closed, s.total)}%">` +
      segs + `<text x="60" y="60">${infoPct(s.closed, s.total)}%</text></svg>` +
      `<div class="ileg">${row("c-done", "closed", "Закрыто", s.closed)}${row("c-open", "open", "Открыто", s.open)}${row("c-over", "overdue", "Просрочено", s.overdue)}` +
      `<button type="button" class="ipick all" data-sec="all" title="Показать все задачи"><span>Всего ${s.total}</span></button></div></div>`;
  }
  const barHtml = (sec, n, name, value, share, cls, title) =>
    `<button type="button" class="ibar ipick" data-sec="${esc(sec)}" title="${esc(title)}"${n ? "" : " disabled"}><span class="t"><span class="n">${esc(name)}</span>` +
    `<span class="v">${value}</span></span><span class="track"><i class="${cls}" style="width:${share}%"></i></span></button>`;
  function chartHtml(s) {
    if (chart === "types")
      return s.types.map(t => barHtml("type:" + t.id, t.total, t.name, `${t.closed} из ${t.total}`, t.total ? t.closed * 100 / t.total : 0, "c-done",
        `${t.name}: закрыто ${t.closed} из ${t.total}`)).join("");
    if (chart === "status") {
      const max = s.statuses[0].n;
      return s.statuses.map(x => barHtml("status:" + x.name, x.n, x.name, x.n, x.n * 100 / max, x.closed ? "c-done" : "c-open",
        `${x.name}: ${x.n} из ${s.total}`)).join("");
    }
    return ringHtml(s);
  }
  function typesHtml(s) {
    const rows = s.types.map(t => {
      const off = hide.has(t.id), label = `${off ? "Показать" : "Скрыть"} в списке: ${t.name}`, full = `всего ${t.total}, закрыто ${t.closed}`;
      return `<div class="itype${off ? " off" : ""}" style="--tc:${esc(t.color || "#888")}" title="${esc(t.name)}: ${full}">` +
        `<button type="button" class="ipick iopen" data-sec="type:${t.id}"${t.total ? ` title="${esc(t.name)}: ${full} — показать задачи"` : " disabled"}>` +
        `<i></i><span class="n">${esc(t.name)}</span><span class="v"><span class="long">${full}</span><span class="short">${t.closed}/${t.total}</span></span></button>` +
        `<button type="button" class="eye" data-t="${t.id}" aria-pressed="${off}" aria-label="${esc(label)}" title="${esc(label)}">` +
        `<svg viewBox="0 0 16 16">${EYE}${off ? '<path d="M2.2 13.8L13.8 2.2"/>' : ""}</svg></button></div>`;
    }).join("");
    return rows + (s.types.some(t => hide.has(t.id)) ? `<button type="button" class="iall" data-infoall>Показать все</button>` : "");
  }

  // html окна меняется целиком — фокус с клавиатуры возвращаем на ту же кнопку
  function putKeep(el, html) {
    const a = el.contains(document.activeElement) ? document.activeElement : null;
    const key = a && ["sec", "t", "go", "sub"].find(k => a.dataset[k] !== undefined), val = key && a.dataset[key];
    put(el, html);
    if (key && !a.isConnected) el.querySelector(`[data-${key}="${CSS.escape(val)}"]`)?.focus({ preventScroll: true });
  }

  // ---------- мини-окно со списком задач раздела ----------
  function secName(sec) {
    if (NAMES[sec]) return NAMES[sec];
    if (sec.startsWith("type:")) return types().find(t => "type:" + t.id === sec)?.name || "Тип";
    return sec.slice(sec.indexOf(":") + 1);
  }
  const TREE = {
    dim: () => false,
    attrs: n => `data-go="${n.id}" role="button" tabindex="0"`,
    cls: n => n.status.closed ? " closed" : "",
    title: n => `#${n.id} — показать на ${mapName}` + (S.items.has(n.parent) ? `\nВнутри: ${esc(S.items.get(n.parent).subject)}` : ""),
  };
  function drawList() {
    if (!win) return;
    if (!open || !stats || win.pid !== projectSel.value) return closeList();
    const items = [...S.items.values()], count = sub => items.filter(infoMatch(win.sec, sub, overdueDays)).length;
    const n = count(win.sub), match = infoMatch(win.sec, win.sub, overdueDays);
    putKeep(win.title, `${esc(secName(win.sec))} <span class="muted">${n}</span>`);
    const tabs = !win.sec.startsWith("type:") ? "" : `<div class="iw-tabs" role="group" aria-label="Какие задачи типа показать">` +
      ["all", "closed", "open", "overdue"].map(k => {
        const n = count(k);
        return `<button type="button" data-sub="${k}" aria-pressed="${win.sub === k}"${n || win.sub === k ? "" : " disabled"}>${k === "all" ? "Все" : NAMES[k]} ${n}</button>`;
      }).join("") + `</div>`;
    const top = win.body.scrollTop, was = win.body._html;
    putKeep(win.tabs, tabs);
    // Порядок соседей — как в списке слева (sortKids), но с закрытыми и скрытыми на поле
    putKeep(win.body, n ? pwTreeHtml(infoTree(items, match, sortKids), TREE) : '<p class="muted pw-none">Задач не осталось.</p>');
    if (was !== win.body._html) win.body.scrollTop = top;
    // Подсветка выделенной — мимо html: иначе каждый щелчок переписывал бы весь список
    win.body.querySelector(".sel")?.classList.remove("sel");
    win.body.querySelector(`[data-go="${S.sel}"]`)?.classList.add("sel");
  }
  // Поставить окно так, чтобы целиком было в пределах окна приложения
  function moveWin(left, top) {
    const el = win.el;
    el.style.left = Math.max(6, Math.min(left, innerWidth - el.offsetWidth - 6)) + "px";
    el.style.top = Math.max(6, Math.min(top, innerHeight - el.offsetHeight - 6)) + "px";
  }
  function closeList() {
    if (!win) return false;
    win.el.remove();
    win = null;
    return true;
  }
  function openList(sec, from) {
    if (win?.sec === sec) return void closeList();
    const level = from.getBoundingClientRect().top;
    if (!win) {
      const el = document.createElement("div");
      el.className = "pwin info-list";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-label", "Задачи раздела");
      el.innerHTML = `<div class="pw-head"><span class="t"></span><button type="button" class="pw-x" title="Закрыть" aria-label="Закрыть">×</button></div>` +
        `<div class="iw-top"></div><div class="pw-body"></div>`;
      document.body.appendChild(el);
      win = { el, title: el.querySelector(".t"), tabs: el.querySelector(".iw-top"), body: el.querySelector(".pw-body") };
      el.querySelector(".pw-x").onclick = closeList;
      el.querySelector(".pw-head").addEventListener("mousedown", e => {
        if (e.button !== 0 || e.target.closest("button")) return;
        e.preventDefault();
        const dx = e.clientX - el.offsetLeft, dy = e.clientY - el.offsetTop;
        const move = m => { if (win) moveWin(m.clientX - dx, m.clientY - dy); };
        const up = () => { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); };
        document.addEventListener("mousemove", move);
        document.addEventListener("mouseup", up);
      });
      el.addEventListener("keydown", e => {
        const go = (e.key === "Enter" || e.key === " ") && e.target.closest("[data-go]");
        if (go) { e.preventDefault(); goItem(+go.dataset.go); }
      });
      el.addEventListener("click", e => {
        const sub = e.target.closest("[data-sub]"), go = e.target.closest("[data-go]");
        if (sub) { win.sub = sub.dataset.sub; win.body.scrollTop = 0; drawList(); }
        else if (go) goItem(+go.dataset.go);
      });
    }
    win.sec = sec;
    win.sub = "all";
    win.pid = projectSel.value;
    drawList();
    win.body.scrollTop = 0;
    // В диаграмме Ганта список не сбоку от окна «О проекте»: мини-окно — у правого края поля, под полосой
    if (S.gantt) moveWin($("#panel").getBoundingClientRect().left - win.el.offsetWidth - 14, $("#info").getBoundingClientRect().bottom + 6);
    else moveWin($("#side").getBoundingClientRect().right + 8, level);
  }
  function goItem(id) {
    const it = S.items.get(id);
    if (!it) return;
    if (it.status.closed && !S.showClosed) {
      S.showClosed = true;
      $("#showClosed").checked = true;
      toast("Включён показ закрытых задач");
    }
    select(id, true);
    revealItem(id);
    uncover(id);
  }
  // Плитка, к которой прокрутили, не должна оказаться под мини-окном. Считаем, где она встанет (как scrollToItem),
  // и при наложении сдвигаем поле, а если места нет — отодвигаем окно на список слева, чуть сузив, если не влезает; только при узкой колонке — правее плитки.
  // Ширину обратно не меняем: сдвинувшись один раз, окно стоит на месте, пока по строкам щёлкают подряд.
  function uncover(id) {
    const b = S.boxes.get(id), wrap = $("#wrap");
    if (!win || !b) return;
    const z = S.zoom, wr = wrap.getBoundingClientRect(), clamp = (v, max) => Math.max(0, Math.min(v, max));
    // Рамка шире поля: по середине её шапка осталась бы за краем — показываем с левого края (после прокрутки revealItem)
    const wide = b.w * z > wrap.clientWidth;
    const sl = clamp(wide ? b.x * z - 20 : b.x * z - wrap.clientWidth / 2 + b.w * z / 2, wrap.scrollWidth - wrap.clientWidth);
    const st = clamp(b.y * z - wrap.clientHeight / 3, wrap.scrollHeight - wrap.clientHeight);
    const slide = left => setTimeout(() => wrap.scrollTo({ left, top: st, behavior: "smooth" }), 90);
    const x = wr.left + b.x * z - sl, y = wr.top + b.y * z - st;
    const w = Math.min(b.w * z, 260), h = Math.min(b.h * z, 120);   // у рамки важна шапка
    const r = win.el.getBoundingClientRect();
    const hit = x => !(r.right <= x || r.left >= x + w || r.bottom <= y || r.top >= y + h);
    if (!hit(x)) { if (wide) slide(sl); return; }
    // Сначала двигаем поле, а не окно: плитка встаёт справа или слева от него
    for (const at of [r.right + 12, r.left - 12 - w]) {
      const s2 = clamp(wr.left + b.x * z - at, wrap.scrollWidth - wrap.clientWidth), x2 = wr.left + b.x * z - s2;
      if (!hit(x2) && x2 >= wr.left && x2 + w <= wr.left + wrap.clientWidth) return void slide(s2);
    }
    if (wide) slide(sl);
    if (6 + r.width + 6 <= x) return moveWin(6, r.top);
    if (x - 12 < 200 && x + w + 8 + r.width + 6 <= innerWidth) return moveWin(x + w + 8, r.top);
    win.el.style.width = Math.max(200, x - 12) + "px";
    moveWin(6, r.top);
  }

  // Значок в панели и, когда окно открыто, его содержимое. Вызывается из render()
  function update() {
    const items = [...S.items.values()].filter(it => !it.draft);
    over = items.filter(it => S.visible?.has(it.id) && overdueDays(it));
    const btn = $("#infoBtn"), badge = btn.querySelector("b"), mark = !open && over.length;
    badge.hidden = !mark;
    if (mark) badge.textContent = over.length;
    btn.title = TITLE + (mark ? `. Просрочено: ${over.length}` : "");
    btn.setAttribute("aria-label", btn.title);
    btn.setAttribute("aria-expanded", open);
    $("#info").hidden = !open;
    stats = S.meta ? infoStats(items, S.meta.types || [], overdueDays) : null;
    if (!open) return void closeList();
    const empty = !stats ? ProjectPick.hint() : !stats.total ? "В проекте нет задач." : "";
    $("#infoEmpty").hidden = !empty;
    $("#infoEmpty").textContent = empty;
    const head = $("#info .ihead b");
    head.textContent = GanttProj.multi() ? `О проекте · Проектов: ${GanttProj.ids().length}` : "О проекте";
    $("#infoBody").hidden = !!empty;
    if (empty) return void closeList();
    putKeep($("#infoGraph"), chartHtml(stats));
    const ob = $("#overdueBtn");
    ob.hidden = !over.length;
    ob.textContent = `Просрочено: ${over.length}`;
    $("#infoNoOver").hidden = !!over.length;
    putKeep($("#infoTypes"), typesHtml(stats));
    drawList();
  }
  // Отбор изменился: перерисовываются только список и окно, поле плиток не трогаем
  function refresh() {
    if (S.meta) { renderTree(); markUnsaved(); }
    update();
  }
  function save() { localStorage.setItem("lazyop.infoHide", JSON.stringify([...hide])); }
  function showAll() { hide.clear(); save(); refresh(); }

  function init() {
    open = localStorage.getItem("lazyop.info") === "1";
    const saved = localStorage.getItem("lazyop.infoChart");
    if (CHARTS.includes(saved)) chart = saved;
    try { hide = new Set(JSON.parse(localStorage.getItem("lazyop.infoHide") || "[]")); } catch { hide = new Set(); }
    $("#infoChart").value = chart;
    $("#infoChart").onchange = e => {
      chart = e.target.value;
      localStorage.setItem("lazyop.infoChart", chart);
      if (!e.target.matches(":focus-visible")) e.target.blur();   // чтобы Ctrl+Z и другие клавиши схемы работали
      update();
    };
    $("#infoBtn").onclick = () => {
      open = !open;
      localStorage.setItem("lazyop.info", open ? "1" : "0");
      refresh();
    };
    $("#info").addEventListener("click", e => {
      const p = e.target.closest("[data-sec]");
      if (p) openList(p.dataset.sec, p);
    });
    projectSel.addEventListener("change", closeList);
    window.addEventListener("resize", () => { if (win) moveWin(win.el.offsetLeft, win.el.offsetTop); });
    $("#infoTypes").addEventListener("click", e => {
      if (e.target.closest("[data-infoall]")) return showAll();
      const b = e.target.closest("[data-t]");
      if (!b) return;
      const id = +b.dataset.t;
      if (!hide.delete(id)) hide.add(id);
      save();
      refresh();
    });
    $("#tree").addEventListener("click", e => { if (e.target.closest("[data-infoall]")) showAll(); });
    update();
  }

  return {
    init, update, closeList,
    // Отбор действует только при открытом окне
    hides: typeId => open && hide.has(typeId),
    // Что написать в списке, когда отбор убрал из него все строки
    emptyHtml: () => `<div class="empty">${types().length && types().every(t => hide.has(t.id)) ? "Все типы скрыты." : "Нет задач показанных типов."}<br>` +
      `<button type="button" class="iall" data-infoall>Показать все</button></div>`,
  };
})();
