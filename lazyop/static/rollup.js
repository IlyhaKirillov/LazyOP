// % завершения родительских задач и фаз по вложенным (1.15.0, просьба пользователя). Включается в ⚙, по умолчанию выключено.
// Формула — «простое среднее» OpenProject: среднее по прямым вложенным; у вложенной со своими подзадачами берётся
// её расчётный %, пустой % = 0. Закрытые учитываются, «Отклонена» — нет. Закрытого родителя не пересчитываем.
// Файл подключается до скрипта board.html; его S, api, toast и прочее нужны только во время вызова.

const rollRejected = s => /отклон|reject/i.test(s.name);

// Чистый расчёт (тест — tests/test_rollup.py). list: [{ id, parent, percentDone, status: { name, closed }, draft }] →
// Map(родитель → %). edit(it) — правки поверх данных: { parent, percentDone, status } (любые поля) или null.
function rollCalc(list, edit) {
  const by = new Map();
  for (const it of list) if (!it.draft) by.set(it.id, { ...it, ...(edit?.(it) || {}) });
  const kids = new Map();
  for (const it of by.values()) {
    if (!it.parent || !by.has(it.parent) || rollRejected(it.status)) continue;
    if (!kids.has(it.parent)) kids.set(it.parent, []);
    kids.get(it.parent).push(it);
  }
  const out = new Map(), busy = new Set();
  const value = it => {
    if (out.has(it.id)) return out.get(it.id);
    const list = kids.get(it.id);
    if (!list || it.status.closed || busy.has(it.id)) return it.percentDone ?? (it.status.closed ? 100 : 0);
    busy.add(it.id);
    const v = Math.round(list.reduce((sum, k) => sum + value(k), 0) / list.length);
    busy.delete(it.id);
    out.set(it.id, v);
    return v;
  };
  for (const it of by.values()) value(it);
  return out;
}

const rollOn = () => S.cfg.pct && S.cfg.autoPct;

// Несохранённая правка поля у задачи: своя или групповая. only — учитывать правки только этого набора («13» или «13,14»)
function rollPart(id, key, only) {
  for (const [k, m] of S.pendings) {
    if (only !== undefined && k !== only) continue;
    if (m.has(key) && k.split(",").includes(String(id))) return m.get(key);
  }
  return null;
}
function rollEdit(only) {
  return it => {
    const e = {}, pct = rollPart(it.id, "percentDone", only), st = rollPart(it.id, "status", only), par = rollPart(it.id, "parent", only);
    if (par) e.parent = par.value;
    if (pct) e.percentDone = pct.value;
    if (st) {
      e.status = { name: st.will, closed: !!st.closed };
      // Прогноз: OpenProject команды при закрытии ставит 100% (у всех закрытых так). После записи считаем уже по его данным
      if (st.closed && !it.status.closed && !pct) e.percentDone = 100;
    }
    return e;
  };
}
// На экране: со всеми несохранёнными правками
let rollKept = null;   // на время одной перерисовки (render) — готовый ответ
const rollShown = () => rollKept || (rollOn() ? rollCalc(S.items.values(), rollEdit()) : new Map());
function rollHold(on) { rollKept = null; if (on) rollKept = rollShown(); }
const isRolled = id => rollShown().has(id);
// Как должно быть записано в OpenProject сейчас, без правок
const rollStored = () => rollCalc(S.items.values());

function rollChain(ids, parentOf = it => it.parent) {   // все предки задач
  const out = new Set();
  for (const id of ids) {
    let p = S.items.get(id) && parentOf(S.items.get(id));
    while (p && S.items.has(p) && !out.has(p)) { out.add(p); p = parentOf(S.items.get(p)); }
  }
  return out;
}
// Что изменится у родителей: [{ id, before, after }]. calc — новые значения, ids — кого смотреть (нет — всех)
function rollDiff(calc, ids) {
  const out = [];
  for (const [id, v] of calc) {
    const it = S.items.get(id);
    if (!it.pid && (!ids || ids.has(id)) && (it.percentDone || 0) !== v) out.push({ id, before: it.percentDone, after: v });
  }
  return out;
}
const rollName = id => `«${S.items.get(id)?.subject || "#" + id}»`;
const rollList = list => list.map(d => `<div class="pend-row"><span>#${d.id} ${esc(rollName(d.id))}: ${d.before == null ? "–" : d.before + "%"} → <b>${d.after}%</b></span></div>`).join("");

// Блок «пересчитаются родители» под списком несохранённых правок
function rollPendHtml(ids) {
  if (!rollOn()) return "";
  const only = ids.join(","), edit = rollEdit(only);
  const chain = new Set([...rollChain(ids), ...rollChain(ids, it => ({ ...it, ...edit(it) }).parent)]);
  const list = rollDiff(rollCalc(S.items.values(), edit), chain);
  return list.length ? `<div class="explain">Вместе с этим запишется % родителей:</div>${rollList(list)}` : "";
}
// То же для создания и удаления: extra — новая задача, without — номер удаляемой
function rollNote(what, { extra, without }) {
  if (!rollOn()) return "";
  const src = extra || S.items.get(without), list = [...S.items.values()].filter(x => x.id !== without);
  if (extra) list.push({ ...extra, id: -1e9, draft: false, percentDone: 0, status: { name: "", closed: false } });
  const chain = new Set(src.parent ? [src.parent, ...rollChain([src.parent])] : []);
  const diff = rollDiff(rollCalc(list), chain);
  return diff.length ? `<div class="explain">${what}</div>${rollList(diff)}` : "";
}

// Полоски родителей и точка «не сохранено» — без перерисовки схемы
function rollPaint() {
  if (!rollOn()) return;
  const now = rollShown(), was = S.pendings.size ? rollStored() : now;
  for (const [id, v] of now) {
    paintPct(id, v);
    if (v !== was.get(id)) document.querySelector(`#canvas .frame[data-id="${id}"], #canvas .wp[data-id="${id}"]`)?.classList.add("unsaved");
  }
}

// ---------- запись ----------
// Свежие данные без перерисовки: после правки подзадачи OpenProject может сменить и версию родителя
async function rollRefresh(pid) {
  const board = await api(`/api/board?project=${pid}`);
  if (projectSel.value !== pid) throw new Error("открыт другой проект");
  setItems(board);
}
async function rollWrite(id, v, pid) {
  const send = async () => {
    const res = await applyChange({ id }, { fields: { percentDone: v } });
    if (res.item) S.items.set(id, res.item);
  };
  const lv = S.items.get(id)?.lockVersion;
  try { await send(); }
  catch (e) {   // родителя успели изменить (в том числе сам OpenProject) — перечитать и повторить один раз
    await rollRefresh(pid);
    if (!S.items.has(id) || S.items.get(id).lockVersion === lv) throw e;
    await send();
  }
}
// Записать расчётный % родителям из ids (нет — всем, у кого он разошёлся). Снизу вверх. → { done, bad }
async function rollSave(ids) {
  const done = [], bad = [], pid = projectSel.value;
  if (!rollOn() || S.view || (ids && !ids.size)) return { done, bad };
  S.rollBusy = true;
  try {
    await rollRefresh(pid);
    const depth = id => rollChain([id]).size;
    const list = rollDiff(rollStored(), ids).sort((a, b) => depth(b.id) - depth(a.id));
    for (const d of list) {
      if (projectSel.value !== pid) { bad.push({ id: d.id, msg: "открыт другой проект" }); break; }
      try { await rollWrite(d.id, d.after, pid); done.push(d); }
      catch (e) { bad.push({ id: d.id, msg: e.message }); }
    }
  } catch (e) { bad.push({ id: null, msg: e.message }); }
  finally { S.rollBusy = false; }
  return { done, bad };
}
// Отмена и повтор: вернуть записанные значения. → текст о неудачах (или "")
async function rollStep(done, back) {
  const pid = projectSel.value, bad = [];
  if (!done.length) return "";
  try { await rollRefresh(pid); } catch (e) { return rollBadText([{ id: null, msg: e.message }]); }
  for (const d of done) {
    try { await rollWrite(d.id, back ? d.before || 0 : d.after, pid); }
    catch (e) { bad.push({ id: d.id, msg: e.message }); }
  }
  return rollBadText(bad);
}
const rollBadText = bad => bad.length ? " % родителей не записан: " + bad.map(b => (b.id ? `#${b.id} ${rollName(b.id)}: ` : "") + b.msg).join("; ") : "";
const rollDoneText = r => (r.done.length ? ` Родители: ${r.done.map(d => `${rollName(d.id)} ${d.after}%`).join(", ")}.` : "") + rollBadText(r.bad);

// После создания, копии и удаления: пересчитать родителей задач ids и цепочку chain. → текст для сообщения
async function rollAfter(ids, chain = new Set()) {
  if (!rollOn()) return "";
  try { await rollRefresh(projectSel.value); } catch (e) { return rollBadText([{ id: null, msg: e.message }]); }
  return rollDoneText(await rollSave(new Set([...chain, ...rollChain(ids)])));
}

// ---------- полоса «% устарел» ----------
const rollSig = list => projectSel.value + ":" + list.map(d => d.id + "=" + d.after).join();
function renderRollBar() {
  const bar = $("#rollBar");
  const list = rollOn() && !S.view && !S.rollBusy && !S.stale ? rollDiff(rollStored()) : [];
  bar.hidden = !list.length || S.rollSkip === rollSig(list);
  if (bar.hidden) return;
  const n = list.length;
  bar.innerHTML = `<span>% завершения в OpenProject устарел у ${n} ${plural(n, "родительской задачи или фазы", "родительских задач и фаз", "родительских задач и фаз")}.</span>` +
    `<button type="button" class="primary" data-roll="go">Пересчитать…</button><button type="button" data-roll="skip" title="Скрыть до «Обновить» или новых изменений">Не сейчас</button>`;
}
document.addEventListener("click", e => {
  const what = e.target.closest("#rollBar [data-roll]")?.dataset.roll;
  if (what === "skip") { S.rollSkip = rollSig(rollDiff(rollStored())); renderRollBar(); }
  if (what === "go") rollAsk();
});
async function rollAsk() {
  if (viewBlock() || S.rollBusy || savingPend) return;
  const list = rollDiff(rollStored());
  if (!list.length) return toast("У всех родительских задач и фаз % уже верный.");
  const ok = await confirmDialog("Пересчитать % завершения?",
    `<p class="explain">Среднее по вложенным задачам, закрытые учитываются. Прежние значения в OpenProject заменятся.</p>` +
    `<div class="roll-list">${rollList(list)}</div>`, "ОК, записать", false);
  if (!ok) return;
  toast(`Записываю % в OpenProject: ${list.length}…`, false, 60000);
  const r = await rollSave(new Set(list.map(d => d.id)));
  if (r.done.length) pushHistory({ label: `пересчёт % у ${r.done.length} родителей`, run: back => rollStep(r.done, back) });
  await load({});
  toast(r.bad.length ? `Записано: ${r.done.length} из ${r.done.length + r.bad.length}.` + rollBadText(r.bad) : `% записан в OpenProject: ${r.done.length}.`, !!r.bad.length, r.bad.length ? 12000 : 3500);
}
