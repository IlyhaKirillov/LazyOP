// Список «вид связи» в окне копии (1.19.0, просьба пользователя): при наведении на строку рядом проигрывается анимация этой связи.
// Родной <select> не сообщает, над каким пунктом курсор, поэтому список свой. Кнопка хранит вид в value и шлёт change, как select.
// Картинки и пояснения — relPic и OP_REL из board.html (те же, что в окне «Что значит стрелка»).
"use strict";
const RelSel = (() => {
  const WAIT = 250;
  let pop = null, btn = null, active = 0, pic = null, timer = 0, over = null;
  const list = () => OP_RELS.filter(o => o.spec);

  const html = (kind, a, b, off, attrs = "") => `<button type="button" class="relsel" ${attrs} value="${kind}" data-a="${esc(a)}" data-b="${esc(b)}" ${off ? "disabled" : ""} ` +
    `aria-haspopup="listbox" aria-expanded="false" aria-label="Вид связи: ${esc(OP_REL[kind].name)}"><span>${esc(OP_REL[kind].name)}</span>` +
    `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6.25l4 4 4-4"/></svg></button>`;

  // Окошко с анимацией: сбоку от списка, а у закрытой кнопки — под ней или над ней
  function showPic(o, b, r, beside) {
    const { a: A, b: B } = b.dataset, [kind, swap] = o.pic;
    if (!pic) { pic = document.createElement("div"); pic.className = "relsel-pic"; pic.setAttribute("aria-hidden", "true"); document.body.appendChild(pic); }
    pic.innerHTML = `<b style="color:${REL_COLOR[kind]}">${esc(o.name)}</b>${swap ? relPic(kind, B, A) : relPic(kind, A, B)}<p>${esc(o.text(A, B))}</p>`;
    const w = pic.offsetWidth, h = pic.offsetHeight, clamp = (v, max) => Math.max(8, Math.min(v, max - 8));
    const x = !beside ? r.left + r.width / 2 - w / 2 : r.right + 8 + w <= innerWidth - 8 ? r.right + 8 : r.left - 8 - w;
    const y = beside ? r.top : r.bottom + 8 + h <= innerHeight - 8 ? r.bottom + 8 : r.top - h - 8;
    pic.style.left = clamp(x, innerWidth - w) + "px";
    pic.style.top = clamp(y, innerHeight - h) + "px";
  }
  function hidePic() { clearTimeout(timer); over = null; pic?.remove(); pic = null; }

  function setActive(i) {
    const all = list();
    active = (i + all.length) % all.length;
    [...pop.children].forEach((el, k) => el.classList.toggle("active", k === active));
    pop.children[active].scrollIntoView({ block: "nearest" });
    btn.setAttribute("aria-activedescendant", pop.children[active].id);
    showPic(all[active], btn, pop.getBoundingClientRect(), true);
  }
  function open(b) {
    close();
    hidePic();
    btn = b;
    pop = document.createElement("div");
    pop.className = "pp relsel-pop";   // .pp — чтобы Esc закрыл список, а не окно копии
    pop.setAttribute("role", "listbox");
    pop.innerHTML = list().map((o, i) => `<div role="option" id="relsel-${i}" aria-selected="${o.key === b.value}"><i style="background:${REL_COLOR[o.pic[0]]}"></i>${esc(o.name)}</div>`).join("");
    document.body.appendChild(pop);
    const r = b.getBoundingClientRect(), h = pop.offsetHeight;
    pop.style.minWidth = r.width + "px";
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + "px";
    pop.style.top = Math.max(8, r.bottom + 4 + h <= innerHeight - 8 ? r.bottom + 4 : r.top - h - 4) + "px";
    b.setAttribute("aria-expanded", "true");
    pop.addEventListener("mousedown", e => e.preventDefault());
    pop.addEventListener("mousemove", e => { const i = [...pop.children].indexOf(e.target.closest("[role=option]")); if (i >= 0 && i !== active) setActive(i); });
    pop.addEventListener("click", e => { const i = [...pop.children].indexOf(e.target.closest("[role=option]")); if (i >= 0) pick(i); });
    setActive(Math.max(0, list().findIndex(o => o.key === b.value)));
  }
  function close() {
    if (!pop) return;
    pop.remove();
    pop = null;
    btn.setAttribute("aria-expanded", "false");
    btn.removeAttribute("aria-activedescendant");
    hidePic();
  }
  function pick(i) {
    const b = btn, v = list()[i].key;
    close();
    if (v === b.value) return b.focus();
    b.value = v;
    b.dispatchEvent(new Event("change", { bubbles: true }));
  }

  document.addEventListener("click", e => {
    const b = e.target.closest?.(".relsel");
    if (b) pop && btn === b ? close() : open(b);
  });
  document.addEventListener("mousedown", e => { if (pop && !pop.contains(e.target) && !btn.contains(e.target)) close(); }, true);
  document.addEventListener("scroll", e => { if (pop !== e.target) { close(); hidePic(); } }, true);
  window.addEventListener("resize", () => { close(); hidePic(); });
  window.addEventListener("keydown", e => {
    if (!pop) { if (pic) hidePic(); return; }
    const step = { ArrowDown: active + 1, ArrowUp: active - 1, Home: 0, End: -1 }[e.key];
    if (e.key === "Tab") return close();
    if (step === undefined && !["Escape", "Enter", " "].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") close();
    else if (step !== undefined) setActive(step);
    else pick(active);
  }, true);
  window.addEventListener("keyup", e => { if (e.key === " " && e.target.closest?.(".relsel")) e.preventDefault(); }, true);   // пробел уже выбрал пункт
  // Закрытый список: анимация выбранного вида
  document.addEventListener("mouseover", e => {
    if (pop) return;
    const b = e.target.closest?.(".relsel:not(:disabled)") || null;
    if (b === over) return;
    hidePic();
    over = b;
    if (b) timer = setTimeout(() => { if (b.isConnected) showPic(OP_REL[b.value], b, b.getBoundingClientRect(), false); }, WAIT);
  });
  return { html };
})();
