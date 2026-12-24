// «Включить проекты» на диаграмме Ганта (1.18.0): задачи нескольких проектов на одном поле, как в OpenProject.
// Открытый проект грузит сама страница, остальные — отсюда: по одному /api/board и /api/meta на проект.
// Задача другого проекта помечена pid: все записи по ней уходят с номером и полями ЕЁ проекта (pidOf, metaOf, fieldsOf).
"use strict";

// Задачи на диаграмме — только включённых проектов, без повторов (чистая функция, tests/test_gproj.py).
// OpenProject вместе с проектом отдаёт задачи всех его подпроектов, поэтому проект задачи смотрим по projectId.
// base — доска открытого проекта, boards — номер включённого проекта → задачи его доски; своя доска главнее чужой.
function gprojMerge(base, boards, open) {
  const out = new Map(), own = new Set();
  const put = (it, from) => {
    const pid = it.projectId || from;
    if (pid !== open && !boards.has(pid)) return;
    if (own.has(it.id) || (out.has(it.id) && pid !== from)) return;
    if (pid === from) own.add(it.id);
    const { pid: _, ...rest } = it;
    out.set(it.id, pid === open ? rest : { ...rest, pid });
  };
  for (const it of base) put(it, open);
  for (const [pid, items] of boards) for (const it of items) put(it, pid);
  return [...out.values()];
}
// Номера подпроектов проекта на любой глубине. list — flat(): дерево одним списком
function gprojSubs(list, id) {
  const i = list.findIndex(p => p.id === id), out = [];
  if (i >= 0) for (let k = i + 1; k < list.length && list[k].depth > list[i].depth; k++) if (list[k].id != null) out.push(list[k].id);
  return out;
}

const GanttProj = (() => {
  const Q = s => document.querySelector(s);
  const data = new Map();   // номер проекта → { board, meta } | { error }
  let gen = 0, pending = new Set(), panel = null, btn = null;

  const open = () => +projectSel.value || 0;
  const key = () => "lazyop.gantt.projects." + open();
  // Пока ничего не выбирали, включены подпроекты открытого — как в OpenProject.
  // Выбор для открытого проекта: all — все проекты, ids — отмеченные, subs — брать подпроекты, closed — свёрнутые в списке
  function saved() {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(key())); } catch { /* испорчено — как в первый раз */ }
    return { all: false, ids: v ? [] : gprojSubs(flat(), open()), subs: true, closed: [], ...v };
  }
  const store = v => localStorage.setItem(key(), JSON.stringify(v));

  // Дерево проектов одним списком: { id (null — проект не виден, только заголовок), name, depth }
  function flat() {
    const out = [];
    for (const m of projectTree(S.projects).mains) {
      out.push({ id: m.id, name: m.name, depth: 0 });
      for (const s of m.subs) out.push({ id: s.id, name: s.name, depth: s.depth + 1 });
    }
    return out;
  }
  // Номера включённых: первым открытый, дальше в порядке дерева
  function ids() {
    if (!S.gantt || !open()) return open() ? [open()] : [];
    const v = saved(), want = new Set(v.ids);
    return [open(), ...flat().filter(p => p.id != null && p.id !== open() && (v.all || want.has(p.id))).map(p => p.id)];
  }
  // Порядок на диаграмме — как в списке проектов; открытый стоит на своём месте, а не первым
  function shown() {
    const want = new Set(ids()), out = flat().map(p => p.id).filter(id => want.delete(id));
    return [...want, ...out];
  }
  const multi = () => !!S.gantt && ids().length > 1;

  const meta = pid => !pid || pid === +S.shown ? S.meta : data.get(pid)?.meta || S.meta;
  const fields = pid => !pid || pid === +S.shown ? S.fields : data.get(pid)?.board.fields || S.fields;

  // Прочитать остальные проекты, не больше четырёх одновременно. Ошибка одного не мешает другим
  async function fetch() {
    const list = ids().slice(1), mine = ++gen, bad = [];
    pending = new Set(list);
    badge();
    const queue = [...list];
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
      while (queue.length && mine === gen) {
        const pid = queue.shift();
        try {
          const board = await api(`/api/board?project=${pid}`);
          const m = await api(`/api/meta?project=${pid}`);
          for (const x of board.far || []) FAR.set(x.id, x);
          data.set(pid, { board, meta: m });
        } catch (e) {
          data.set(pid, { error: e.message });
          bad.push(`«${ProjectPick.name(pid)}» — ${e.message}`);
        }
        if (mine === gen) { pending.delete(pid); badge(); }
      }
    }));
    if (mine === gen && bad.length) toast("Не загрузились проекты: " + bad.join("; "), true, 10000);
  }

  // Добавить задачи остальных проектов к S.items (вызывает setItems)
  function merge() {
    if (!S.gantt) return;
    const list = ids(), boards = new Map(list.slice(1).map(pid => [pid, data.get(pid)?.board?.items || []]));
    S.items = new Map(gprojMerge([...S.items.values()], boards, open()).map(it => [it.id, it]));
  }
  // Связи всех проектов без повторов
  function rels(base) {
    if (!multi()) return base;
    const out = new Map(base.map(r => [r.id, r]));
    for (const pid of ids().slice(1)) for (const r of data.get(pid)?.board?.relations || []) out.set(r.id, r);
    return [...out.values()];
  }

  // Строки списка: перед задачами каждого проекта — строка с его названием
  function rows(roots, rowsOf) {
    if (!multi()) return rowsOf(roots);
    const shut = new Set(saved().closed), out = [];
    for (const pid of shown()) {
      const mine = roots.filter(id => pidOf(id) === pid), d = data.get(pid);
      const note = pid === open() ? (mine.length ? "" : "нет задач") : pending.has(pid) && !d ? "загружается…"
        : d?.error ? "не загрузился" : mine.length ? "" : "нет задач";
      out.push({ head: pid, depth: 0, shut: shut.has(pid), note });
      if (!shut.has(pid)) out.push(...rowsOf(mine));
    }
    return out;
  }
  function headRow(r) {
    const row = document.createElement("div");
    row.className = "trow gproj" + (r.head === open() ? " cur" : "");
    row.dataset.head = r.head;
    const name = ProjectPick.name(r.head);
    row.title = name + (r.head === open() ? " — открытый проект" : "");
    row.innerHTML = `<span class="arr">${r.shut ? "▸" : "▾"}</span><span class="t">${esc(name)}</span>` + (r.note ? `<span class="d">${esc(r.note)}</span>` : "");
    row.addEventListener("click", () => fold(r.head, !r.shut));
    return row;
  }
  function fold(pid, shut) {
    const v = saved(), set = new Set(v.closed);
    shut ? set.add(pid) : set.delete(pid);
    store({ ...v, closed: [...set] });
    render();
  }
  // Развернуть проект, если он свёрнут (поиск и переход к задаче). → было ли свёрнуто
  function unfold(pid) {
    const v = saved();
    if (!multi() || !v.closed.includes(pid)) return false;
    store({ ...v, closed: v.closed.filter(x => x !== pid) });
    return true;
  }

  // ---------- кнопка и панель ----------
  function init() {
    btn = document.createElement("button");
    btn.id = "gprojBtn";
    btn.type = "button";
    btn.title = "Показать на диаграмме задачи других проектов";
    btn.setAttribute("aria-haspopup", "dialog");
    btn.setAttribute("aria-expanded", "false");
    btn.innerHTML = '<span class="gp-long">Включить </span><span class="gp-txt">проекты</span> <b>1</b> <span class="arr">▾</span>';
    Q(".toolbar .closed-l").before(btn);
    btn.addEventListener("click", () => panel ? close() : show());
    projectSel.addEventListener("change", () => { close(); gen++; pending = new Set(); badge(); });
  }
  function badge() {
    if (!btn) return;
    btn.querySelector("b").textContent = ids().length || 1;
    btn.classList.toggle("loading", pending.size > 0);
  }

  function close() {
    if (!panel) return;
    panel.remove();
    panel = null;
    btn.setAttribute("aria-expanded", "false");
    removeEventListener("keydown", onKey, true);
    removeEventListener("mousedown", onDown, true);
  }
  // Клавиши, пока панель открыта, до диаграммы не доходят
  function onKey(e) {
    if (e.key === "Escape") { e.preventDefault(); close(); btn.focus(); }
    e.stopPropagation();
  }
  function onDown(e) { if (!panel.contains(e.target) && !btn.contains(e.target)) close(); }

  function show() {
    if (!S.shown) return toast("Сначала выберите проект вверху.");
    const tree = flat(), v = saved(), cur = open();
    let all = v.all, subs = v.subs, find = "";
    const picked = new Set([cur, ...v.ids]);
    panel = document.createElement("div");
    panel.id = "gprojPanel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Включить проекты");
    panel.innerHTML = `<input type="search" class="gp-find" placeholder="Найти проект…" aria-label="Найти проект">` +
      `<div class="gp-mode"><button type="button" data-all="1">Все проекты</button><button type="button" data-all="0">Только выбранные</button></div>` +
      `<div class="gp-list"></div>` +
      `<label class="gp-subs"><input type="checkbox"> Включить все подпроекты</label>` +
      `<div class="gp-foot"><button type="button" data-reset>Сбросить</button><button type="button" class="primary" data-ok>Применить</button></div>`;
    document.body.appendChild(panel);
    const list = panel.querySelector(".gp-list"), sub = panel.querySelector(".gp-subs input");
    const draw = () => {
      const q = find.trim().toLowerCase(), shown = new Set();
      if (q) tree.forEach((p, i) => {   // найденные и всё, что над ними
        if (!p.name.toLowerCase().includes(q)) return;
        shown.add(i);
        for (let k = i - 1, d = p.depth; k >= 0 && d; k--) if (tree[k].depth < d) { d = tree[k].depth; shown.add(k); }
      });
      list.innerHTML = tree.map((p, i) => q && !shown.has(i) ? "" : p.id == null
        ? `<div class="gp-row gp-head" style="padding-left:${8 + p.depth * 16}px">${esc(p.name)}</div>`
        : `<label class="gp-row" style="padding-left:${8 + p.depth * 16}px" title="${esc(p.name)}"><input type="checkbox" data-i="${i}"` +
          `${all || picked.has(p.id) ? " checked" : ""}${all || p.id === cur ? " disabled" : ""}><span>${esc(p.name)}</span>` +
          (p.id === cur ? "<small>открыт</small>" : "") + `</label>`).join("") || '<div class="gp-row gp-head">Ничего не найдено</div>';
      for (const b of panel.querySelectorAll(".gp-mode button")) b.classList.toggle("on", (b.dataset.all === "1") === all);
      sub.checked = subs;
      sub.disabled = all;
    };
    draw();
    panel.querySelector(".gp-find").addEventListener("input", e => { find = e.target.value; draw(); });
    panel.querySelector(".gp-mode").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { all = b.dataset.all === "1"; draw(); } });
    sub.addEventListener("change", () => { subs = sub.checked; });
    list.addEventListener("change", e => {
      const i = +e.target.dataset.i, p = tree[i], on = e.target.checked;
      const touch = [p];
      if (subs) for (let k = i + 1; k < tree.length && tree[k].depth > p.depth; k++) touch.push(tree[k]);
      for (const x of touch) if (x.id != null && x.id !== cur) on ? picked.add(x.id) : picked.delete(x.id);
      draw();
      list.querySelector(`[data-i="${i}"]`)?.focus();
    });
    panel.querySelector("[data-reset]").onclick = () => { all = false; subs = true; picked.clear(); picked.add(cur); draw(); };
    panel.querySelector("[data-ok]").onclick = () => apply({ ...v, all, subs, ids: [...picked].filter(x => x !== cur) });
    const r = btn.getBoundingClientRect();
    panel.style.left = Math.max(8, Math.min(r.left, innerWidth - panel.offsetWidth - 8)) + "px";
    panel.style.top = r.bottom + 4 + "px";
    list.style.maxHeight = Math.max(120, innerHeight - r.bottom - 190) + "px";
    btn.setAttribute("aria-expanded", "true");
    addEventListener("keydown", onKey, true);
    addEventListener("mousedown", onDown, true);
    panel.querySelector(".gp-find").focus();
  }

  function apply(v) {
    const want = new Set(v.all ? flat().map(p => p.id) : v.ids);
    want.add(open());
    const lost = id => { const it = S.items.get(id); return it?.pid && !want.has(it.pid); };
    if ([...S.pendings.keys()].some(k => lost(+k)) || [...S.drafts.keys()].some(lost) || [...S.relAdds.values(), ...S.relDels.values()].some(r => lost(r.src) || lost(r.dst)))
      return toast("В проекте, который вы убираете, есть несохранённые правки или черновики. Сначала сохраните или отмените их.", true, 8000);
    store(v);
    close();
    badge();
    load();
  }

  return { init, ids, multi, fetch, merge, rels, rows, headRow, unfold, meta, fields, badge, loading: () => pending.size > 0 };
})();

// Номер проекта задачи и то, чем её править: у задач открытого проекта pid нет
const pidOf = id => S.items.get(+id)?.pid || +S.shown;
const metaOf = id => GanttProj.meta(pidOf(id));
const fieldsOf = id => GanttProj.fields(pidOf(id));
