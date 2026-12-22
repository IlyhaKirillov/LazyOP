// Люди (1.14.0): щелчок по имени на плитке, в панели и в «Обзоре» — меню: профиль, просмотр задач, назначение.
// Подключается после основного скрипта board.html и пользуется его функциями (S, api, select, putPart, showCtx…).
"use strict";

const PW = { tasks: null, profile: null, z: 45 };   // открытые окна
const ROLE = { assignees: "assignee", reviewers: "reviewer" };
const personKey = href => (/\/(users|groups|placeholder_users)\/(\d+)$/.exec(href || "") || []).slice(1);

// ---------- меню по имени ----------
function personMenu(x, y, p, extra) {
  const can = !S.view && S.meta;
  showCtx(x, y, [
    { head: p.name },
    { label: "Профиль", run: () => openProfile(p, x, y) },
    { label: "Просмотр задач", run: () => openPersonTasks(p, x, y) },
    can && "-",
    can && { label: "Назначить исполнителем…", run: () => startPick(p, "assignees") },
    can && { label: "Назначить проверяющим…", run: () => startPick(p, "reviewers") },
    can && extra && "-",
    can && extra,
  ]);
}
// Имена в «Обзоре» и в панели задачи. Щелчок мимо имени, по кнопке со стрелкой ▾, открывает список, как раньше
$("#panel").addEventListener("click", e => {
  const el = e.target.closest("[data-ph]");
  if (!el || !$("#panel").contains(el)) return;
  e.preventDefault();
  e.stopPropagation();
  const btn = el.closest(".pchoose");
  personMenu(e.clientX, e.clientY, { href: el.dataset.ph, name: el.dataset.pn },
    btn && { label: "Изменить список…", run: () => btn.click() });
}, true);

// ---------- назначение: выбрать задачу на схеме ----------
S.pick = null;
// Список назначаемых OpenProject отдаёт не всегда; если он есть — чужого в нём сервер не примет
function canAssign(p) {
  const us = S.meta?.users || [];
  if (!us.length || us.some(u => userHref(u) === p.href)) return true;
  toast(`OpenProject не разрешает назначать ${p.name} в этом проекте: нет в списке исполнителей.`, true, 7000);
  return false;
}
function startPick(p, list) {
  if (viewBlock() || !canAssign(p)) return;
  stopPick();
  S.pick = { p, list };
  document.body.classList.add("picking");
  const bar = document.createElement("div");
  bar.id = "pickBar";
  bar.innerHTML = `${avatarHtml(p.href, p.name, 22)}<span>Щёлкните по задаче или заголовку фазы: <b>${esc(p.name)}</b> — ${list === "assignees" ? "исполнитель" : "проверяющий"}</span>` +
    `<button type="button">Отмена (Esc)</button>`;
  bar.querySelector("button").onclick = stopPick;
  $("#graphBox").appendChild(bar);
}
function stopPick() {
  S.pick = null;
  document.body.classList.remove("picking");
  $("#pickBar")?.remove();
}
function assignTo(id, p, list) {
  const it = S.items.get(id), field = ROLE[list];
  if (!it) return;
  const now = shownPeople(it, list), multi = S.meta.fields[field].multi;
  if (now.some(x => x.href === p.href)) return toast(`${p.name} уже ${list === "assignees" ? "исполнитель" : "проверяющий"} «${it.subject}».`);
  const next = multi ? [...now, p] : [p];
  if (it.draft) it[list] = next.map(x => ({ href: x.href, name: x.name }));
  if (S.sel !== id || S.multi.size) select(id);
  if (!it.draft) putPart([id], partPeople(list, S.fields[field], next.map(x => x.href)), true);
  render();
  toast(`${p.name} → «${it.subject}». ` + (it.draft ? "Уйдёт в OpenProject вместе с черновиком." : "Проверьте и нажмите «Сохранить в OpenProject»."));
}
// Пока идёт выбор, плитки не тащатся и не выделяются; пустое место по-прежнему двигает схему
$("#wrap").addEventListener("mousedown", e => {
  if (S.pick && e.button === 0 && e.target.closest(".wp, .frame-head, .ldot, .rsz, .xport, path.hit, .eh")) { e.preventDefault(); e.stopPropagation(); closeCtx(); }
}, true);
function pickClick(e) {
  if (!S.pick) return;
  e.preventDefault();
  e.stopPropagation();
  const el = e.target.closest(".wp, .frame-head, .trow");
  if (!el || dragJustEnded()) return;
  const { p, list } = S.pick, id = +(el.dataset.id || el.parentElement.dataset.id);
  stopPick();
  assignTo(id, p, list);
}
$("#wrap").addEventListener("click", pickClick, true);
$("#tree").addEventListener("click", pickClick, true);
$("#wrap").addEventListener("dblclick", e => { if (S.pick) { e.preventDefault(); e.stopPropagation(); } }, true);
document.addEventListener("keydown", e => { if (S.pick && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); stopPick(); } }, true);
projectSel.addEventListener("change", stopPick);
$("#viewMode").addEventListener("change", stopPick);

// ---------- задачи человека деревом ----------
// Строки: { id, subject, type, status, start, due, milestone, parent, parentTitle, roles, unsaved, draft }
function localTasks(href) {
  const out = [];
  for (const it of S.items.values()) {
    const roles = Object.keys(ROLE).filter(k => shownPeople(it, k).some(p => p.href === href));
    if (roles.length) out.push({ ...it, roles, unsaved: !it.draft && roles.some(k => !it[k].some(p => p.href === href)) });
  }
  return out;
}
// Предки, за которыми человек не закреплён, — бледными строками: видно, где лежит задача
function taskTree(list, local) {
  const nodes = new Map(list.map(t => [t.id, { ...t, kids: [] }]));
  const roots = [];
  const parentOf = n => {
    if (!n.parent) return null;
    if (!nodes.has(n.parent)) {
      const it = local && S.items.get(n.parent);
      if (local && !it) return null;
      nodes.set(n.parent, it ? { ...it, roles: [], kids: [] }
        : { id: n.parent, subject: n.parentTitle || "#" + n.parent, roles: [], kids: [], type: {}, status: {} });
    }
    return nodes.get(n.parent);
  };
  const seen = new Set();
  const hang = n => {
    if (seen.has(n.id)) return;
    seen.add(n.id);
    const p = parentOf(n);
    if (p) { p.kids.push(n); hang(p); } else roots.push(n);
  };
  for (const t of list) hang(nodes.get(t.id));
  const first = n => [n.start, ...n.kids.map(first)].filter(Boolean).sort()[0] || "";
  const sort = a => { a.sort((x, y) => (first(x) || "9999").localeCompare(first(y) || "9999") || x.id - y.id); a.forEach(n => sort(n.kids)); };
  sort(roots);
  return roots;
}
const roleTags = r => r.map(k => `<span class="pw-role ${k === "assignees" ? "a" : "r"}" title="${k === "assignees" ? "Исполнитель" : "Проверяющий"}">${k === "assignees" ? "Исп" : "Пров"}</span>`).join("");
function treeHtml(nodes, pid) {
  return `<div class="pw-tree">${nodes.map(n => {
    const mine = n.roles.length > 0, od = n.status?.name && n.type?.name && !n.draft ? overdueDays(n) : 0;
    const sub = mine ? [n.draft ? "черновик" : "#" + n.id, n.type.name, n.draft ? "" : n.status.name, datesText(n)].filter(Boolean).map(esc).join(" · ") : "";
    return `<div class="pw-node"><div class="pw-it${mine ? "" : " dim"}${n.kids.length ? " par" : ""}" data-go="${n.id}" data-pid="${pid}" style="--tc:${esc(n.type?.color || "#8a94a3")}"` +
      ` title="${mine ? "Показать на схеме" : "Здесь лежит задача. За этой фазой человек не закреплён"}">` +
      `<span class="n"><b>${esc(n.subject)}</b>${sub ? `<span class="sub">${sub}${n.unsaved ? ' · <span class="uns">не сохранено</span>' : ""}</span>` : ""}` +
      (od ? `<span class="sub od">просрочена на ${od} ${plural(od, "день", "дня", "дней")}</span>` : "") + `</span>${roleTags(n.roles)}</div>` +
      (n.kids.length ? treeHtml(n.kids, pid) : "") + `</div>`;
  }).join("")}</div>`;
}
function tasksHtml(list, local, pid, open) {
  const act = list.filter(t => !t.status.closed), done = list.filter(t => t.status.closed);
  return (act.length ? treeHtml(taskTree(act, local), pid) : `<p class="muted pw-none">${done.length ? "Открытых задач нет." : "Задач нет."}</p>`) +
    (done.length ? `<details data-det="done${pid}"${open?.has("done" + pid) ? " open" : ""}><summary>Закрытые: ${done.length}</summary>${treeHtml(taskTree(done, local), pid)}</details>` : "");
}

// ---------- окна ----------
function makeWin(kind, title, x, y) {
  const old = PW[kind];
  let pos = null;
  if (old) { pos = { left: old.el.style.left, top: old.el.style.top }; old.el.remove(); }
  const el = document.createElement("div");
  el.className = "pwin " + kind;
  el.innerHTML = `<div class="pw-head"><span class="t">${title}</span><button type="button" class="pw-x" title="Закрыть">×</button></div><div class="pw-body"></div>`;
  document.body.appendChild(el);
  const w = PW[kind] = { el, body: el.querySelector(".pw-body") };
  const put = (l, t) => {
    el.style.left = Math.max(6, Math.min(l, innerWidth - el.offsetWidth - 6)) + "px";
    el.style.top = Math.max(6, Math.min(t, innerHeight - 60)) + "px";
  };
  w.place = () => { if (pos) Object.assign(el.style, pos); else put(x + 8, Math.min(y + 8, innerHeight - el.offsetHeight - 8)); };
  el.style.zIndex = ++PW.z;
  if (PW.z > 48) { PW.z = 46; for (const k of ["tasks", "profile"]) if (PW[k] && PW[k].el !== el) PW[k].el.style.zIndex = 45; el.style.zIndex = 46; }
  el.addEventListener("mousedown", () => {
    for (const k of ["tasks", "profile"]) if (PW[k]) PW[k].el.style.zIndex = PW[k].el === el ? 46 : 45;
  });
  el.querySelector(".pw-x").onclick = () => { el.remove(); if (PW[kind] === w) PW[kind] = null; };
  el.querySelector(".pw-head").addEventListener("mousedown", e => {
    if (e.button !== 0 || e.target.closest("button")) return;
    e.preventDefault();
    const dx = e.clientX - el.offsetLeft, dy = e.clientY - el.offsetTop;
    const move = m => put(m.clientX - dx, m.clientY - dy);
    const up = () => { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  });
  w.body.addEventListener("click", e => {
    const go = e.target.closest("[data-go]");
    if (go) return void goTask(+go.dataset.go, +go.dataset.pid);
    if (e.target.closest("[data-new]")) return newForPerson(w.p, e.target.closest("[data-new]"));
    const c = e.target.closest("[data-copy]");
    if (c) navigator.clipboard?.writeText(c.dataset.copy).then(() => toast("Почта в буфере обмена"));
  });
  return w;
}
// К задаче на схеме; задача другого проекта — сначала открыть её проект (несохранённое при этом пропало бы)
async function goTask(id, pid) {
  if (pid && String(pid) !== projectSel.value) {
    if (S.projects.some(p => p.id === pid) && (S.pendings.size || S.drafts.size || S.titleEdit || S.descEdit))
      return toast("Есть несохранённые правки или черновики. Сохраните или отмените их, потом переходите в другой проект.", true, 7000);
    await gOpen({ id, projectId: pid });
    if (S.items.has(id)) revealItem(id);
    return;
  }
  if (!S.items.has(id)) return toast("Задачи нет на схеме — нажмите «Обновить».", true);
  if (!S.visible.has(id)) { S.showClosed = true; $("#showClosed").checked = true; }
  select(id, true);
  revealItem(id);
}

function openPersonTasks(p, x, y) {
  const w = makeWin("tasks", `${avatarHtml(p.href, p.name, 22)} Задачи: ${esc(p.name)}`, x, y);
  w.p = p;
  drawTasks();
  w.place();
}
const openDetails = w => new Set([...w.body.querySelectorAll("details[open]")].map(d => d.dataset.det));
function drawTasks() {
  const w = PW.tasks;
  if (!w) return;
  const open = openDetails(w), top = w.body.scrollTop;
  w.body.innerHTML = `<div class="explain">Проект «${esc(projectSel.selectedOptions[0]?.textContent || "")}». Щёлкните по задаче — схема перейдёт к ней.</div>` +
    tasksHtml(localTasks(w.p.href), true, projectSel.value, open) +
    (S.view ? "" : `<button type="button" class="pw-new" data-new><b>＋</b> Новая задача или фаза</button>`);
  w.body.scrollTop = top;
}

// ---------- профиль ----------
async function openProfile(p, x, y) {
  const w = makeWin("profile", "Профиль", x, y);
  w.p = p;
  w.data = null;
  drawProfile();
  w.place();
  const [kind, id] = personKey(p.href);
  try {
    if (!id) throw new Error("неизвестная ссылка на человека");
    w.data = await api(`/api/person?kind=${kind}&id=${id}&project=${projectSel.value}`);
  } catch (e) { w.data = { error: e.message, email: "", projects: null, items: null, unknown: [] }; }
  if (PW.profile !== w) return;   // окно уже закрыли или открыли для другого
  drawProfile();
  const r = w.el.getBoundingClientRect();
  if (r.bottom > innerHeight - 6) w.el.style.top = Math.max(6, innerHeight - r.height - 8) + "px";
}
function drawProfile() {
  const w = PW.profile;
  if (!w) return;
  const p = w.p, d = w.data, cur = projectSel.value, open = openDetails(w), top = w.body.scrollTop;
  // Открытый проект — по схеме (с несохранёнными правками), остальные — как ответил сервер
  const secs = new Map();
  const sec = (id, name) => { if (!secs.has(String(id))) secs.set(String(id), { id, name, roles: [], items: [] }); return secs.get(String(id)); };
  if (cur) sec(cur, projectSel.selectedOptions[0]?.textContent || "").items = localTasks(p.href);
  for (const x of d?.projects || []) sec(x.id, x.name).roles = x.roles;
  for (const t of d?.items || []) if (String(t.projectId) !== cur) sec(t.projectId, t.project).items.push(t);
  const all = [...secs.values()].sort((a, b) => (String(b.id) === cur) - (String(a.id) === cur) || b.items.length - a.items.length || a.name.localeCompare(b.name));
  const mail = !d ? '<span class="muted">загружаю…</span>'
    : d.email ? `<span class="mail">${esc(d.email)}</span> <button type="button" class="xbtn" data-copy="${esc(d.email)}" title="Скопировать почту">⧉</button>`
    : `<span class="muted" title="OpenProject не отдал почту: она скрыта или у вас нет права её видеть">нет почты</span>`;
  const notes = [];
  if (d?.error) notes.push("Профиль загрузился не полностью: " + d.error);
  if (d && !d.projects) notes.push("Список проектов человека OpenProject не отдал.");
  w.body.innerHTML = `<div class="pw-card">${avatarHtml(p.href, p.name, 96)}<div><h2>${esc(d?.name || p.name)}</h2><div class="pw-mail">${mail}</div></div></div>` +
    `<h4>Проекты и задачи</h4>` +
    all.map(s => `<section class="pw-proj"><div class="pw-pn"><b>${esc(s.name)}</b>${s.roles.length ? `<span class="muted">${esc(s.roles.join(", "))}</span>` : ""}</div>` +
      (String(s.id) !== cur && d && (!d.items || d.unknown.includes(s.id)) ? '<p class="muted pw-none" title="OpenProject не отдал задачи этого проекта">Задачи неизвестны.</p>' : tasksHtml(s.items, String(s.id) === cur, s.id, open)) + `</section>`).join("") +
    (d ? "" : `<p class="muted">Загружаю остальные проекты…</p>`) + notes.map(n => `<div class="explain">${esc(n)}</div>`).join("");
  w.body.scrollTop = top;
}
// Вызывается из render(): списки в окнах всегда соответствуют схеме
function refreshPersonWins() { drawTasks(); drawProfile(); }

// ---------- новая задача для человека ----------
// Свободное место: сначала в видимой части схемы, иначе под всем, что есть
function freePoint() {
  const W = 260, H = 170, M = 24, wr = $("#wrap"), z = S.zoom, top = visKids(0).map(i => S.boxes.get(i)).filter(Boolean);
  const free = (x, y) => !top.some(b => x < b.x + b.w + M && x + W + M > b.x && y < b.y + b.h + M && y + H + M > b.y);
  const x0 = Math.max(ROOT_M, wr.scrollLeft / z + M), y0 = Math.max(ROOT_M, wr.scrollTop / z + M);
  for (let y = y0; y + H <= (wr.scrollTop + wr.clientHeight) / z; y += 2 * GRID)
    for (let x = x0; x + W <= (wr.scrollLeft + wr.clientWidth) / z; x += 2 * GRID) if (free(x, y)) return { x: x + 20, y: y + 14 };
  return { x: ROOT_M + 20, y: Math.max(ROOT_M, ...top.map(b => b.y + b.h + 2 * M)) + 14 };
}
function newForPerson(p, btn) {
  if (viewBlock() || !canAssign(p)) return;
  const r = btn.getBoundingClientRect();
  showCtx(r.left, r.top - 8, [{ head: "Создать для: " + p.name }, ...(S.meta?.types || []).map(t => ({ label: t.name, color: t.color, run: () => {
    const id = newDraft(t, null, freePoint(), [p]);
    revealItem(id);
  } }))]);
}
