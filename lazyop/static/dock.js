// Боковые панели: закрепить или прятать за край (1.19.0, просьба пользователя: «как в Altium»). Конструктор и диаграмма Ганта.
// Закреплена — как раньше. Нет — лежит поверх поля и уезжает за край: выдвигается, если упереть курсор в край окна,
// правая — ещё и при выделении, и остаётся, пока оно не снято. Память: lazyop.dock.l / lazyop.dock.r = "0" — откреплена, ключа нет — закреплена.
// Классы body: dock-l-off (откреплена), dock-l-out (выдвинута), то же с r. Вид — «dock» в board.html и gantt.css.
"use strict";

// ---------- чистые функции (tests/test_dock.py) ----------
const DOCK_EDGE = 3;   // px у края окна
// К какому краю прижат курсор; за окном координата бывает и отрицательной, и больше ширины. top/bottom — границы поля
function dockEdge(x, y, width, top, bottom) {
  if (y < top || y > bottom) return null;
  return x < DOCK_EDGE ? "l" : x >= width - DOCK_EDGE ? "r" : null;
}
// Что делать с выдвинутой панелью, когда курсор сдвинулся: "stay" | "enter" | "hide".
// hold — выехала сама (выделили задачу): ждёт, пока на неё зайдут, поля под курсором мало
const dockMove = ({ inside, field, hold, busy }) => inside ? "enter" : field && !hold && !busy ? "hide" : "stay";

const Dock = (() => {
  if (typeof localStorage === "undefined") return null;   // тесты через node
  const KEY = { l: "lazyop.dock.l", r: "lazyop.dock.r" };
  const OPEN = 200, HIDE = 250;
  const st = { l: { out: false, hold: false, t: 0 }, r: { out: false, hold: false, t: 0 } };
  for (const s in st) st[s].pin = localStorage.getItem(KEY[s]) !== "0";
  let armed = null, tArm = 0, sig = "", over = null, down = null, later = false;   // later — убрать левую, когда отпустят кнопку мыши
  const q = x => document.querySelector(x);
  const PIN = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 2h5M6.3 2v4.6L4.2 9.200h7.6L9.700 6.6V2M8 9.200V14"/></svg>';
  const PARTS = { l: "#side, #tree, #gcorner, .gsplit, .split[data-side=left]", r: "#panel, #pinR, .split[data-side=right]" };
  const inside = (s, t) => !!t.closest?.(PARTS[s]);
  const inField = t => !!t.closest?.("#graphBox") && !inside("l", t);

  function paint() {
    for (const s in st) {
      document.body.classList.toggle(`dock-${s}-off`, !st[s].pin);
      document.body.classList.toggle(`dock-${s}-out`, st[s].out);
      for (const b of document.querySelectorAll(`.pin[data-dock=${s}]`)) {
        b.setAttribute("aria-pressed", st[s].pin);
        b.title = st[s].pin ? "Панель закреплена. Нажмите — будет уезжать за край" : "Панель уезжает за край. Нажмите, чтобы закрепить";
      }
    }
  }
  function open(s, hold) {
    const p = st[s];
    clearTimeout(p.t); p.t = 0;
    if (p.pin) return;
    if (!p.out) { p.out = true; p.hold = hold; paint(); }
    else if (hold) p.hold = true;
  }
  function close(s) {
    const p = st[s];
    clearTimeout(p.t); p.t = 0;
    if (s === "r" && selected() !== EMPTY) return;   // пока что-то выделено, правая на месте
    if (s === "l" && p.out && down) { later = true; return; }   // поле едет вместе с панелью: под зажатой мышью не двигаем
    if (p.out) { p.out = p.hold = false; paint(); }
  }
  // Панель занята: в ней печатают, тянут её границу или открыт календарь, список, меню, окно
  function busy(s) {
    if (document.querySelector(".split.on, .dp, .pp, .ctx:not([hidden]), .modal-bg:not([hidden])")) return true;
    const a = document.activeElement;
    return !!a?.closest?.(PARTS[s]) && a.matches("input:not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable=true]");
  }
  function release() {
    down = null;
    if (later) { later = false; close("l"); }
  }
  // Сколько поля закрывают выехавшие панели (слева — на сколько оно сдвинуто)
  const cover = () => ({ l: st.l.out ? q(S.gantt ? "#tree" : "#side").offsetWidth + 5 : 0, r: st.r.out ? q("#panel").offsetWidth + 5 : 0 });
  function arm(s) {
    if (s === armed) return;
    armed = s;
    clearTimeout(tArm);
    if (s && !st[s].pin && !st[s].out) tArm = setTimeout(() => open(s, false), OPEN);
  }
  function edgeOf(e) {
    const r = q("#work").getBoundingClientRect();
    return dockEdge(e.clientX, e.clientY, innerWidth, r.top, r.bottom);
  }

  function toggle(s) {
    const p = st[s], left = () => q("#canvas").getBoundingClientRect().left, was = S.gantt ? Gantt.todayX() : left();
    p.pin = !p.pin;
    p.pin ? localStorage.removeItem(KEY[s]) : localStorage.setItem(KEY[s], "0");
    p.out = !p.pin;   // уедет, когда курсор уйдёт на поле
    p.hold = false;
    document.body.classList.add("dock-snap");   // панель и поле уже там, где нужно: меняем раскладку без движения
    paint();
    void q("#work").offsetWidth;
    setTimeout(() => document.body.classList.remove("dock-snap"), 50);
    // Содержимое поля остаётся на экране там же (в конструкторе — насколько хватает прокрутки)
    if (S.gantt) return Gantt.keepToday(was);
    if (S.items.size) { renderGraph(); markUnsaved(); }
    const to = q("#wrap").scrollLeft + left() - was;
    scrollRoom(to);
    q("#wrap").scrollLeft = to;
  }

  const selected = () => [S.sel || "", ...S.multi, "", S.selRel ?? "", ...S.selRels].join();
  const EMPTY = ",,";   // ничего не выделено
  // Из renderPanel: выделили что-то другое — показать правую панель, сняли выделение — убрать
  function sel() {
    const now = selected();
    if (now === sig) return;
    sig = now;
    if (st.r.pin) return;
    if (now !== EMPTY) open("r", over !== "r");
    else if (over !== "r") close("r");
  }

  document.addEventListener("mousemove", e => {
    if (e.buttons) {   // тянут поле, плитку или полосу — панели не мешают
      arm(null);
      if (down && !down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down.moved = true; close("l"); close("r"); }
      return;
    }
    if (down) release();
    const edge = edgeOf(e);
    arm(edge);
    over = inside("l", e.target) ? "l" : inside("r", e.target) ? "r" : null;
    for (const s in st) {
      const p = st[s];
      if (!p.out) continue;
      const act = dockMove({ inside: over === s || edge === s, field: inField(e.target), hold: p.hold, busy: busy(s) });
      if (act === "hide") p.t ||= setTimeout(() => { p.t = 0; if (!busy(s) && over !== s) close(s); }, HIDE);
      else { clearTimeout(p.t); p.t = 0; }
      if (act === "enter") p.hold = false;
    }
  }, true);
  // Окно не во весь экран: курсор проскакивает за край, последнее движение видно только здесь
  document.documentElement.addEventListener("mouseleave", e => { over = null; if (!e.buttons) arm(edgeOf(e)); });
  document.addEventListener("mousedown", e => { down = inField(e.target) ? { x: e.clientX, y: e.clientY, moved: false } : null; }, true);
  document.addEventListener("click", e => {
    const was = down;
    release();
    if (!was || was.moved || !inField(e.target)) return;
    const pick = S.pick;
    setTimeout(() => {
      if (st.l.out && !busy("l")) close("l");
      if (pick || st.r.pin) return;
      if (selected() !== EMPTY) open("r", true); else if (!busy("r")) close("r");
    });
  }, true);
  document.addEventListener("wheel", e => { if (inField(e.target)) for (const s in st) if (st[s].out && !busy(s)) close(s); }, { capture: true, passive: true });

  function button(s, id = "") {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pin";
    b.dataset.dock = s;
    if (id) b.id = id;
    b.setAttribute("aria-label", s === "l" ? "Закрепить левую панель" : "Закрепить правую панель");
    b.innerHTML = PIN;
    b.addEventListener("click", e => { e.stopPropagation(); toggle(s); b.blur(); });
    return b;
  }
  // После Gantt.init: на диаграмме заголовок списка свой
  function init() {
    q(S.gantt ? "#gcorner" : "#sideHead").appendChild(button("l"));
    q("#work").appendChild(button("r", "pinR"));
    paint();
    // «О проекте» в конструкторе живёт в левой панели
    if (!S.gantt) q("#infoBtn").addEventListener("click", e => {
      if (st.l.pin) return;
      if (!st.l.out && !q("#info").hidden) { e.stopImmediatePropagation(); return open("l", true); }   // окно открыто, но спрятано вместе с панелью
      // Статистику выключили — панель остаётся: курсор рядом с ней. Уедет, когда он уйдёт на поле
      setTimeout(() => { if (q("#info").hidden) st.l.hold = false; else open("l", true); });
    }, true);
  }
  return { init, sel, cover, off: s => !st[s].pin };
})();
