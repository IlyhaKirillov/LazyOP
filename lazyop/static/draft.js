// Общий черновик (1.19.0, просьба пользователя): все правки копятся здесь и уходят в OpenProject одной кнопкой «Сохранить всё».
// Что в нём: S.pendings («13» → Map(ключ поля → правка)), S.relAdds (новые связи, номера отрицательные), S.relDels (убранные связи),
// S.drafts (новые задачи — board.html). S.relBase — связи как на сервере, S.rels — как на экране, с черновиком.
// Удаление задач и создание копий сюда не входят: они пишутся сразу, после своего окна.
// Файл подключается до скрипта board.html; его S, api, toast и прочее нужны только во время вызова.
"use strict";

// ---------- чистые функции (tests/test_draft.py) ----------
// Как читать связь «from <type> to»: вид, с какого конца стрелка, подпись. То же, что normalize_relation в board.py
const REL_READ = { follows: ["order", 1, ""], precedes: ["order", 0, ""], blocks: ["block", 0, ""], blocked: ["block", 1, ""], relates: ["relates", 0, ""],
  duplicates: ["other", 0, "дублирует"], duplicated: ["other", 1, "дублирует"], includes: ["other", 0, "включает"], partof: ["other", 1, "включает"],
  requires: ["other", 0, "требует"], required: ["other", 1, "требует"] };
function relFromSpec(spec, id, nameOf = () => "") {
  const [kind, back, label] = REL_READ[spec.type] || ["other", 0, spec.type], [src, dst] = back ? [spec.to, spec.from] : [spec.from, spec.to];
  return { id, type: spec.type, kind, label, fromId: spec.from, toId: spec.to, src, srcTitle: nameOf(src), dst, dstTitle: nameOf(dst), lag: null };
}
const relMerge = (base, adds, dels) => [...base.filter(r => !dels.has(r.id)), ...adds.values()];
const samePair = (a, b) => (a.fromId === b.fromId && a.toId === b.toId) || (a.fromId === b.toId && a.toId === b.fromId);
// Правки связей для показа и записи: новая вместе с той, которую она заменяет (между двумя задачами связь одна), и просто убранные
function relOps(adds, dels) {
  const left = new Set(dels.values()), out = [];
  for (const add of adds.values()) {
    const old = [...left].filter(r => samePair(r, add));
    old.forEach(r => left.delete(r));
    out.push({ key: add.id, add, dels: old });
  }
  for (const r of left) out.push({ key: r.id, add: null, dels: [r] });
  return out;
}
// Значения задачи в том же виде, что vals: по ним видно, менял ли её кто-то ещё с момента загрузки
function draftNow(it, vals, priorityId) {
  const f = { subject: it.subject, status: it.status?.id, priority: priorityId, description: it.description || "", percentDone: it.percentDone || 0 };
  const out = {};
  for (const [group, v] of Object.entries(vals)) {
    const src = group === "fields" ? f : group === "people" ? { assignees: it.assignees?.map(p => p.href), reviewers: it.reviewers?.map(p => p.href) } : it;
    out[group] = Object.fromEntries(Object.keys(v).map(k => [k, src[k] ?? null]));
  }
  return out;
}
// Чем задача отличается от ожидаемого. skipDates — сроки мог сдвинуть сам OpenProject после предыдущей нашей правки
function draftClash(now, want, skipDates) {
  const flat = v => Array.isArray(v) ? [...v].sort().join() : typeof v === "string" ? v.replace(/\r\n/g, "\n").trimEnd() : v ?? null;
  return Object.keys(want).some(g => !(skipDates && g === "dates") && Object.keys(want[g]).some(k => flat(now[g][k]) !== flat(want[g][k])));
}

// ---------- состояние ----------
const draftDirty = () => !!(S.pendings.size || S.drafts.size || S.relAdds.size || S.relDels.size);
const draftCount = () => [...S.pendings.values()].reduce((n, m) => n + m.size, 0) + relOps(S.relAdds, S.relDels).length + S.drafts.size;
function relRefresh() { S.rels = relMerge(S.relBase, S.relAdds, S.relDels); }
// После чтения с сервера: убрать из черновика то, чего больше нет
function draftSync(relations) {
  S.relBase = relations;
  const ids = new Set(relations.map(r => r.id));
  for (const id of [...S.relDels.keys()]) if (!ids.has(id)) S.relDels.delete(id);
  for (const [id, r] of [...S.relAdds]) if (!S.items.has(r.src) && !S.items.has(r.dst)) S.relAdds.delete(id);
  relRefresh();
}
function draftClear() {
  S.pendings.clear(); S.relAdds.clear(); S.relDels.clear(); S.draftErr.clear();
  for (const id of [...S.drafts.keys()]) removeDraft(id);
  S.titleEdit = S.descEdit = S.moveSlot = null;
  S.undo = S.undo.filter(h => !h.step && !h.draftId);
  S.redo = S.redo.filter(h => !h.step && !h.draftId);
  relRefresh();
  updateHistButtons();
}
// Ctrl+Z до сохранения возвращает черновик на шаг назад: запись истории хранит его целиком — до и после
const draftState = () => ({ pend: new Map([...S.pendings].map(([k, m]) => [k, new Map(m)])), adds: new Map(S.relAdds), dels: new Map(S.relDels),
  drafts: new Map(S.drafts), slots: S.moveSlot });
function draftPut(st) {
  S.pendings = new Map([...st.pend].filter(([k]) => S.items.has(+k)).map(([k, m]) => [k, new Map(m)]));
  S.relAdds = new Map(st.adds);
  S.relDels = new Map([...st.dels].filter(([id]) => S.relBase.some(r => r.id === id)));
  for (const id of [...S.drafts.keys()]) if (!st.drafts.has(id)) removeDraft(id);
  for (const [id, d] of st.drafts) if (!S.drafts.has(id)) restoreDraft(d);
  S.moveSlot = st.slots;
  S.titleEdit = S.descEdit = null;
  relRefresh();
}
// sig — чтобы набор текста и вращение колеса были одним шагом, а не десятками
function draftStep(label, sig, change) {
  const before = draftState();
  change();
  const after = draftState(), top = S.undo.at(-1), now = Date.now();
  if (sig && top?.step && top.sig === sig && now - top.at < 1500) {
    top.after = after; top.at = now; S.redo = [];
    return updateHistButtons();
  }
  const h = { local: true, step: true, sig, at: now, label, before, after };
  h.undoLocal = () => draftPut(h.before);
  h.redoLocal = () => draftPut(h.after);
  pushHistory(h);
}
// Новая задача создана в OpenProject — из истории черновика её убираем, иначе Ctrl+Y создал бы её второй раз
function forgetDraft(id) {
  S.drafts.delete(id);
  S.draftErr.delete("d" + id);
  const keep = h => h.draftId !== id;
  S.undo = S.undo.filter(keep); S.redo = S.redo.filter(keep);
  for (const h of [...S.undo, ...S.redo]) if (h.step) { h.before.drafts.delete(id); h.after.drafts.delete(id); }
  updateHistButtons();
}

// ---------- правки задач ----------
// Правка: { key, group: fields|dates|people|parent, name, will, was(it), vals(it) → {before, after} | null, note }.
// vals считается от текущих данных задачи, поэтому после «Обновить» правка остаётся верной.
// Групповая правка раскладывается по задачам: смена выделения её не трогает.
const scopeIds = () => S.multi.size >= 2 ? multiIds() : S.sel ? [S.sel] : [];
const pendOf = id => S.pendings.get(String(id));
// Правки набора задач; у нескольких — общие, а где они разные, will = «разные»
function pend(ids) {
  if (ids.length < 2) return pendOf(ids[0]);
  const out = new Map();
  for (const id of ids) for (const [k, p] of pendOf(id) || []) {
    const was = out.get(k);
    out.set(k, was && was.will !== p.will ? { ...was, will: "разные" } : was || p);
  }
  return out.size ? out : undefined;
}
const setParts = (ids, part) => {
  for (const id of ids) {
    const k = String(id), m = S.pendings.get(k) || new Map();
    if (part.vals(S.items.get(id))) m.set(part.key, part);
    else m.delete(part.key);   // вернули прежнее значение — менять нечего
    if (m.size) S.pendings.set(k, m); else S.pendings.delete(k);
    S.draftErr.delete("t" + id);
  }
};
const stepName = (what, ids) => `${what.toLowerCase()} ${ids.length > 1 ? `у ${ids.length} задач` : `«${S.items.get(ids[0])?.subject}»`} (не сохранено)`;
function putPart(ids, part, quiet) {
  draftStep(stepName(part.name, ids), part.key + ":" + ids.join(), () => setParts(ids, part));
  if (quiet) return;
  if (part.group === "people") return render();   // имена видны и на плитке
  renderPanel(); markUnsaved();
}
function dropParts(ids, key) {
  draftStep(stepName("отмена правки", ids), "", () => {
    for (const id of ids) {
      const m = pendOf(id);
      if (key) m?.delete(key);
      if (!key || !m?.size) S.pendings.delete(String(id));
      if (!key || key === "parent") S.moveSlot = (S.moveSlot || []).filter(s => s.id !== id);
      if (S.titleEdit?.id === id && (!key || key === "subject")) S.titleEdit = null;
      if (S.descEdit?.id === id && (!key || key === "description")) S.descEdit = null;
      S.draftErr.delete("t" + id);
    }
  });
}
function markUnsaved() {
  renderDraftBar();
  if (S.gantt) return Gantt.draw();
  for (const el of document.querySelectorAll("#canvas .wp, #canvas .frame")) el.classList.toggle("unsaved", S.pendings.has(el.dataset.id));
  rollPaint();
}
const cutText = (s, n = 90) => s.length > n ? s.slice(0, n - 1) + "…" : s;
// Список в панели — правки того, что выделено. Пока открыто только поле названия или описания, кнопки есть у него самого
function pendHtml(ids) {
  const parts = [...(pend(ids)?.values() || [])], one = ids.length === 1 ? S.items.get(ids[0]) : null;
  const open = p => one && ((p.key === "subject" && S.titleEdit?.id === one.id) || (p.key === "description" && S.descEdit?.id === one.id));
  if (!parts.length || parts.every(open)) return "";
  const row = p => {
    const n = ids.filter(i => pendOf(i)?.has(p.key)).length;
    return `<div class="pend-row"><span>${esc(p.name)}: ` + (one ? (p.was ? `${esc(p.was(one))} → ` : "") + `<b>${esc(cutText(p.will))}</b>`
      : `<b>${esc(cutText(p.will))}</b> <span class="muted">(изменится у ${n} из ${ids.length})</span>`) +
      `</span><button class="xbtn" data-pend="drop" data-key="${esc(p.key)}" title="Убрать эту правку">×</button></div>`;
  };
  const notes = [...new Set(parts.map(p => p.note).filter(Boolean))], err = ids.map(i => S.draftErr.get("t" + i)).filter(Boolean);
  const all = draftCount(), mine = ids.reduce((n, i) => n + (pendOf(i)?.size || 0), 0);
  return `<div class="confirm"><b>Не сохранено в OpenProject</b>${parts.map(row).join("")}${rollPendHtml(ids)}` +
    err.map(e => `<div class="derr">${esc(e)}</div>`).join("") + notes.map(n => `<div class="explain">${esc(n)}</div>`).join("") +
    `<div class="btns"><button class="primary" data-pend="save"${all > mine ? ' title="Вместе с правками остальных задач и связей"' : ""}>${all > mine ? `Сохранить всё (${all})` : "Сохранить в OpenProject"}</button>` +
    `<button data-pend="cancel">Отмена</button></div></div>`;
}
const pendBox = ids => `<div id="pendBox">${pendHtml(ids)}</div>`;
// Обновить только список, не трогая остальную панель (курсор в поле, перетаскивание полосы %)
function refreshPend() { const b = document.querySelector("#pendBox"); if (b) b.innerHTML = pendHtml(scopeIds()); markUnsaved(); }

// ---------- связи ----------
let relSeq = 0;
const relEnd = id => S.items.get(id)?.subject || (typeof relItem === "function" && relItem(id).subject) || "#" + id;
const relKindName = r => OP_REL[KIND_OPT[relKindOf(r)]]?.name || r.label || r.type;
// Добавить и убрать связи в черновике. keep — чья панель останется открытой
function saveRelations(addSpecs, delRels, label, keep = null) {
  const made = [];
  draftStep(label + " (не сохранено)", "", () => {
    for (const r of delRels) if (r.id < 0) S.relAdds.delete(r.id); else S.relDels.set(r.id, r);
    for (const s of addSpecs) {
      const back = [...S.relDels.values()].find(r => sameSpec(s, specOf(r)));
      if (back) { S.relDels.delete(back.id); made.push(back.id); continue; }   // вернули ту, что убирали
      const r = relFromSpec(s, --relSeq, relEnd);
      S.relAdds.set(r.id, r);
      made.push(r.id);
    }
    for (const id of [...S.draftErr.keys()]) if (id[0] === "r") S.draftErr.delete(id);
    relRefresh();
  });
  S.multi.clear();
  S.sel = keep;
  S.selRel = keep == null && made.length === 1 ? made[0] : null;
  render();
}
function deleteRelation(r) {
  if (!r || viewBlock()) return;
  const fresh = r.id < 0;
  saveRelations([], [r], `удаление связи «${relEnd(r.src)}» — «${relEnd(r.dst)}»`, S.sel);
  toast(fresh ? "Связь убрана." : "Связь убрана со схемы. Из OpenProject она исчезнет после «Сохранить всё». Вернуть — Ctrl+Z.");
}
function dropRelOp(key) {
  const op = relOps(S.relAdds, S.relDels).find(o => o.key === key);
  if (!op) return;
  draftStep("отмена правки связи", "", () => {
    if (op.add) S.relAdds.delete(op.add.id);
    for (const r of op.dels) S.relDels.delete(r.id);
    S.draftErr.delete("r" + key);
    relRefresh();
  });
  if (S.selRel === key) S.selRel = null;
}

// ---------- полоса «Не сохранено» внизу окна ----------
let barOpen = false, barHtml = "", savingPend = false, saveText = "";
function relOpText(o) {
  const r = o.add || o.dels[0], pair = `«${esc(relEnd(r.src))}» → «${esc(relEnd(r.dst))}»`;
  if (!o.add) return `Удалить связь ${pair} <span class="muted">(${esc(relKindName(r))})</span>`;
  return o.dels.length ? `Связь ${pair}: ${esc(o.dels.map(relKindName).join(", "))} → <b>${esc(relKindName(r))}</b>` : `Новая связь ${pair}: <b>${esc(relKindName(r))}</b>`;
}
function draftListHtml() {
  const err = k => S.draftErr.has(k) ? `<div class="derr">Не сохранилось: ${esc(S.draftErr.get(k))}</div>` : "";
  const x = (what, title) => `<button type="button" class="xbtn" data-db="${what}" title="${title}">×</button>`;
  const ids = [...S.pendings.keys()].map(Number), rels = relOps(S.relAdds, S.relDels), out = [];
  for (const d of S.drafts.values())
    out.push(`<div class="db-item"><div class="pend-row"><span>Новая: <span class="lnk" data-db="go:${d.id}">${esc(d.subject || "без названия")}</span> <span class="muted">${esc(d.type.name)}, ${esc(whereIs(d.parent))}</span></span>${x("draft:" + d.id, "Убрать новую задачу")}</div>${err("d" + d.id)}</div>`);
  for (const id of ids) {
    const it = S.items.get(id);
    out.push(`<div class="db-item"><span class="lnk" data-db="go:${id}">#${id} ${esc(it.subject)}</span>` + [...pendOf(id).values()].map(p =>
      `<div class="pend-row"><span>${esc(p.name)}: ${p.was ? esc(cutText(p.was(it))) + " → " : ""}<b>${esc(cutText(p.will))}</b></span>${x(`part:${id}:${p.key}`, "Убрать эту правку")}</div>`).join("") + err("t" + id) + `</div>`);
  }
  for (const o of rels) out.push(`<div class="db-item"><div class="pend-row"><span>${relOpText(o)}</span>${x("rel:" + o.key, "Убрать эту правку")}</div>${err("r" + o.key)}</div>`);
  const roll = ids.length ? rollPendHtml(ids) : "";
  return out.join("") + (roll ? `<div class="db-item">${roll}</div>` : "");
}
function renderDraftBar() {
  const bar = document.querySelector("#draftBar");
  if (!bar) return;
  const n = draftCount(), show = (n > 0 || savingPend) && !!S.shown;
  document.body.classList.toggle("has-draft", show);
  bar.hidden = !show;
  if (!show) { barOpen = false; barHtml = bar.innerHTML = ""; return; }
  const bad = S.draftErr.size;
  const html = (barOpen ? `<div class="db-list">${draftListHtml()}</div>` : "") +
    `<div class="db-row"><button type="button" class="db-more" data-db="more" aria-expanded="${barOpen}"><i></i>Не сохранено: <b>${n}</b>${bad ? ` <span class="derr">отказов: ${bad}</span>` : ""}<span class="arr">${barOpen ? "▾" : "▴"}</span></button>` +
    `<span class="db-say">${esc(savingPend ? saveText : "")}</span>` +
    `<button type="button" data-db="cancel"${savingPend ? " disabled" : ""}>Отменить всё</button>` +
    `<button type="button" class="primary" data-db="save"${savingPend ? " disabled" : ""}>${savingPend ? "Сохраняю…" : "Сохранить всё"}</button></div>`;
  if (html === barHtml) return;
  const top = bar.querySelector(".db-list")?.scrollTop || 0;
  bar.innerHTML = barHtml = html;
  document.body.style.setProperty("--dbh", bar.offsetHeight + "px");   // сообщения — над полосой
  if (barOpen) bar.querySelector(".db-list").scrollTop = top;
}
document.addEventListener("click", e => {
  const b = e.target.closest("#draftBar [data-db]");
  if (b) {
    const [what, id, key] = b.dataset.db.split(":");
    if (what === "more") { barOpen = !barOpen; return renderDraftBar(); }
    if (what === "go") return void (select(+id, true), revealItem(+id));
    if (savingPend || viewBlock()) return;
    if (what === "save") return void saveAll();
    if (what === "cancel") {
      draftStep("отмена всех несохранённых правок", "", () => draftPut({ pend: new Map(), adds: new Map(), dels: new Map(), drafts: new Map(), slots: null }));
      S.draftErr.clear();
      toast("Черновик очищен. Вернуть — Ctrl+Z.");
    }
    if (what === "part") dropParts([+id], key);
    if (what === "rel") dropRelOp(+id);
    if (what === "draft") return dropDraft(+id);
    return render();
  }
  const p = e.target.closest("#panel [data-pend]");
  if (!p || savingPend) return;
  if (p.dataset.pend === "save") return void saveAll();
  if (viewBlock()) return;
  dropParts(scopeIds(), p.dataset.pend === "drop" ? p.dataset.key : null);
  render();
});

// ---------- запись ----------
const isClash = e => e.status === 409 || /lock|conflict|409|meantime/i.test(e.message);
const priorityIdOf = it => (S.meta.priorities || []).find(p => p.name === it.priority)?.id;
// Свежие данные проекта без перерисовки (номера версий меняются и у родителей, и у тех, кого сдвинул OpenProject)
async function freshItems(pid) {
  const shown = S.shown, board = await api(`/api/board?project=${pid}`);
  if (S.shown !== shown) throw new Error("открыт другой проект");
  for (const x of board.items) { const was = S.items.get(x.id); if (was) S.items.set(x.id, was.pid ? { ...x, pid: was.pid } : x); }
}
// Записать vals задаче id. want — что должно быть у неё сейчас. Версия устарела: перечитываем и повторяем,
// только если эти же поля никто не менял; иначе — отказ, чужая правка не затирается.
async function applyFresh(id, vals, want, skipDates) {
  const send = async () => {
    const res = await applyChange({ id }, vals), was = S.items.get(id);
    if (res.item) S.items.set(id, was.pid ? { ...res.item, pid: was.pid } : res.item);
  };
  try { return await send(); }
  catch (e) {
    if (!isClash(e)) throw e;
    const lv = S.items.get(id).lockVersion;
    await freshItems(pidOf(id));
    const it = S.items.get(id);
    if (it.lockVersion === lv) throw e;
    if (draftClash(draftNow(it, want, priorityIdOf(it)), want, skipDates)) throw new Error("эти же поля уже изменил кто-то другой. Проверьте задачу и сохраните ещё раз");
    await send();
  }
}
// Создать задачу из черновика → номер
async function createDraft(it) {
  const res = await api("/api/create_one", { project: pidOf(it.id), type: it.type.id, subject: it.subject.trim(),
    description: it.description, parent: it.parent, start: it.start, due: it.milestone ? null : it.due,
    milestone: it.milestone, priority: it.priorityId,
    assignees: it.assignees.map(p => p.href), reviewers: it.reviewers.map(p => p.href) });
  forgetDraft(it.id);
  if (S.place[it.id]) { S.place[res.id] = S.place[it.id]; delete S.place[it.id]; savePlace(); }
  if (S.sel === it.id) S.sel = res.id;
  return res.id;
}
// Весь черновик в OpenProject. Отказ по одной правке не мешает остальным: она остаётся в списке с причиной.
// → true, если всё ушло
async function saveAll() {
  if (savingPend || viewBlock()) return false;
  const jobs = [], sent = new Map(), ops = relOps(S.relAdds, S.relDels), drafts = [...S.drafts.values()];
  if (drafts.some(d => !d.subject.trim())) { select(drafts.find(d => !d.subject.trim()).id, true); toast("У новой задачи нет названия.", true); return false; }
  for (const [k, m] of S.pendings) {
    const id = +k, it = S.items.get(id), before = {}, after = {}, parts = [...m.values()];
    if (m.has("subject") && !m.get("subject").value) { toast(`Название не может быть пустым: #${id} «${it.subject}».`, true); return false; }
    for (const p of parts) {
      const v = p.vals(it);
      if (!v) continue;
      before[p.group] = { ...before[p.group], ...v.before };
      after[p.group] = { ...after[p.group], ...v.after };
    }
    sent.set(id, parts);
    if (Object.keys(after).length) jobs.push({ id, before, after, names: parts.map(p => p.name.toLowerCase()).join(", ") });
  }
  if (!jobs.length && !ops.length && !drafts.length) { S.pendings.clear(); render(); return true; }
  // Сначала родители, потом вложенные: правка вложенной меняет версию родителя, а не наоборот
  const depth = id => rollChain([id]).size;
  jobs.sort((a, b) => depth(a.id) - depth(b.id));

  const pid = projectSel.value, prev = datesSnap(), chain = rollChain(jobs.map(j => j.id)), bad = [], n0 = draftCount(), total = jobs.length + ops.length + drafts.length;
  const done = { jobs: [], added: [], removed: [], made: [] };   // added, removed: { spec, id } — номер меняется при пересоздании
  let step = 0;
  const say = () => { saveText = total > 1 ? `${Math.min(++step, total)} из ${total}` : ""; renderDraftBar(); };
  const fail = (key, name, e) => { S.draftErr.set(key, e.message); bad.push(`${name}: ${e.message}`); };
  savingPend = true;
  S.draftErr.clear();
  document.querySelectorAll('[data-pend="save"], [data-act="titleSave"], [data-act="descSave"]').forEach(b => { b.disabled = true; });
  try {
    for (const d of drafts) {
      say();
      try { done.made.push(await createDraft(d)); } catch (e) { fail("d" + d.id, `«${d.subject}»`, e); }
    }
    for (const o of ops) if (!o.add) {
      const r = o.dels[0];
      say();
      try { await delRel(r.id); S.relDels.delete(r.id); done.removed.push({ spec: specOf(r), id: r.id }); }
      catch (e) { fail("r" + o.key, `связь «${relEnd(r.src)}» — «${relEnd(r.dst)}»`, e); }
    }
    // Порядок бывает важен (закрыть блокирующую раньше блокируемой): после удачных правок отказанные пробуем ещё раз
    let queue = jobs, again = 0;
    while (queue.length) {
      const left = [];
      for (const j of queue) {
        if (!again) say();
        try {
          const was = S.items.get(j.id).percentDone || 0;
          await applyFresh(j.id, j.after, j.before, done.jobs.length > 0);
          // При закрытии OpenProject сам ставит 100% — для Ctrl+Z запоминаем прежний %
          if (j.after.fields?.status && j.after.fields.percentDone === undefined && (S.items.get(j.id).percentDone || 0) !== was) j.before.fields.percentDone = was;
          done.jobs.push(j);
          const m = pendOf(j.id);   // убираем только отправленное: за время запроса могли поправить что-то ещё
          for (const p of sent.get(j.id)) if (m?.get(p.key) === p) m.delete(p.key);
          if (m && !m.size) S.pendings.delete(String(j.id));
          if (S.titleEdit?.id === j.id && !m?.has("subject")) S.titleEdit = null;
          if (S.descEdit?.id === j.id && !m?.has("description")) S.descEdit = null;
        } catch (e) { left.push({ j, e }); }
      }
      if (left.length && left.length < queue.length && ++again < 3) { queue = left.map(x => x.j); continue; }
      for (const { j, e } of left) fail("t" + j.id, `#${j.id} «${S.items.get(j.id)?.subject}»`, e);
      break;
    }
    for (const o of ops) if (o.add) {
      say();
      const gone = [];
      try {
        for (const r of o.dels) { await delRel(r.id); gone.push(r); }
        const r = await addRel(normSpec(specOf(o.add)));
        S.relAdds.delete(o.add.id);
        for (const x of gone) { S.relDels.delete(x.id); done.removed.push({ spec: specOf(x), id: x.id }); }
        done.added.push({ spec: normSpec(specOf(o.add)), id: r.id });
        if (S.selRel === o.add.id) S.selRel = r.id;
      } catch (e) {
        // Замена не удалась — прежнюю связь возвращаем, правка остаётся в черновике
        for (const x of gone) {
          S.relDels.delete(x.id);
          try { const r = await addRel(normSpec(specOf(x))); REL_ALIAS.set(x.id, r.id); S.relDels.set(r.id, r); }
          catch (e2) { done.removed.push({ spec: specOf(x), id: x.id }); e = new Error(e.message + "; прежняя связь удалена и не вернулась: " + e2.message); }
        }
        fail("r" + o.key, `связь «${relEnd(o.add.src)}» → «${relEnd(o.add.dst)}»`, e);
      }
    }
    const okN = done.jobs.length + done.added.length + done.removed.length + done.made.length;
    const saved = Math.max(1, n0 - draftCount());
    const first = bad.length === 1 ? bad[0].replace(/\.$/, "") + ". Правка осталась в черновике." : `Не прошло: ${bad.length}. Они остались в черновике, причины — в списке внизу.`;
    let rolled = "";
    if (okN) {
      // Перенесли перетаскиванием — плитка встаёт туда, куда её отпустили
      // (y чуть меньше: при равной высоте перенесённая плитка встаёт первой, соседи уступают)
      const landed = (S.moveSlot || []).filter(m => done.jobs.some(j => j.id === m.id && j.after.parent));
      for (const m of landed) S.place[m.id] = { pk: m.pk, x: m.x, y: m.y - 1 };
      if (landed.length) { savePlace(); S.moveSlot = S.moveSlot.filter(m => !landed.includes(m)); }
      // Шаги черновика больше не нужны: вместо них одна запись на всё сохранение
      S.undo = S.undo.filter(h => !h.step); S.redo = S.redo.filter(h => !h.step);
      // % родителей — прежних и новых (после переноса и создания)
      for (const j of done.jobs) if (j.after.parent) for (const i of [j.after.parent.parent, ...rollChain([j.after.parent.parent])]) if (i) chain.add(i);
      if (done.made.length && rollOn()) { await rollRefresh(pid); for (const i of rollChain(done.made)) chain.add(i); }
      const roll = await rollSave(chain);
      rolled = rollDoneText(roll);
      const one = done.jobs.length === 1 && okN === 1 ? done.jobs[0] : null;
      const label = one ? `${one.names} «${S.items.get(one.id)?.subject}»` : `сохранение ${saved} ${plural(saved, "правки", "правок", "правок")}`;
      if (okN > done.made.length) pushHistory({ label, run: back => replaySave(done, roll.done, back) });
      updateHistButtons();
      const text = one ? `Сохранено в OpenProject: ${one.names}.` : okN === done.made.length ? `Создано в OpenProject: ${okN}.` : `Сохранено в OpenProject: ${saved} ${plural(saved, "правка", "правки", "правок")}.`;
      const except = new Set(done.jobs.filter(j => j.after.dates).map(j => j.id));
      await load({ except, prev });
      toast((bad.length ? `Сохранено ${saved} из ${n0}. ` + first : text) + rolled, !!(bad.length || roll.bad.length), bad.length || roll.bad.length ? 12000 : rolled ? 6000 : 3500);
    } else toast("Не сохранено. " + first, true, 12000);
  } catch (e) { toast("Сохранение прервано: " + e.message + ". Нажмите «Обновить».", true, 12000); }
  finally {
    savingPend = false;
    if (bad.length) barOpen = true;
    if (S.shown) render();
  }
  return !bad.length && !draftDirty();
}
// Ctrl+Z и Ctrl+Y для всего сохранения сразу. Неудачи не останавливают остальное. → текст о них (или "")
const REL_ALIAS = new Map();   // прежний номер связи → новый: пересозданная связь получает другой
const relNow = id => { while (REL_ALIAS.has(id)) id = REL_ALIAS.get(id); return id; };
async function replaySave(done, roll, back) {
  const bad = [];
  let ok = 0;
  const run = async (name, fn) => { try { await fn(); ok++; } catch (e) { bad.push(`${name}: ${e.message}`); } };
  const [gone, again] = back ? [done.added, done.removed] : [done.removed, done.added];
  for (const x of gone) await run("связь", () => delRel(relNow(x.id)));
  let n = 0;
  for (const j of back ? [...done.jobs].reverse() : done.jobs)
    await run(`#${j.id}`, async () => {
      if (!S.items.has(j.id)) throw new Error("задачи больше нет");
      await applyFresh(j.id, back ? j.before : j.after, back ? j.after : j.before, n++ > 0);
    });
  for (const x of again) await run("связь", async () => { const r = await addRel(normSpec(x.spec)); REL_ALIAS.set(relNow(x.id), r.id); });
  if (!ok && bad.length) throw new Error(bad.join("; "));
  const made = done.made.length ? ` Созданные задачи остались: ${done.made.map(i => "#" + i).join(", ")}.` : "";
  return (bad.length ? " Не всё: " + bad.join("; ") + "." : "") + made + await rollStep(roll, back);
}

// ---------- уход с несохранённым ----------
// → true, если можно уходить. where — «в другой проект», «в другой раздел»…
async function leaveDraft(where) {
  if (!draftDirty()) return true;
  if (savingPend) { toast("Идёт сохранение, подождите."); return false; }
  const n = draftCount(), v = await new Promise(resolve => {
    const bg = document.createElement("div");
    bg.className = "modal-bg";
    bg.innerHTML = `<div class="modal" role="dialog"><div class="modal-head"><h2>Есть несохранённое</h2><button class="close" data-v="">×</button></div>` +
      `<div class="modal-body"><p>В черновике ${n} ${plural(n, "правка", "правки", "правок")}, в OpenProject этого ещё нет. При переходе ${esc(where)} черновик пропадёт.</p>` +
      `<div class="foot"><button data-v="">Остаться</button><button data-v="drop" style="color:var(--err)">Не сохранять</button><button class="primary" data-v="save">Сохранить и перейти</button></div></div></div>`;
    document.body.appendChild(bg);
    const fin = x => { bg.remove(); document.removeEventListener("keydown", key, true); resolve(x); };
    const key = e => { if (e.key === "Escape") { e.stopPropagation(); fin(""); } };
    document.addEventListener("keydown", key, true);
    bg.querySelectorAll("[data-v]").forEach(b => b.onclick = () => fin(b.dataset.v));
    bg.querySelector(".primary").focus();
  });
  if (v === "save") return saveAll();
  if (v === "drop") { draftClear(); return true; }
  return false;
}
