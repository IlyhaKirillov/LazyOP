// Копировать, вырезать, вставить (1.19.0, просьба пользователя): одну задачу, несколько выделенных, фазу вместе с вложенными и их связями.
// Копия — новая задача с новым номером, создаётся сразу по кнопке окна (в общий черновик не входит). Вырезать + вставить — перенос, номер тот же.
// S.clip — номера в буфере (или null), S.clipMode — copy | cut.
// Файл подключается до скрипта board.html; его S, api, toast и прочее нужны только во время вызова.
"use strict";

// ---------- чистые функции (tests/test_copy.py) ----------
// Верхние из выделенных: вложенные в другую выделенную отдельно не считаем
function copyRoots(ids, parentOf) {
  const set = new Set(ids);
  return ids.filter(id => { for (let p = parentOf(id), n = 0; p && n < 99; p = parentOf(p), n++) if (set.has(p)) return false; return true; });
}
// Строки окна сверху вниз: { id, depth, up } — up: номер строки, в копию которой ляжет эта (или -1).
// deep — со всеми вложенными; иначе только выделенные ids, каждая под ближайшей выделенной
function copyRows(ids, parentOf, kidsOf, deep) {
  const out = [], set = new Set(ids);
  const walk = (id, depth, up) => {
    const take = deep || set.has(id);
    if (take) { out.push({ id, depth, up }); up = out.length - 1; depth++; }
    for (const k of kidsOf(id)) walk(k, depth, up);
  };
  for (const id of copyRoots(ids, parentOf)) walk(id, 0, -1);
  return out;
}
// «Только саму фазу», «Только само мероприятие»: слово — по типу выделенного
function onlyWord(type) {
  const t = type.toLowerCase();
  const known = { "фаза": "саму фазу", "задача": "саму задачу", "контрольная точка": "саму контрольную точку", "мероприятие": "само мероприятие" };
  return known[t] || `само выделенное (${t})`;
}
function copyShift(iso, days) {
  if (!iso || !days) return iso || null;
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
const copyGap = (a, b) => a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 86400000) : 0;

// ---------- буфер ----------
const clipIds = () => (S.clip || []).filter(i => S.items.has(i));
const clipHas = id => !!S.clip?.includes(id);
const parentOfId = id => S.items.get(id)?.parent || null;
const clipName = ids => ids.length === 1 ? `«${S.items.get(ids[0]).subject}»` : `${ids.length} ${plural(ids.length, "задача", "задачи", "задач")}`;
function clipNote() {
  const ids = clipIds();
  return ids.length ? `<p class="explain">В буфере: ${ids.length === 1 ? `#${ids[0]} ` : ""}${esc(clipName(ids))} — Ctrl+V ${S.clipMode === "cut" ? "перенесёт." : "вставит копию."}</p>` : "";
}
function copySel(mode = "copy") {
  const all = scopeIds(), ids = all.filter(i => !S.items.get(i).draft);
  if (!all.length) return toast("Сначала выделите задачу.", true);
  if (!ids.length) return toast("Это черновик — его можно просто перетащить.", true);
  S.clip = ids;
  S.clipMode = mode;
  toast(mode === "cut" ? `Вырезано: ${clipName(ids)}. Выделите фазу и нажмите Ctrl+V — переедет туда.`
                       : `Скопировано: ${clipName(ids)}. Выделите фазу и нажмите Ctrl+V.`);
  render();
}
function pasteTarget(srcId, at) {
  const src = S.items.get(srcId);
  if (at === undefined) at = S.sel;
  if (at === 0) return null;
  const t = at && S.items.get(at);
  if (!t || t.draft || clipHas(t.id)) return src.parent || null;
  return isContainer(t) ? t.id : (t.parent || null);
}
// into: вложить именно в задачу at, даже если у неё ещё нет подзадач
async function pasteSel(at, into) {
  const ids = clipIds();
  if (!ids.length) return toast("Буфер пуст: выделите задачу и нажмите Ctrl+C или Ctrl+X.", true);
  const roots = copyRoots(ids, parentOfId), goal = new Map(roots.map(id => [id, into ? at : pasteTarget(id, at)]));
  for (const [id, t] of goal) if (t && otherProject([id], t)) return;
  if (S.clipMode === "cut") {
    const t = goal.get(roots[0]);
    if (roots.some(id => goal.get(id) !== t)) return toast("Выделите фазу, в которую перенести, и нажмите Ctrl+V.", true);
    if (roots.some(id => t === id || descendants(id).has(t))) return toast("Нельзя перенести задачу внутрь самой себя.", true);
    const go = roots.filter(id => parentOfId(id) !== t);
    if (!go.length) return toast(roots.length > 1 ? "Задачи уже здесь." : "Задача уже здесь.", true);
    S.clip = null;
    return go.length === 1 ? askMove(go[0], t) : askNest(go, t);
  }
  // Есть вложенные, которых нет среди выделенных, — спросить
  const set = new Set(ids), more = new Set(roots.flatMap(id => [...descendants(id)]).filter(i => !set.has(i) && !S.items.get(i).draft));
  let deep = false;
  if (more.size) {
    const v = await askDeep(ids, more.size);
    if (!v) return;
    deep = v === "all";
  }
  openCopy(ids, goal, deep);
}
function askDeep(ids, n) {
  const one = ids.length === 1 ? S.items.get(ids[0]) : null, inside = `${n} ${plural(n, "вложенная", "вложенные", "вложенных")}`;
  return new Promise(resolve => {
    const bg = document.createElement("div");
    bg.className = "modal-bg";
    bg.innerHTML = `<div class="modal ask-deep" role="dialog"><div class="modal-head"><h2>Что скопировать?</h2><button class="close" data-v="">×</button></div>` +
      `<div class="modal-body"><p>${one ? `В «${esc(one.subject)}» есть задачи: ${inside}.` : `Среди выделенного есть задачи с вложенными: ещё ${inside}.`}</p>` +
      `<button type="button" class="deep-opt" data-v="all"><b>Вместе с вложенными</b><span>Скопируются и вложенные задачи, и связи между ними. Каждую можно поправить или убрать.</span></button>` +
      `<button type="button" class="deep-opt" data-v="self"><b>Только ${one ? esc(onlyWord(one.type.name)) : `выделенные (${ids.length})`}</b><span>Без вложенных задач.</span></button></div></div>`;
    document.body.appendChild(bg);
    const done = v => { bg.remove(); document.removeEventListener("keydown", key, true); resolve(v); };
    const key = e => { if (e.key === "Escape") { e.stopPropagation(); done(""); } };
    document.addEventListener("keydown", key, true);
    bg.querySelectorAll("[data-v]").forEach(b => b.onclick = () => done(b.dataset.v));
    bg.querySelector(".deep-opt").focus();
  });
}

// ---------- окно копии ----------
// Значения — как сейчас на экране, вместе с несохранёнными правками.
// Дата на экране = start/due строки + sh (сдвиг вслед за родителем), если сдвиг включён.
function openCopy(ids, goal, deep) {
  const bg = document.querySelector("#copyBg"), modal = bg.querySelector(".modal");
  const kidsOf = id => (S.children.get(id) || []).filter(i => !S.items.get(i).draft);
  const rows = copyRows(ids, parentOfId, kidsOf, deep).map(r => {
    const it = S.items.get(r.id), d = pendOf(r.id)?.get("dates");
    return { ...r, it, on: true, made: 0, err: "", sh: 0, open: false, pid: pidOf(r.id), parent: r.up < 0 ? goal.get(r.id) ?? null : null,
      subject: pendOf(r.id)?.get("subject")?.value || it.subject, desc: descShown(it),
      start: d ? d.start : it.start, due: d ? (it.milestone ? d.start : d.due) : it.due,
      assignees: shownPeople(it, "assignees").map(p => p.href), reviewers: shownPeople(it, "reviewers").map(p => p.href) };
  });
  const at = new Map(rows.map((r, i) => [r.id, i])), single = rows.length === 1;
  const rels = S.rels.filter(r => at.has(r.src) && at.has(r.dst)).map(r => ({ a: at.get(r.src), b: at.get(r.dst), kind: optOf(r, r.src, r.dst), on: true, made: false, r }));
  let shift = true, busy = false;
  const start = r => copyShift(r.start, shift ? r.sh : 0), due = r => copyShift(r.due, shift ? r.sh : 0);
  const inside = i => rows.map((r, k) => k).filter(k => { for (let u = rows[k].up; u >= 0; u = rows[u].up) if (u === i) return true; return false; });
  // Новые даты строки i; вложенные едут на столько же дней
  const setDates = (i, s, d) => {
    const r = rows[i], n = copyGap(start(r), s) || (start(r) ? 0 : copyGap(due(r), d)), back = shift ? -r.sh : 0;
    r.start = copyShift(s, back); r.due = copyShift(d, back);
    for (const k of inside(i)) rows[k].sh += n;
  };
  // Старая фаза начиналась 01.10, а новая 01.11 — копия на месяц позже
  const follow = i => {
    const r = rows[i], op = parentOfId(r.id) && S.items.get(parentOfId(r.id)), np = r.parent && S.items.get(r.parent);
    const n = op?.start && np?.start && op.id !== np.id ? copyGap(op.start, np.start) : 0, was = r.fol || 0;
    if (n === was) return;
    r.fol = n;
    setDates(i, copyShift(start(r), n - was), copyShift(due(r), n - was));
  };
  rows.forEach((r, i) => { if (r.up < 0) follow(i); });

  const left = () => rows.filter(r => r.on && !r.made);
  const chips = hrefs => { const all = allPeople(); return hrefs.length ? hrefs.map(h => personChip({ href: h, name: all.get(h) || h })).join("") : '<span class="muted">никого</span>'; };
  const conts = r => {
    const deny = new Set([r.id, ...descendants(r.id)]);
    return [...S.items.values()].filter(c => !c.draft && (isContainer(c) || c.id === r.parent) && pidOf(c.id) === r.pid && !deny.has(c.id)).sort((a, b) => a.subject.localeCompare(b.subject));
  };
  const datesHtml = r => {
    const n = copyGap(r.it.start, start(r)) || (r.it.start ? 0 : copyGap(r.it.due, due(r)));
    return esc(datesText({ ...r.it, start: start(r), due: due(r) })) + (n ? ` <span class="cp-sh">${n > 0 ? "+" : "−"}${Math.abs(n)} дн.</span>` : "");
  };
  const rowHtml = (r, i) => {
    const f = fieldsOf(r.id), off = !r.on || r.made;
    return `<section class="cp-item${off ? " off" : ""}" data-i="${i}" style="--d:${Math.min(r.depth, 6)}">` +
      `<div class="cp-top">` + (single ? "" : `<input type="checkbox" data-c="on" ${r.on ? "checked" : ""} ${r.made ? "disabled" : ""} aria-label="Копировать «${esc(r.subject)}»" title="Копировать эту задачу">`) +
      `<span class="tag" style="background:${esc(r.it.type.color || "")};color:#fff">${esc(r.it.type.name)}</span>` + (r.it.status.closed ? `<small class="muted" title="Копия начнётся заново, открытой">закрыта</small>` : "") +
      `<input type="text" data-mic data-mdkey="copyt${i}" data-c="subject" maxlength="255" value="${esc(r.subject)}" aria-label="Название" ${off ? "disabled" : ""}></div>` +
      (r.made ? `<div class="explain">Создана #${r.made}.</div>` : !r.on ? "" :
      `<div class="cp-grid">` +
        (r.up < 0 ? `<div class="cp-wide"><label>Куда (фаза / родитель)</label><select data-c="parent"><option value="">— верхний уровень проекта —</option>` +
          conts(r).map(c => `<option value="${c.id}"${c.id === r.parent ? " selected" : ""}>${esc(c.subject)} (#${c.id}, ${esc(c.type.name)})</option>`).join("") + `</select></div>` : "") +
        `<div><label>Сроки</label><button type="button" class="choose" data-c="dates">${datesHtml(r)} ▾</button></div>` +
        `<div><label>${esc(f.assignee)}</label><button type="button" class="choose" data-c="assignees">${chips(r.assignees)} ▾</button></div>` +
        `<div><label>${esc(f.reviewer)}</label><button type="button" class="choose" data-c="reviewers">${chips(r.reviewers)} ▾</button></div>` +
        (single || r.open ? `<div class="cp-wide"><label>Описание</label><textarea data-c="desc" class="md-src" data-mdkey="copy${i}">${esc(r.desc)}</textarea></div>`
          : `<div class="cp-wide"><button type="button" class="cp-desc" data-c="open">${r.desc ? "Описание: " + esc(cutText(MdEdit.plainText(r.desc), 80)) : "+ описание"}</button></div>`) +
      `</div>`) + (r.err ? `<div class="derr">Не создана: ${esc(r.err)}</div>` : "") + `</section>`;
  };
  const relHtml = (x, k) => {
    const A = rows[x.a], B = rows[x.b], gone = !A.on || !B.on, color = REL_COLOR[relKindOf(relFromSpec(OP_REL[x.kind].spec(1, 2), 0))] || "var(--muted)";
    return `<div class="cp-rel${gone || !x.on ? " off" : ""}" data-k="${k}"><input type="checkbox" data-c="relOn" ${x.on && !gone ? "checked" : ""} ${gone || x.made ? "disabled" : ""} aria-label="Копировать связь" title="Копировать эту связь">` +
      `<i style="background:${color}"></i><span title="${esc(A.subject)}">${esc(A.subject)}</span>` +
      RelSel.html(x.kind, A.subject, B.subject, gone || !x.on || x.made, `data-c="relKind"`) + `<span title="${esc(B.subject)}">${esc(B.subject)}</span>` +
      (gone ? `<small>одной из задач нет в копии</small>` : `<small class="cp-say">${esc(OP_REL[x.kind].text(A.subject, B.subject))}</small>`) + (x.err ? `<div class="derr">${esc(x.err)}</div>` : "") + `</div>`;
  };
  const relsHtml = () => rels.length ? `<h4>Связи между копиями</h4>` + rels.map(relHtml).join("") : "";
  const okText = () => { const n = left().length; return rows.some(r => r.made) ? `Создать оставшиеся (${n})` : n > 1 ? `Создать задачи (${n})` : "Создать задачу"; };
  const draw = () => {
    const top = modal.querySelector(".relscroll")?.scrollTop || 0, nested = rows.some(r => r.up >= 0);
    modal.innerHTML = `<div class="modal-head"><h2 id="copyTitle">${single ? "Копия задачи" : `Копия: ${rows.length} ${plural(rows.length, "задача", "задачи", "задач")}`}</h2><button class="close" data-close>×</button></div>` +
      `<div class="relhead"><div class="explain">Тип, приоритет и остальные поля скопируются как есть, статус и % начнутся заново. Номера присвоит OpenProject, сроки будут в ручном режиме.</div>` +
      (nested ? `<label class="set-row"><input type="checkbox" data-c="shift" ${shift ? "checked" : ""}> Сдвигать сроки вложенных вместе с родителем</label>` : "") + `</div>` +
      `<div class="relscroll">${rows.map(rowHtml).join("")}<div id="cpRels">${relsHtml()}</div></div>` +
      `<div class="relfoot"><div class="foot"><span class="explain" id="cpSay"></span><button data-close>Отмена</button><button class="primary" id="cpOk" ${left().length ? "" : "disabled"}>${okText()}</button></div></div>`;
    modal.querySelector(".relscroll").scrollTop = top;
    modal.querySelectorAll("[data-close]").forEach(b => b.onclick = () => close());
    modal.querySelector("#cpOk").onclick = go;
  };

  const close = () => { if (busy) return; bg.hidden = true; modal.onclick = modal.oninput = modal.onchange = null; document.removeEventListener("keydown", key, true); };
  const key = e => { if (e.key === "Escape" && !document.querySelector(".pp, .dp")) { e.stopPropagation(); close(); } };
  const rowOf = e => rows[+e.target.closest("[data-i]")?.dataset.i];
  modal.oninput = e => {
    const r = rowOf(e), c = e.target.dataset.c;
    if (c === "subject") { r.subject = e.target.value; modal.querySelector("#cpRels").innerHTML = relsHtml(); }
    if (c === "desc") r.desc = e.target.value;
  };
  modal.onchange = e => {
    const c = e.target.dataset.c, i = +e.target.closest("[data-i]")?.dataset.i, k = +e.target.closest("[data-k]")?.dataset.k;
    if (busy || !c) return;
    if (c === "shift") shift = e.target.checked;
    else if (c === "on") {
      // Убрали родителя — вложенные тоже; вернули вложенную — нужен и её родитель
      rows[i].on = e.target.checked;
      if (!e.target.checked) for (const n of inside(i)) rows[n].on = !!rows[n].made;
      else for (let u = rows[i].up; u >= 0; u = rows[u].up) rows[u].on = true;
    } else if (c === "parent") { rows[i].parent = e.target.value ? +e.target.value : null; follow(i); }
    else if (c === "relOn") rels[k].on = e.target.checked;
    else if (c === "relKind") { rels[k].kind = e.target.value; rels[k].err = ""; }
    else return;
    draw();
    if (c === "relKind") modal.querySelector(`[data-k="${k}"] .relsel`).focus({ preventScroll: true });
  };
  modal.onclick = e => {
    const b = e.target.closest("button[data-c]");
    if (!b || busy || b.dataset.c === "relKind") return;
    const i = +b.closest("[data-i]").dataset.i, r = rows[i], c = b.dataset.c;
    if (c === "open") { r.open = true; draw(); modal.querySelector(`[data-i="${i}"] textarea`).focus(); }
    if (c === "dates") DatePicker.open({ anchor: b, start: start(r), due: due(r), single: r.it.milestone, title: `Сроки: ${r.subject}`,
      onApply: (s, d) => { setDates(i, s, r.it.milestone ? s : d); draw(); } });
    if (c === "assignees" || c === "reviewers") {
      const field = c === "assignees" ? "assignee" : "reviewer";
      peoplePopover(b, { title: fieldsOf(r.id)[field], multi: metaOf(r.id).fields[field].multi, pid: r.pid, selected: r[c], onDone: h => { r[c] = h; draw(); } });
    }
  };
  async function go() {
    if (busy || viewBlock()) return;
    const bad = rows.findIndex(r => r.on && !r.made && !r.subject.trim());
    if (bad >= 0) { modal.querySelector(`[data-i="${bad}"] [data-c="subject"]`).focus(); return toast("Введите название.", true); }
    const list = left(), ok = modal.querySelector("#cpOk"), say = t => { const s = modal.querySelector("#cpSay"); if (s) s.textContent = t; };
    busy = true;
    ok.disabled = true;
    let n = 0, stop = "";
    for (const r of list) {
      r.err = "";
      const up = r.up >= 0 ? rows[r.up] : null;
      if (stop) { r.err = stop; continue; }
      if (up && !up.made) { r.err = `не создана «${up.subject}», внутри которой она должна быть`; continue; }
      say(list.length > 1 ? `Создаю ${++n} из ${list.length}…` : "Создаю…");
      try {
        const res = await api("/api/copy", { project: r.pid, source: r.id, subject: r.subject.trim(), description: r.desc, parent: up ? up.made : r.parent,
          start: start(r), due: due(r), milestone: r.it.milestone, assignees: r.assignees, reviewers: r.reviewers, relations: [] });
        r.made = res.id;
      } catch (e) {
        r.err = e.message;
        if (!e.status) stop = "остановлено после ошибки связи";   // запрос мог пройти: не плодим дубли
      }
    }
    const failed = rows.filter(r => r.on && !r.made), relBad = [];
    let made = 0;
    for (const x of rels) {
      const A = rows[x.a], B = rows[x.b];
      if (!x.on || x.made || !A.made || !B.made) continue;
      say("Провожу связи…");
      x.err = "";
      try { await addRel(normSpec(OP_REL[x.kind].spec(A.made, B.made))); x.made = true; made++; }
      catch (e) { x.err = e.message; relBad.push(`«${A.subject}» — «${B.subject}»: ${e.message}`); }
    }
    busy = false;
    const all = rows.filter(r => r.made), tops = all.filter(r => r.up < 0).map(r => r.made);
    if (all.length) {
      const rolled = await rollAfter(all.map(r => r.made));
      if (!failed.length) {
        close();
        S.clip = null;   // копия вставлена — пунктир «в буфере» больше не нужен
        S.selRel = null;
        S.sel = tops.length === 1 ? tops[0] : null;
        S.multi = new Set(tops.length > 1 ? tops : []);
      }
      await load();
      if (!failed.length) {
        revealItem(tops[0]);
        const text = all.length === 1 ? `Создана #${all[0].made} «${all[0].subject.trim()}».` : `Создано задач: ${all.length}` + (made ? `, связей: ${made}.` : ".");
        return toast(relBad.length ? `${text} Связи не проведены: ${relBad.join("; ")}` : text + rolled, !!relBad.length, relBad.length ? 12000 : rolled ? 6000 : 3500);
      }
    }
    draw();
    toast(`${all.length ? `Создано ${all.length} из ${all.length + failed.length}. ` : ""}Не создано: ${failed.length}. Причина — под задачей в окне.`, true, 9000);
  }
  document.addEventListener("keydown", key, true);
  draw();
  bg.hidden = false;
  const first = modal.querySelector('[data-c="subject"]');
  first.focus();
  if (single) first.select();
}
