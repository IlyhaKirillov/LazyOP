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
    bg.querySelector(".upd-foot button").focus();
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

  // ---------- полоса «Вышла новая версия» ----------
  let bar = null, info = null, polling = null;

  function showBar() {
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "upd-bar";
      (document.querySelector("header.top") || document.body.firstChild).insertAdjacentElement("afterend", bar);
      bar.addEventListener("click", onBarClick);
    }
    const a = info.asset;
    bar.innerHTML = `<span class="upd-ico">⬆</span><span class="upd-text">Вышла новая версия LazyOP <b>${esc(info.latest)}</b> ` +
      `<span class="muted">(у вас ${esc(info.current)})</span></span><span class="upd-st"></span><span class="grow"></span>` +
      `<button type="button" data-u="notes">Что нового</button>` +
      (a ? `<button type="button" class="primary" data-u="get">Скачать и установить · ${(a.size / 1048576).toFixed(1).replace(".", ",")} МБ</button>`
         : `<a href="${esc(info.page)}" target="_blank" rel="noopener">Открыть страницу релиза</a>`) +
      `<button type="button" class="upd-x" data-u="later" title="Напомнить при следующем запуске">Не сейчас</button>`;
  }

  function setStatus(html) { const st = bar && bar.querySelector(".upd-st"); if (st) st.innerHTML = html; }

  async function onBarClick(e) {
    const b = e.target.closest("[data-u]");
    if (!b) return;
    const act = b.dataset.u;
    if (act === "later") { sessionStorage.setItem(LATER, info.latest); bar.remove(); bar = null; return; }
    if (act === "notes") { modal(`Что нового в LazyOP ${info.latest}`, md(info.notes) || "<p>Описание не указано.</p>"); return; }
    if (act === "get") {
      b.disabled = true;
      try {
        const r = await fetch("/api/update/download", { method: "POST", headers: H });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || r.status);
      } catch (err) { b.disabled = false; setStatus(`<span class="err">Не удалось начать: ${esc(err.message || err)}</span>`); return; }
      pollDownload(b);
    }
  }

  function pollDownload(btn) {
    clearInterval(polling);
    polling = setInterval(async () => {
      let d;
      try { d = await get("/api/update/status"); } catch { return; }   // программа уже закрывается
      const mb = n => (n / 1048576).toFixed(1).replace(".", ",");
      if (d.state === "downloading") {
        const pct = d.size ? Math.floor(d.got / d.size * 100) : 0;
        setStatus(`Скачивание ${pct}% <span class="upd-prog"><i style="width:${pct}%"></i></span>`);
      } else if (d.state === "done") {
        clearInterval(polling);
        btn.textContent = "Установщик запущен";
        setStatus(`Сохранено: ${esc(d.path)}. Следуйте шагам установщика — LazyOP закроется сам.`);
      } else if (d.state === "error") {
        clearInterval(polling);
        btn.disabled = false;
        setStatus(netHelp("Не удалось скачать обновление.", d.error));
      }
    }, 500);
  }

  async function check() {
    try { info = await get("/api/update/check"); } catch { return; }
    if (!info.newer || sessionStorage.getItem(LATER) === info.latest) return;
    if (!bar || !bar.querySelector("[data-u=get]:disabled")) showBar();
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
        sessionStorage.removeItem(LATER);
        if (!bar || !bar.querySelector("[data-u=get]:disabled")) showBar();
      }
      return d;
    },
    errorHtml: err => netHelp("Не удалось связаться с GitHub.", err),
    install() { const b = bar && bar.querySelector("[data-u=get]"); if (b && !b.disabled) b.click(); },
  };

  whatsNew();
  check();
  setInterval(check, 15 * 60 * 1000);   // сервер всё равно спрашивает GitHub не чаще раза в час
})();
