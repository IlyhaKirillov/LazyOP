// Обновления: полоса «Вышла версия X» под шапкой и окно «Что нового» при первом запуске новой версии.
// Сервер сам спрашивает GitHub не чаще раза в час; страница лишь опрашивает свой сервер.
(function () {
  "use strict";
  const SEEN = "lazyop.seenVersion";        // какую версию уже показывали (localStorage)
  const LATER = "lazyop.updLater";          // «Не сейчас» — до следующего запуска (sessionStorage)
  const H = { "X-LazyOP": "1" };
  const get = url => fetch(url, { headers: H }).then(r => r.ok ? r.json() : Promise.reject(r.status));

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  // Ссылки и картинки — только https/http; вложения OpenProject — через свой сервер (/attachment/ID, только картинки)
  function safeUrl(u) {
    u = u.replace(/&amp;/g, "&");
    const att = u.match(/\/api\/v3\/attachments\/(\d+)\/content/);
    if (att) return "/attachment/" + att[1];
    return /^https?:\/\//i.test(u) ? esc(u) : null;
  }
  // Небольшой разбор Markdown: списки (в т. ч. вложенные), **жирный**, `код`, заголовки, абзацы
  function md(text) {
    const inline = s => esc(s)
      .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, url) => { const u = safeUrl(url); return u ? `<img src="${u}" alt="${alt}">` : alt; })
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, txt, url) => { const u = safeUrl(url); return u ? `<a href="${u}" target="_blank" rel="noopener">${txt}</a>` : txt; })
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`(.+?)`/g, "<code>$1</code>");
    let html = "", depth = 0;
    const setDepth = d => { while (depth < d) { html += "<ul>"; depth++; } while (depth > d) { html += "</ul>"; depth--; } };
    for (const raw of String(text || "").replace(/\r/g, "").split("\n")) {
      const li = raw.match(/^(\s*)[-*]\s+(.*)$/);
      if (li) { setDepth(Math.floor(li[1].length / 2) + 1); html += `<li>${inline(li[2])}</li>`; continue; }
      if (!raw.trim()) continue;
      if (depth && /^\s{2,}/.test(raw)) { html = html.replace(/<\/li>$/, " " + inline(raw.trim()) + "</li>"); continue; }
      setDepth(0);
      const h = raw.match(/^#{1,4}\s+(.*)$/);
      html += h ? `<h3>${inline(h[1])}</h3>` : `<p>${inline(raw)}</p>`;
    }
    setDepth(0);
    return html;
  }

  window.LazyOPmd = text => md(text);
  window.LazyOPsafeUrl = safeUrl;   // для описаний, mdedit.js
  window.LazyOPmodal = (title, html) => modal(title, html);
  function modal(title, bodyHtml) {
    const bg = document.createElement("div");
    bg.className = "modal-bg upd-modal";
    bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><h2>${esc(title)}</h2>` +
      `<button class="close" type="button" title="Закрыть">×</button></div><div class="modal-body upd-md">${bodyHtml}` +
      `<div class="upd-foot"><button class="primary" type="button">Понятно</button></div></div></div>`;
    const close = () => { bg.remove(); document.removeEventListener("keydown", onKey, true); };
    const onKey = e => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    bg.addEventListener("mousedown", e => { if (e.target === bg) close(); });
    bg.querySelectorAll(".close, .upd-foot button").forEach(b => b.addEventListener("click", close));
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(bg);
    bg.querySelector(".upd-foot button").focus({ preventScroll: true });   // кнопка внизу: без этого длинный текст открывался с конца
  }

  // ---------- «Что нового» после обновления ----------
  async function whatsNew() {
    const seen = localStorage.getItem(SEEN);
    let data;
    try { data = await get("/api/changelog?since=" + encodeURIComponent(seen || "")); } catch { return; }
    const cur = data.current;
    if (seen === cur) return;
    // Ключа ещё нет: либо первая установка (ничего не показываем), либо обновление с версии без этой функции
    const upgraded = seen !== null || Object.keys(localStorage).some(k => k.startsWith("lazyop.") && k !== "lazyop.theme");
    localStorage.setItem(SEEN, cur);
    if (!upgraded || !data.items.length) return;
    const body = data.items.map(it => `<h3>Версия ${esc(it.version)}</h3>${md(it.text)}`).join("");
    modal(`Что нового в LazyOP ${cur}`, body);
  }

  // ---------- полоса обновления ----------
  // Установленная копия (info.auto) качает новую версию сама, в фоне; полоса появляется, когда осталось нажать «Установить».
  // Копия не из установщика — по кнопке: скачать и открыть обычный установщик.
  let bar = null, info = null, polling = null, asked = false;
  const post = async url => {
    const r = await fetch(url, { method: "POST", headers: H }), d = await r.json();
    if (!r.ok) throw new Error((d.error || String(r.status)).replace(/^неверный запрос: /, ""));
    return d;
  };
  const mb = n => (n / 1048576).toFixed(1).replace(".", ",");
  const setHtml = (el, html) => { if (el && el._h !== html) el.innerHTML = el._h = html; };

  function showBar(text, buttons, status = "") {
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "upd-bar";
      (document.querySelector("header.top") || document.body.firstChild).insertAdjacentElement("afterend", bar);
      bar.addEventListener("click", onBarClick);
    }
    setHtml(bar, `<span class="upd-ico">⬆</span><span class="upd-text">${text}</span><span class="upd-st"></span><span class="grow"></span>${buttons}`);
    setStatus(status);
  }
  const setStatus = html => setHtml(bar && bar.querySelector(".upd-st"), html);
  const hideBar = () => { bar?.remove(); bar = null; };
  const LATER_BTN = `<button type="button" class="upd-x" data-u="later" title="Напомнить при следующем запуске">Не сейчас</button>`;
  const NOTES_BTN = `<button type="button" data-u="notes">Что нового</button>`;
  const title = word => `${word} LazyOP <b>${esc(info.latest)}</b> <span class="muted">(у вас ${esc(info.current)})</span>`;

  // Нарисовать полосу по состоянию загрузки d
  function draw(d) {
    if (sessionStorage.getItem(LATER) === info.latest && !["installing", "closing"].includes(d.state)) return hideBar();
    if (!info.asset) return showBar(title("Вышла новая версия"), NOTES_BTN + `<a href="${esc(info.page)}" target="_blank" rel="noopener">Открыть страницу релиза</a>` + LATER_BTN);
    const pct = d.size ? Math.floor(d.got / d.size * 100) : 0, load = `Скачивание ${pct}% <span class="upd-prog"><i style="width:${pct}%"></i></span>`;
    if (info.auto) {
      if (d.state === "ready") return showBar(title("Готово обновление"), NOTES_BTN + `<button type="button" class="primary" data-u="install">Установить</button>` + LATER_BTN,
        d.error ? `<span class="err">${esc(d.error)}</span>` : "");
      if (d.state === "installing" || d.state === "closing") return showBar(`Устанавливаю LazyOP <b>${esc(info.latest)}</b>. Программа закроется и сама откроется новой версией.`, "");
      if (!asked) return hideBar();   // качается сама — не отвлекаем
      if (d.state === "error") return showBar(title("Вышла новая версия"), `<button type="button" data-u="get">Скачать ещё раз</button>` + LATER_BTN, netHelp("Не удалось скачать обновление.", d.error));
      return showBar(title("Вышла новая версия"), NOTES_BTN, load);
    }
    if (d.state === "done") return showBar(title("Вышла новая версия"), `<button type="button" disabled>Установщик запущен</button>`, `Сохранено: ${esc(d.path)}. Следуйте шагам установщика — LazyOP закроется сам.`);
    if (d.state === "downloading") return showBar(title("Вышла новая версия"), NOTES_BTN, load);
    showBar(title("Вышла новая версия"), NOTES_BTN + `<button type="button" class="primary" data-u="get">Скачать и установить · ${mb(info.asset.size)} МБ</button>` + LATER_BTN,
      d.state === "error" ? netHelp("Не удалось скачать обновление.", d.error) : "");
  }
  // Следить за загрузкой и установкой, пока есть за чем
  async function follow() {
    clearTimeout(polling);
    let d;
    try { d = await get("/api/update/status"); } catch { return; }   // программа уже закрывается
    draw(d);
    if (["downloading", "installing", "closing"].includes(d.state)) polling = setTimeout(follow, bar ? 500 : 3000);
  }

  async function onBarClick(e) {
    const act = e.target.closest("[data-u]")?.dataset.u;
    if (act === "later") { sessionStorage.setItem(LATER, info.latest); hideBar(); }
    if (act === "notes") modal(`Что нового в LazyOP ${info.latest}`, md(info.notes) || "<p>Описание не указано.</p>");
    if (act === "close") hideBar();
    if (act === "get") {
      asked = true;
      try { await post("/api/update/download"); follow(); }
      catch (err) { setStatus(`<span class="err">Не удалось начать: ${esc(err.message)}</span>`); }
    }
    if (act === "install") install();
  }
  let going = false;
  async function install() {
    if (going) return;
    going = true;
    try {
      // Несохранённый черновик конструктора закрытие программы стёрло бы (draft.js)
      if (typeof leaveDraft === "function" && !await leaveDraft("в новую версию")) return;
      await post("/api/update/install");
      follow();
    } catch (err) { if (!bar) draw({ state: "ready" }); setStatus(`<span class="err">${esc(err.message)}</span>`); }
    finally { going = false; }
  }

  async function check() {
    try { info = await get("/api/update/check"); } catch { return; }
    if (info.newer) follow();
  }

  // Чем закончилось обновление, после которого открылась эта программа
  async function afterUpdate() {
    let d;
    try { d = (await get("/api/update/status")).after; } catch { return; }
    if (!d) return;
    post("/api/update/seen").catch(() => {});
    if (d.state === "failed") modal("Обновление не установилось", `<p>Открыта прежняя версия, данные на месте. Попробуйте «Установить» ещё раз или скачайте установщик: ` +
      `<a href="${RELEASES}" target="_blank" rel="noopener">${RELEASES.replace("https://", "")}</a></p><p class="muted">Журнал: ${esc(d.log || "")}</p>`);
    else if (typeof toast === "function") toast("LazyOP обновлён.");
  }

  // GitHub без VPN открывается не из всех сетей (1.14.1, случай пользователя: WinError 10051)
  const RELEASES = "https://github.com/IlyhaKirillov/LazyOP/releases";
  const netHelp = (title, err) => `<span class="err">${title}</span> Включите VPN и попробуйте ещё раз или скачайте установщик последней версии: ` +
    `<a href="${RELEASES}" target="_blank" rel="noopener">${RELEASES.replace("https://", "")}</a>` +
    `<span class="muted" style="display:block;font-size:11.5px;margin-top:3px">Подробности: ${esc(err)}</span>`;

  // Кнопка «Проверить обновления» в ⚙: спросить GitHub сейчас. «Не сейчас» отменяется — человек сам спросил
  window.LazyOPupdate = {
    async check() {
      const d = await get("/api/update/check?force=1");
      if (d.newer) {
        info = d;
        asked = true;
        sessionStorage.removeItem(LATER);
        follow();
      }
      return d;
    },
    errorHtml: err => netHelp("Не удалось связаться с GitHub.", err),
  };

  whatsNew();
  afterUpdate();
  check();
  setInterval(check, 15 * 60 * 1000);   // сервер всё равно спрашивает GitHub не чаще раза в час
})();
