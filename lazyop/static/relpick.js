// Связи из панели задачи (1.18.0): «+ добавить» у раздела «Связи» → список задач с поиском по всему OpenProject → окно выбора вида связи.
// Работает и в конструкторе, и на диаграмме Ганта. Задачи, которых нет на экране (из других проектов), помнит FAR.
"use strict";

const FAR = new Map();   // номер → { id, subject, start, due, project, projectId } из ответа поиска
// Задача для окна связи: с экрана, из поиска или хотя бы название из самой связи
function relItem(id) {
  const it = S.items.get(id) || FAR.get(id);
  if (it) return it;
  const r = S.rels.find(x => x.src === id || x.dst === id);
  return { id, subject: (r && (r.src === id ? r.srcTitle : r.dstTitle)) || "#" + id };
}
// Название проекта задачи, которой нет на экране
function farProject(id) {
  const x = FAR.get(id);
  return x ? x.project || S.projects.find(p => p.id === x.projectId)?.name || "" : "";
}
// Подходит ли задача под запрос: каждое слово есть в названии, или совпало начало номера (чистая функция, tests/test_relpick.py)
function relMatch(it, query) {
  const q = query.trim().toLowerCase().replace(/^#/, "");
  if (!q) return true;
  if (/^\d+$/.test(q) && String(it.id).startsWith(q)) return true;
  const name = it.subject.toLowerCase();
  return q.split(/\s+/).every(w => name.includes(w));
}

// Список «с чем связать». id — задача, для которой открыта панель
function relPicker(anchor, id) {
  document.querySelector(".pp")?.remove();
  const me = S.items.get(id), box = document.createElement("div");
  const tasks = [...S.items.values()].filter(x => !x.draft && x.id !== id);
  // Сначала свой проект, в нём — соседи по фазе, дальше по названию
  tasks.sort((a, b) => (pidOf(b.id) === pidOf(id)) - (pidOf(a.id) === pidOf(id)) || (b.parent === me.parent) - (a.parent === me.parent) || a.subject.localeCompare(b.subject));
  let far = [], state = "", timer = 0, seq = 0, idx = -1;
  box.className = "pp relpick";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Добавить связь");
  box.innerHTML = `<div class="pp-title">Связь для «${esc(me.subject)}»</div>` +
    `<div class="explain">Выберите вторую задачу. Поиск идёт по всем проектам OpenProject.</div>` +
    `<input type="text" placeholder="Название или номер задачи" aria-label="Название или номер задачи"><div class="pp-list"></div>`;
  document.body.appendChild(box);
  const search = box.querySelector("input"), list = box.querySelector(".pp-list");
  const row = (x, where) => {
    const had = relsBetween(id, x.id).length ? " · уже связана" : "";
    return `<button type="button" class="rp-row" data-id="${x.id}"><b>${esc(x.subject)}</b><small>#${x.id} · ${esc(where)}${had}</small></button>`;
  };
  const draw = () => {
    const q = search.value.trim();
    const here = tasks.filter(x => relMatch(x, q) && (q || S.showClosed || !x.status.closed)), top = here.slice(0, 200);
    const place = x => (GanttProj.multi() ? ProjectPick.name(pidOf(x.id)) + " · " : "") + whereIs(x.parent) + (x.status.closed ? " · закрыта" : "");
    list.innerHTML = (top.length ? `<h5>На экране</h5>` + top.map(x => row(x, place(x))).join("") : "") +
      (here.length > top.length ? `<div class="explain">Показаны первые 200 — уточните запрос.</div>` : "") +
      (far.length ? `<h5>В других проектах</h5>` + far.map(x => row(x, [x.project, x.type, x.status].filter(Boolean).join(" · "))).join("") : "") +
      (state ? `<div class="explain">${esc(state)}</div>` : !here.length && !far.length ? `<div class="explain">${q ? "Ничего не найдено." : "Других задач на экране нет — найдите по названию или номеру."}</div>` : "");
    idx = -1;
  };
  const ask = async q => {
    const mine = ++seq;
    try {
      const got = await api(`/api/search?q=${encodeURIComponent(q)}`);
      if (mine !== seq) return;
      far = got.filter(x => x.id !== id && !S.items.has(x.id));
      state = "";
    } catch (e) {
      if (mine !== seq) return;
      state = "Поиск по другим проектам не ответил: " + e.message;
    }
    if (box.isConnected) draw();
  };
  search.addEventListener("input", () => {
    clearTimeout(timer);
    seq++;
    far = [];
    const q = search.value.trim().replace(/^#/, "");
    const go = q.length > 1 || /^\d$/.test(q);
    state = go ? "Ищу в других проектах…" : "";
    draw();
    if (go) timer = setTimeout(() => ask(q), 300);
  });
  const done = other => {
    clearTimeout(timer);
    seq++;
    box.remove();
    document.removeEventListener("mousedown", outside, true);
    document.removeEventListener("keydown", key, true);
    if (!other || !S.items.has(id)) return;
    const x = far.find(f => f.id === other);
    if (x) FAR.set(other, x);
    openRelDialog(id, [other], id);
  };
  const outside = e => { if (!box.contains(e.target)) done(); };
  const key = e => {
    const rows = [...list.querySelectorAll(".rp-row")];
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done(); }
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && rows.length) {
      e.preventDefault();
      idx = (idx + (e.key === "ArrowDown" ? 1 : idx < 0 ? 0 : -1) + rows.length) % rows.length;
      rows.forEach((r, i) => r.classList.toggle("on", i === idx));
      rows[idx].scrollIntoView({ block: "nearest" });
    }
    if (e.key === "Enter" && e.target === search) {   // без выбора стрелками — только когда вариант один
      e.preventDefault();
      const r = rows[idx] || (rows.length === 1 && !state ? rows[0] : null);
      if (r) done(+r.dataset.id);
    }
  };
  list.addEventListener("click", e => { const r = e.target.closest(".rp-row"); if (r) done(+r.dataset.id); });
  draw();
  const r = anchor.getBoundingClientRect();
  box.style.left = Math.max(8, Math.min(r.left, innerWidth - box.offsetWidth - 8)) + "px";
  box.style.top = Math.max(8, Math.min(r.bottom + 4, innerHeight - box.offsetHeight - 8)) + "px";
  setTimeout(() => { document.addEventListener("mousedown", outside, true); document.addEventListener("keydown", key, true); });
  search.focus();
}

// Щелчок по задаче в панели. Её нет на экране (другой проект) — находим по номеру и открываем её проект
async function openRelTask(id) {   // goTask занято в people.js
  if (S.items.has(id)) return select(id, true);
  try {
    const w = FAR.get(id) || (await api(`/api/search?q=${id}`)).find(x => x.id === id);
    if (!w) return toast(`Задача #${id} не найдена: возможно, нет прав на её проект.`, true);
    if ((S.pendings.size || S.drafts.size || S.titleEdit || S.descEdit) && S.projects.some(p => p.id === w.projectId) &&
        !await confirmDialog("Уйти без сохранения?", `<p>Задача в проекте «${esc(w.project)}». При переходе туда несохранённые правки и черновики пропадут.</p>`, "Уйти")) return;
    await gOpen(w);
  } catch (e) { toast("Не удалось открыть задачу: " + e.message, true); }
}
