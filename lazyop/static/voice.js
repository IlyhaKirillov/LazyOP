// Голосовой ввод: микрофоны у полей и в поиске, загрузка пакета, «Мои слова» и обучение слову.
// Слушает и распознаёт voice.exe на этом компьютере (lazyop/voice.py), страница только спрашивает его события.
const VoiceInput = (() => {
  "use strict";
  // ---------- чистые функции (tests/test_voicejs.py) ----------
  const norm = s => String(s).toLowerCase().replace(/ё/g, "е").replace(/[.,:;!?…«»"]+/g, " ").replace(/[\s-]+/g, " ").trim();
  // Слово сказали подряд без пауз — разделить повторы: «панель, панель, панель» → три раза
  function splitRepeats(text) {
    const w = String(text).replace(/[.,:;!?…]+/g, " ").trim().split(/\s+/).filter(Boolean);
    for (const n of [3, 2]) {
      const k = w.length / n;
      if (!w.length || k !== Math.floor(k)) continue;
      const parts = Array.from({ length: n }, (_, i) => w.slice(i * k, (i + 1) * k).join(" "));
      if (parts.every(p => norm(p) === norm(parts[0]))) return parts;
    }
    return w.length ? [w.join(" ")] : [];
  }
  function uniq(list) {
    const seen = new Set();
    return list.map(s => String(s).replace(/\s+/g, " ").trim().replace(/[.,:;!?…]+$/, "")).filter(s => norm(s) && !seen.has(norm(s)) && seen.add(norm(s)));
  }
  // Что не так со словом: stop — сохранять нельзя, warn — предупредить
  function wordProblems(write, heard, words, self = -1) {
    const stop = [], warn = [], w = norm(write);
    words.forEach((x, i) => {
      if (i === self) return;
      if (w && norm(x.write) === w) stop.push(`«${x.write}» уже есть в списке: откройте его карандашом.`);
      for (const h of heard) if (x.heard.some(y => norm(y) === norm(h))) stop.push(`«${h}» уже пишется как «${x.write}».`);
    });
    for (const h of heard) if (norm(h) !== w && /^[а-яё]+$/i.test(h.trim())) warn.push(`«${h}» будет заменяться на «${write || "…"}» в любом тексте. Если это обычное слово, уберите его.`);
    return { stop, warn };
  }
  const pure = { splitRepeats, uniq, wordProblems };
  if (typeof document === "undefined" || !document.body) return pure;   // тесты в node

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const mb = n => Math.round(n / 1e6) + " МБ";
  const post = (act, body = {}) => api("/api/voice/" + act, body);
  const MIC = `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.75" y="1.5" width="4.5" height="8" rx="2.25"/><path d="M3.25 7.5a4.75 4.75 0 0 0 9.5 0M8 12.25v2.25M5.75 14.5h4.5"/></svg>`;
  const can = /Windows/.test(navigator.userAgent);
  const linux = !can && /Linux|X11/.test(navigator.userAgent);   // voice.exe есть только для Windows
  let on = can && localStorage.getItem("lazyop.voice") !== "0";
  const paintOn = () => document.body.classList.toggle("novoice", !on);
  paintOn();

  // ---------- запись: одна на всю страницу ----------
  let cur = null;   // { on(ev), end(), stopping }
  async function listen(handlers) {
    if (cur) await cancel();
    const s = cur = { ...handlers, stopping: false };
    try {
      let { after, ready } = await post("cmd", { cmd: "start" });
      if (cur !== s) return;
      s.on({ ev: "started", ready });
      while (cur === s) {
        const { events } = await api("/api/voice/events?after=" + after);
        for (const e of events) {
          after = e.n;
          if (cur !== s) return;
          if (e.ev === "error" || e.ev === "closed") throw new Error(e.text || "Голосовой ввод закрылся. Попробуйте ещё раз.");
          await s.on(e);
          if (e.ev === "done" && cur === s) {
            if (e.peak < 0.004) toast("Микрофон молчит. Проверьте, что он включён и выбран в параметрах звука Windows.", true, 8000);
            finish(s);
          }
        }
      }
    } catch (e) {
      if (cur !== s) return;
      finish(s);
      post("cmd", { cmd: "cancel" }).catch(() => {});
      toast(e.message || String(e), true, 9000);
    }
  }
  function finish(s) { if (cur === s) cur = null; clearTimeout(s.quiet); s.end(); }
  async function stop() {
    if (!cur || cur.stopping) return;
    cur.stopping = true;
    clearTimeout(cur.quiet);
    cur.on({ ev: "stopping" });
    try { await post("cmd", { cmd: "stop" }); } catch { cancel(); }
  }
  async function cancel() {
    if (!cur) return;
    finish(cur);
    try { await post("cmd", { cmd: "cancel" }); } catch { /* помощник закроется сам */ }
  }
  // Долго молчат — выключаемся сами: в поиске через 3 с после фразы, в остальных полях через минуту
  function quietIn(ms) { const s = cur; clearTimeout(s.quiet); s.quiet = setTimeout(() => cur === s && stop(), ms); }
  addEventListener("pagehide", () => {
    if (cur) fetch("/api/voice/cmd", { method: "POST", keepalive: true, headers: { "X-LazyOP": "1", "Content-Type": "application/json" }, body: '{"cmd":"cancel"}' });
  });
  addEventListener("keydown", e => {
    if (!cur) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); cancel(); }
    else if (e.key === "Enter" && cur.search) cancel();
  }, true);

  // ---------- диктовка в поле ----------
  const keyOf = el => el.dataset.mdkey || el.id || "";
  let pop = null;
  function bubble(html) {
    if (!pop) {
      pop = document.createElement("div");
      pop.className = "vc-pop";
      pop.setAttribute("role", "status");
      pop.innerHTML = `<span class="vc-wave"><i></i><i></i><i></i><i></i><i></i></span><span class="vc-txt"></span><small>Esc — отмена</small>`;
      document.body.append(pop);
    }
    pop.querySelector(".vc-txt").innerHTML = html;
    const box = (cur?.el.mde ? cur.btn.closest(".mde") : cur?.el)?.getBoundingClientRect();
    if (!box) return;
    const w = Math.min(420, Math.max(240, box.width));
    pop.style.width = w + "px";
    pop.style.left = Math.max(8, Math.min(box.left, innerWidth - w - 8)) + "px";
    const h = pop.offsetHeight, below = box.bottom + 6 + h <= innerHeight - 8;
    pop.style.top = Math.max(8, Math.min(innerHeight - h - 8, below ? box.bottom + 6 : box.top - h - 6)) + "px";
  }
  const hidePop = () => { pop?.remove(); pop = null; };
  const level = (el, v) => el?.style.setProperty("--lv", Math.min(1, v * 1.6).toFixed(2));

  async function put(s, text) {
    const el = s.el, view = el.mde?.view, r = view?.state.selection.main;
    const from = s.search ? s.base.length : view ? r.from : el.selectionStart ?? el.value.length;
    const left = s.search ? s.base : view ? view.state.doc.sliceString(0, from) : el.value.slice(0, from);
    const got = await post("join", { text, left, line: s.line });
    if (!s.el.isConnected) return;
    if (s.search) { s.base = s.base.slice(0, s.base.length - got.cut) + got.text; show(el, s.base); return; }
    if (view) {
      const now = view.state.selection.main;
      const a = Math.max(0, now.from - got.cut);
      view.dispatch({ changes: { from: a, to: now.to, insert: got.text }, selection: { anchor: a + got.text.length }, scrollIntoView: true, userEvent: "input" });
      return;
    }
    const a = Math.max(0, from - got.cut), max = el.maxLength > 0 ? el.maxLength : Infinity;
    const value = (el.value.slice(0, a) + got.text + el.value.slice(el.selectionEnd ?? from)).slice(0, max);
    show(el, value, a + got.text.length);
  }
  function show(el, value, at = value.length) {
    el.value = value;
    el.setSelectionRange(at, at);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function dictate(btn, el) {
    const search = el.type === "search", line = el.tagName === "INPUT";
    const s = {
      el, btn, line, search, base: "", key: keyOf(el),
      on: async e => {
        const me = cur;
        if (!me.el.isConnected) { toast("Поле закрыто, запись остановлена."); return cancel(); }
        if (e.ev === "started") {
          me.btn.classList.add("rec");
          me.btn.title = "Остановить запись";
          me.wait = !e.ready;
          if (search) { me.was = el.placeholder; el.value = ""; el.placeholder = "Говорите…"; el.focus(); }
          else bubble("Говорите…");
          quietIn(search ? 12000 : 60000);
        } else if (e.ev === "level") { level(me.btn, e.v); level(pop, e.v); }
        else if (e.ev === "draft") {
          quietIn(search ? 4000 : 60000);
          // и черновик — со словарём, иначе поиск успеет сходить с неправильным словом
          const got = await post("join", { text: e.text, left: me.base, line: true });
          if (cur !== me) return;
          if (search) show(el, me.base.slice(0, me.base.length - got.cut) + got.text);
          else bubble(esc(got.text.trim()) + "…");
        } else if (e.ev === "text") {
          await put(me, e.text);
          if (cur !== me) return;
          if (!me.stopping) { quietIn(search ? 3000 : 60000); if (!search) bubble("Говорите…"); }
        } else if (e.ev === "stopping") {
          me.btn.classList.replace("rec", "busy");
          if (!search) bubble(me.wait ? "Загружаю модель, это только в первый раз…" : "Распознаю…");
        } else if (e.ev === "ready") me.wait = false;
      },
      end() {
        this.btn.classList.remove("rec", "busy");
        this.btn.title = "Продиктовать";
        level(this.btn, 0);
        if (search && this.was) el.placeholder = this.was;
        hidePop();
      },
    };
    return listen(s);
  }
  function button(el) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "mic";
    b.title = "Продиктовать";
    b.setAttribute("aria-label", "Продиктовать");
    b.innerHTML = MIC;
    b.addEventListener("mousedown", e => e.preventDefault());   // курсор остаётся в поле
    b.addEventListener("click", async () => {
      if (cur && cur.btn === b) return stop();
      let st;
      try { st = await api("/api/voice/status"); } catch (e) { return toast(e.message, true); }
      if (!st.installed) return offer();
      el.focus();
      dictate(b, el);
    });
    // Панель перерисовали во время записи — запись продолжается в новом поле
    if (cur && cur.key && cur.key === keyOf(el)) { cur.el = el; cur.btn = b; b.classList.add(cur.stopping ? "busy" : "rec"); }
    return b;
  }
  const scan = () => document.querySelectorAll("input[data-mic]:not(.mic-on)").forEach(el => { el.classList.add("mic-on"); el.after(button(el)); });

  // ---------- окна ----------
  function modal(title, cls) {
    const bg = document.createElement("div");
    bg.className = "modal-bg";
    bg.innerHTML = `<div class="modal vc-modal ${cls || ""}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-head"><h2>${esc(title)}</h2>` +
      `<button class="close" type="button" title="Закрыть">×</button></div><div class="modal-body"></div></div>`;
    const key = e => { if (e.key === "Escape" && !cur) { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
    const close = () => { if (!bg.isConnected) return; bg.remove(); removeEventListener("keydown", key, true); m.onclose?.(); };
    const m = { bg, body: bg.querySelector(".modal-body"), close };
    bg.querySelector(".close").onclick = close;
    addEventListener("keydown", key, true);
    document.body.append(bg);
    return m;
  }

  // Состояние пакета: одно и то же в окне загрузки и в настройках
  function pack(box, onReady) {
    let timer = 0, was = null;
    const act = async (name, body) => { try { draw(await post(name, body)); } catch (e) { toast(e.message, true, 7000); refresh(); } };
    const refresh = async () => { try { draw(await api("/api/voice/status")); } catch { /* сервер ответит в следующий раз */ timer = setTimeout(refresh, 1500); } };
    function draw(st) {
      clearTimeout(timer);
      if (!box.isConnected) return;
      const busy = st.state === "loading" || st.state === "unpacking";
      const b = (act_, text, cls = "") => `<button type="button" data-v="${act_}" class="${cls}">${text}</button>`;
      let html;
      if (busy) html = `<div class="vc-bar"><i style="width:${st.percent}%"></i></div><div class="set-row"><span>${st.state === "loading" ? "Скачиваю" : "Распаковываю"}: ${st.percent}%</span>${b("cancel", "Отмена")}</div>`;
      else if (st.installed) html = `<div class="set-row"><span>Модель установлена, занимает ${mb(st.unpacked)}.</span>${b("again", "Скачать заново")}${b("remove", "Удалить")}</div>`;
      else html = (st.state === "error" ? `<div class="err">${esc(st.error)}</div>` : "") +
        `<div class="set-row"><span>Модель не скачана: ${mb(st.size)}, на диске займёт ${mb(st.unpacked)}.</span>${b("install", st.state === "error" ? "Продолжить" : "Скачать", "primary")}</div>`;
      box.innerHTML = html;
      box.querySelectorAll("[data-v]").forEach(x => x.onclick = () => {
        const v = x.dataset.v;
        if (v === "install") return act("install");
        if (v === "cancel") return act("cancel");
        const text = v === "again" ? `Модель удалится и скачается ещё раз (${mb(st.size)}).` : "Микрофоны перестанут работать, пока не скачаете модель снова.";
        box.innerHTML = `<div class="set-row"><span>${text} «Мои слова» останутся.</span><button type="button" class="primary">${v === "again" ? "Скачать заново" : "Удалить"}</button><button type="button">Отмена</button></div>`;
        const [yes, no] = box.querySelectorAll("button");
        yes.onclick = async () => { yes.disabled = no.disabled = true; await cancel(); act(v === "again" ? "install" : "remove", { again: v === "again" }); };
        no.onclick = refresh;
      });
      if (was === false && st.installed) onReady?.();
      was = st.installed;
      if (busy) timer = setTimeout(refresh, 500);
      box.dispatchEvent(new CustomEvent("pack", { detail: st }));
    }
    refresh();
  }
  function offer() {
    const m = modal("Голосовой ввод");
    m.body.innerHTML = `<p>Речь распознаётся на этом компьютере, интернет нужен только для загрузки модели. Запись никуда не отправляется.</p><div class="vc-pack"></div>` +
      `<p class="explain">Окно можно закрыть, загрузка продолжится. Прерванная загрузка начнётся с того же места. Отключить микрофоны и удалить модель можно в ⚙.</p>`;
    pack(m.body.querySelector(".vc-pack"), () => { m.body.innerHTML = `<p><b>Готово.</b> Нажмите на микрофон у поля и говорите. Первый раз модель загружается несколько секунд.</p>`; });
  }

  // ---------- «Мои слова» ----------
  const loud = 0.09;
  function teach(words, index, saved) {
    const old = words[index], m = modal(old ? "Изменить слово" : "Новое слово", "vc-teach");
    let heard = old ? [...old.heard] : [], n = 0, fill = 0, voiced = 0, hush = null, installed = false;
    m.body.innerHTML = `<label>Как писать</label><input type="text" id="vcWrite" maxlength="120" placeholder="Например, Discharge Panel" value="${esc(old?.write || "")}">` +
      `<label>Как это звучит</label><div class="vc-steps">${[1, 2, 3].map(i => `<span class="vc-step"><b>${i}</b><i><em></em></i></span>`).join("")}</div>` +
      `<div class="vc-say" role="status"></div><div class="btns"><button type="button" id="vcRec" class="primary"></button></div>` +
      `<div class="vc-heard"></div><div class="set-row"><input type="text" id="vcOwn" placeholder="Добавить вариант вручную"><button type="button" id="vcAdd">Добавить</button></div>` +
      `<div class="vc-notes"></div><div class="btns vc-foot"><button type="button" class="primary" id="vcSave">Сохранить</button><button type="button" id="vcNo">Отмена</button></div>`;
    const q = s => m.body.querySelector(s), write = q("#vcWrite"), say = q(".vc-say"), rec = q("#vcRec"), steps = [...m.body.querySelectorAll(".vc-step")];
    const active = () => cur?.teach === m;
    function bars() {
      steps.forEach((s, i) => {
        s.className = "vc-step" + (i < n ? " ok" : i === n && active() ? " now" : "");
        s.querySelector("b").textContent = i < n ? "✓" : i + 1;
        s.querySelector("em").style.width = (i < n ? 100 : i === n ? fill : 0) + "%";
      });
    }
    function draw() {
      bars();
      rec.textContent = active() ? "Остановить" : n ? "Сказать ещё раз" : "Начать запись";
      rec.disabled = !installed;
      q(".vc-heard").innerHTML = heard.length ? `<label>Модель слышит так</label>` + heard.map((h, i) => `<span class="vc-chip">${esc(h)}<button type="button" data-x="${i}" title="Убрать">×</button></span>`).join("") : "";
      const p = wordProblems(write.value.trim(), heard, words, index);
      q(".vc-notes").innerHTML = p.stop.map(t => `<div class="err">${esc(t)}</div>`).join("") + p.warn.map(t => `<div class="explain">${esc(t)}</div>`).join("");
      q("#vcSave").disabled = !write.value.trim() || !heard.length || !!p.stop.length;
    }
    const tell = t => { say.textContent = t; };
    const ask = () => tell(`Скажите слово: ${n + 1} из 3`);
    function record() {
      n = 0; fill = 0; voiced = 0;
      listen({
        teach: m,
        on: async e => {
          if (!m.bg.isConnected) return cancel();
          if (e.ev === "started") { ask(); quietIn(30000); draw(); }
          else if (e.ev === "level" && n < 3) {
            say.style.setProperty("--lv", Math.min(1, e.v * 1.6).toFixed(2));
            if (e.v > loud) {
              voiced++;
              clearTimeout(hush);
              hush = null;
              if (voiced > 1) { fill = Math.min(90, fill + 7); tell("Слышу…"); }
            } else if (voiced > 1 && !hush) {   // замолчали: ждём, что распознает модель
              tell("Пауза… распознаю");
              hush = setTimeout(() => { if (active() && !cur.stopping) { voiced = fill = 0; hush = null; tell(`Не расслышал. Повторите: ${n + 1} из 3`); bars(); } }, 6000);
            }
            bars();
          } else if (e.ev === "text") {
            clearTimeout(hush);
            hush = null;
            const parts = splitRepeats(e.text);
            if (!parts.length) return;
            heard = uniq([...heard, ...parts]);
            n = Math.min(3, n + parts.length);
            fill = voiced = 0;
            if (n >= 3) { tell("Готово. Проверьте, что услышала модель."); if (!cur.stopping) stop(); } else { ask(); quietIn(30000); }
            draw();
          }
        },
        end() { clearTimeout(hush); hush = null; fill = 0; if (n < 3) tell(n ? `Записано ${n} из 3, этого тоже хватит.` : ""); if (m.bg.isConnected) draw(); },
      });
    }
    m.onclose = () => { if (active()) cancel(); };
    rec.onclick = () => active() ? stop() : record();
    write.oninput = draw;
    const add = () => { const v = q("#vcOwn").value; if (v.trim()) { heard = uniq([...heard, ...v.split(",")]); q("#vcOwn").value = ""; draw(); } };
    q("#vcAdd").onclick = add;
    q("#vcOwn").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); add(); } };
    q(".vc-heard").onclick = e => { const i = e.target.dataset.x; if (i !== undefined) { heard.splice(+i, 1); draw(); } };
    q("#vcNo").onclick = m.close;
    q("#vcSave").onclick = async () => {
      const list = [...words], w = { write: write.value.trim(), heard };
      if (old) list[index] = w; else list.push(w);
      try { saved((await post("words", { words: list })).words); m.close(); } catch (e) { toast(e.message, true); }
    };
    tell("Скажете слово три раза, с паузой после каждого. Счётчик покажет, когда говорить.");
    draw();
    write.focus();
    api("/api/voice/status").then(st => { installed = st.installed; if (!installed) tell("Модель не скачана: можно вписать варианты вручную."); draw(); }).catch(() => {});
  }

  // ---------- раздел ⚙ ----------
  const settings = shq => !can ? (linux ? `<h4>Голосовой ввод</h4><div class="explain">В Linux-системах недоступен.</div>` : "") : `<h4>Голосовой ввод${shq("voice")}</h4>` +
    `<label class="set-row"><input type="checkbox" id="vcOn" ${on ? "checked" : ""}> микрофоны в поиске и у полей с названием и описанием</label><div id="vcAll">` +
    `<div id="vcPack"></div><div class="set-row"><b>Мои слова</b><button type="button" id="vcNew">+ слово</button></div>` +
    `<div id="vcWords"></div>` +
    `<div class="set-row vc-try" id="vcTryRow"><span>Проверить:</span><input type="text" id="vcTry" data-mic placeholder="Нажмите на микрофон и скажите фразу"></div></div>`;
  function bindSettings(body) {
    if (!can) return;
    const q = s => body.querySelector(s), box = q("#vcWords");
    let words = [];
    const draw = () => {
      box.innerHTML = words.length ? words.map((w, i) => `<div class="vc-word"><b>${esc(w.write)}</b><span>← ${esc(w.heard.join(", "))}</span>` +
        `<button type="button" class="xbtn" data-e="${i}" title="Изменить">✎</button><button type="button" class="xbtn" data-d="${i}" title="Удалить">×</button></div>`).join("") : `<div class="muted">Пока пусто.</div>`;
    };
    const saved = list => { words = list; draw(); };
    q("#vcAll").hidden = !on;
    q("#vcOn").onchange = e => {
      on = e.target.checked;
      localStorage.setItem("lazyop.voice", on ? "1" : "0");
      if (!on) cancel();
      paintOn();
      q("#vcAll").hidden = !on;
    };
    q("#vcPack").addEventListener("pack", e => { q("#vcTryRow").hidden = !e.detail.installed; });
    pack(q("#vcPack"));
    q("#vcNew").onclick = () => teach(words, -1, saved);
    box.onclick = async e => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.e) return teach(words, +b.dataset.e, saved);
      try { saved((await post("words", { words: words.filter((_, i) => i !== +b.dataset.d) })).words); } catch (err) { toast(err.message, true); }
    };
    api("/api/voice/status").then(st => saved(st.words)).catch(() => {});
    scan();
  }

  const st = document.createElement("style");
  st.textContent = `
  .novoice .mic { display: none !important; }
  .mic { --lv: 0; position: relative; flex: none; width: 27px; height: 27px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: inherit; opacity: .8; }
  .mic svg { width: 15px; height: 15px; vertical-align: -3px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; }
  .mic:hover { opacity: 1; color: var(--brt-orange); }
  .mic.rec { background: var(--brt-orange); color: #2b1a00; opacity: 1; }
  .mic.rec::before, .mic.rec::after { content: ""; position: absolute; inset: 0; border-radius: 50%; pointer-events: none; }
  .mic.rec::before { background: var(--brt-orange); opacity: .35; transform: scale(calc(1 + var(--lv) * .75)); transition: transform .12s linear; }
  .mic.rec::after { border: 1.5px solid var(--brt-orange); animation: vc-ring 1.5s ease-out infinite; }
  .mic.rec svg { position: relative; z-index: 1; }
  .mic.busy { opacity: 1; color: var(--brt-orange); }
  .mic.busy::after { content: ""; position: absolute; inset: 1px; border-radius: 50%; border: 2px solid transparent; border-top-color: var(--brt-orange); animation: vc-spin .8s linear infinite; }
  @keyframes vc-ring { from { transform: scale(1); opacity: .8; } to { transform: scale(1.7); opacity: 0; } }
  @keyframes vc-spin { to { transform: rotate(360deg); } }
  .mde-bar .mic { margin-left: auto; }
  .micwrap { display: flex; align-items: center; gap: 4px; } .micwrap input { flex: 1; min-width: 0; }
  .gsearch .mic { position: absolute; right: 4px; top: 3px; }
  body:not(.novoice) .gsearch input { padding-right: 92px; }
  body:not(.novoice) .gsearch input:focus, body:not(.novoice) .gsearch input:not(:placeholder-shown) { padding-right: 36px; }
  body:not(.novoice) .gsearch kbd { right: 36px; }
  @media (max-width: 1180px) { body:not(.novoice) .gsearch input { padding-right: 36px; } }
  .vc-pop { --lv: 0; position: fixed; z-index: 120; box-sizing: border-box; display: flex; align-items: center; gap: 9px; padding: 7px 11px; border-radius: 9px; background: var(--card); color: var(--text);
    border: 1px solid var(--brt-orange); box-shadow: 0 8px 24px rgba(0,0,0,.35); font-size: 13px; line-height: 1.35; pointer-events: none; }
  .vc-pop .vc-txt { flex: 1; min-width: 0; overflow-wrap: anywhere; } .vc-pop small { color: var(--muted); white-space: nowrap; }
  .vc-wave { display: flex; align-items: center; gap: 2px; height: 20px; }
  .vc-wave i { width: 3px; border-radius: 2px; background: var(--brt-orange); height: calc(4px + var(--lv) * var(--k) * 16px); transition: height .12s linear; }
  .vc-wave i:nth-child(1), .vc-wave i:nth-child(5) { --k: .45; } .vc-wave i:nth-child(2), .vc-wave i:nth-child(4) { --k: .75; } .vc-wave i:nth-child(3) { --k: 1; }
  .modal.vc-modal { max-width: 520px; } .vc-modal label { display: block; margin: 10px 0 4px; font-size: 12px; color: var(--muted); }
  .vc-modal input[type=text] { width: 100%; box-sizing: border-box; } .vc-modal .set-row input { flex: 1; width: auto; }
  .vc-bar { height: 8px; border-radius: 4px; background: var(--line); overflow: hidden; margin-top: 8px; }
  .vc-bar i { display: block; height: 100%; border-radius: 4px; background: var(--brt-orange); transition: width .3s; }
  .vc-steps { display: flex; gap: 10px; }
  .vc-step { flex: 1; display: flex; align-items: center; gap: 8px; }
  .vc-step b { flex: none; width: 32px; height: 32px; border-radius: 50%; border: 2px solid var(--line); box-sizing: border-box; font: 700 15px/28px "Segoe UI", sans-serif; text-align: center; color: var(--muted); }
  .vc-step > i { flex: 1; height: 8px; border-radius: 4px; background: var(--line); overflow: hidden; }
  .vc-step em { display: block; height: 100%; width: 0; border-radius: 4px; background: var(--brt-orange); transition: width .15s linear; }
  .vc-step.now b { border-color: var(--brt-orange); color: var(--brt-orange); animation: vc-now 1.1s ease-in-out infinite; }
  .vc-step.ok b { border-color: #2f9e5b; background: #2f9e5b; color: #fff; } .vc-step.ok em { background: #2f9e5b; }
  @keyframes vc-now { 50% { transform: scale(1.14); } }
  .vc-say { min-height: 20px; margin: 10px 0 2px; font-weight: 600; }
  .vc-modal .btns { display: flex; gap: 8px; margin: 8px 0 0; } .vc-foot { margin-top: 14px !important; }
  .vc-chip { display: inline-flex; align-items: center; gap: 4px; margin: 0 6px 6px 0; padding: 3px 4px 3px 10px; border-radius: 12px; background: var(--chip); }
  .vc-chip button { border: 0; background: transparent; color: var(--muted); padding: 0 6px; font-size: 15px; line-height: 1; } .vc-chip button:hover { color: var(--err); }
  .vc-word { display: flex; align-items: baseline; gap: 8px; padding: 3px 0; border-bottom: 1px solid var(--line); } .vc-word span { flex: 1; min-width: 0; color: var(--muted); overflow-wrap: anywhere; }
  .set-row.vc-try input { flex: 1; min-width: 160px; } #vcAll[hidden], #vcTryRow[hidden] { display: none; }`;
  document.head.append(st);
  const gq = document.querySelector("#gq");
  if (gq) gq.dataset.mic = "";
  scan();
  const watch = new MutationObserver(scan);
  for (const id of ["panel", "copyBg"]) { const e = document.getElementById(id); if (e) watch.observe(e, { childList: true, subtree: true }); }
  return { button, settings, bindSettings, offer, cancel, ...pure };
})();
