// Синхронизация расположения плиток между устройствами одного аккаунта (1.19.3, просьба пользователя).
// Хранится в личной «Моей странице» OpenProject (lazyop/layout.py), отдельно для каждого проекта. Само на экране ничего
// не меняется: если расположение сменило другое устройство, появляется полоса #syncBar, решает пользователь.
// localStorage: lazyop.sync ("0" — выключено), lazyop.syncbase.<проект> — {rev, sum}: на чём сошлись с учёткой,
// lazyop.syncback.<проект> — {at, data}: что было здесь до синхронизации.
// Файл подключается до скрипта board.html; его S, api, toast и прочее нужны только во время вызова.

const SYNC_KEYS = ["order", "place", "size", "edges", "relview"];

// ---------- чистые функции (тест — tests/test_layout.py) ----------
// Расположение одним текстом: ключи по порядку, без черновиков (их номера отрицательные). Пусто — "{}"
function syncPack(raw) {
  const sorted = v => !v || typeof v !== "object" ? v : Array.isArray(v) ? v.map(sorted)
    : Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])]));
  const out = {};
  for (const k of SYNC_KEYS) {
    const part = {};
    for (const [id, v] of Object.entries(raw[k] || {})) {
      if (id.startsWith("-") || id.includes("--") || v == null) continue;   // черновик или связь с ним
      part[id] = Array.isArray(v) ? v.filter(x => !(x < 0)) : v;
    }
    if (Object.keys(part).length) out[k] = part;
  }
  return JSON.stringify(sorted(out));
}
function syncSum(text) {   // короткая подпись, чтобы не хранить второй экземпляр расположения
  let a = 5381, b = 52711;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; }
  return text.length + ":" + (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
// Что делать: text — здесь, base — на чём сошлись, entry — в учётке.
// "none" | "push" (отправить) | "adopt" (одинаковые, запомнить) | "ask" (сменило другое устройство)
function syncPlan(text, base, entry) {
  if (!entry) return text === "{}" && !base ? "none" : "push";
  if (entry.data === text) return base?.rev === entry.rev && base.sum === syncSum(text) ? "none" : "adopt";
  if (base?.rev !== entry.rev) return "ask";
  return base.sum === syncSum(text) ? "none" : "push";
}

// ---------- работа ----------
const Sync = {
  offer: null,    // { pid, entry } — ждёт решения
  seen: null,     // { pid, entry } — что последним видели в учётке
  state: "", at: 0, timer: 0, busy: false, again: null,
  on: () => localStorage.getItem("lazyop.sync") !== "0",
  read(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
  raw(pid) { return Object.fromEntries(SYNC_KEYS.map(k => [k, this.read(`lazyop.${k}.${pid}`) || {}])); },
  text(pid) { return syncPack(this.raw(pid)); },
  base(pid) { return this.read("lazyop.syncbase." + pid); },
  agree(pid, rev, text) { localStorage.setItem("lazyop.syncbase." + pid, JSON.stringify({ rev, sum: syncSum(text) })); },

  // Расположение изменили: отправим, когда плитки перестанут двигать
  touch() {
    if (S.gantt || !this.on() || !projectSel.value) return;
    const pid = projectSel.value;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.check(pid), 1500);
  },
  async check(pid = projectSel.value) {
    if (S.gantt || !this.on() || !pid) return;
    if (this.busy) { this.again = pid; return; }
    this.busy = true;
    this.at = Date.now();
    try {
      const got = await api(`/api/layout?project=${pid}`);
      if (!this.on()) return;
      await this.act(pid, got);
    } catch (e) { this.state = "Не получилось связаться с OpenProject: " + e.message + ". LazyOP попробует ещё раз."; }
    finally {
      this.busy = false;
      this.paint();
      if (this.again) { const next = this.again; this.again = null; this.check(next); }
    }
  },
  async act(pid, got) {
    if (!got.page) { this.state = "nopage"; return; }
    const text = this.text(pid), plan = syncPlan(text, this.base(pid), got.entry);
    this.seen = { pid, entry: got.entry };
    if (this.offer?.pid === pid && plan !== "ask") this.offer = null;
    if (plan === "adopt") this.agree(pid, got.entry.rev, text);
    if (plan === "ask") { this.offer = { pid, entry: got.entry }; this.state = "ask"; return; }
    if (plan === "push") {
      if (S.view) { this.state = "Включён режим просмотра: изменения не отправляются."; return; }
      const res = await api("/api/layout_save", { project: +pid, data: text, base: got.entry?.rev ?? null });
      if (!res.saved) {   // другое устройство успело раньше
        if (res.page) { this.offer = { pid, entry: res.entry }; this.seen = { pid, entry: res.entry }; }
        this.state = res.page ? "ask" : "nopage";
        return;
      }
      this.seen = { pid, entry: res.entry };
      this.agree(pid, res.entry.rev, text);
    }
    this.state = "ok";
  },

  when(at) {
    const d = new Date(at);
    if (isNaN(d)) return "";
    const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), n = Math.round((day(new Date()) - day(d)) / 864e5);
    const p = x => String(x).padStart(2, "0");
    return (n === 0 ? "сегодня" : n === 1 ? "вчера" : `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`) + ` в ${p(d.getHours())}:${p(d.getMinutes())}`;
  },
  // Свои перестановки, которых нет в учётке: синхронизация их заменит
  mine(pid) { const t = this.text(pid), b = this.base(pid); return b ? b.sum !== syncSum(t) : t !== "{}"; },
  paint() {
    const bar = $("#syncBar"), o = this.offer;
    bar.hidden = S.gantt || !this.on() || !o || o.pid !== projectSel.value;
    if (!bar.hidden) {
      const when = this.when(o.entry.at);
      bar.innerHTML = `<span>На другом устройстве изменилось расположение плиток${when ? ` (${when})` : ""}. Синхронизировать?` +
        (this.mine(o.pid) ? " Ваши перестановки здесь заменятся, вернуть их можно через Ctrl+Z." : "") + `</span>` +
        `<button type="button" class="primary" data-sync="go" title="Поставить плитки так, как на другом устройстве">Синхронизировать</button>` +
        `<button type="button" data-sync="keep" title="Здесь ничего не изменится. Предложение появится снова, только если на другом устройстве опять что-то подвинут">Оставить как здесь</button>`;
    } else bar.innerHTML = "";
    this.paintSet();
  },

  // Записать расположение на этот компьютер и показать. Черновики остаются на своих местах
  put(pid, raw) {
    for (const k of SYNC_KEYS) localStorage.setItem(`lazyop.${k}.${pid}`, JSON.stringify(raw[k] || {}));
    if (S.shown === pid) { S.order = raw.order || {}; S.place = raw.place || {}; S.size = raw.size || {}; S.edges = raw.edges || {}; S.relView = raw.relview || {}; }
  },
  replace(pid, data, label) {
    const copy = x => JSON.parse(JSON.stringify(x)), before = this.raw(pid), after = JSON.parse(data);
    for (const [id, v] of Object.entries(before.place)) if (id.startsWith("-")) (after.place ||= {})[id] = v;
    const was = syncPack(before);
    if (was !== "{}") localStorage.setItem("lazyop.syncback." + pid, JSON.stringify({ at: new Date().toISOString(), data: was }));
    this.put(pid, copy(after));
    pushHistory({ local: true, label, undoLocal: () => { this.put(pid, copy(before)); this.touch(); }, redoLocal: () => { this.put(pid, copy(after)); this.touch(); } });
    render();
  },
  take(o) {   // взять расположение из учётки
    if (!o || o.pid !== projectSel.value || S.shown !== o.pid) return;
    this.replace(o.pid, o.entry.data, "синхронизация расположения");
    this.agree(o.pid, o.entry.rev, this.text(o.pid));
    this.offer = null;
    this.state = "ok";
    this.paint();
    toast(S.view ? "Расположение синхронизировано." : "Расположение синхронизировано. Вернуть прежнее — Ctrl+Z.");
  },
  keep() {
    const o = this.offer;
    if (!o) return;
    this.agree(o.pid, o.entry.rev, this.text(o.pid));
    this.offer = null;
    this.state = "ok";
    this.paint();
    toast("Здесь всё осталось как было. Взять расположение из учётки можно в ⚙ → «Синхронизация».");
  },

  // ---------- раздел в ⚙ ----------
  settings(shq) {
    return `<h4>Синхронизация${shq("sync")}</h4>` +
      `<label class="set-row"><input type="checkbox" id="setSync" ${this.on() ? "checked" : ""}> синхронизировать расположение плиток между устройствами</label>` +
      `<div class="explain">Места плиток, размеры фаз, форма стрелок и вид связей хранятся в вашей учётке OpenProject, видите их только вы. На другом устройстве LazyOP предложит их взять, без вашего согласия плитки не сдвинутся.</div>` +
      `<div class="set-row" id="syncSt" role="status"></div>`;
  },
  paintSet() {
    const box = $("#syncSt");
    if (!box) return;
    const pid = projectSel.value, e = this.seen?.pid === pid ? this.seen.entry : null, back = this.read("lazyop.syncback." + pid);
    let t;
    if (!this.on()) t = "Выключено: расположение хранится только на этом компьютере.";
    else if (!pid) t = "Выберите проект.";
    else if (this.state === "nopage") t = `Откройте один раз «Мою страницу» в OpenProject: расположение хранится в ней, а её ещё нет.`;
    else if (this.state === "ask") t = `На другом устройстве расположение другое${e ? " (" + this.when(e.at) + ")" : ""}.`;
    else if (this.state !== "ok") t = this.state || "Проверяю…";
    else t = e ? `В учётке расположение от: ${this.when(e.at)}.` : "Плитки ещё не двигали, отправлять нечего.";
    const differs = this.on() && e && e.data !== this.text(pid);
    box.innerHTML = `<span>${esc(t)}</span>` +
      (differs ? `<button type="button" data-sync="take">Взять из учётки</button>` : "") +
      (back ? `<button type="button" data-sync="back" title="Расположение, которое было здесь до синхронизации, ${esc(this.when(back.at))}">Вернуть прежнее</button>` : "");
  },
  bindSettings() {
    if (!$("#setSync")) return;
    $("#setSync").onchange = e => {
      localStorage.setItem("lazyop.sync", e.target.checked ? "1" : "0");
      this.offer = null; this.state = "";
      this.paint();
      this.check();
    };
    this.paintSet();
    this.check();
  },
};
document.addEventListener("click", e => {
  const what = e.target.closest("[data-sync]")?.dataset.sync;
  if (!what) return;
  const pid = projectSel.value;
  if (what === "go") Sync.take(Sync.offer);
  if (what === "keep") Sync.keep();
  if (what === "take") Sync.take(Sync.seen);
  if (what === "back") {
    const back = Sync.read("lazyop.syncback." + pid);
    if (!back || S.shown !== pid) return;
    Sync.replace(pid, back.data, "прежнее расположение");
    Sync.touch();
    Sync.paint();
    toast("Прежнее расположение возвращено.");
  }
});
// Пока окно на экране — раз в минуту и при возвращении в него
setInterval(() => { if (!document.hidden) Sync.check(); }, 60000);
window.addEventListener("focus", () => { if (Date.now() - Sync.at > 10000) Sync.check(); });
