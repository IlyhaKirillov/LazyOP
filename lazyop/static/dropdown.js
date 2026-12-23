"use strict";
// Раскрывающиеся списки шапки (1.18.0): разделы программы и два списка проектов. Стили — brt.css, «.dd».
// Списки проектов: родной <select> остаётся в DOM скрытым источником значения (на нём держится код страниц),
// здесь только вид. Значение, пункты или disabled поменяли из кода — вызвать select.dd.sync().
const Dropdown = (() => {
  const svg = d => `<svg class="ni" viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    folder: svg('<path d="M1.75 4.5A1.5 1.5 0 0 1 3.25 3H6.3l1.5 1.8h5a1.5 1.5 0 0 1 1.5 1.5v5.2a1.5 1.5 0 0 1-1.5 1.5H3.25a1.5 1.5 0 0 1-1.5-1.5z"/>'),
    subfolder: svg('<path d="M2.25 2v8.500h2.5"/><path d="M5.75 7.25a1 1 0 0 1 1-1h2l1 1.25h3.500a1 1 0 0 1 1 1v4.25a1 1 0 0 1-1 1h-6.500a1 1 0 0 1-1-1z"/>'),
  };
  const ARROW = '<svg class="dd-arrow" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6.25l4 4 4-4"/></svg>';
  let opened = null, seq = 0;

  // Общая часть: кнопка, панель поверх всего (в body: у шапки свой слой), открытие, клавиши
  function make(kind) {
    const id = "dd" + ++seq;
    const box = document.createElement("div"), btn = document.createElement("button"), panel = document.createElement(kind === "menu" ? "nav" : "div");
    box.className = "hdd";
    btn.type = "button";
    btn.className = "dd-btn";
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-controls", id);
    btn.innerHTML = `<span class="dd-pill"></span>${ARROW}`;
    panel.id = id;
    panel.className = "dd-panel";
    panel.hidden = true;
    box.appendChild(btn);
    document.body.appendChild(panel);
    const dd = { kind, box, btn, panel, pill: btn.firstChild, active: -1, typed: "", typedAt: 0 };
    btn.addEventListener("click", () => (opened === dd ? close() : open(dd)));
    btn.addEventListener("keydown", e => { if (opened !== dd) closedKey(dd, e); });
    return dd;
  }
  const items = dd => [...dd.panel.children];
  function setActive(dd, i) {
    const list = items(dd);
    if (!list.length) return;
    dd.active = Math.max(0, Math.min(i, list.length - 1));
    list.forEach((el, k) => el.classList.toggle("active", k === dd.active));
    const el = list[dd.active];
    if (dd.kind === "menu") el.focus({ preventScroll: true });
    else dd.btn.setAttribute("aria-activedescendant", el.id);
    el.scrollIntoView({ block: "nearest" });
  }
  const selectedIndex = dd => items(dd).findIndex(el => el.matches('[aria-selected="true"], [aria-current]'));
  function open(dd, at) {
    if (dd.btn.disabled) return;
    close();
    dd.fill?.();
    opened = dd;
    const p = dd.panel, r = dd.btn.getBoundingClientRect();
    p.hidden = false;
    p.style.minWidth = r.width + "px";
    p.style.left = Math.max(8, Math.min(r.left, document.documentElement.clientWidth - p.offsetWidth - 8)) + "px";
    p.style.top = r.bottom + 5 + "px";
    dd.btn.setAttribute("aria-expanded", "true");
    const sel = selectedIndex(dd);
    setActive(dd, at ?? Math.max(0, sel));
    if (sel >= 0) p.scrollTop = Math.max(0, items(dd)[sel].offsetTop - p.clientHeight / 2);   // выбранный виден сразу
    if (at !== undefined) setActive(dd, at);
  }
  function close(focus) {
    const dd = opened;
    if (!dd) return;
    opened = null;
    dd.panel.hidden = true;
    dd.btn.setAttribute("aria-expanded", "false");
    dd.btn.removeAttribute("aria-activedescendant");
    if (focus) dd.btn.focus();
  }
  // Переход по первым буквам: быстрый набор копится, повтор одной буквы — следующий такой пункт
  function typeAhead(dd, ch) {
    const now = Date.now();
    dd.typed = (now - dd.typedAt < 700 ? dd.typed : "") + ch.toLowerCase();
    dd.typedAt = now;
    const same = [...dd.typed].every(c => c === dd.typed[0]), q = same ? dd.typed[0] : dd.typed;
    const list = items(dd), from = dd.active + (same ? 1 : 0);
    for (let k = 0; k < list.length; k++) {
      const i = (from + k + list.length) % list.length;
      if (list[i].textContent.trim().toLowerCase().startsWith(q)) return setActive(dd, i);
    }
  }
  const letter = e => e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey;
  function closedKey(dd, e) {
    const at = { Home: 0, End: 1e9 }[e.key];
    if (["Enter", " ", "ArrowDown", "ArrowUp", "Home", "End"].includes(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      open(dd, at);
    } else if (letter(e)) {
      e.preventDefault();
      open(dd);
      typeAhead(dd, e.key);
    }
  }
  function choose(dd) {
    const el = items(dd)[dd.active];
    if (!el) return;
    if (dd.kind === "menu") { el.click(); return close(true); }
    close(true);
    dd.pick(el.dataset.value);
  }
  // Пока список открыт, клавиши достаются только ему: схема, поиск и другие окна их не видят
  window.addEventListener("keydown", e => {
    const dd = opened;
    if (!dd) return;
    e.stopPropagation();
    if (e.key === "Tab") return close(true);   // фокус на кнопку, дальше браузер переходит сам
    const step = { ArrowDown: dd.active + 1, ArrowUp: dd.active - 1, Home: 0, End: 1e9 }[e.key];
    if (e.key === "Escape") { e.preventDefault(); close(true); }
    else if (step !== undefined) { e.preventDefault(); setActive(dd, step); }
    else if (e.key === "Enter" && dd.kind === "menu" && (e.ctrlKey || e.metaKey || e.shiftKey)) return;   // в новой вкладке — сам браузер
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(dd); }
    else if (letter(e)) { e.preventDefault(); typeAhead(dd, e.key); }
    else if (e.ctrlKey || e.metaKey) e.preventDefault();
  }, true);
  window.addEventListener("keyup", e => { if (e.key === " " && e.target.closest?.(".hdd, .dd-panel")) e.preventDefault(); }, true);
  document.addEventListener("mousedown", e => { if (opened && !opened.panel.contains(e.target) && !opened.box.contains(e.target)) close(); }, true);
  window.addEventListener("resize", () => close());
  window.addEventListener("pagehide", () => close());

  // ---------- список проектов поверх <select> ----------
  function select(sel, icon) {
    const dd = make("list");
    sel.classList.add("dd-src");   // display: none — не в порядке Tab и не в дереве доступности
    sel.after(dd.box);
    dd.box.classList.add("dd-proj");
    dd.btn.setAttribute("role", "combobox");
    dd.btn.setAttribute("aria-haspopup", "listbox");
    dd.panel.setAttribute("role", "listbox");
    dd.panel.setAttribute("aria-label", sel.getAttribute("aria-label") || "");
    dd.panel.addEventListener("mousedown", e => e.preventDefault());   // фокус остаётся на кнопке
    dd.panel.addEventListener("click", e => {
      const el = e.target.closest("[role=option]");
      if (!el) return;
      dd.active = items(dd).indexOf(el);
      choose(dd);
    });
    dd.panel.addEventListener("mousemove", e => {
      const i = items(dd).indexOf(e.target.closest("[role=option]"));
      if (i >= 0 && i !== dd.active) setActive(dd, i);
    });
    dd.pick = value => {
      if (value === sel.value) return;
      sel.value = value;
      sel.dispatchEvent(new Event("change"));
    };
    dd.fill = () => {
      dd.panel.innerHTML = "";
      for (const o of sel.options) {
        if (o.disabled) continue;   // «Выберите проект» — не пункт
        const el = document.createElement("div");
        const depth = (o.text.length - o.text.replace(/^\u00a0+/, "").length) / 3;
        el.className = "dd-item";
        el.id = dd.panel.id + "-" + dd.panel.childElementCount;
        el.setAttribute("role", "option");
        el.setAttribute("aria-selected", o.value === sel.value);
        el.dataset.value = o.value;
        el.style.paddingLeft = 10 + depth * 18 + "px";
        el.innerHTML = o.value === sel.value ? ICONS[icon] : "";
        el.appendChild(document.createElement("span")).textContent = o.text.trim();
        dd.panel.appendChild(el);
      }
    };
    let was = "";
    dd.sync = () => {
      const o = sel.options[sel.selectedIndex], text = o ? o.text.trim() : "";
      const chosen = !!sel.value && !sel.disabled;
      dd.pill.className = "dd-pill" + (chosen ? "" : " dd-none");
      dd.pill.innerHTML = chosen ? ICONS[icon] : "";
      const t = dd.pill.appendChild(document.createElement("span"));
      t.className = "dd-t";
      t.textContent = text;
      dd.btn.disabled = sel.disabled;
      dd.btn.title = sel.title;
      dd.btn.setAttribute("aria-label", (sel.getAttribute("aria-label") || "") + ": " + text);
      const now = sel.disabled + [...sel.options].map(x => x.value + "=" + x.text).join("\n") + "\n" + sel.value;
      if (now !== was && opened === dd) close();
      was = now;
    };
    sel.dd = dd;
    dd.sync();
  }

  // ---------- разделы программы: настоящие ссылки ----------
  function menu(nav) {
    const dd = make("menu");
    const links = [...nav.querySelectorAll("a")], current = links.find(a => a.classList.contains("on"));
    nav.replaceWith(dd.box);
    dd.box.classList.add("dd-nav");
    dd.panel.setAttribute("aria-label", "Разделы");
    for (const a of links) {
      a.className = "dd-item";
      if (a === current) a.setAttribute("aria-current", "page");
      dd.panel.appendChild(a);
    }
    dd.pill.className = "dd-pill" + (current ? "" : " dd-none");
    dd.pill.innerHTML = current ? current.innerHTML : "Разделы";
    dd.btn.setAttribute("aria-haspopup", "true");
    dd.btn.title = "Разделы программы";
    dd.btn.setAttribute("aria-label", "Разделы: " + (current ? current.textContent : "не выбран"));
    dd.panel.addEventListener("click", () => setTimeout(close));
  }

  document.querySelectorAll("header.top nav.nav").forEach(menu);
  return { select, close };
})();
