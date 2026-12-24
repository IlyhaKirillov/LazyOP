"use strict";
// Диаграмма Ганта (адрес /gantt, 1.18.0). Страница та же, что у конструктора (board.html): панель справа, правки,
// история, поиск, люди — общие. Здесь только вместо плиток — полосы по строкам списка слева.
// Файл подключается до скрипта board.html; его S, select, render, putPart и прочее нужны только во время вызова.

// ---------- чистый расчёт (тест — tests/test_gantt.py) ----------
// Даты считаются номерами дней по UTC: часовой пояс и переход времени их не сдвигают.
const ganttDayNum = iso => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const ganttIso = n => new Date(n * 86400000).toISOString().slice(0, 10);
const ganttWeekday = n => (((n + 3) % 7) + 7) % 7;   // 0 — понедельник (1 января 1970 — четверг)
function ganttWeek(n) {   // номер недели по ISO 8601
  const thu = n - ganttWeekday(n) + 3;
  return Math.floor((thu - ganttDayNum(ganttIso(thu).slice(0, 4) + "-01-01")) / 7) + 1;
}
const GANTT_ZOOM = { days: 28, weeks: 10, months: 3.4, quarters: 1.25 };
const ganttKind = dayW => dayW >= 18 ? "days" : dayW >= 6 ? "weeks" : dayW >= 2 ? "months" : "quarters";
const ganttX = (day, from, dayW) => (day - from) * dayW;
const ganttDay = (x, from, dayW) => from + Math.floor(x / dayW);

// Диапазон диаграммы [from, to): все даты и «сегодня» с запасом под подписи, «сегодня» можно поставить в первой трети,
// поле шириной viewW занято целиком. keep — дни, которые сейчас на экране: их не отрезаем, чтобы прокрутка не прыгала.
function ganttRange(days, today, dayW, viewW, keep) {
  const min = Math.min(today, ...days), max = Math.max(today, ...days);
  let from = Math.min(min - Math.max(7, Math.ceil(90 / dayW)), today - Math.ceil(viewW / 3 / dayW));
  let to = Math.max(max + 1 + Math.max(14, Math.ceil(320 / dayW)), today + Math.ceil(viewW * 2 / 3 / dayW) + 1);
  if (keep) { from = Math.min(from, keep.a); to = Math.max(to, keep.b); }
  to = Math.max(to, from + Math.ceil(viewW / dayW));
  return { from, to };
}

const GANTT_MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const GANTT_MON = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const GANTT_WD = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"];
const GANTT_Q = ["I", "II", "III", "IV"];
// Отрезки шкалы [a, b) с подписями: key(день) меняется — начался новый отрезок
function ganttSegments(from, to, key, label) {
  const out = [];
  let a = from, k = key(from);
  for (let n = from + 1; n <= to; n++) {
    const next = n === to ? null : key(n);
    if (next === k) continue;
    out.push({ a, b: n, text: label(a) });
    a = n; k = next;
  }
  return out;
}
// Уровни шкалы сверху вниз; stick — подпись отрезка остаётся видна при прокрутке
function ganttScale(kind, from, to, dayW) {
  const y = n => +ganttIso(n).slice(0, 4), m = n => +ganttIso(n).slice(5, 7) - 1, d = n => +ganttIso(n).slice(8);
  const seg = (key, label, stick) => ({ stick: !!stick, cells: ganttSegments(from, to, key, label) });
  const ym = n => y(n) * 12 + m(n), week = n => n - ganttWeekday(n);
  if (kind === "days") return [
    seg(ym, n => `${GANTT_MONTHS[m(n)]} ${y(n)}`, true),
    seg(n => n, n => String(d(n))),
    seg(n => n, n => GANTT_WD[ganttWeekday(n)]),
  ];
  if (kind === "weeks") return [
    seg(ym, n => `${GANTT_MONTHS[m(n)]} ${y(n)}`, true),
    seg(week, n => "нед " + ganttWeek(n)),
    seg(week, n => String(d(week(n)))),   // число понедельника
  ];
  if (kind === "months") return [
    seg(y, n => String(y(n)), true),
    seg(ym, n => dayW * 30 >= 70 ? GANTT_MONTHS[m(n)] : GANTT_MON[m(n)]),
  ];
  return [
    seg(y, n => String(y(n)), true),
    seg(n => y(n) * 4 + Math.floor(m(n) / 3), n => GANTT_Q[Math.floor(m(n) / 3)] + " кв."),
    seg(ym, n => dayW * 30 >= 24 ? GANTT_MON[m(n)] : GANTT_MON[m(n)][0]),
  ];
}

// Что рисовать по датам задачи: полоса, ромб, квадрат у единственной даты или ничего. [a, b) — занятые дни
function ganttShape(start, due, milestone) {
  const s = start ? ganttDayNum(start) : null, e = due ? ganttDayNum(due) : null, one = s ?? e;
  if (one === null) return { shape: "none" };
  if (milestone) return { shape: "diamond", a: one, b: one + 1 };
  if (s !== null && e !== null) return { shape: "bar", a: Math.min(s, e), b: Math.max(s, e) + 1 };
  return { shape: s !== null ? "start" : "due", a: one, b: one + 1 };
}
// Реальный охват вложенных: derivedStart/derivedDue из OpenProject, а чего нет — по детям (вглубь)
function ganttSpan(id, get, kidsOf, memo = new Map()) {
  if (memo.has(id)) return memo.get(id);
  memo.set(id, null);   // кольцо родителей не зациклит
  const it = get(id);
  let a = it.derivedStart ? ganttDayNum(it.derivedStart) : null, b = it.derivedDue ? ganttDayNum(it.derivedDue) + 1 : null;
  if (a === null || b === null) {
    const lo = [], hi = [];
    for (const c of kidsOf(id)) {
      const k = get(c), sub = ganttSpan(c, get, kidsOf, memo);
      for (const iso of [k.start, k.due]) if (iso) { lo.push(ganttDayNum(iso)); hi.push(ganttDayNum(iso) + 1); }
      if (sub) { lo.push(sub.a); hi.push(sub.b); }
    }
    if (a === null && lo.length) a = Math.min(...lo);
    if (b === null && hi.length) b = Math.max(...hi);
  }
  const out = a === null && b === null ? null : { a: a ?? b - 1, b: b ?? a + 1 };
  memo.set(id, out);
  return out;
}
// Новые даты после перетаскивания на delta дней. mode: "move" — целиком, "l" / "r" — за левый или правый край.
// У задачи с одной датой пустой край задаёт вторую; окончание не раньше начала.
function ganttDrag(it, mode, delta) {
  const shift = iso => iso ? ganttIso(ganttDayNum(iso) + delta) : null;
  const { start, due, milestone } = it;
  if (milestone) { const d = shift(start || due); return { start: d, due: d }; }
  if (mode === "move" || (mode === "l" && !due) || (mode === "r" && !start)) return { start: shift(start), due: shift(due) };
  if (mode === "l") {
    const s = shift(start || due);
    return { start: s > due ? due : s, due };
  }
  const e = shift(due || start);
  return { start, due: e < start ? start : e };
}
// Стрелка «сначала → потом», как в OpenProject: сверху (если преемник выше — снизу) в начало полосы преемника.
// a, b — полосы предшественника и преемника { x, w, row }. → точки ломаной [x, y] из прямых отрезков.
// Преемник вплотную: из правого края вбок и сразу вниз (один угол). Дальше: из кромки у конца предшественника,
// горизонталь между строками, вертикаль к преемнику. trunk — у предшественника несколько стрелок: общий ствол.
// busy(x, r0, r1) — сколько чужих полос и подписей задевает вертикаль x в строках r0…r1: по нему выбирается, где горизонталь.
// Цвет числа на закрашенной части полосы: тёмный на светлом цвете типа, белый на тёмном
function ganttInk(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || "#888888");
  if (!m) return "#fff";
  const [r, g, b] = m.slice(1).map(x => parseInt(x, 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#1d1300" : "#fff";
}
function ganttPath(a, b, rowH, { trunk = false, busy = () => 0 } = {}) {
  const down = b.row > a.row, end = a.x + a.w;
  const tx = b.w <= 16 ? b.x + b.w / 2 : b.x + 6;
  const ex = a.w <= 16 ? a.x + a.w / 2 : end - 6;
  const ea = a.row * rowH + (down ? 23 : 9), eb = b.row * rowH + (down ? 9 : 23);   // кромки полос
  // (и при нескольких стрелках: соседние преемники получают одну и ту же вертикаль — это и есть общий ствол)
  if (b.x - end <= 16 && tx >= end + 3) return [[end, a.row * rowH + 16], [tx, a.row * rowH + 16], [tx, eb]];
  if (Math.abs(tx - ex) < 5) {   // почти друг под другом — одна вертикаль
    const x = Math.max(a.x + 1, Math.min(end - 1, tx));
    return [[x, ea], [x, eb]];
  }
  // Горизонталь — в промежутке у предшественника или у преемника: верх строки свободен от полос и подписей
  const gyA = (down ? a.row + 1 : a.row) * rowH + 1, gyB = (down ? b.row : b.row + 1) * rowH + 1;
  const lo = Math.min(a.row, b.row) + 1, hi = Math.max(a.row, b.row) - 1;
  const gy = gyA === gyB || trunk || busy(ex, lo, hi) <= busy(tx, lo, hi) ? gyB : gyA;
  return [[ex, ea], [ex, gy], [tx, gy], [tx, eb]];
}
// Ломаная со скруглёнными углами; радиус не больше половины соседних отрезков
function ganttRound(pts, r = 6) {
  const f = p => p[0].toFixed(1) + "," + p[1].toFixed(1);
  let d = "M" + f(pts[0]);
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i], p = pts[i - 1], n = pts[i + 1];
    const l1 = Math.hypot(x - p[0], y - p[1]), l2 = Math.hypot(n[0] - x, n[1] - y), k = Math.min(r, l1 / 2, l2 / 2);
    if (!(k > 0)) continue;
    d += " L" + f([x - (x - p[0]) * k / l1, y - (y - p[1]) * k / l1]) + " Q" + f([x, y]) + " " + f([x + (n[0] - x) * k / l2, y + (n[1] - y) * k / l2]);
  }
  return d + " L" + f(pts[pts.length - 1]);
}

// ---------- страница ----------
const Gantt = (() => {
  const on = typeof location !== "undefined" && location.pathname === "/gantt";
  const ROW = 30, HEAD = 48;
  let dayW = GANTT_ZOOM.months, from = 0, to = 0, pid = null, sx = 0, vw = 0, lw = 260, today = 0;
  let el = {}, bars = new Map(), geo = new Map(), index = new Map(), memo = new Map();
  let drag = null, pan = null, endedAt = 0, hover = -1, hoverRow = null, headKey = "", linksHtml = "", selKey = "";
  let byRow = [], shownRows = new Map(), font = "", ctx = null;
  const widths = new Map();
  // Ширина подписи без чтения размеров со страницы
  function textW(text, bold) {
    if (!text) return 0;
    const key = (bold ? "b" : "") + text;
    let w = widths.get(key);
    if (w === undefined) {
      ctx ||= document.createElement("canvas").getContext("2d");
      font ||= getComputedStyle(document.body).fontFamily;
      ctx.font = `${bold ? 600 : 400} 12px ${font}`;
      widths.set(key, w = Math.ceil(ctx.measureText(text).width));
      if (widths.size > 5000) widths.clear();
    }
    return w;
  }
  // Подписи полосы: слева дата начала, справа дата окончания и название (что включено в ⚙)
  function labels(it, d) {
    const left = S.gcfg.dates && d.start ? shortDate(d.start) : "";
    const end = S.gcfg.dates && !it.milestone && d.due ? shortDate(d.due) : "";
    const name = S.gcfg.names ? it.subject : "", dot = S.pendings.has(String(it.id));
    const lw = left ? textW(left) + 10 : 0;
    const rw = end || name || dot ? 10 + (end ? textW(end, true) + 4 : 0) + textW(name) + (dot ? 14 : 0) : 0;
    return { left, end, name, dot, lw, rw };
  }
  const Q = s => document.querySelector(s);
  const busy = () => !!drag?.started;

  // Название раздела — до того как dropdown.js соберёт из ссылок список
  if (on) {
    document.title = "LazyOP — диаграмма Ганта";
    document.body.classList.add("gantt");
    for (const a of document.querySelectorAll("nav.nav a")) a.classList.toggle("on", a.getAttribute("href") === "/gantt");
  }

  function init() {
    const saved = localStorage.getItem("lazyop.gantt.zoom");
    dayW = GANTT_ZOOM[saved] || GANTT_ZOOM.months;
    const box = document.createElement("div");
    box.id = "gscroll";
    box.innerHTML = `<div id="ginner"><div id="gtop"><div id="gcorner">Задача</div><div class="gsplit"></div><div id="ghead"></div></div>` +
      `<div id="gmain"><div id="gbody"><div id="gbg"></div><div id="gmonths"></div><div id="gsel"></div><div id="ghover" hidden></div>` +
      `<div id="gbars"></div><svg id="glinks"></svg><div id="gtoday"></div></div></div></div><div id="gtip" hidden></div>`;
    Q("#graphBox").appendChild(box);
    for (const k of ["scroll", "main", "body", "bg", "months", "sel", "hover", "bars", "links", "today", "head", "tip"])
      el[k] = k === "tip" ? box.querySelector("#gtip") : k === "scroll" ? box : box.querySelector("#g" + k);
    el.tree = Q("#tree");
    el.main.prepend(el.tree, Q('.split[data-side="left"]'));   // список и граница — в общей прокрутке: строки не расходятся
    Q("#work").before(Q("#info"));   // «О проекте» — полосой во всю ширину
    Q('.split[data-side="left"]').title = "Потяните, чтобы изменить ширину; двойной щелчок — по самому длинному названию";
    Q('.split[data-side="left"]').addEventListener("dblclick", fitList);
    GanttProj.init();

    const zoom = document.createElement("span");
    zoom.className = "gzoom";
    zoom.setAttribute("role", "group");
    zoom.setAttribute("aria-label", "Масштаб");
    zoom.innerHTML = `<span class="gseg">` + [["days", "Дни"], ["weeks", "Недели"], ["months", "Месяцы"], ["quarters", "Кварталы"]]
      .map(([k, t]) => `<button type="button" data-z="${k}">${t}</button>`).join("") + `</span>` +
      `<button type="button" id="gfit" title="Вместить всё">⤢</button><button type="button" id="gnow" title="Показать сегодняшний день">Сегодня</button>`;
    Q(".toolbar .view-l").before(zoom);
    zoom.addEventListener("click", e => {
      const z = e.target.closest("[data-z]")?.dataset.z;
      if (z) { localStorage.setItem("lazyop.gantt.zoom", z); setZoom(GANTT_ZOOM[z]); }
      if (e.target.closest("#gfit")) fit();
      if (e.target.closest("#gnow")) el.scroll.scrollTo({ left: ganttX(today, from, dayW) - vw / 3, behavior: "smooth" });
    });

    el.scroll.addEventListener("scroll", () => {
      sx = el.scroll.scrollLeft;
    });
    el.scroll.addEventListener("wheel", e => {
      if (!e.ctrlKey && !e.metaKey) {   // вверх-вниз прокручивается само, вбок — здесь
        if (!e.shiftKey && Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
        e.preventDefault();
        el.scroll.scrollLeft += (e.shiftKey ? e.deltaY || e.deltaX : e.deltaX) * (e.deltaMode === 1 ? 32 : 1);
        return;
      }
      e.preventDefault();
      const x = e.clientX - fieldLeft();
      setZoom(dayW * Math.pow(1.0022, -e.deltaY), Math.max(0, x));
      localStorage.setItem("lazyop.gantt.zoom", ganttKind(dayW));
    }, { passive: false });
    el.scroll.addEventListener("mousemove", e => {
      if (drag?.started || pan) return;
      const y = e.clientY - el.scroll.getBoundingClientRect().top;
      setHover(y < HEAD ? -1 : Math.floor((y - HEAD + el.scroll.scrollTop) / ROW));
    });
    el.scroll.addEventListener("mouseleave", () => setHover(-1));
    el.body.addEventListener("mousedown", down);
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
    document.addEventListener("keydown", e => {
      if (e.key !== "Escape" || !drag?.started) return;
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }, true);
    el.body.addEventListener("click", click);
    el.body.addEventListener("click", pickAt, true);
    el.body.addEventListener("contextmenu", e => {
      const b = e.target.closest(".gb");
      onContext(e, b ? +b.dataset.id : null);
    });
    window.addEventListener("resize", resize);
    if (window.ResizeObserver) new ResizeObserver(resize).observe(el.scroll);
    marks();
  }
  // Идёт выбор человека «Назначить…»: щелчок по полосе назначает, а не выделяет
  function pickAt(e) { if (S.pick && typeof pickClick === "function") pickClick(e); }

  function measure() {
    lw = Dock.off("l") ? -5 : el.tree.offsetWidth || 260;   // откреплённый список места не занимает: левый край полос — lw + 5 = 0
    vw = Math.max(100, el.scroll.clientWidth - lw - 5);
  }
  // Ширина списка — по самому длинному названию, но не больше 45% окна
  function fitList() {
    ctx ||= document.createElement("canvas").getContext("2d");
    let need = 150;
    for (const row of el.tree.querySelectorAll(".trow")) {
      const t = row.querySelector(".t"), d = row.querySelector(".d"), cs = getComputedStyle(t);
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      need = Math.max(need, t.offsetLeft + Math.ceil(ctx.measureText(t.textContent).width) + (d ? d.offsetWidth + 8 : 0) + 14);
    }
    const px = Math.min(need, Math.round(innerWidth * 0.45));
    Q("#work").style.setProperty("--lw", px + "px");
    localStorage.setItem("lazyop.board.lw", px);
    resize();
  }
  function resize() {
    if (!el.scroll) return;
    const was = vw;
    measure();
    if (was !== vw && pid !== null && !drag) draw();
  }
  // Список закрепили или открепили (dock.js): поле сдвинулось, а полосы остаются на экране там же. Не хватает дней слева или справа — draw добавит
  const fieldLeft = () => el.body.getBoundingClientRect().left + el.scroll.scrollLeft;   // вместе со сдвигом от выехавшего списка
  const todayX = () => fieldLeft() + ganttX(today, from, dayW) - sx;
  function keepToday(x) {
    measure();
    if (pid === null) return;
    const day = today - (x - fieldLeft()) / dayW;
    draw({ a: Math.floor(day), b: Math.ceil(day + vw / dayW) + 1 }, f => (day - f) * dayW);
  }
  function marks() {
    const kind = ganttKind(dayW);
    for (const b of document.querySelectorAll(".gzoom [data-z]")) b.setAttribute("aria-pressed", b.dataset.z === kind);
  }
  // Масштаб: дата под точкой x поля диаграммы остаётся на месте
  function setZoom(w, x) {
    if (x === undefined) {   // кнопками: «сегодня», если видно, остаётся на месте, иначе — середина поля
      const t = ganttX(today, from, dayW) - sx;
      x = t >= 0 && t <= vw ? t : vw / 2;
    }
    const day = from + (sx + x) / dayW;
    dayW = Math.min(60, Math.max(0.6, w));
    marks();
    if (pid === null) return;
    draw({ a: Math.floor(day - x / dayW), b: Math.ceil(day + (vw - x) / dayW) + 1 }, f => (day - f) * dayW - x);
  }
  function fit() {
    const list = [];
    for (const id of index.keys()) {
      const g = geo.get(id);
      if (g) list.push(g);
    }
    if (!list.length) return;
    const a = Math.min(...list.map(g => g.a)), b = Math.max(...list.map(g => g.b));
    let w = (vw - 200) / Math.max(1, b - a), L = 0;
    for (let k = 0; k < 4; k++) {   // место под крайние подписи зависит от самого масштаба
      w = Math.min(40, Math.max(0.6, w));
      // очень длинное название не сжимает всю диаграмму — оно уедет под прокрутку
      L = Math.min(vw * 0.2, Math.max(0, ...list.map(g => g.lw - (g.a - a) * w))) + 8;
      const R = Math.min(vw * 0.35, Math.max(0, ...list.map(g => g.rw - (b - g.b) * w))) + 8;
      w = (vw - L - R) / Math.max(1, b - a);
    }
    dayW = Math.min(40, Math.max(0.6, w));
    marks();
    draw({ a: Math.floor(a - L / dayW), b: Math.ceil(a - L / dayW + vw / dayW) }, f => (a - f) * dayW - L);
    el.scroll.scrollTop = 0;
  }

  // Даты на экране: несохранённые, если есть. changed — отличаются от OpenProject
  function shown(it) {
    const p = pendOf(it.id)?.get("dates");
    if (!p || !p.vals(it)) return { start: it.start, due: it.due, changed: false, manual: p?.manual };
    const due = it.milestone ? p.start : p.due;
    return { start: p.start, due, manual: p.manual, changed: p.start !== it.start || due !== it.due };
  }
  // Где на диаграмме стоит фигура: левый край и ширина в точках
  function box(s) {
    if (s.shape === "diamond") return { x: ganttX(s.a, from, dayW) + dayW / 2 - 7, w: 14 };
    if (s.shape === "bar") return { x: ganttX(s.a, from, dayW), w: Math.max(6, (s.b - s.a) * dayW) };
    const w = Math.max(14, dayW);
    return { x: s.shape === "start" ? ganttX(s.a, from, dayW) : ganttX(s.b, from, dayW) - w, w };
  }

  function barData(it, dates) {
    const d = dates || shown(it), s = ganttShape(d.start, d.due, it.milestone), id = it.id;
    if (s.shape === "none") return null;
    const { x, w } = box(s), od = overdueDays(it), kids = S.children.get(id) || [];
    const pct = S.cfg.pct && !it.draft && !it.milestone ? pctShown(it) : null;
    let extra = "";
    if (d.changed) {
      const old = ganttShape(it.start, it.due, it.milestone);
      if (old.shape !== "none") { const o = box(old); extra += `<i class="gold g-${old.shape}" style="left:${o.x - x}px;width:${o.w}px"></i>`; }
    }
    if (S.gcfg.scope && kids.length && s.shape !== "diamond") {
      const span = ganttSpan(id, i => S.items.get(i), i => S.children.get(i) || [], memo);
      if (span) {
        const out = (d.start && span.a < ganttDayNum(d.start)) || (d.due && span.b > ganttDayNum(d.due) + 1);
        extra += `<i class="gscope${out ? " out" : ""}" style="left:${ganttX(span.a, from, dayW) - x}px;width:${Math.max(4, (span.b - span.a) * dayW)}px"></i>`;
      }
    }
    const l = labels(it, d);
    const tip = `${it.draft ? "Новая" : "#" + id} ${it.subject}\n${datesText({ ...it, start: d.start, due: d.due })}` +
      `\nСтатус: ${it.status.name}${pct !== null ? ` · ${pct}%` : ""}` +
      (od ? `\nПросрочена на ${od} ${plural(od, "день", "дня", "дней")}` : "") + (d.changed ? "\nСроки не сохранены в OpenProject" : "");
    // с приставкой g-: у конструктора есть свои .pct, .gr и т. п.
    const cls = "gb g-" + s.shape + (it.status.closed ? " g-closed" : "") + (od ? " g-over" : "") + (it.draft ? " g-draft" : "") +
      (d.changed ? " g-pend" : "") + (!it.draft && daysToStart(it) ? " g-future" : "") + (isSel(id) ? " g-sel" : "") + (w < 20 ? " g-tiny" : "") +
      (pct !== null ? " g-pct" : "");
    const num = pct !== null && S.gcfg.pctText && s.shape === "bar" && w >= 36 ? pct + "%" : "";   // короче — число не помещается
    const html = (l.left ? `<span class="glab-l">${esc(l.left)}</span>` : "") + extra +
      `<div class="gs" title="${esc(tip)}">${pct ? `<i class="gf" style="width:${pct}%"></i>` : ""}${num ? `<b class="gn">${num}</b><b class="gn on" style="color:${ganttInk(it.type.color)};clip-path:inset(0 ${100 - pct}% 0 0)">${num}</b>` : ""}</div>` +
      (it.milestone ? "" : `<i class="gh l" title="${esc(tip)}"></i><i class="gh r" title="${esc(tip)}"></i>`) +
      (l.rw ? `<span class="glab-r">${l.end ? `<b>${esc(l.end)}</b> ` : ""}${esc(l.name)}${l.dot ? ' <em>●</em>' : ""}</span>` : "");
    return { cls, html, x, w, color: it.type.color || "#888", a: s.a, b: s.b, lw: l.lw, rw: l.rw };
  }

  function putBar(id, row, data) {
    let e = bars.get(id);
    if (!data) { if (e) { e.remove(); bars.delete(id); } geo.delete(id); return; }
    if (!e) {
      e = document.createElement("div");
      e.dataset.id = id;
      el.bars.appendChild(e);
      bars.set(id, e);
    }
    geo.set(id, { x: data.x, w: data.w, x1: data.x, x2: data.x + data.w, a: data.a, b: data.b, row, lw: data.lw, rw: data.rw });
    const style = `left:${data.x}px;top:${row * ROW}px;width:${data.w}px;--tc:${data.color}`;
    if (e._style !== style) { e.style.cssText = style; e._style = style; }
    if (e._cls !== data.cls) { e.className = data.cls; e._cls = data.cls; }
    if (e._html !== data.html) { e.innerHTML = data.html; e._html = data.html; }
  }

  function drawLinks() {
    const paths = [], list = [];
    if (S.gcfg.links) for (const r of S.rels) if (r.kind === "order" && geo.has(r.src) && geo.has(r.dst)) list.push(r);
    byRow = [];
    for (const g of geo.values()) byRow[g.row] = g;
    const busy = (x, r0, r1) => {
      let n = 0;
      for (let r = r0; r <= r1; r++) { const g = byRow[r]; if (g && x >= g.x1 - g.lw && x <= g.x2 + g.rw) n++; }
      return n;
    };
    // Сколько стрелок выходит из полосы вниз и вверх: больше одной — общий ствол
    const fan = new Map(), side = r => r.src + (geo.get(r.dst).row > geo.get(r.src).row ? "d" : "u");
    for (const r of list) fan.set(side(r), (fan.get(side(r)) || 0) + 1);
    for (const r of list) {
      const d = ganttRound(ganttPath(geo.get(r.src), geo.get(r.dst), ROW, { trunk: fan.get(side(r)) > 1, busy }));
      const hl = S.selRel === r.id || S.selRels.has(r.id) || isSel(r.src) || isSel(r.dst);
      paths.push({ hl, html: `<path class="ln${hl ? " hl" : ""}${r.id < 0 ? " fresh" : ""}" d="${d}" marker-end="url(#gm${hl ? "h" : ""})"/><path class="hit" d="${d}" data-rel="${r.id}"><title>${esc(r.srcTitle)} → ${esc(r.dstTitle)}</title></path>` });
    }
    paths.sort((a, b) => a.hl - b.hl);   // выделенные — поверх
    const mark = (id, cls) => `<marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="7" preserveAspectRatio="none" markerUnits="userSpaceOnUse" orient="auto"><path class="${cls}" d="M0 0L8 4L0 8z"/></marker>`;
    const html = paths.length ? `<defs>${mark("gm", "mk")}${mark("gmh", "mk hl")}</defs>` + paths.map(p => p.html).join("") : "";
    if (html !== linksHtml) { el.links.innerHTML = html; linksHtml = html; }
  }

  function drawScale(width) {
    const kind = ganttKind(dayW), key = `${from}:${to}:${dayW}:${S.gcfg.weekends}`;
    if (key === headKey) return;
    headKey = key;
    const levels = ganttScale(kind, from, to, dayW), h = HEAD / levels.length;
    el.head.innerHTML = levels.map((l, i) => `<div class="glevel" style="top:${i * h}px;height:${h}px;line-height:${h - 1}px">` +
      l.cells.map(c => `<div class="gcell${l.stick ? " stick" : ""}${S.gcfg.weekends && kind === "days" && i && ganttWeekday(c.a) > 4 ? " we" : ""}" ` +
        `style="left:${ganttX(c.a, from, dayW)}px;width:${(c.b - c.a) * dayW}px"><span>${c.text}</span></div>`).join("") + `</div>`).join("");
    // Крупные деления: в днях и неделях — месяцы, дальше — кварталы и годы
    const major = levels[kind === "months" || kind === "quarters" ? 1 : 0].cells;
    el.months.innerHTML = major.slice(1).map(c => `<i style="left:${ganttX(c.a, from, dayW)}px"></i>`).join("");
    const layers = [`repeating-linear-gradient(transparent 0 ${ROW - 1}px, var(--gline) ${ROW - 1}px ${ROW}px)`], sizes = [`100% ${ROW}px`], pos = ["0 0"];
    if (kind === "days" || kind === "weeks") {
      const step = kind === "days" ? dayW : 7 * dayW;
      const mon = -ganttWeekday(from) * dayW;
      layers.push(`linear-gradient(90deg, var(--gline) 0 1px, transparent 1px)`);
      sizes.push(`${step}px 100%`);
      pos.push(`${kind === "days" ? 0 : mon}px 0`);
      if (S.gcfg.weekends) {
        layers.push(`linear-gradient(90deg, transparent 0 ${5 * dayW}px, var(--gwe) ${5 * dayW}px)`);
        sizes.push(`${7 * dayW}px 100%`);
        pos.push(`${mon}px 0`);
      }
    }
    el.bg.style.backgroundImage = layers.join(",");
    el.bg.style.backgroundSize = sizes.join(",");
    el.bg.style.backgroundPosition = pos.join(",");
  }

  // Нарисовать всё по строкам списка (S.rows). keep и scrollTo — при смене масштаба
  function draw(keep, scrollTo) {
    if (!el.scroll) return;
    if (!S.shown) return clear();
    const first = pid !== S.shown;
    if (first || !vw) measure();
    pid = S.shown;
    today = ganttDayNum(todayIso());
    memo = new Map();
    const rows = S.rows || [], days = [];
    index = new Map(rows.map((r, i) => [r.id, i]));
    for (const { id } of rows) {
      const it = S.items.get(id);
      if (!it) continue;   // строка с названием проекта
      const d = shown(it), l = labels(it, d);
      for (const iso of [d.start, d.due, it.start, it.due, it.derivedStart, it.derivedDue]) if (iso) days.push(ganttDayNum(iso));
      // Диапазон должен вмещать и подписи у крайних полос
      const s = d.start || d.due, e = d.due || d.start;
      if (s) days.push(ganttDayNum(s) - Math.ceil(l.lw / dayW), ganttDayNum(e) + 1 + Math.ceil(l.rw / dayW));
    }
    const oldFrom = from;
    if (!keep && !first) keep = { a: Math.floor(from + sx / dayW), b: Math.ceil(from + (sx + vw) / dayW) };
    ({ from, to } = ganttRange(days, today, dayW, vw, first ? null : keep));
    const width = Math.ceil((to - from) * dayW), height = rows.length * ROW;
    el.body.style.width = el.head.style.width = width + "px";
    el.body.style.minHeight = height + "px";   // ниже строк поле тянется до низа окна (сетка, щелчок мимо)
    el.links.setAttribute("width", width);
    el.links.setAttribute("height", height);
    drawScale(width);
    el.today.style.left = ganttX(today, from, dayW) + dayW / 2 - 1 + "px";
    for (const [id, e] of bars) if (!index.has(id)) { e.remove(); bars.delete(id); geo.delete(id); }
    rows.forEach(({ id }, i) => {
      const it = S.items.get(id);
      if (it) putBar(id, i, barData(it, drag?.started && drag.id === id ? drag.now : null));
    });
    drawLinks();
    const sel = rows.flatMap((r, i) => isSel(r.id) ? [i] : []).join();
    if (sel !== selKey) {
      selKey = sel;
      el.sel.innerHTML = sel ? sel.split(",").map(i => `<i style="top:${i * ROW}px"></i>`).join("") : "";
    }
    hoverRow = null;   // строки списка пересозданы
    const h = hover;
    hover = -1;
    setHover(h);
    // Прокрутка: новый проект — «сегодня» в первой трети (или всё целиком, ⚙); иначе та же дата остаётся у левого края
    let left = null;
    if (scrollTo) left = scrollTo(from);
    else if (first) { left = ganttX(today, from, dayW) - vw / 3; el.scroll.scrollTop = 0; }
    else if (oldFrom !== from) left = sx + (oldFrom - from) * dayW;
    if (left !== null) { el.scroll.scrollLeft = left; sx = el.scroll.scrollLeft; }
    if (first && S.gcfg.open === "all") fit();
  }
  // Проект под точкой по вертикали: для меню на пустом месте
  function projectAt(clientY) {
    const i = Math.floor((clientY - el.scroll.getBoundingClientRect().top - HEAD + el.scroll.scrollTop) / ROW), r = (S.rows || [])[i];
    return r ? r.head || pidOf(r.id) : undefined;
  }
  function clear() {
    if (!el.scroll) return;
    pid = null;
    bars = new Map(); geo = new Map(); index = new Map();
    headKey = linksHtml = selKey = "";
    for (const k of ["bars", "links", "head", "sel", "months"]) el[k].innerHTML = "";
    el.body.style.width = el.body.style.minHeight = el.head.style.width = "";
    el.bg.style.backgroundImage = "";
    el.today.style.left = "-10px";
    setHover(-1);
  }
  // % у одной задачи — без перерисовки остальных
  function paint(id) {
    const i = index.get(id);
    if (i !== undefined && S.items.has(id)) putBar(id, i, barData(S.items.get(id)));
  }

  function setHover(i) {
    if (i < 0 || i >= index.size) i = -1;
    if (i === hover && (i < 0 || hoverRow)) return;
    hover = i;
    hoverRow?.classList.remove("hv");
    hoverRow = i < 0 ? null : el.tree.children[i];
    hoverRow?.classList.add("hv");
    el.hover.hidden = i < 0;
    if (i >= 0) el.hover.style.top = i * ROW + "px";
  }
  // Прокрутить к строке и полосе задачи; что уже на экране — не двигаем
  function scrollTo(id) {
    if (!index.has(id) && S.items.has(id) && GanttProj.unfold(pidOf(id))) renderTree();   // проект был свёрнут
    const i = index.get(id);
    if (i === undefined) return;
    const s = el.scroll, view = s.clientHeight - HEAD, to_ = {}, c = Dock.cover(), wide = vw - c.l - c.r;   // wide — часть поля, не закрытая панелями
    let g = geo.get(id);
    if (i * ROW < s.scrollTop || (i + 1) * ROW > s.scrollTop + view) to_.top = Math.max(0, i * ROW - view / 3);
    if (g && (g.x1 < sx + 60 || g.x1 > sx + wide * 0.7)) {
      const left = Math.max(0, g.x1 - wide / 4), day = from + sx / dayW;
      if (left + vw > (to - from) * dayW) {   // справа не хватает дней — дорисовать, не сдвигая того, что на экране
        draw({ a: Math.floor(day), b: Math.ceil(from + (left + vw) / dayW) + 1 }, f => (day - f) * dayW);
        g = geo.get(id);
      }
      to_.left = Math.max(0, g.x1 - wide / 4);
    }
    if (to_.top !== undefined || to_.left !== undefined) s.scrollTo({ ...to_, behavior: "smooth" });
  }
  function reveal(id) {
    scrollTo(id);
    for (const e of [el.tree.children[index.get(id)], bars.get(id)]) {
      if (!e) continue;
      e.classList.remove("here"); void e.offsetWidth; e.classList.add("here");
      setTimeout(() => e.classList.remove("here"), 1500);
    }
  }

  // ---------- мышь: перетаскивание полос и сдвиг поля ----------
  function down(e) {
    if (e.button !== 0 || S.pick || e.target.closest("path.hit")) return;
    e.preventDefault();
    const bar = e.target.closest(".gb");
    if (bar) {
      if (S.view) return;
      const h = e.target.closest(".gh");
      drag = { id: +bar.dataset.id, mode: h ? (h.classList.contains("l") ? "l" : "r") : "move", x: e.clientX, sx, lastX: e.clientX, lastY: e.clientY, started: false };
      return;
    }
    pan = { x: e.clientX, y: e.clientY, sl: el.scroll.scrollLeft, st: el.scroll.scrollTop, moved: false };
  }
  function start() {
    const it = S.items.get(drag.id);
    if (!it) return false;
    if (!it.draft && !it.manual && [...S.items.values()].some(x => x.parent === it.id && !x.draft)) {
      toast(`Даты «${it.subject}» OpenProject считает по вложенным задачам. Двигайте вложенные или нажмите «Закрепить даты» в панели справа.`, true, 8000);
      return false;
    }
    const d = shown(it);
    drag.base = { start: d.start, due: d.due, milestone: it.milestone };
    drag.now = { ...drag.base, changed: d.changed };
    drag.started = true;
    el.scroll.classList.add("dragging", drag.mode === "move" ? "moving" : "sizing");
    setHover(-1);
    const r = el.scroll.getBoundingClientRect();
    drag.left = fieldLeft();
    drag.right = r.left + el.scroll.clientWidth;
    drag.timer = setInterval(autoScroll, 30);
    return true;
  }
  function step() {
    const it = S.items.get(drag.id);
    if (!it) return cancel();
    const delta = Math.round((drag.lastX - drag.x + el.scroll.scrollLeft - drag.sx) / dayW);
    const nd = ganttDrag(drag.base, drag.mode, delta);
    if (nd.start !== drag.now.start || nd.due !== drag.now.due) {
      drag.now = { ...nd, changed: nd.start !== it.start || nd.due !== it.due };
      putBar(drag.id, index.get(drag.id), barData(it, drag.now));
      drawLinks();
    }
    const d = drag.now, tip = el.tip;
    let text = d.start ? shortDate(d.start) : "…";
    if (!it.milestone) text += " – " + (d.due ? shortDate(d.due) : "…");
    if (!it.milestone && d.start && d.due) {
      const n = ganttDayNum(d.due) - ganttDayNum(d.start) + 1;
      text += ` · ${n} ${plural(n, "день", "дня", "дней")}`;
    }
    tip.textContent = text;
    tip.hidden = false;
    tip.style.left = Math.min(drag.lastX + 14, innerWidth - tip.offsetWidth - 6) + "px";
    tip.style.top = Math.max(6, drag.lastY - 34) + "px";
  }
  // У края поля прокручиваем; дошли до конца диаграммы — добавляем дни
  function autoScroll() {
    if (!drag?.started) return;
    const dir = drag.lastX > drag.right - 32 ? 1 : drag.lastX < drag.left + 32 ? -1 : 0;
    if (!dir) return;
    const s = el.scroll, was = s.scrollLeft;
    s.scrollLeft = was + dir * 14;
    sx = s.scrollLeft;
    if (sx === was) {   // упёрлись в край
      const extra = Math.ceil(120 / dayW), shift = dir < 0 ? extra * dayW : 0, keep = { a: from - (dir < 0 ? extra : 0), b: to + (dir > 0 ? extra : 0) };
      const at = sx + shift + dir * 14;
      drag.sx += shift;
      draw(keep, () => at);
    }
    step();
  }
  function move(e) {
    if (pan) {
      const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) { pan.moved = true; el.scroll.classList.add("panning"); }
      if (pan.moved) { el.scroll.scrollLeft = pan.sl - dx; el.scroll.scrollTop = pan.st - dy; }
    }
    if (!drag) return;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    if (!drag.started) {
      if (Math.abs(e.clientX - drag.x) < 4) return;
      if (!start()) { drag = null; endedAt = Date.now(); return; }
    }
    step();
  }
  function finish() {
    clearInterval(drag.timer);
    el.scroll.classList.remove("dragging", "moving", "sizing");
    el.tip.hidden = true;
    const d = drag;
    drag = null;
    endedAt = Date.now();
    return d;
  }
  function cancel() {
    const d = finish();
    draw();
    return d;
  }
  function up() {
    if (pan) {
      el.scroll.classList.remove("panning");
      if (pan.moved) endedAt = Date.now();
      pan = null;
    }
    if (!drag) return;
    if (!drag.started) { drag = null; return; }
    const d = finish(), it = S.items.get(d.id), { start: s, due } = d.now;
    if (!it || (s === d.base.start && due === d.base.due)) return draw();
    if (it.draft) { it.start = s; it.due = it.milestone ? s : due; return select(it.id); }
    if (S.sel !== it.id || S.multi.size) select(it.id);
    // Как календарь панели: у задачи в автоматическом режиме даты закрепляются, иначе OpenProject их пересчитает
    const changed = s !== it.start || (!it.milestone && due !== it.due);
    const part = partDates(s, due, !it.manual && changed ? true : null);
    if (it.milestone) part.will = datesText({ milestone: true, start: s });   // ромбом, а не «28.12 – 28.12»
    putPart([it.id], part);
  }
  function click(e) {
    if (Date.now() - endedAt < 250 || S.pick) return;
    const hit = e.target.closest("path.hit");
    if (hit) { const r = S.rels.find(x => String(x.id) === hit.dataset.rel); if (r) clickRel(r, e); return; }
    const bar = e.target.closest(".gb");
    if (!bar) return select(null);
    if (e.ctrlKey || e.metaKey) toggleMulti(+bar.dataset.id); else select(+bar.dataset.id);
  }

  return { on, init, draw, clear, paint, resize, todayX, keepToday, fit, scrollTo, reveal, busy, projectAt };
})();
