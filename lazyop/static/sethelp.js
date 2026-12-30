// Подсказки к разделам настроек ⚙ (1.16.1): «?» у заголовка, через четверть секунды — окошко с анимацией,
// что делает настройка и на что влияет. Анимации — только CSS, как в tour.js.
(function () {
  "use strict";
  const WAIT = 250, LEAVE = 180, W = 348;

  const css = `
  .sh-q { width: 18px; height: 18px; padding: 0; margin-left: 6px; border-radius: 50%; border: 1px solid var(--muted); background: transparent;
    color: var(--muted); font: 700 11.5px/1 inherit; font-family: inherit; cursor: help; vertical-align: 1px; }
  .sh-q:hover, .sh-q.on { border-color: var(--brt-orange); color: var(--brt-orange); }
  .sh { position: fixed; z-index: 70; width: ${W}px; max-width: calc(100vw - 16px); background: var(--card); color: var(--text); border: 1px solid var(--line);
    border-top: 3px solid var(--brt-orange); border-radius: 10px; box-shadow: 0 12px 36px rgba(0,0,0,.4); padding: 10px 12px;
    font-size: 12.5px; line-height: 1.45; animation: sh-in .18s ease-out; }
  @keyframes sh-in { from { opacity: 0; transform: translateY(5px); } }
  .sh p { margin: 8px 0 0; }
  .sh .sh-eff { color: var(--muted); }
  .sh-st { position: relative; width: 320px; height: 150px; border-radius: 8px; overflow: hidden; background: var(--bg); border: 1px solid var(--line);
    font-size: 10.5px; line-height: 1.3; user-select: none; }
  .sh-w > *, .sh-st .p { position: absolute; }
  .sh-st [class*="an-"] { animation-duration: var(--D, 8s); animation-iteration-count: infinite; animation-timing-function: ease-in-out; }
  .sh-t { width: 116px; height: 46px; padding: 5px 7px; border-radius: 7px; background: var(--card); border: 1px solid var(--line);
    border-left: 3px solid var(--brt-blue-mid); font-weight: 600; }
  .sh-f { border: 1.5px dashed var(--brt-orange); border-radius: 8px; background: color-mix(in srgb, var(--brt-orange) 7%, transparent); }
  .sh-f > b { left: 8px; top: 5px; white-space: nowrap; }
  .sh-bar { height: 6px; border-radius: 3px; background: var(--line); overflow: hidden; }
  .sh-bar i { display: block; height: 100%; border-radius: 3px; background: #c9a227; }
  .sh-n { font-weight: 700; text-align: right; width: 28px; }
  .sh-cb { display: flex; align-items: center; gap: 5px; color: var(--text); white-space: nowrap; }
  .sh-cb .bx { position: relative; width: 12px; height: 12px; border: 1px solid var(--muted); border-radius: 3px; flex: none; }
  .sh-cb .bx i { position: absolute; inset: -1px; border-radius: 3px; background: var(--brt-blue-light); color: #fff; font: 700 10px/12px sans-serif; text-align: center; }
  .sh-cap { left: 10px; bottom: 7px; color: var(--muted); white-space: nowrap; }
  .sh-cur { left: 0; top: 0; width: 15px; height: 18px; z-index: 9; filter: drop-shadow(0 1px 1px rgba(0,0,0,.5)); }
  .sh-port { padding: 1px 6px; border-radius: 8px; background: #F5A836; color: #2b1a00; font-weight: 700; font-size: 9.5px; white-space: nowrap; }
  .sh-st svg.ln { left: 0; top: 0; width: 100%; height: 100%; }
  .sh-st svg.ln path { fill: none; stroke: var(--brt-blue-light); stroke-width: 1.8; }
  .sh-st svg.ln path.h { fill: var(--brt-blue-light); stroke: none; }

  /* Отображение: галочка прячет и возвращает полосу, потом колесо меняет % по шагу */
  @keyframes shv-cur { 0% { transform: translate(250px,120px); } 12%,34% { transform: translate(172px,26px); } 50%,92% { transform: translate(88px,97px); } 100% { transform: translate(250px,120px); } }
  @keyframes shv-on { 0%,14% { opacity: 1; } 15%,33% { opacity: 0; } 34%,100% { opacity: 1; } }
  @keyframes shv-w { 0%,57% { width: 40%; } 60%,67% { width: 45%; } 70%,77% { width: 50%; } 80%,100% { width: 55%; } }
  @keyframes shv-1 { 0%,58% { opacity: 1; } 59%,100% { opacity: 0; } }
  @keyframes shv-2 { 0%,58% { opacity: 0; } 59%,68% { opacity: 1; } 69%,100% { opacity: 0; } }
  @keyframes shv-3 { 0%,68% { opacity: 0; } 69%,78% { opacity: 1; } 79%,100% { opacity: 0; } }
  @keyframes shv-4 { 0%,78% { opacity: 0; } 79%,100% { opacity: 1; } }
  @keyframes shv-c { 0%,48% { opacity: 0; } 54%,92% { opacity: 1; } 100% { opacity: 0; } }
  .an-vcur { animation-name: shv-cur; } .an-von { animation-name: shv-on; } .an-vw { animation-name: shv-w; } .an-vc { animation-name: shv-c; }
  .an-v1 { animation-name: shv-1; } .an-v2 { animation-name: shv-2; } .an-v3 { animation-name: shv-3; } .an-v4 { animation-name: shv-4; }

  /* Родители: в шапке появляются люди и %, затем % считается сам (40 и 80 → 60; 60 и 80 → 70) */
  @keyframes shp-ppl { 0%,10% { opacity: 0; } 15%,96% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes shp-pct { 0%,24% { opacity: 0; } 29%,96% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes shp-w { 0%,46% { width: 0; } 52%,70% { width: 60%; } 76%,100% { width: 70%; } }
  @keyframes shp-k { 0%,66% { width: 40%; } 71%,100% { width: 60%; } }
  @keyframes shp-n0 { 0%,48% { opacity: 1; } 49%,100% { opacity: 0; } }
  @keyframes shp-n1 { 0%,48% { opacity: 0; } 49%,73% { opacity: 1; } 74%,100% { opacity: 0; } }
  @keyframes shp-n2 { 0%,73% { opacity: 0; } 74%,100% { opacity: 1; } }
  @keyframes shp-k1 { 0%,68% { opacity: 1; } 69%,100% { opacity: 0; } }
  @keyframes shp-k2 { 0%,68% { opacity: 0; } 69%,100% { opacity: 1; } }
  @keyframes shp-c1 { 0%,42% { opacity: 1; } 44%,100% { opacity: 0; } }
  @keyframes shp-c2 { 0%,42% { opacity: 0; } 46%,96% { opacity: 1; } 100% { opacity: 0; } }
  .an-pppl { animation-name: shp-ppl; } .an-ppct { animation-name: shp-pct; } .an-pw { animation-name: shp-w; } .an-pk { animation-name: shp-k; }
  .an-pn0 { animation-name: shp-n0; } .an-pn1 { animation-name: shp-n1; } .an-pn2 { animation-name: shp-n2; } .an-pk1 { animation-name: shp-k1; }
  .an-pk2 { animation-name: shp-k2; } .an-pc1 { animation-name: shp-c1; } .an-pc2 { animation-name: shp-c2; }

  /* Синхронизация: плитку подвинули на компьютере, ноутбук предложил и повторил */
  .sh-dev { width: 136px; height: 108px; border: 1.5px solid var(--line); border-radius: 8px; padding: 6px 8px; overflow: hidden; }
  .sh-dev .sh-m { position: absolute; width: 54px; }
  .sh-ask { position: absolute; left: 8px; bottom: 6px; padding: 2px 7px; border-radius: 5px; background: var(--brt-orange); color: #1b1b1b; font-weight: 700; }
  @keyframes shs-1 { 0%,12% { transform: translate(8px,28px); } 24%,94% { transform: translate(68px,66px); } 100% { transform: translate(8px,28px); } }
  @keyframes shs-2 { 0%,62% { transform: translate(8px,28px); } 74%,94% { transform: translate(68px,66px); } 100% { transform: translate(8px,28px); } }
  @keyframes shs-3 { 0%,32% { opacity: 0; } 38%,58% { opacity: 1; } 64%,100% { opacity: 0; } }
  .an-sy1 { animation-name: shs-1; } .an-sy2 { animation-name: shs-2; } .an-sy3 { animation-name: shs-3; }

  /* Раскладка: одна и та же цепочка 1 → 2 → 3 тремя способами */
  @keyframes shl-1 { 0%,28% { transform: translate(34px,58px); } 36%,61% { transform: translate(168px,10px); } 69%,94% { transform: translate(168px,110px); } 100% { transform: translate(34px,58px); } }
  @keyframes shl-2 { 0%,28% { transform: translate(130px,58px); } 36%,94% { transform: translate(168px,60px); } 100% { transform: translate(130px,58px); } }
  @keyframes shl-3 { 0%,28% { transform: translate(226px,58px); } 36%,61% { transform: translate(168px,110px); } 69%,94% { transform: translate(168px,10px); } 100% { transform: translate(226px,58px); } }
  @keyframes shl-a { 0%,27% { opacity: 1; } 29%,98% { opacity: 0; } 100% { opacity: 1; } }
  @keyframes shl-b { 0%,36% { opacity: 0; } 38%,60% { opacity: 1; } 62%,100% { opacity: 0; } }
  @keyframes shl-c { 0%,69% { opacity: 0; } 71%,93% { opacity: 1; } 95%,100% { opacity: 0; } }
  .sh-m { left: 0; top: 0; width: 62px; height: 30px; border-radius: 6px; background: var(--card); border: 1px solid var(--line);
    border-left: 3px solid var(--brt-blue-mid); font-weight: 700; text-align: center; line-height: 28px; }
  .an-l1 { animation-name: shl-1; } .an-l2 { animation-name: shl-2; } .an-l3 { animation-name: shl-3; }
  .an-la { animation-name: shl-a; } .an-lb { animation-name: shl-b; } .an-lc { animation-name: shl-c; }

  /* Связи между фазами: длинная стрелка → значки; щелчок по значку снова показывает стрелку */
  @keyframes shr-cur { 0% { transform: translate(290px,120px); } 14%,24% { transform: translate(14px,134px); } 48%,90% { transform: translate(96px,56px); } 100% { transform: translate(290px,120px); } }
  @keyframes shr-ar { 0%,18% { opacity: 1; } 22%,56% { opacity: 0; } 60%,100% { opacity: 1; } }
  @keyframes shr-po { 0%,18% { opacity: 0; } 24%,96% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes shr-ck { 0%,17% { opacity: 0; } 18%,98% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes shr-hl { 0%,56% { box-shadow: none; } 60%,94% { box-shadow: 0 0 0 2px var(--brt-blue-light); } 100% { box-shadow: none; } }
  .an-rcur { animation-name: shr-cur; } .an-rar { animation-name: shr-ar; } .an-rck { animation-name: shr-ck; }
  .sh-st .an-rpo { animation-name: shr-po, shr-hl; }
  `;

  const CUR = c => `<svg class="sh-cur ${c}" viewBox="0 0 18 22"><path d="M1 1v16l4.4-4 3 7 3-1.3-3-6.8H15z" fill="#fff" stroke="#13233a" stroke-width="1.3" stroke-linejoin="round"/></svg>`;
  const at = (l, t, extra = "") => `style="left:${l}px;top:${t}px;${extra}"`;

  const HELP = {
    view: {
      st: `<div class="sh-w" style="--D:9s">
        <div class="sh-cb" ${at(166, 18)}><span class="bx"><i class="an-von">✓</i></span>показывать %</div>
        <div class="sh-t" ${at(16, 40, "width:140px;height:70px")}>Разводка платы<br><span style="color:var(--muted);font-weight:400">08.12 – 15.12</span>
          <div class="p an-von" ${at(7, 48, "width:122px;height:14px")}><div class="p sh-bar" ${at(0, 4, "width:90px")}><i class="an-vw"></i></div>
            <span class="p sh-n an-v1" ${at(92, 0)}>40%</span><span class="p sh-n an-v2" ${at(92, 0)}>45%</span><span class="p sh-n an-v3" ${at(92, 0)}>50%</span><span class="p sh-n an-v4" ${at(92, 0)}>55%</span></div></div>
        <div class="an-vc" ${at(170, 78, "color:var(--muted);width:140px")}>колесо мыши над полосой в панели: шаг 5%</div>${CUR("an-vcur")}</div>`,
      text: "Галочка показывает или прячет полосу % на плитках и в панели задачи. Шаг — на сколько процентов меняет значение один поворот колеса.",
      eff: "Меняется только вид в LazyOP. Сам % уйдёт в OpenProject, когда вы его поправите и сохраните.",
    },
    parents: {
      st: `<div class="sh-w" style="--D:11s">
        <div class="sh-f" ${at(14, 10, "width:290px;height:116px")}><b class="p">Фаза «Плата»</b>
          <span class="p an-pppl" ${at(100, 5, "white-space:nowrap;color:var(--muted)")}>Исп: Иванов И.</span>
          <div class="p an-ppct" ${at(8, 23, "width:270px;height:14px")}><div class="p sh-bar" ${at(0, 4, "width:236px")}><i class="an-pw"></i></div>
            <span class="p sh-n an-pn0" ${at(240, 0)}>0%</span><span class="p sh-n an-pn1" ${at(240, 0)}>60%</span><span class="p sh-n an-pn2" ${at(240, 0)}>70%</span></div>
          <div class="p sh-t" ${at(10, 50, "width:128px;height:52px")}>Схема<div class="p sh-bar" ${at(7, 32, "width:78px")}><i class="an-pk"></i></div>
            <span class="p sh-n an-pk1" ${at(90, 28)}>40%</span><span class="p sh-n an-pk2" ${at(90, 28)}>60%</span></div>
          <div class="p sh-t" ${at(150, 50, "width:128px;height:52px")}>Разводка<div class="p sh-bar" ${at(7, 32, "width:78px")}><i style="width:80%"></i></div><span class="p sh-n" ${at(90, 28)}>80%</span></div></div>
        <div class="sh-cap an-pc1">галочки: люди и % в шапке рамки</div><div class="sh-cap an-pc2">«автоматически считать»: среднее по вложенным</div></div>`,
      text: "Что видно в шапке рамки — отдельно для задач с подзадачами и для фаз. «Автоматически считать»: % родителя — среднее по вложенным задачам, руками он не меняется.",
      eff: "Люди и % в шапке — только вид. Автоматический % записывается и в OpenProject, вместе с вашей правкой подзадачи.",
    },
    layout: {
      st: `<div class="sh-w" style="--D:10s">
        <svg class="ln an-la" viewBox="0 0 320 150"><path d="M96 73H122M192 73H218"/><path class="h" d="M122 69l8 4-8 4zM218 69l8 4-8 4z"/></svg>
        <svg class="ln an-lb" viewBox="0 0 320 150"><path d="M199 40V53M199 90V103"/><path class="h" d="M195 52l4 8 4-8zM195 102l4 8 4-8z"/></svg>
        <svg class="ln an-lc" viewBox="0 0 320 150"><path d="M199 110V97M199 60V47"/><path class="h" d="M195 98l4-8 4 8zM195 48l4-8 4 8z"/></svg>
        <div class="sh-m an-l1">1</div><div class="sh-m an-l2">2</div><div class="sh-m an-l3">3</div>
        <div class="an-la" ${at(12, 12, "font-weight:700")}>слева направо</div><div class="an-lb" ${at(12, 12, "font-weight:700")}>сверху вниз</div><div class="an-lc" ${at(12, 12, "font-weight:700")}>снизу вверх</div>
        <div class="sh-cap">1 — раньше, 3 — позже</div></div>`,
      text: "Куда идёт цепочка связанных задач внутри фазы. Действует там, где плитки ещё не двигали, и после кнопки «Сбросить расположение».",
      eff: "Меняются только места плиток у вас на экране. Сроки, связи и OpenProject не затрагиваются.",
    },
    sync: {
      st: `<div class="sh-w" style="--D:9s">
        <div class="sh-dev" ${at(10, 12)}><b>Компьютер</b><div class="sh-m an-sy1">1</div><div class="sh-m" ${at(70, 34)}>2</div></div>
        <div class="sh-dev" ${at(172, 12)}><b>Ноутбук</b><div class="sh-m an-sy2">1</div><div class="sh-m" ${at(70, 34)}>2</div>
          <span class="sh-ask an-sy3">Синхронизировать</span></div>
        <div class="sh-cap">подвинули на одном — второе предложит то же</div></div>`,
      text: "Расположение плиток каждого проекта хранится в вашей учётке OpenProject. Подвинули на одном устройстве — на другом появится полоса «Синхронизировать?». Согласитесь — плитки встанут так же, откажетесь — останутся как были.",
      eff: "Нужен один аккаунт, API-ключи могут быть разными. Коллеги вашего расположения не видят, задачи и сроки не меняются. Тема, ширина панелей и масштаб у каждого устройства свои.",
    },
    ports: {
      st: `<div class="sh-w" style="--D:10s">
        <div class="sh-f" ${at(12, 8, "width:136px;height:88px")}><b class="p">Фаза 1</b><div class="p sh-t" ${at(9, 26, "height:50px")}>Схема<span class="p sh-port an-rpo" ${at(48, 26)}>↗ Фаза 2</span></div></div>
        <div class="sh-f" ${at(172, 36, "width:136px;height:88px")}><b class="p">Фаза 2</b><div class="p sh-t" ${at(9, 26, "height:50px")}>Разводка<span class="p sh-port an-rpo" ${at(48, 26)}>↙ Фаза 1</span></div></div>
        <svg class="ln an-rar" viewBox="0 0 320 150"><path d="M138 50C164 50 152 88 174 88"/><path class="h" d="M173 84l8 4-8 4z"/></svg>
        <div class="sh-cb" ${at(10, 131)}><span class="bx"><i class="an-rck">✓</i></span>показывать значками</div>${CUR("an-rcur")}</div>`,
      text: "Связь задач из разных фаз показывается значками на плитках вместо длинной стрелки. Щелчок по значку покажет стрелку, двойной — перейдёт к задаче на другом конце. Связь с задачей другого проекта — всегда значок с названием проекта. Если значков много, они встают строками под текстом плитки.",
      eff: "Меняется только вид. Сама связь, сроки и OpenProject остаются прежними.",
    },
  };

  let box = null, btn = null, tIn = 0, tOut = 0;
  function hide() {
    clearTimeout(tIn); clearTimeout(tOut);
    box?.remove(); btn?.classList.remove("on");
    box = btn = null;
  }
  function show(b) {
    if (btn === b) return;
    hide();
    const h = HELP[b.dataset.sh] || window.LazyOPhowto?.[b.dataset.sh];   // строки «Инструкции» — в howto.js
    if (!h || !b.isConnected) return;
    btn = b;
    b.classList.add("on");
    box = document.createElement("div");
    box.className = "sh";
    box.id = "shBox";
    box.setAttribute("role", "tooltip");
    box.innerHTML = `<div class="sh-st" aria-hidden="true">${h.st}</div>` + (h.text ? `<p>${h.text}</p><p class="sh-eff"><b>На что влияет:</b> ${h.eff}</p>` : "");
    b.closest(".modal-bg").appendChild(box);   // закроют настройки — уйдёт вместе с ними
    const r = b.getBoundingClientRect(), w = box.offsetWidth, H = box.offsetHeight;
    const right = r.right + 10 + w <= innerWidth - 8;
    const left = !right && r.left - 10 - w >= 8;   // «?» у правого края — окошко слева от него
    box.style.left = (right ? r.right + 10 : left ? r.left - 10 - w : Math.max(8, Math.min(r.left, innerWidth - w - 8))) + "px";
    const top = right || left ? r.top - 14 : (r.bottom + 8 + H <= innerHeight - 8 ? r.bottom + 8 : r.top - H - 8);
    box.style.top = Math.max(8, Math.min(top, innerHeight - H - 8)) + "px";
    box.addEventListener("mouseenter", () => clearTimeout(tOut));
    box.addEventListener("mouseleave", later);
  }
  function later() { clearTimeout(tIn); clearTimeout(tOut); tOut = setTimeout(hide, LEAVE); }

  window.LazyOPsetHelp = {
    // Кнопка «?» для заголовка раздела
    q: key => ` <button type="button" class="sh-q" data-sh="${key}" aria-label="Что делает эта настройка">?</button>`,
    bind(root) {
      hide();
      root.querySelectorAll(".sh-q").forEach(b => {
        b.addEventListener("mouseenter", () => { clearTimeout(tIn); clearTimeout(tOut); tIn = setTimeout(() => show(b), WAIT); });
        b.addEventListener("mouseleave", later);
        b.addEventListener("click", () => { clearTimeout(tIn); show(b); });
        b.addEventListener("focus", () => { if (b.matches(":focus-visible")) show(b); });
        b.addEventListener("blur", later);
      });
    },
    hide,
  };
  const st = document.createElement("style");
  st.textContent = css;
  document.head.appendChild(st);
  document.addEventListener("scroll", e => { if (box && !box.contains(e.target)) hide(); }, true);
})();
