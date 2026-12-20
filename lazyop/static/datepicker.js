/* Выбор дат начала и окончания: два месяца рядом, диапазон кликами, быстрые кнопки длительности.
 *
 *   DatePicker.open({ anchor, start: "2026-12-21", due: "2026-12-25", single: false,
 *                     title: "Сроки задачи", extra: htmlElement|null,
 *                     onApply: (start, due) => {...} })
 *
 * Даты на входе и выходе в ISO (ГГГГ-ММ-ДД) или null. single: true — одна дата (контрольная точка).
 * Неделя с понедельника, выходные красные. Праздники не учитываются.
 */
"use strict";
const DatePicker = (() => {
  const MONTHS = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август",
                  "сентябрь", "октябрь", "ноябрь", "декабрь"];
  const WD = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"];
  const WD_LONG = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
  const DAY = 86400000;

  // Работаем с датами как с полуднем по местному времени, чтобы переход на летнее время не сдвигал день.
  const fromIso = s => { if (!s) return null; const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12); };
  const toIso = d => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : null;
  const fmt = d => d ? `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}` : "";
  const today = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate(), 12); };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
  const same = (a, b) => a && b && toIso(a) === toIso(b);
  const isWeekend = d => d.getDay() === 0 || d.getDay() === 6;
  const daysBetween = (a, b) => Math.round((b - a) / DAY);

  function workDays(a, b) {
    let n = 0;
    for (let d = a; d <= b; d = addDays(d, 1)) if (!isWeekend(d)) n++;
    return n;
  }

  function plural(n, one, few, many) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }

  // Ввод руками: 25.12, 25.12.26, 25.12.2026, 2026-12-25, +3 (от сегодня), сегодня, завтра
  function parseInput(s) {
    s = s.trim().toLowerCase();
    if (!s) return null;
    if (s === "сегодня") return today();
    if (s === "завтра") return addDays(today(), 1);
    let m = s.match(/^\+(\d+)$/);
    if (m) return addDays(today(), +m[1]);
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (m) return valid(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[.\/](\d{1,2})(?:[.\/](\d{2}|\d{4}))?$/);
    if (m) {
      let y = m[3] ? +m[3] : today().getFullYear();
      if (y < 100) y += 2000;
      return valid(y, +m[2], +m[1]);
    }
    return undefined;   // не разобрали
  }
  function valid(y, mo, d) {
    const r = new Date(y, mo - 1, d, 12);
    return r.getMonth() === mo - 1 && r.getDate() === d ? r : undefined;
  }

  let el = null, st = null;

  function close() {
    if (el) el.remove();
    el = null; st = null;
    document.removeEventListener("mousedown", onOutside, true);
    document.removeEventListener("keydown", onKey, true);
  }
  function onOutside(e) { if (el && !el.contains(e.target)) close(); }
  function onKey(e) {
    if (!el) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "Enter" && !(e.target.tagName === "INPUT" && e.target.dataset.dirty)) { e.preventDefault(); apply(); }
  }

  function open(opt) {
    close();
    const s = fromIso(opt.start), d = opt.single ? s : fromIso(opt.due);
    // Поле, куда встанет следующий клик по дню, выбирает пользователь; по умолчанию — «Начало».
    st = { opt, start: s, due: d, focus: "start", hover: null, note: "",
           view: (s || d || today()) };
    st.view = new Date(st.view.getFullYear(), st.view.getMonth(), 1, 12);
    el = document.createElement("div");
    el.className = "dp";
    document.body.appendChild(el);
    render();
    place(opt.anchor);
    setTimeout(() => {
      document.addEventListener("mousedown", onOutside, true);
      document.addEventListener("keydown", onKey, true);
    });
  }

  function place(anchor) {
    const r = anchor ? anchor.getBoundingClientRect() : { left: innerWidth / 2 - 280, bottom: 80, top: 80 };
    const w = el.offsetWidth, h = el.offsetHeight;
    let x = Math.min(Math.max(8, r.left), innerWidth - w - 8);
    let y = r.bottom + 6;
    if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 6);
    el.style.left = x + "px";
    el.style.top = y + "px";
  }

  // Клик по дню ставит дату ровно в выбранное поле и больше ничего не трогает,
  // кроме случая, когда начало оказалось позже окончания: тогда второе поле очищается с пояснением.
  function setDay(d) {
    st.note = "";
    if (st.opt.single) { st.start = st.due = d; render(); return; }
    if (st.focus === "start") {
      st.start = d;
      if (st.due && st.due < d) { st.due = null; st.note = "Окончание было раньше нового начала — очищено, выберите его заново."; }
    } else {
      st.due = d;
      if (st.start && d < st.start) { st.start = null; st.note = "Начало было позже нового окончания — очищено, выберите его заново."; }
    }
    render();
  }

  function render() {
    const { opt } = st;
    const single = !!opt.single;
    el.innerHTML = "";
    if (opt.title) el.appendChild(h("div", "dp-title", opt.title));

    // Поля «Начало» и «Окончание»
    const fields = h("div", "dp-fields");
    fields.appendChild(field("start", single ? "Дата" : "Начало", st.start));
    if (!single) {
      fields.appendChild(h("div", "dp-arrow", "→"));
      fields.appendChild(field("due", "Окончание", st.due));
    }
    el.appendChild(fields);

    // Быстрые кнопки
    const q1 = h("div", "dp-quick");
    q1.appendChild(h("span", "lbl", single ? "Дата:" : "Начало:"));
    const t = today();
    const nextMon = addDays(t, ((8 - t.getDay()) % 7) || 7);
    for (const [label, d] of [["сегодня", t], ["завтра", addDays(t, 1)], ["пн след. недели", nextMon]]) {
      q1.appendChild(btn(label, () => {
        if (single) { st.start = st.due = d; }
        else {
          // Сдвигаем начало, сохраняя длительность, если она была
          const len = st.start && st.due ? daysBetween(st.start, st.due) : null;
          st.start = d;
          if (len != null) st.due = addDays(d, len); else if (st.due && st.due < d) st.due = null;
        }
        st.view = new Date(d.getFullYear(), d.getMonth(), 1, 12);
        render();
      }));
    }
    el.appendChild(q1);
    if (!single) {
      const q2 = h("div", "dp-quick");
      q2.appendChild(h("span", "lbl", "Длительность:"));
      for (const [label, n] of [["1 день", 1], ["3 дня", 3], ["неделя", 7], ["2 недели", 14], ["месяц", 0]]) {
        q2.appendChild(btn(label, () => {
          const s = st.start || t;
          st.start = s;
          st.due = n ? addDays(s, n - 1) : new Date(s.getFullYear(), s.getMonth() + 1, s.getDate() - 1, 12);
          render();
        }));
      }
      el.appendChild(q2);
    }

    // Куда встанет клик по дню
    const target = h("div", "dp-target");
    target.innerHTML = targetHtml();
    el.appendChild(target);

    // Два месяца
    const months = h("div", "dp-months");
    const prev = btn("‹", () => { st.view = new Date(st.view.getFullYear(), st.view.getMonth() - 1, 1, 12); render(); });
    prev.className = "dp-nav prev"; prev.title = "Предыдущий месяц";
    const next = btn("›", () => { st.view = new Date(st.view.getFullYear(), st.view.getMonth() + 1, 1, 12); render(); });
    next.className = "dp-nav next"; next.title = "Следующий месяц";
    months.appendChild(prev);
    months.appendChild(next);
    months.appendChild(month(st.view));
    months.appendChild(month(new Date(st.view.getFullYear(), st.view.getMonth() + 1, 1, 12)));
    el.appendChild(months);

    // Подсказка о длительности
    const info = h("div", "dp-info");
    if (st.note) {
      info.textContent = st.note;
      info.classList.add("warn");
    } else if (!single && st.start && st.due) {
      const n = daysBetween(st.start, st.due) + 1, w = workDays(st.start, st.due);
      info.textContent = `${n} ${plural(n, "день", "дня", "дней")}, из них рабочих ${w} (без учёта праздников)`;
    }
    el.appendChild(info);
    if (opt.extra) el.appendChild(opt.extra);

    const foot = h("div", "dp-foot");
    foot.appendChild(h("span", "grow"));
    foot.appendChild(btn("Отмена", close));
    const ok = btn("Применить", apply);
    ok.className = "primary";
    foot.appendChild(ok);
    el.appendChild(foot);
  }

  function targetHtml() {
    if (st.opt.single) return "Нажмите на день в календаре";
    const what = st.focus === "start" ? "началом" : "окончанием";
    const other = st.focus === "start" ? "окончание" : "начало";
    return `Нажмите на день — он станет <b>${what}</b>. Чтобы выбрать ${other}, сначала нажмите на его поле выше.`;
  }
  // Обновить подсказку и отметки полей без перерисовки (чтобы не сбить ввод с клавиатуры)
  function updateTarget() {
    el.querySelector(".dp-target").innerHTML = targetHtml();
    el.querySelectorAll(".dp-field").forEach(f => {
      const on = f.dataset.key === st.focus;
      f.classList.toggle("on", on);
      const b = f.querySelector(".dp-badge");
      if (b) b.textContent = on ? "выбрано" : "нажмите, чтобы выбрать";
    });
  }

  function field(key, label, date) {
    const f = h("div", "dp-field" + (st.focus === key ? " on" : ""));
    f.dataset.key = key;
    f.appendChild(h("label", "", label));
    const inp = document.createElement("input");
    inp.value = fmt(date);
    inp.placeholder = key === "due" ? "без срока" : "не задано";
    inp.title = "Можно ввести: 25.12, 25.12.26, +3, завтра";
    inp.addEventListener("focus", () => { if (st.focus !== key) { st.focus = key; updateTarget(); } });
    inp.addEventListener("input", () => { inp.dataset.dirty = "1"; });
    const commit = () => {
      if (!inp.dataset.dirty) return;
      delete inp.dataset.dirty;
      const d = parseInput(inp.value);
      if (d === undefined) { inp.style.color = "var(--err)"; return; }
      if (key === "start") { st.start = d; if (st.opt.single) st.due = d; if (d && st.due && st.due < d) st.due = null; }
      else { st.due = d; if (d && st.start && d < st.start) st.start = d; }
      if (d) st.view = new Date(d.getFullYear(), d.getMonth(), 1, 12);
      render();
    };
    inp.addEventListener("blur", commit);
    inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); commit(); } });
    f.appendChild(inp);
    f.appendChild(h("div", "dp-wd", date ? WD_LONG[date.getDay()] : "\u00a0"));
    if (date) {
      const x = btn("×", () => { if (key === "start") st.start = null; else st.due = null; st.focus = key; render(); });
      x.className = "dp-x"; x.title = "Очистить";
      f.appendChild(x);
    }
    // Клик в любое место поля делает его активным (куда встанет следующий день)
    f.addEventListener("mousedown", e => {
      if (e.target.classList.contains("dp-x") || st.focus === key) return;
      st.focus = key;
      if (e.target !== inp) { e.preventDefault(); render(); }
      else updateTarget();
    });
    if (!st.opt.single) f.appendChild(h("span", "dp-badge", st.focus === key ? "выбрано" : "нажмите, чтобы выбрать"));
    return f;
  }

  function month(first) {
    const box = h("div", "dp-month");
    box.appendChild(h("div", "dp-mhead", MONTHS[first.getMonth()] + " " + first.getFullYear()));
    const g = h("div", "dp-grid");
    WD.forEach((w, i) => g.appendChild(h("div", "wd" + (i >= 5 ? " we" : ""), w)));
    const shift = (first.getDay() + 6) % 7;   // понедельник — первый столбец
    for (let i = 0; i < shift; i++) g.appendChild(h("div", "dp-day dp-blank"));
    const t = today();
    // Конец диапазона для подсветки: выбранный или под курсором
    const rs = st.start, re = st.due || (st.focus === "due" && st.hover && rs && st.hover >= rs ? st.hover : null);
    for (let d = first; d.getMonth() === first.getMonth(); d = addDays(d, 1)) {
      const c = h("div", "dp-day");
      const day = d;
      if (isWeekend(d)) c.classList.add("we");
      if (same(d, t)) c.classList.add("today");
      if (same(d, st.start) || same(d, st.due)) c.classList.add("sel");
      if (rs && re && d >= rs && d <= re) {
        c.classList.add("inrange");
        if (same(d, rs)) c.classList.add("edge-s");
        if (same(d, re)) c.classList.add("edge-e");
      }
      const sp = h("span", "", String(d.getDate()));
      c.appendChild(sp);
      c.title = fmt(d) + ", " + WD_LONG[d.getDay()];
      c.addEventListener("click", () => setDay(day));
      c.addEventListener("mouseenter", () => {
        if (st.focus === "due" && st.start && !st.due && !same(st.hover, day)) { st.hover = day; render(); }
      });
      g.appendChild(c);
    }
    box.appendChild(g);
    return box;
  }

  function apply() {
    // Незакоммиченный ручной ввод
    const dirty = el.querySelector("input[data-dirty]");
    if (dirty) { dirty.dispatchEvent(new Event("blur")); if (!el) return; }
    const { opt, start, due } = st;
    close();
    opt.onApply(toIso(start), opt.single ? toIso(start) : toIso(due));
  }

  function h(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(text, fn) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", e => { e.preventDefault(); fn(); });
    return b;
  }

  return { open, close, fmt: d => fmt(fromIso(d)), fromIso, toIso };
})();
