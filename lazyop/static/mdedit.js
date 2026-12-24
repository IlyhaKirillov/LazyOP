// Описания в Markdown: показ с оформлением (MdEdit.html) и поле с живым отображением, как в Obsidian.
// Разбор и редактор — CodeMirror 6 (vendor/codemirror.js, глобальное CM). В OpenProject уходит обычный Markdown.
// Поле ставится само поверх каждого textarea.md-src: textarea остаётся источником текста (value и событие input),
// поэтому остальной код работает с ним как раньше. data-mdkey — чьё это описание: при перерисовке панели
// с тем же ключом сохраняются курсор и Ctrl+Z.
const MdEdit = (() => {
  "use strict";
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  // ---------- показ ----------
  const VIEW = CM.parser.configure([CM.GFM]);
  const KNOWN = /^<\/?(br|mention|macro|figure|figcaption|table|thead|tbody|tr|td|th|p|div|span|b|i|u|s|em|strong|sub|sup|ul|ol|li|img|a|code|pre|h[1-6]|input|label|colgroup|col|hr)\b/i;
  const tag = s => /^<br/i.test(s) ? "<br>" : KNOWN.test(s) ? "" : esc(s);   // оформление HTML не показываем, чужие <…> — как текст
  const SKIP = new Set(["EmphasisMark", "StrikethroughMark", "CodeMark", "LinkMark", "HeaderMark", "QuoteMark", "ListMark", "TaskMarker",
                        "TableDelimiter", "LinkReference", "CodeInfo", "LinkTitle", "Comment", "CommentBlock", "ProcessingInstruction", "ProcessingInstructionBlock"]);
  const WRAP = { StrongEmphasis: "b", Emphasis: "i", Strikethrough: "s", InlineCode: "code", Blockquote: "blockquote", BulletList: "ul", TableCell: "td" };
  function html(text) {
    const src = String(text || "").replace(/\r/g, "");
    const url = u => (typeof window !== "undefined" && window.LazyOPsafeUrl || (() => null))(u);
    const kids = n => { const out = []; for (let c = n.firstChild; c; c = c.nextSibling) out.push(c); return out; };
    const plain = s => esc(s).replace(/ *\n[ \t]*/g, "<br>");
    // Текст между вложенными узлами, без разметки
    const inner = (n, from = n.from, to = n.to) => {
      let out = "", at = from;
      for (const c of kids(n)) {
        if (c.to <= from || c.from >= to) continue;
        out += plain(src.slice(at, c.from)) + one(c);
        at = c.to;
        if (/^(HeaderMark|QuoteMark|TaskMarker)$/.test(c.name) && src[at] === " ") at++;
      }
      return out + plain(src.slice(at, to));
    };
    const blocks = n => kids(n).map(one).join("");
    const one = n => {
      const t = n.name, raw = src.slice(n.from, n.to);
      if (SKIP.has(t)) return "";
      if (t === "Paragraph") return `<p>${inner(n)}</p>`;
      const h = t.match(/^(?:ATX|Setext)Heading(\d)$/);
      if (h) return `<div class="md-h md-h${Math.min(3, h[1])}" role="heading" aria-level="${h[1]}">${inner(n).trim()}</div>`;
      if (t === "OrderedList") return `<ol start="${parseInt(raw, 10) || 1}">${blocks(n)}</ol>`;
      if (t === "ListItem") {
        const task = n.getChild("Task"), mark = task && src.slice(task.from, task.from + 3);
        return `<li${task ? ' class="md-task"' : ""}>${task ? `<i class="md-cb${/x/i.test(mark) ? " on" : ""}"></i>` : ""}` +
          `${kids(n).map(c => c.name === "Paragraph" || c.name === "Task" ? inner(c) : one(c)).join("")}</li>`;
      }
      if (t === "Blockquote") return `<blockquote>${blocks(n)}</blockquote>`;
      if (t === "BulletList") return `<ul>${blocks(n)}</ul>`;
      if (t === "Table") return `<table>${blocks(n)}</table>`;
      if (t === "TableHeader") return `<tr class="th">${blocks(n)}</tr>`;
      if (t === "TableRow") return `<tr>${blocks(n)}</tr>`;
      if (t === "FencedCode" || t === "CodeBlock") return `<pre>${esc(kids(n).filter(c => c.name === "CodeText").map(c => src.slice(c.from, c.to)).join(t === "CodeBlock" ? "\n" : ""))}</pre>`;
      if (t === "HorizontalRule") return "<hr>";
      if (t === "HardBreak") return "<br>";
      if (t === "Escape") return esc(raw.slice(1));
      if (t === "Entity") return raw;   // &nbsp; и подобные: один символ, браузер покажет сам
      if (t === "HTMLTag") return tag(raw);
      if (t === "HTMLBlock") return `<p>${raw.split(/(<[^>]*>)/).map(p => p[0] === "<" ? tag(p) : plain(p)).join("")}</p>`;
      if (t === "InlineCode") return `<code>${esc(raw.replace(/^`+|`+$/g, ""))}</code>`;
      if (t === "URL" || t === "Autolink") {
        const s = raw.replace(/^<|>$/g, ""), u = url(s);
        return u ? `<a href="${u}" target="_blank" rel="noopener">${esc(s)}</a>` : esc(s);
      }
      if (t === "Link" || t === "Image") {
        const marks = n.getChildren("LinkMark"), addr = n.getChild("URL");
        if (!addr || marks.length < 2) return plain(raw);
        const u = url(src.slice(addr.from, addr.to).replace(/^<|>$/g, ""));
        if (t === "Image") { const alt = esc(src.slice(marks[0].to, marks[1].from)); return u ? `<img src="${u}" alt="${alt}">` : alt; }
        const txt = inner(n, marks[0].to, marks[1].from);
        return u ? `<a href="${u}" target="_blank" rel="noopener">${txt}</a>` : txt;
      }
      return WRAP[t] ? `<${WRAP[t]}>${inner(n)}</${WRAP[t]}>` : inner(n);
    };
    return blocks(VIEW.parse(src).topNode);
  }
  // Одной строкой, без разметки: для подписей на кнопках
  const plainText = text => html(text).replace(/<(br|\/p|\/li|\/div|\/tr|\/td)[^>]*>/g, " ").replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

  // ---------- правка строк (чистые функции, tests/test_mdedit.py) ----------
  const ITEM = /^(\s*)(?:([-*+])|(\d+)([.)]))\s(\[[ xX]\]\s)?/;
  // Enter в списке или цитате: что поставить в начало новой строки; "" — пункт пуст, убрать знак; null — обычная строка
  function nextPrefix(line) {
    const m = line.match(ITEM), q = !m && line.match(/^\s*(>\s?)+/);
    if (!m && !q) return null;
    if (line.slice((m || q)[0].length).trim() === "") return "";
    return q ? q[0] : m[1] + (m[2] ? m[2] : +m[3] + 1 + m[4]) + " " + (m[5] ? "[ ] " : "");
  }
  // Кнопки списков, цитаты и заголовков: повторное нажатие убирает
  const BLOCK = /^(\s*)(?:#{1,6}\s+|>\s?|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)?/;
  const IS = { ul: /^\s*[-*+]\s+(?!\[[ xX]\]\s)/, ol: /^\s*\d+[.)]\s+/, task: /^\s*[-*+]\s+\[[ xX]\]\s/, quote: /^\s*>/, h1: /^#\s/, h2: /^##\s/, h3: /^###\s/ };
  function lineOp(lines, kind) {
    const full = lines.filter(l => l.trim()), off = full.length > 0 && full.every(l => IS[kind].test(l));
    let n = 0;
    return lines.map(l => {
      if (!l.trim() && lines.length > 1) return l;
      const m = l.match(BLOCK), pad = /^[hq]/.test(kind) ? "" : m[1], rest = l.slice(m[0].length);
      if (off) return m[1] + rest;
      return pad + { ul: "- ", ol: ++n + ". ", task: "- [ ] ", quote: "> ", h1: "# ", h2: "## ", h3: "### " }[kind] + rest;
    });
  }
  // Куски выделения, которые можно обернуть знаками: по строкам, без пробелов по краям и без знака списка
  function spans(text, from, to) {
    const out = [];
    let at = from;
    for (const part of text.slice(from, to).split("\n")) {
      const start = text.lastIndexOf("\n", at - 1) + 1, lead = at === start ? part.match(BLOCK)[0].length : 0;
      const body = part.slice(lead), a = at + lead + body.length - body.trimStart().length, b = at + lead + body.trimEnd().length;
      if (b > a) out.push([a, b]);
      at += part.length + 1;
    }
    return out;
  }
  const pure = { nextPrefix, lineOp, spans };
  if (typeof MutationObserver === "undefined") return { html, plainText, pure };   // тесты в node

  // ---------- живое отображение ----------
  const { EditorView, Decoration, WidgetType, ViewPlugin, EditorState, EditorSelection } = CM;
  const lang = new CM.Language(CM.defineLanguageFacet(), CM.parser.configure([CM.GFM, { remove: ["SetextHeading", "IndentedCode"] }]), [], "markdown");
  class Bullet extends WidgetType {
    eq() { return true; }
    toDOM() { const e = document.createElement("span"); e.className = "md-dot"; e.textContent = "•"; return e; }
  }
  class Check extends WidgetType {
    constructor(on) { super(); this.on = on; }
    eq(o) { return o.on === this.on; }
    toDOM(view) {
      const e = document.createElement("i");
      e.className = "md-cb" + (this.on ? " on" : "");
      e.title = this.on ? "Снять отметку" : "Отметить";
      e.onmousedown = ev => {
        ev.preventDefault();
        const p = view.posAtDOM(e);
        view.dispatch({ changes: { from: p + 1, to: p + 2, insert: this.on ? " " : "x" }, userEvent: "input" });
      };
      return e;
    }
    ignoreEvent() { return true; }
  }
  class Rule extends WidgetType {
    eq() { return true; }
    toDOM() { const e = document.createElement("span"); e.className = "md-hr"; return e; }
  }
  const mark = c => Decoration.mark({ class: c }), line = c => Decoration.line({ class: c }), HIDE = Decoration.replace({});
  const M = { StrongEmphasis: mark("md-b"), Emphasis: mark("md-i"), Strikethrough: mark("md-s"), InlineCode: mark("md-code"), Link: mark("md-a"), Autolink: mark("md-a") };
  const DIM = mark("md-dim"), LINK = mark("md-a"), DONE = mark("md-done");
  const L = { h1: line("md-h md-h1"), h2: line("md-h md-h2"), h3: line("md-h md-h3"), quote: line("md-q"), pre: line("md-pre") };
  const DOT = Decoration.replace({ widget: new Bullet() }), HR = Decoration.replace({ widget: new Rule() });
  const BOX = [false, true].map(on => Decoration.replace({ widget: new Check(on) }));

  // Знаки спрятаны, пока курсор не рядом; у заголовка и цитаты — пока курсор не на этой строке
  function decorate(view) {
    const { state } = view, doc = state.doc, out = [], focus = view.hasFocus;
    const near = (a, b) => focus && state.selection.ranges.some(r => r.from <= b && r.to >= a);
    const onLine = p => { const l = doc.lineAt(p); return near(l.from, l.to); };
    const add = (d, a, b = a) => { if (b > a || d.spec.class && a === b) out.push(d.range(a, b)); };
    const eachLine = (n, d) => { for (let p = n.from; p <= n.to;) { const l = doc.lineAt(p); add(d, l.from); p = l.to + 1; } };
    const hide = (n, space) => add(HIDE, n.from, space && doc.sliceString(n.to, n.to + 1) === " " ? n.to + 1 : n.to);
    const tree = CM.ensureSyntaxTree(state, doc.length, 100) || CM.syntaxTree(state);
    tree.iterate({ enter: n => {
      const t = n.name, up = n.node.parent;
      if (M[t] && n.to > n.from) out.push(M[t].range(n.from, n.to));
      const h = t.match(/^ATXHeading(\d)$/);
      if (h) add(L["h" + Math.min(3, h[1])], doc.lineAt(n.from).from);
      else if (t === "Blockquote") eachLine(n, L.quote);
      else if (t === "FencedCode") eachLine(n, L.pre);
      else if (t === "HeaderMark") { if (!onLine(n.from)) hide(n, true); else add(DIM, n.from, n.to); }
      else if (t === "QuoteMark") { if (!onLine(n.from)) hide(n, true); else add(DIM, n.from, n.to); }
      else if (t === "EmphasisMark" || t === "StrikethroughMark") { if (near(up.from, up.to)) add(DIM, n.from, n.to); else hide(n); }
      else if (t === "CodeMark") { if (up.name === "InlineCode" && !near(up.from, up.to)) hide(n); else add(DIM, n.from, n.to); }
      else if (t === "Escape") { if (!near(n.from, n.to)) add(HIDE, n.from, n.from + 1); else add(DIM, n.from, n.from + 1); }
      else if (t === "ListMark") {
        if (up.parent.name !== "BulletList") add(DIM, n.from, n.to);
        else if (up.getChild("Task")) { if (!near(n.from, n.to)) hide(n, true); }
        else if (!near(n.from, n.to)) add(DOT, n.from, n.to);
      } else if (t === "TaskMarker") {
        const on = /x/i.test(doc.sliceString(n.from, n.to));
        if (!near(n.from, n.to)) add(BOX[+on], n.from, n.to);
        if (on && up.to > n.to + 1) add(DONE, n.to + 1, up.to);
      } else if (t === "HorizontalRule") { if (!onLine(n.from)) add(HR, n.from, n.to); }
      else if (t === "URL" && !/^(Link|Image|Autolink)$/.test(up.name)) add(LINK, n.from, n.to);
      else if (t === "Link" && n.node.getChild("URL") && !near(n.from, n.to)) {
        const m = n.node.getChildren("LinkMark");
        add(HIDE, m[0].from, m[0].to);
        add(HIDE, m[1].from, n.to);
        // внутри скрытого адреса больше ничего не размечаем
      } else if ((t === "LinkMark" || t === "URL") && up.name === "Link" && near(up.from, up.to)) add(DIM, n.from, n.to);
      else if (t === "Image") { add(DIM, n.from, n.to); return false; }
      else if (t === "HTMLTag") add(DIM, n.from, n.to);
    } });
    return Decoration.set(out, true);
  }
  const live = ViewPlugin.fromClass(class {
    constructor(view) { this.decorations = decorate(view); }
    update(u) { if (u.docChanged || u.selectionSet || u.focusChanged) this.decorations = decorate(u.view); }
  }, { decorations: v => v.decorations });

  // ---------- команды ----------
  const enclosing = (state, name, a, b) => {
    for (let n = CM.syntaxTree(state).resolveInner(a, 1); n; n = n.parent) if (n.name === name && n.from <= a && n.to >= b) return n;
    for (let n = CM.syntaxTree(state).resolveInner(a, -1); n; n = n.parent) if (n.name === name && n.from <= a && n.to >= b) return n;
    return null;
  };
  const NODE = { "**": "StrongEmphasis", "*": "Emphasis", "~~": "Strikethrough", "`": "InlineCode" };
  function toggle(view, sign) {
    const { state } = view;
    let { from, to } = state.selection.main;
    const inside = enclosing(state, NODE[sign], from, to);
    if (inside) {   // уже оформлено — снять
      const marks = [inside.firstChild, inside.lastChild];
      view.dispatch({ changes: marks.map(m => ({ from: m.from, to: m.to })), userEvent: "input" });
      return true;
    }
    const caret = from === to;
    if (caret) {
      const w = state.wordAt(from);
      if (!w) {
        view.dispatch({ changes: { from, insert: sign + sign }, selection: { anchor: from + sign.length }, userEvent: "input" });
        return true;
      }
      ({ from, to } = w);
    }
    const text = state.doc.toString(), parts = spans(text, from, to);
    if (sign === "`" && parts.length > 1) {   // несколько строк — блок кода
      const a = state.doc.lineAt(from).from, b = state.doc.lineAt(to).to;
      view.dispatch({ changes: [{ from: a, insert: "```\n" }, { from: b, insert: "\n```" }], userEvent: "input" });
      return true;
    }
    if (!parts.length) return true;
    const changes = state.changes(parts.flatMap(([a, b]) => [{ from: a, insert: sign }, { from: b, insert: sign }]));
    view.dispatch({ changes, selection: caret ? EditorSelection.cursor(changes.mapPos(state.selection.main.head, state.selection.main.head === to ? -1 : 1))
      : EditorSelection.range(changes.mapPos(parts[0][0], 1), changes.mapPos(parts[parts.length - 1][1], -1)), userEvent: "input" });
    return true;
  }
  function block(view, kind) {
    const { doc, selection } = view.state, a = doc.lineAt(selection.main.from), b = doc.lineAt(selection.main.to);
    const old = doc.sliceString(a.from, b.to).split("\n"), now = lineOp(old, kind), changes = [];
    let p = a.from;
    old.forEach((l, i) => {   // меняем только начало строк, чтобы курсор остался на своём слове
      const same = (() => { let k = 0; while (k < l.length && k < now[i].length && l[l.length - 1 - k] === now[i][now[i].length - 1 - k]) k++; return k; })();
      changes.push({ from: p, to: p + l.length - same, insert: now[i].slice(0, now[i].length - same) });
      p += l.length + 1;
    });
    const set = view.state.changes(changes), s = selection.main;
    view.dispatch({ changes: set, selection: EditorSelection.range(set.mapPos(s.anchor, 1), set.mapPos(s.head, 1)), userEvent: "input" });
    return true;
  }
  function link(view) {
    const { state } = view, inside = enclosing(state, "Link", state.selection.main.from, state.selection.main.to), url = inside?.getChild("URL");
    if (url) { view.dispatch({ selection: { anchor: url.from, head: url.to } }); return true; }   // уже ссылка — выделить адрес
    let { from, to } = state.selection.main;
    if (from === to) { const w = state.wordAt(from); if (w) ({ from, to } = w); }
    const t = state.doc.sliceString(from, to), isUrl = /^https?:\/\/\S+$/i.test(t);
    const text = isUrl || !t ? "текст" : t, addr = isUrl ? t : "https://";
    const at = isUrl || !t ? from + 1 : from + text.length + 3;
    view.dispatch({ changes: { from, to, insert: `[${text}](${addr})` }, selection: { anchor: at, head: at + (isUrl || !t ? text : addr).length }, userEvent: "input" });
    return true;
  }
  const inCode = (state, p) => !!enclosing(state, "FencedCode", p, p);
  function enter(view) {
    const { state } = view, r = state.selection.main, l = state.doc.lineAt(r.from);
    if (!r.empty || inCode(state, r.from)) return false;
    const next = nextPrefix(l.text);
    if (next === null || r.from - l.from < (l.text.match(ITEM) || l.text.match(/^\s*(>\s?)+/))[0].length) return false;
    if (next === "") view.dispatch({ changes: { from: l.from, to: l.to }, userEvent: "delete" });
    else view.dispatch({ changes: { from: r.from, insert: "\n" + next }, selection: { anchor: r.from + 1 + next.length }, scrollIntoView: true, userEvent: "input" });
    return true;
  }
  const indent = out => view => {
    const { doc, selection } = view.state, a = doc.lineAt(selection.main.from).number, b = doc.lineAt(selection.main.to).number, changes = [];
    for (let i = a; i <= b; i++) {
      const l = doc.line(i), m = l.text.match(ITEM);
      if (!m) continue;
      const step = m[3] ? 3 : 2;
      if (!out) changes.push({ from: l.from, insert: " ".repeat(step) });
      else if (m[1]) changes.push({ from: l.from, to: l.from + Math.min(step, m[1].length) });
    }
    if (!changes.length) return false;   // не список — Tab уводит в следующее поле, как обычно
    view.dispatch({ changes, userEvent: "input" });
    return true;
  };

  // ---------- поле ----------
  const I = p => `<svg viewBox="0 0 16 16" aria-hidden="true">${p}</svg>`;
  const TOOLS = [
    ["b", "Жирный (Ctrl+B)", "<b>Ж</b>", v => toggle(v, "**")],
    ["i", "Курсив (Ctrl+I)", "<i>К</i>", v => toggle(v, "*")],
    ["s", "Зачёркнутый", "<s>З</s>", v => toggle(v, "~~")], null,
    ["h1", "Большой заголовок", "H1", v => block(v, "h1")],
    ["h2", "Средний заголовок", "H2", v => block(v, "h2")],
    ["h3", "Малый заголовок", "H3", v => block(v, "h3")], null,
    ["ul", "Список с точками", I('<circle cx="2.5" cy="4" r="1.2"/><circle cx="2.5" cy="8" r="1.2"/><circle cx="2.5" cy="12" r="1.2"/><path d="M6 4h8M6 8h8M6 12h8"/>'), v => block(v, "ul")],
    ["ol", "Нумерованный список", I('<path d="M1.6 3.4L3 2.6v3.2M1.5 10.2c.3-.8 2-.8 2 .2 0 .9-1.9 1.4-2 2.6h2.1M6.5 4H14M6.5 8H14M6.5 12H14"/>'), v => block(v, "ol")],
    ["task", "Чек-лист", I('<rect x="1.8" y="2" width="5" height="5" rx="1"/><path d="M3 4.5l1.1 1.1 1.8-2.2M9.5 4.5H14M9.5 11.5H14"/><rect x="1.8" y="9" width="5" height="5" rx="1"/>'), v => block(v, "task")],
    ["quote", "Цитата", I('<path d="M2.5 3v10M6 5h8M6 8h8M6 11h5"/>'), v => block(v, "quote")], null,
    ["code", "Код", I('<path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5"/>'), v => toggle(v, "`")],
    ["link", "Ссылка", I('<path d="M6.7 9.3l2.6-2.6M7.3 4.7l1.4-1.4a2.8 2.8 0 0 1 4 4l-1.4 1.4M8.7 11.3l-1.4 1.4a2.8 2.8 0 0 1-4-4l1.4-1.4"/>'), link],
  ];
  const open = new Set();   // поля на экране: { ta, view, key }
  function make(ta, old) {
    const box = old || { ta, key: ta.dataset.mdkey };
    box.ta = ta;
    const again = type => { const e = new KeyboardEvent("keydown", { ...type, bubbles: true, cancelable: true }); box.ta.dispatchEvent(e); };
    const state = old ? old.state : EditorState.create({ doc: ta.value, selection: { anchor: ta.value.replace(/\r/g, "").length }, extensions: [
      // Esc и Ctrl+Enter обрабатывает сам textarea — там же, где раньше
      EditorView.domEventHandlers({ keydown: e => {
        if (e.key !== "Escape" && !(e.key === "Enter" && (e.ctrlKey || e.metaKey))) return false;
        e.preventDefault();
        e.stopPropagation();
        again({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey });
        return true;
      } }),
      CM.history(), lang, live, EditorView.lineWrapping, CM.placeholder(ta.placeholder || ""),
      EditorView.contentAttributes.of({ spellcheck: "true", "aria-label": ta.placeholder || "Описание" }),
      CM.keymap.of([{ key: "Mod-b", run: v => toggle(v, "**") }, { key: "Mod-i", run: v => toggle(v, "*") },
        { key: "Enter", run: enter }, { key: "Tab", run: indent(false), shift: indent(true) }, ...CM.historyKeymap, ...CM.defaultKeymap]),
      EditorView.updateListener.of(u => {
        if (u.docChanged) { box.ta.value = u.state.doc.toString(); box.ta.dispatchEvent(new Event("input", { bubbles: true })); }
        if (u.docChanged || u.selectionSet) paint(box);
      }),
    ] });
    const wrap = document.createElement("div"), bar = document.createElement("div");
    wrap.className = "mde";
    bar.className = "mde-bar";
    bar.innerHTML = TOOLS.map(t => t ? `<button type="button" data-md="${t[0]}" title="${t[1]}" aria-label="${t[1]}">${t[2]}</button>` : "<i></i>").join("");
    bar.addEventListener("mousedown", e => { if (e.target.closest("[data-md]")) e.preventDefault(); });   // курсор остаётся в тексте
    bar.addEventListener("click", e => {
      const t = TOOLS.find(x => x && x[0] === e.target.closest("[data-md]")?.dataset.md);
      if (t) { t[3](box.view); box.view.focus(); }
    });
    const focused = document.activeElement === ta;
    box.bar = bar;
    box.view = new EditorView({ state });
    wrap.append(box.view.dom, bar);
    if (typeof VoiceInput !== "undefined") bar.append(VoiceInput.button(ta));
    ta.classList.add("mde-on");
    ta.after(wrap);
    ta.mde = box;
    ta.focus = o => { box.view.focus(); if (!o?.preventScroll) reveal(box); };
    open.add(box);
    if (focused) { ta.focus(); setTimeout(() => reveal(box), 60); }   // высота известна после вёрстки
    paint(box);
  }
  // Поле целиком и кнопки под ним — в видимую часть панели
  function reveal(box) {
    const wrap = box.bar.parentElement;
    if (!wrap.isConnected) return;
    if (wrap.nextElementSibling?.classList.contains("btns")) wrap.nextElementSibling.scrollIntoView({ block: "nearest" });
    wrap.scrollIntoView({ block: "nearest" });
  }
  // Снизу выехала полоса «Не сохранено» — панель стала ниже, поле могло уйти под неё
  new ResizeObserver(() => { for (const b of open) if (b.view.hasFocus) reveal(b); }).observe(document.getElementById("panel") || document.body);
  function paint(box) {   // подсветить кнопки того, что под курсором
    if (!box.view) return;
    const { state } = box.view, { from, to } = state.selection.main, l = state.doc.lineAt(from).text;
    const on = { b: enclosing(state, "StrongEmphasis", from, to), i: enclosing(state, "Emphasis", from, to), s: enclosing(state, "Strikethrough", from, to),
      code: enclosing(state, "InlineCode", from, to) || inCode(state, from), link: enclosing(state, "Link", from, to) };
    for (const b of box.bar.querySelectorAll("[data-md]")) { const k = b.dataset.md; b.classList.toggle("on", !!(IS[k] ? IS[k].test(l) : on[k])); }
  }
  function sync() {
    const gone = [];
    for (const b of open) if (!b.ta.isConnected) { gone.push(b); open.delete(b); }
    for (const ta of document.querySelectorAll("textarea.md-src:not(.mde-on)")) {
      // панель перерисовали: то же описание с тем же текстом — вернуть курсор и отмену
      const old = ta.dataset.mdkey && gone.find(b => b.key === ta.dataset.mdkey && b.view.state.doc.toString() === ta.value);
      const top = old ? old.view.scrollDOM.scrollTop : 0;
      if (old) { gone.splice(gone.indexOf(old), 1); old.state = old.view.state; old.view.destroy(); }
      make(ta, old);
      if (top) ta.mde.view.scrollDOM.scrollTop = top;
    }
    for (const b of gone) b.view.destroy();
  }
  const watch = new MutationObserver(sync);
  for (const id of ["panel", "copyBg"]) { const e = document.getElementById(id); if (e) watch.observe(e, { childList: true, subtree: true }); }

  const st = document.createElement("style");
  st.textContent = `
  textarea.mde-on { display: none !important; }
  .mde { border: 1px solid var(--accent); border-radius: 8px; background: var(--chip); overflow: hidden; }
  .mde .cm-editor { outline: none !important; min-height: 110px; max-height: 46vh; color: var(--text); font-size: 13px; }
  .mde .cm-scroller { font-family: inherit !important; line-height: 1.5 !important; overflow: auto; }
  .mde .cm-content { padding: 8px 0; min-height: 94px; user-select: text; -webkit-user-select: text; caret-color: var(--text); cursor: text; }
  .mde .cm-line { padding: 0 10px; }
  .mde .cm-placeholder { color: var(--muted); }
  .mde-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0; padding: 3px 4px; border-top: 1px solid var(--line); background: var(--card); }
  .mde-bar > i { width: 1px; height: 16px; margin: 0 2px; background: var(--line); }
  .mde-bar button[data-md] { width: 21.5px; height: 25px; padding: 0; border: 0; border-radius: 5px; background: transparent; color: var(--text);
    font: 600 12px/25px "Segoe UI", sans-serif; opacity: .8; }
  .mde-bar button[data-md] b { font-weight: 800; }
  .mde-bar button[data-md] i { font-family: Georgia, serif; font-size: 13.5px; }
  .mde-bar button[data-md]:hover { background: var(--chip); opacity: 1; }
  .mde-bar button[data-md].on { background: var(--accent); color: #fff; opacity: 1; }
  .mde-bar svg { width: 15px; height: 15px; vertical-align: -3px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  .md-b { font-weight: 700; } .md-i { font-style: italic; } .md-s, .md-done { text-decoration: line-through; } .md-done { color: var(--muted); }
  .md-code, .md code { font: 12px/1.4 Consolas, monospace; background: color-mix(in srgb, var(--muted) 20%, transparent); border-radius: 4px; padding: 1px 4px; }
  .md-a { color: var(--link); text-decoration: underline; } .md-dim { color: var(--muted); font-weight: 400; text-decoration: none; }
  .md-h { font-weight: 700; } .md-h1 { font-size: 18px; } .md-h2 { font-size: 16px; } .md-h3 { font-size: 14.5px; }
  .mde .md-q { border-left: 3px solid var(--brt-orange); padding-left: 9px; color: var(--muted); }
  .mde .md-pre { font-family: Consolas, monospace; font-size: 12px; background: color-mix(in srgb, var(--muted) 13%, transparent); }
  .md-dot { display: inline-block; color: var(--accent); font-weight: 700; }
  .md-cb { display: inline-block; box-sizing: border-box; width: 14px; height: 14px; margin-right: 1px; border: 1.5px solid var(--muted); border-radius: 3px; vertical-align: -2px; }
  .mde .md-cb { cursor: pointer; }
  .md-cb.on { border-color: var(--accent); background: var(--accent) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12' fill='none' stroke='%23fff' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2.5 6.3l2.3 2.3 4.7-5'/%3E%3C/svg%3E") center / 11px no-repeat; }
  .md-hr { display: inline-block; width: 100%; height: 0; border-top: 1px solid var(--muted); vertical-align: middle; }
  #panel .desc.md { white-space: normal; overflow-wrap: anywhere; line-height: 1.45; }
  .md > :first-child { margin-top: 0 !important; } .md > :last-child { margin-bottom: 0 !important; }
  .md p { margin: 6px 0; } .md .md-h { margin: 9px 0 4px; line-height: 1.3; }
  .md ul, .md ol { margin: 5px 0; padding-left: 22px; } .md li { margin: 2px 0; } .md li.md-task { list-style: none; margin-left: -19px; } .md .md-task .md-cb { margin-right: 6px; }
  .md blockquote { margin: 6px 0; padding: 1px 0 1px 10px; border-left: 3px solid var(--brt-orange); color: var(--muted); }
  .md pre { margin: 6px 0; padding: 7px 9px; border-radius: 6px; background: color-mix(in srgb, var(--muted) 13%, transparent); font: 12px/1.45 Consolas, monospace; white-space: pre-wrap; }
  .md table { border-collapse: collapse; margin: 6px 0; } .md td { border: 1px solid var(--line); padding: 3px 7px; } .md .th td { font-weight: 700; }
  .md hr { border: 0; border-top: 1px solid var(--muted); margin: 9px 0; } .md img { max-width: 100%; border-radius: 6px; }`;
  document.head.appendChild(st);
  return { html, plainText, pure };
})();
