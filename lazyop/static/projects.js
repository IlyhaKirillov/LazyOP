"use strict";
// Два списка в шапке конструктора и совещаний: главный проект и подпроект (1.18.0).
// Номер открытого проекта — значение второго списка (#project), на нём держится остальной код страниц.

// Дерево проектов — чистая функция (tests/test_projects.py). Главный проект — самый верхний видимый предок,
// подпроекты — все его потомки по алфавиту, вложенные под своим родителем.
// Родитель, которого человеку не показывают, — главный проект с его названием, но без своей доски (id = null).
// → { mains: [{ key, id, name, subs: [{ id, name, depth }] }], mainOf: Map("номер проекта" → key главного) }
function projectTree(projects) {
  const ids = new Set(projects.map(p => p.id)), byName = new Map();
  for (const p of projects) if (!byName.has(p.name)) byName.set(p.name, p);
  const nodes = new Map(projects.map(p => [String(p.id), { key: String(p.id), id: p.id, name: p.name, up: null }]));
  const hidden = (key, name) => {
    if (!nodes.has(key)) nodes.set(key, { key, id: null, name, up: null });
    return key;
  };
  for (const p of projects) {
    const n = nodes.get(String(p.id));
    if (p.parentId != null) {
      n.up = ids.has(p.parentId) ? String(p.parentId) : hidden("x" + p.parentId, p.parent || "Проект #" + p.parentId);
    } else if (p.parent) {   // номера родителя нет (данные из кэша старой версии) — ищем по названию
      const q = byName.get(p.parent);
      n.up = q && q !== p ? String(q.id) : hidden("x:" + p.parent, p.parent);
    }
  }
  // Кольцо из родителей не должно вешать страницу: разрываем его на проекте с меньшим номером
  for (const n of nodes.values()) {
    const path = [];
    let c = n;
    while (c && !path.includes(c)) { path.push(c); c = c.up ? nodes.get(c.up) : null; }
    if (c) path.slice(path.indexOf(c)).reduce((a, b) => (a.id <= b.id ? a : b)).up = null;
  }
  const kids = new Map();
  for (const n of [...nodes.values()].sort((a, b) => a.name.localeCompare(b.name, "ru"))) {
    if (!kids.has(n.up)) kids.set(n.up, []);
    kids.get(n.up).push(n);
  }
  const mains = [], mainOf = new Map();
  for (const r of kids.get(null) || []) {
    const subs = [];
    const walk = (key, depth) => {
      for (const c of kids.get(key) || []) {
        subs.push({ id: c.id, name: c.name, depth });
        mainOf.set(String(c.id), r.key);
        walk(c.key, depth + 1);
      }
    };
    if (r.id != null) mainOf.set(r.key, r.key);
    walk(r.key, 0);
    mains.push({ key: r.key, id: r.id, name: r.name, subs });
  }
  return { mains, mainOf };
}

// Списки на странице и память выбора: lazyop.project — открытый проект («» — не открыт), lazyop.main — главный,
// lazyop.sub.<главный> — что открывали в нём последним (подпроект или сам главный).
const ProjectPick = (() => {
  let main, sub, list = [], tree = { mains: [], mainOf: new Map() };
  const get = k => localStorage.getItem(k) || "";
  const current = () => tree.mains.find(m => m.key === main.value);
  const add = (sel, value, text, off) => { const o = new Option(text, value); o.disabled = !!off; sel.add(o); };

  function mark() {
    const m = current();
    queueMicrotask(() => { main.dd.sync(); sub.dd.sync(); });   // вид списков — после всех правок select
    main.classList.toggle("placeholder", !main.value);
    sub.classList.toggle("placeholder", !sub.value);
    main.title = m ? "Главный проект: " + m.name : "Главный проект";
    sub.title = !m ? "Подпроект — сначала выберите главный проект" : !m.subs.length ? "У этого проекта нет подпроектов"
      : sub.value ? "Открыт: " + name(sub.value) : "Подпроект: выберите, какую доску открыть";
  }
  // Выбрать главный и заполнить под него второй список; pid — что открыть («» — ничего)
  function choose(key, pid) {
    main.value = key;
    const m = current(), solo = !!m && !m.subs.length;
    sub.innerHTML = "";
    if (!m) add(sub, "", "Подпроект", true);
    else if (solo) add(sub, String(m.id), "Нет подпроектов");
    else {
      add(sub, "", "Выберите подпроект", true);
      if (m.id != null) add(sub, m.id, m.name + " (сам проект)");
      for (const s of m.subs) add(sub, s.id, "\u00a0\u00a0\u00a0".repeat(s.depth) + s.name);
    }
    sub.value = solo ? String(m.id) : pid;
    if (sub.selectedIndex < 0) sub.value = "";
    sub.disabled = !m || solo;
    mark();
  }
  function save() {
    localStorage.setItem("lazyop.project", sub.value);
    const m = current();
    if (!m) return;
    localStorage.setItem("lazyop.main", m.key);
    if (sub.value) localStorage.setItem("lazyop.sub." + m.key, sub.value);
  }
  // Заполнить списки и вернуть прошлый выбор. Открытый проект важнее сохранённого главного:
  // так определяется главный после обновления программы и после выбора на странице быстрого ввода.
  function fill(projects) {
    list = projects;
    tree = projectTree(projects);
    main.innerHTML = "";
    add(main, "", "Выберите проект", true);
    for (const m of tree.mains) add(main, m.key, m.name);
    const saved = get("lazyop.project"), found = tree.mainOf.get(saved);
    const m = tree.mains.find(x => x.key === (found || get("lazyop.main")));
    choose(m ? m.key : "", found ? saved : "");
    if (m && (found || !m.subs.length)) save();
  }
  // Открыть проект по номеру (поиск, переход из окна человека): оба списка. Событие change не посылается
  function show(pid) {
    const key = tree.mainOf.get(String(pid));
    if (!key) return false;
    choose(key, String(pid));
    save();
    return true;
  }
  // Запомнить выбор и вернуть его: при несохранённых правках сначала спрашиваем, потом переключаем
  const state = () => ({ main: main.value, sub: sub.value });
  function restore(st) { choose(st.main, st.sub); save(); }
  const name = pid => list.find(p => String(p.id) === String(pid))?.name || "";
  // Что написать на пустой странице
  const hint = () => sub.value ? "Загружаю проект…" : main.value ? "Выберите подпроект вверху." : "Выберите проект вверху.";
  // Подключать раньше обработчиков страницы: к их вызову выбор уже сохранён
  function init(mainSel, subSel) {
    main = mainSel;
    sub = subSel;
    Dropdown.select(main, "folder");
    Dropdown.select(sub, "subfolder");
    main.addEventListener("change", () => {
      const m = current(), last = get("lazyop.sub." + m.key);
      choose(m.key, [m, ...m.subs].some(s => String(s.id) === last) ? last : "");
      save();
      sub.dispatchEvent(new Event("change"));   // дальше — как при выборе во втором списке
    });
    sub.addEventListener("change", () => { mark(); save(); });
  }
  return { init, fill, show, state, restore, name, hint };
})();
