// Анимации к строкам «Инструкции» в настройках ⚙ (1.16.1). Показывает их sethelp.js по «?» в правом столбце.
// Сцена — макет 320×150; кадры задаются списком [процент, css], из них собираются @keyframes. Только CSS, без requestAnimationFrame.
(function () {
  "use strict";
  let n = 0, KF = "";
  const D = 8;   // длительность цикла, с
  const run = frames => { const k = "hw" + (++n); KF += `@keyframes ${k}{${frames.map(([p, c]) => `${p}%{${c}}`).join("")}}\n`; return `animation:${k} ${D}s ease-in-out infinite;`; };
  const T = (x, y, more = "") => `transform:translate(${x}px,${y}px);${more}`;
  const mv = pts => pts.map(([p, x, y, more]) => [p, T(x, y, more)]);
  // Видно с a% до b% цикла
  const vis = (a, b) => [...(a ? [[0, "opacity:0"], [a, "opacity:0"], [a + 2, "opacity:1"]] : [[0, "opacity:1"]]),
    ...(b < 97 ? [[b, "opacity:1"], [b + 2, "opacity:0"], [100, "opacity:0"]] : [[97, "opacity:1"], [100, a ? "opacity:0" : "opacity:1"]])];
  const el = (cls, x, y, style, html, frames) => `<div class="${cls}" style="left:${x}px;top:${y}px;${style}${frames ? run(frames) : ""}">${html}</div>`;
  const tile = (x, y, text, frames, style = "") => el("sh-t", x, y, "width:92px;height:40px;" + style, text, frames);
  const frame = (x, y, w, h, name, frames) => el("sh-f", x, y, `width:${w}px;height:${h}px;`, `<b class="p">${name}</b>`, frames);
  const cap = (text, a = 0, b = 100) => el("sh-cap", 6, 131, "bottom:auto;", text, vis(a, b));
  const key = (text, a, b, x = 244, y = 8) => el("hw-key", x, y, x > 200 ? "left:auto;right:10px;" : "", text, vis(a, b));
  const click = (x, y, p) => el("hw-ring", x - 11, y - 11, "", "", [[0, "opacity:0;transform:scale(.4)"], [p, "opacity:0;transform:scale(.4)"], [p + 1, "opacity:1;transform:scale(.6)"], [p + 6, "opacity:0;transform:scale(1.3)"], [100, "opacity:0;transform:scale(.4)"]]);
  const cur = pts => `<svg class="sh-cur" style="${run(mv(pts))}" viewBox="0 0 18 22"><path d="M1 1v16l4.4-4 3 7 3-1.3-3-6.8H15z" fill="#fff" stroke="#13233a" stroke-width="1.3" stroke-linejoin="round"/></svg>`;
  const svg = (body, frames) => `<svg class="ln" viewBox="0 0 320 150" style="${frames ? run(frames) : ""}">${body}</svg>`;
  const arrow = (x1, x2, y) => `<path d="M${x1} ${y}H${x2 - 7}"/><path class="h" d="M${x2 - 8} ${y - 4}l8 4-8 4z"/>`;
  const btn = (x, y, text, frames) => el("hw-btn", x, y, "", text, frames);
  const menu = (x, y, rows, a, b, on, p) => el("hw-menu", x, y, "", rows.map((r, i) => `<div${i === on ? ` style="${run([[0, "background:transparent"], [p, "background:transparent"], [p + 2, "background:var(--chip)"], [100, "background:var(--chip)"]])}"` : ""}>${r}</div>`).join(""), vis(a, b));
  const SEL = "box-shadow:0 0 0 2px #f5a836;", NOSEL = "box-shadow:0 0 0 0 #f5a836;";
  const sel = (a, b = 95) => [[0, NOSEL], [a, NOSEL], [a + 1, SEL], [b, SEL], [b + 2, NOSEL], [100, NOSEL]];
  const muted = t => `<span style="color:var(--muted);font-weight:400">${t}</span>`;
  const port = (t, x, y, a, b) => el("sh-port", x, y, "", t, vis(a, b));
  const HOME = [270, 112];

  const MIC = `<svg viewBox="0 0 16 16" style="position:static;width:15px;height:15px;margin-top:5px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round"><rect x="5.75" y="1.5" width="4.5" height="8" rx="2.25"/><path d="M3.25 7.5a4.75 4.75 0 0 0 9.5 0M8 12.25v2.25M5.75 14.5h4.5"/></svg>`;
  const REC = "background:#f5a836;color:#2b1a00;box-shadow:0 0 0 5px rgba(245,168,54,.3);", OFF = "background:transparent;color:var(--text);box-shadow:0 0 0 0 rgba(245,168,54,0);";
  const micBtn = (x, y, a, b) => el("", x, y, "width:26px;height:26px;border-radius:50%;text-align:center;", MIC, [[0, OFF], [a, OFF], [a + 2, REC], [b, REC], [b + 2, OFF], [100, OFF]]);
  const wave = (x, y, a, b) => [8, 14, 20, 12, 7].map((h, i) => el("", x + i * 5, y + 11 - h / 2, `width:3px;height:${h}px;border-radius:2px;background:#f5a836;`, "", vis(a, b))).join("");

  const S = {
    info: () => {
      const bang = `<div style="position:absolute;left:0;top:0;width:22px;height:22px;border-radius:50%;background:#f5a836;color:#2b1a00;font:800 14px/22px sans-serif;text-align:center">!</div>`;
      const row = (y, t, frames) => el("", 12, y, "width:120px;white-space:nowrap;", t, frames);
      const eye = (y, off) => `<svg viewBox="0 0 16 16" style="position:absolute;left:104px;top:${y}px;width:15px;height:15px;fill:none;stroke:var(--text);stroke-width:1.4;z-index:3">` +
        `<path d="M1.5 8S4 3.7 8 3.7 14.5 8 14.5 8 12 12.3 8 12.3 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>${off ? `<path d="M2.2 13.8L13.8 2.2" style="${run([[0, "opacity:0"], [52, "opacity:0"], [53, "opacity:1"], [95, "opacity:1"], [97, "opacity:0"], [100, "opacity:0"]])}"/>` : ""}</svg>`;
      const list = [[0, T(0, 0, "opacity:1")], [22, T(0, 0, "opacity:1")], [26, T(0, 62, "opacity:1")], [95, T(0, 62, "opacity:1")], [97, T(0, 0, "opacity:1")], [100, T(0, 0, "opacity:1")]];
      return el("", 6, 4, "width:22px;height:22px", bang) +
        el("hw-menu", 6, 30, "width:128px;height:62px;", "", vis(24, 95)) + el("", 12, 34, "z-index:7;font-weight:700;", "Всего 8", vis(24, 95)) +
        el("", 12, 52, "z-index:7;", "Фаза · 1/2", [[0, "opacity:0"], [24, "opacity:0"], [26, "opacity:1"], [52, "opacity:1"], [54, "opacity:.4"], [95, "opacity:.4"], [97, "opacity:0"], [100, "opacity:0"]]) +
        el("", 12, 70, "z-index:7;", "Задача · 2/6", vis(24, 95)) +
        `<div style="position:absolute;left:0;top:0;z-index:7;${run(vis(24, 95))}">${eye(52, true)}${eye(70)}</div>` +
        row(34, `<span style="${run([[0, "opacity:1"], [53, "opacity:1"], [55, "opacity:0"], [95, "opacity:0"], [97, "opacity:1"], [100, "opacity:1"]])}">▪ Фаза «Плата»</span>`, list) +
        row(50, "▪ Схема", list) +
        tile(196, 26, "Плата") + tile(196, 80, "Схема") + click(17, 15, 20) + click(117, 59, 50) +
        cap("«!» — окно о проекте", 8, 44) + cap("глазик убирает тип из списка", 52, 95) +
        cur([[0, ...HOME], [18, 17, 15], [32, 17, 15], [48, 117, 59], [70, 117, 59], [88, ...HOME], [100, ...HOME]]);
    },
    multi: () => {
      const go = (x, y, a) => [[0, T(0, 0, NOSEL)], [a, T(0, 0, NOSEL)], [a + 1, T(0, 0, SEL)], [50, T(0, 0, SEL)], [72, T(x, y, SEL)], [95, T(x, y, SEL)], [100, T(0, 0, NOSEL)]];
      return tile(14, 14, "Схема", go(24, 62, 17)) + tile(120, 14, "Разводка", go(24, 62, 33)) + tile(222, 14, "Заказ") + key("Ctrl", 8, 40) + click(60, 36, 16) + click(166, 36, 32) +
        cap("Ctrl+щелчок — выбрать несколько", 4, 46) + cap("потяните любую — едут все", 50, 95) +
        cur([[0, ...HOME], [15, 60, 36], [21, 60, 36], [31, 166, 36], [50, 166, 36], [72, 190, 98], [90, 190, 98], [100, ...HOME]]);
    },
    voice: () => el("", 20, 34, "width:230px;height:30px;box-sizing:border-box;border:1px solid var(--line);border-radius:7px;background:var(--card);", "") + micBtn(260, 36, 20, 46) +
      wave(120, 82, 22, 46) + el("hw-key", 150, 82, "", "«проверить симукс»", vis(24, 46)) + el("", 30, 42, "font-weight:600;", "Проверить CMUX", vis(52, 95)) +
      click(273, 49, 18) + click(273, 49, 44) + cap("нажмите и говорите", 4, 44) + cap("текст уже в поле", 52, 95) + cur([[0, ...HOME], [15, 273, 49], [50, 273, 49], [70, ...HOME], [100, ...HOME]]),
    md: () => el("", 20, 20, "width:280px;height:62px;box-sizing:border-box;border:1px solid var(--brt-blue-light);border-radius:7px;background:var(--card);", "") +
      el("", 32, 30, "white-space:nowrap;", `Сверить ${muted("**")}<b>питание</b>${muted("**")}`, vis(8, 40)) + el("", 32, 30, "white-space:nowrap;", "Сверить <b>питание</b>", vis(42, 95)) +
      el("", 32, 54, "white-space:nowrap;", "• разъёмы", vis(70, 95)) + el("", 32, 54, "white-space:nowrap;", "разъёмы", vis(52, 68)) +
      ["<b>Ж</b>", "<i>К</i>", "<s>З</s>", "H1", "•—", "1—", "☑"].map((t, i) => el("", 26 + i * 26, 90, "width:22px;height:20px;border-radius:5px;background:var(--card);text-align:center;line-height:20px;", t)).join("") +
      click(141, 100, 66) + cap("знаки прячутся сами", 10, 48) + cap("кнопка — список", 62, 95) + cur([[0, ...HOME], [52, ...HOME], [64, 141, 100], [78, 141, 100], [100, ...HOME]]),
    pct: () => {
      const num = (t, a, b) => el("sh-n", 262, 52, "", t, [[0, `opacity:${a ? 0 : 1}`], ...(a ? [[a, "opacity:0"], [a + .1, "opacity:1"]] : []), [b, "opacity:1"], ...(b < 100 ? [[b + .1, "opacity:0"], [100, "opacity:0"]] : [])]);
      return el("", 24, 28, "font-weight:700;color:var(--brt-blue-light)", "% ЗАВЕРШЕНИЯ") + el("sh-bar", 24, 56, "width:230px;height:8px;", `<i style="${run([[0, "width:40%"], [22, "width:40%"], [25, "width:45%"], [32, "width:45%"], [35, "width:50%"], [62, "width:50%"], [66, "width:80%"], [100, "width:80%"]])}"></i>`) +
        num("40%", 0, 24) + num("45%", 24, 34) + num("50%", 34, 64) + num("80%", 64, 100) + key("колесо мыши", 12, 42) + click(208, 60, 62) + cap("шаг колеса — в настройках", 12, 44) + cap("или щелчок по полосе", 52, 95) +
        cur([[0, ...HOME], [12, 120, 60], [46, 120, 60], [60, 208, 60], [90, 208, 60], [100, ...HOME]]);
    },
    dot: () => tile(16, 48, "Схема", sel(10)) + tile(212, 48, "Разводка", [[0, NOSEL], [54, NOSEL], [57, "box-shadow:0 0 0 2px #4291d0;"], [66, "box-shadow:0 0 0 2px #4291d0;"], [70, NOSEL], [100, NOSEL]]) +
      svg(`<path d="M110 68H203" stroke-dasharray="94" style="${run([[0, "stroke-dashoffset:94"], [28, "stroke-dashoffset:94"], [56, "stroke-dashoffset:0"], [100, "stroke-dashoffset:0"]])}"/>`, vis(28, 95)) + svg(`<path class="h" d="M202 64l9 4-9 4z"/>`, vis(56, 95)) +
      el("hw-dot", 103, 63, "", "", vis(10, 95)) + cap("потяните за синюю точку", 8, 56) + cap("появилась связь", 60, 95) + cur([[0, ...HOME], [10, 60, 70], [22, 108, 68], [28, 108, 68], [56, 230, 68], [90, 230, 74], [100, ...HOME]]),
    port: () => frame(10, 8, 134, 82, "Фаза 1") + frame(176, 34, 134, 82, "Фаза 2") + tile(20, 32, "Схема", null, "width:114px;height:48px;") + tile(186, 58, "Разводка", sel(68), "width:114px;height:48px;") +
      port("↗ Фаза 2", 74, 56, 0, 100) + port("↙ Фаза 1", 240, 82, 0, 100) + svg(`<path d="M134 46C164 46 152 78 178 78"/><path class="h" d="M178 74l8 4-8 4z"/>`, vis(22, 95)) + click(98, 66, 20) + click(98, 66, 60) + click(98, 66, 64) +
      cap("щелчок — показать стрелку", 14, 52) + cap("двойной — перейти к задаче", 58, 95) + cur([[0, ...HOME], [18, 98, 66], [80, 98, 66], [100, ...HOME]]),
    view: () => tile(16, 26, "Схема", null, "width:104px;height:46px;") + tile(200, 26, "Разводка", null, "width:104px;height:46px;") + svg(arrow(120, 200, 49), vis(0, 38)) + svg(arrow(120, 200, 49), vis(72, 100)) +
      port("↗ Разводка", 50, 50, 40, 70) + port("↙ Схема", 248, 50, 40, 70) + click(160, 49, 14) + el("hw-seg", 92, 92, "", "", vis(18, 95)) + el("hw-w", 100, 98, "", "порт", [[0, "opacity:0"], [18, "opacity:0"], [20, "opacity:.5"], [38, "opacity:.5"], [40, "opacity:1"], [70, "opacity:1"], [72, "opacity:.5"], [94, "opacity:.5"], [96, "opacity:0"], [100, "opacity:0"]]) +
      el("hw-w", 176, 98, "", "стрелка", [[0, "opacity:0"], [18, "opacity:0"], [20, "opacity:1"], [38, "opacity:1"], [40, "opacity:.5"], [70, "opacity:.5"], [72, "opacity:1"], [94, "opacity:1"], [96, "opacity:0"], [100, "opacity:0"]]) + click(112, 105, 38) + click(196, 105, 70) +
      cap("щёлкните по связи и выберите вид") + cur([[0, ...HOME], [12, 160, 49], [18, 160, 49], [36, 112, 105], [52, 112, 105], [68, 196, 105], [86, 196, 105], [100, ...HOME]]),
    edge: () => {
      const a = "d:path('M108 40C124 40 140 40 158 40S190 40 204 40');", b = "d:path('M108 40C146 40 120 98 158 98S170 40 204 40');", f = [[0, a], [40, a], [62, b], [78, b], [84, a], [100, a]];
      const dot = (x, y, fr) => el("hw-dot", x, y, "background:#fff;border-color:#4291d0;", "", fr);
      return tile(14, 20, "Схема") + tile(212, 20, "Разводка") + `<svg class="ln" viewBox="0 0 320 150"><path d="M108 40H204" style="${run(f)}"/><path class="h" d="M202 36l9 4-9 4z"/></svg>` +
        dot(103, 35, vis(18, 95)) + dot(201, 35, vis(18, 95)) + dot(153, 35, [[0, T(0, 0, "opacity:0")], [18, T(0, 0, "opacity:0")], [20, T(0, 0, "opacity:1")], [40, T(0, 0, "opacity:1")], [62, T(0, 58, "opacity:1")], [78, T(0, 58, "opacity:1")], [84, T(0, 0, "opacity:1")], [95, T(0, 0, "opacity:1")], [97, T(0, 0, "opacity:0")], [100, T(0, 0, "opacity:0")]]) +
        click(134, 40, 14) + click(158, 98, 74) + click(158, 98, 78) + cap("щелчок — появятся кружки", 10, 36) + cap("потяните — стрелка изогнётся", 40, 70) + cap("двойной щелчок — как было", 74, 95) +
        cur([[0, ...HOME], [12, 134, 40], [20, 134, 40], [36, 158, 41], [40, 158, 41], [62, 158, 99], [90, 158, 99], [100, ...HOME]]);
    },
    person: () => tile(14, 14, `Схема<br>${muted('Исп: <u>Иванов И.</u>')}`, null, "width:108px;height:46px;") + tile(200, 14, "Разводка", [[0, NOSEL], [68, NOSEL], [69, SEL], [95, SEL], [97, NOSEL], [100, NOSEL]], "width:108px;height:46px;") + el("", 210, 34, "", muted("Исп: Иванов И."), vis(69, 95)) +
      menu(56, 50, ["Профиль", "Просмотр задач", "Назначить исполнителем…"], 16, 44, 2, 34) + click(70, 46, 14) + click(110, 111, 40) + click(250, 40, 67) + cap("щелчок по имени", 4, 14) + cap("теперь щёлкните по задаче", 48, 66) + cap("исполнитель назначен", 70, 95) +
      cur([[0, ...HOME], [12, 70, 46], [18, 70, 46], [34, 110, 111], [44, 110, 111], [64, 250, 40], [88, 250, 40], [100, ...HOME]]),
    drag: () => frame(10, 8, 142, 116, "Фаза 1") + el("sh-f", 168, 8, "width:142px;height:116px;", `<b class="p">Фаза 2</b>`, [[0, NOSEL], [60, NOSEL], [62, SEL], [78, SEL], [80, NOSEL], [100, NOSEL]]) +
      tile(20, 30, "Схема", mv([[0, 0, 0], [14, 0, 0], [32, 34, 46], [48, 34, 46], [68, 172, 14], [95, 172, 14], [100, 0, 0]])) + cap("внутри фазы — куда угодно", 6, 44) + cap("на другую фазу — перенос в неё", 48, 95) +
      cur([[0, ...HOME], [12, 60, 50], [14, 60, 50], [32, 94, 96], [48, 94, 96], [68, 232, 64], [88, 232, 64], [100, ...HOME]]),
    nest: () => tile(196, 48, "Плата", [[0, "opacity:1;" + NOSEL], [48, "opacity:1;" + NOSEL], [50, "opacity:1;" + SEL], [64, "opacity:1;" + SEL], [66, "opacity:0;" + NOSEL], [97, "opacity:0"], [100, "opacity:1"]]) + el("sh-port", 200, 28, "", "вложить сюда", vis(48, 62)) +
      frame(170, 14, 136, 104, "Плата", vis(66, 96)) + tile(16, 48, "Схема", [[0, T(0, 0, "opacity:1")], [14, T(0, 0, "opacity:1")], [34, T(166, 8, "opacity:.8")], [62, T(166, 8, "opacity:.8")], [70, T(172, 6, "opacity:1")], [95, T(172, 6, "opacity:1")], [100, T(0, 0, "opacity:1")]]) +
      cap("подержите над серединой задачи", 14, 62) + cap("стала подзадачей", 66, 95) + cur([[0, ...HOME], [12, 60, 68], [14, 60, 68], [34, 230, 76], [66, 230, 76], [84, 262, 122], [100, ...HOME]]),
    menu: () => frame(10, 8, 200, 116, "Фаза 1") + menu(70, 34, [muted("Создать"), "Задача", "Фаза", "Контрольная точка"], 16, 44, 1, 30) + el("sh-t", 60, 34, "width:104px;height:44px;border-style:dashed;border-color:#f5a836;", `Новая задача<br>${muted("черновик")}`, vis(46, 95)) +
      click(70, 36, 14) + click(100, 62, 40) + key("правая кнопка", 6, 24) + cap("меню — у курсора", 14, 42) + cap("черновик; в OpenProject — «Создать»", 46, 95) + cur([[0, ...HOME], [12, 70, 36], [18, 70, 36], [32, 100, 62], [44, 100, 62], [58, 190, 90], [90, 190, 90], [100, ...HOME]]),
    del: () => tile(16, 40, "Схема", [[0, "opacity:1;" + NOSEL], [13, "opacity:1;" + NOSEL], [14, "opacity:1;" + SEL], [62, "opacity:1;" + SEL], [66, "opacity:0"], [96, "opacity:0"], [100, "opacity:1;" + NOSEL]]) + tile(16, 88, "Разводка", null, "height:34px;") +
      key("Delete", 20, 34) + el("hw-menu", 128, 40, "width:176px;height:74px;padding:9px 11px;", "<b>Удалить навсегда?</b>", vis(30, 62)) + btn(196, 82, "Удалить навсегда", [[0, "opacity:0;background:#c62828"], [30, "opacity:0;background:#c62828"], [32, "opacity:1;background:#c62828"], [62, "opacity:1;background:#c62828"], [64, "opacity:0;background:#c62828"], [100, "opacity:0;background:#c62828"]]) +
      click(60, 60, 12) + click(240, 93, 58) + cap("сначала спросит", 32, 60) + cap("удалена и в OpenProject", 66, 94) + cur([[0, ...HOME], [11, 60, 60], [32, 60, 60], [54, 240, 93], [80, 240, 93], [100, ...HOME]]),
    cut: () => frame(10, 30, 142, 92, "Фаза 1") + el("sh-f", 168, 30, "width:142px;height:92px;", `<b class="p">Фаза 2</b>`, sel(44, 62)) + tile(22, 56, "#12 Схема", [[0, "opacity:1;" + NOSEL], [13, "opacity:1;" + NOSEL], [14, "opacity:1;" + SEL], [22, "opacity:1;" + SEL], [25, "opacity:.45;" + NOSEL], [60, "opacity:.45"], [63, "opacity:0"], [96, "opacity:0"], [100, "opacity:1;" + NOSEL]]) +
      tile(180, 56, "#12 Схема", vis(61, 95)) + key("Ctrl + X", 18, 34, 60) + key("Ctrl + V", 54, 72) + click(66, 76, 12) + click(290, 42, 42) + cap("вырезать", 18, 38) + cap("выделите фазу", 40, 52) + cap("перенесена, номер прежний", 62, 95) + cur([[0, ...HOME], [11, 66, 76], [24, 66, 76], [41, 290, 42], [88, 290, 42], [100, ...HOME]]),
    copy: () => frame(10, 30, 142, 92, "Фаза 1") + el("sh-f", 168, 30, "width:142px;height:92px;", `<b class="p">Фаза 2</b>`, sel(44, 62)) + tile(22, 56, "#12 Схема", sel(13, 40)) + tile(180, 56, "#31 Схема", vis(61, 95)) + key("Ctrl + C", 18, 34, 60) + key("Ctrl + V", 54, 72) +
      click(66, 76, 12) + click(290, 42, 42) + cap("копировать", 18, 38) + cap("выделите фазу", 40, 52) + cap("копия с новым номером", 62, 95) + cur([[0, ...HOME], [11, 66, 76], [24, 66, 76], [41, 290, 42], [88, 290, 42], [100, ...HOME]]),
    draft: () => tile(14, 14, "Схема", sel(12, 26)) + tile(122, 14, "Разводка", sel(30, 44)) + el("", 20, 58, "font-size:11px;", "80%", vis(18, 95)) + el("", 128, 58, "font-size:11px;", "до 20.01", vis(36, 95)) +
      el("hw-menu", 14, 92, "width:292px;height:30px;", "", vis(18, 95)) + el("", 24, 100, "z-index:7;", "Не сохранено: 1", vis(18, 36)) + el("", 24, 100, "z-index:7;", "Не сохранено: 2", vis(36, 70)) +
      el("", 24, 100, "z-index:7;", "✓ Записано: 2", vis(72, 95)) + el("hw-btn", 194, 96, "background:#257bc1;z-index:7;", "Сохранить всё", vis(18, 70)) + click(60, 36, 11) + click(168, 36, 29) + click(252, 107, 66) +
      cap("правки копятся внизу", 8, 60) + cap("одна кнопка — уходят все", 66, 95) + cur([[0, ...HOME], [10, 60, 36], [22, 60, 36], [28, 168, 36], [46, 168, 36], [62, 252, 107], [84, 252, 107], [100, ...HOME]]),
    dock: () => {
      const slide = [[0, T(0, 0)], [22, T(0, 0)], [32, T(100, 0)], [56, T(100, 0)], [64, T(0, 0)], [76, T(0, 0)], [84, T(100, 0)], [95, T(100, 0)], [100, T(0, 0)]];
      const pin = `<svg viewBox="0 0 16 16" style="position:absolute;right:5px;top:5px;width:14px;height:14px;fill:none;stroke:#f5a836;stroke-width:1.5;${run([[0, "transform:none"], [14, "transform:none"], [18, "transform:rotate(90deg)"], [96, "transform:rotate(90deg)"], [100, "transform:none"]])}"><path d="M5.5 2h5M6.3 2v4.6L4.2 9.2h7.6L9.700 6.6V2M8 9.2V14"/></svg>`;
      return tile(16, 20, "Схема") + tile(120, 62, "Разводка") + el("hw-menu", 226, 6, "width:88px;height:118px;z-index:5;", "Панель" + pin, slide) + click(302, 19, 13) +
        cap("скрепка — открепить", 4, 24) + cap("уехала, поле свободно", 28, 50) + cap("курсор в край — выехала", 54, 74) + cap("ушли на поле — уехала", 78, 95) +
        cur([[0, 180, 112], [11, 302, 18], [17, 302, 18], [28, 180, 112], [44, 180, 112], [54, 308, 80], [70, 308, 80], [80, 180, 112], [100, 180, 112]]);
    },
    undo: () => el("hw-ghost", 30, 40, "width:92px;height:40px;", "") + tile(30, 40, "Схема", mv([[0, 0, 0], [12, 0, 0], [28, 150, 30], [44, 150, 30], [52, 0, 0], [70, 0, 0], [78, 150, 30], [95, 150, 30], [100, 0, 0]])) + key("Ctrl + Z", 40, 58) + key("Ctrl + Y", 66, 84) +
      cap("передвинули", 12, 38) + cap("отменить — вернулась", 44, 64) + cap("повторить", 70, 95) + cur([[0, ...HOME], [10, 74, 62], [12, 74, 62], [28, 224, 92], [90, 224, 92], [100, ...HOME]]),
    wheel: () => world([[0, 0, 0], [12, 0, 0], [20, 0, -26], [26, 0, -26], [34, 0, -52], [46, 0, -52], [54, -40, -52], [60, -40, -52], [68, -80, -52], [88, -80, -52], [100, 0, 0]]) + key("колесо", 8, 42) + key("Shift + колесо", 46, 80) + cap("вверх и вниз", 8, 42) + cap("вбок", 46, 86) + cur([[0, 160, 80], [100, 160, 80]]),
    zoom: () => world([[0, 0, 0], [12, 0, 0], [22, 0, 0, "scale:1.25"], [28, 0, 0, "scale:1.25"], [38, 0, 0, "scale:1.5"], [52, 0, 0, "scale:1.5"], [66, 0, 0, "scale:.75"], [88, 0, 0, "scale:.75"], [100, 0, 0]]) + key("Ctrl + колесо", 8, 88) + cap("ближе", 12, 50) + cap("дальше", 56, 90) + cur([[0, 160, 80], [100, 160, 80]]),
    pan: () => world([[0, 0, 0], [16, 0, 0], [40, -90, -30], [52, -90, -30], [74, 0, 10], [90, 0, 10], [100, 0, 0]]) + cap("зажмите пустое место и тяните") + cur([[0, 250, 110], [12, 220, 72], [16, 220, 72], [40, 130, 42], [52, 130, 42], [74, 220, 82], [90, 220, 82], [100, 250, 110]]),
    ro: () => {
      const pen = `<path d="M3 13l.8-3.2 7-7a1.5 1.5 0 0 1 2.4 2.4l-7 7z"/>`, eye = `<path d="M1.5 8S4 3.7 8 3.7 14.5 8 14.5 8 12 12.3 8 12.3 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>`;
      const ic = (p, c, a, b) => `<svg viewBox="0 0 16 16" style="position:absolute;left:3px;top:3px;width:14px;height:14px;fill:none;stroke:${c};stroke-width:1.6;${run(vis(a, b))}">${p}</svg>`;
      return el("hw-tgl", 256, 10, "", `<div style="position:absolute;left:1px;top:1px;width:20px;height:20px;border-radius:50%;background:#fff;${run(mv([[0, 0, 0], [16, 0, 0], [22, 24, 0], [96, 24, 0], [100, 0, 0]]))}">${ic(pen, "#18639f", 0, 16)}${ic(eye, "#b06a00", 18, 96)}</div>`,
        [[0, "background:var(--chip)"], [16, "background:var(--chip)"], [22, "background:#f5a836"], [96, "background:#f5a836"], [100, "background:var(--chip)"]]) +
        tile(30, 52, "Схема") + click(280, 22, 14) + cap("включите глазик", 4, 28) + cap("плитку тянут — она на месте", 36, 95) + cur([[0, ...HOME], [12, 280, 22], [20, 280, 22], [38, 74, 72], [42, 74, 72], [58, 170, 90], [70, 74, 72], [88, 74, 72], [100, ...HOME]]);
    },
    gantt: () => {
      const row = (y, t) => el("", 10, y, "width:76px;height:26px;border-bottom:1px solid var(--line);font-weight:700;line-height:26px;", t);
      const bar = (x, y, w, c, frames) => el("", x, y, `width:${w}px;height:14px;border-radius:4px;background:${c};`, "", frames);
      const move = mv([[0, 0, 0], [20, 0, 0], [40, 40, 0], [96, 40, 0], [100, 0, 0]]);
      return row(12, "Схема") + row(38, "Разводка") + row(64, "Заказ") + el("", 92, 8, "width:0;height:86px;border-left:1px solid var(--line);", "") +
        bar(104, 18, 62, "#257bc1") + bar(178, 44, 54, "#f5a836", move) + bar(244, 70, 44, "#257bc1") +
        svg(`<path d="M166 25h6v26h-1"/><path class="h" d="M170 47l8 4-8 4z"/>`) +
        el("", 196, 98, "color:var(--muted);", "+5 дней", vis(42, 95)) + cap("потяните полосу", 6, 40) + cap("сохраняется кнопкой в панели", 44, 95) +
        cur([[0, ...HOME], [16, 196, 48], [20, 196, 48], [40, 236, 48], [70, 236, 48], [90, ...HOME], [100, ...HOME]]);
    },
  };
  // Кусок схемы, который целиком двигается или меняет масштаб
  function world(pts) {
    const fr = pts.map(([p, x, y, more = "scale:1"]) => [p, T(x, y, more)]);
    return `<div class="hw-world" style="${run(fr)}">` + [[20, 20, "Схема"], [140, 20, "Разводка"], [260, 20, "Заказ"], [20, 86, "Сборка"], [140, 86, "Тесты"], [260, 86, "Отчёт"], [20, 152, "Монтаж"], [140, 152, "Пуск"], [260, 152, "Приёмка"]].map(([x, y, t]) => tile(x, y, t)).join("") +
      `<svg class="ln" viewBox="0 0 320 150" style="overflow:visible">${arrow(112, 140, 40)}${arrow(232, 260, 40)}${arrow(112, 140, 106)}</svg></div>`;
  }

  // Одна сцена для конструктора и для диаграммы: «+ добавить» → список → связь в панели
  S.rel = () => el("sh-t", 10, 12, "width:300px;height:78px;", `<b>Связи</b> <span style="color:#4291d0">+ добавить</span>`) +
    el("hw-menu", 96, 34, "width:150px;z-index:7;", `<div style="color:var(--muted)">жгут…</div><div>Схема жгута</div><div>Жгут · другой проект</div>`, vis(18, 48)) +
    el("hw-btn", 118, 60, "background:#257bc1;z-index:7;", "Наследник (после)", vis(50, 68)) + el("", 22, 50, "font-size:12px;", "→ После неё начнётся «Жгут»", vis(70, 97)) +
    click(92, 25, 14) + click(160, 92, 44) + click(170, 70, 64) + cap("нажмите «+ добавить»", 2, 16) + cap("задача из списка или поиска", 18, 48) + cap("вид связи", 50, 68) + cap("связь записана", 70, 96) +
    cur([[0, ...HOME], [12, 92, 25], [24, 92, 25], [40, 160, 92], [48, 160, 92], [60, 170, 70], [70, 170, 70], [100, ...HOME]]);

  window.LazyOPhowto = {};
  for (const k in S) window.LazyOPhowto["hw-" + k] = { st: `<div class="sh-w">${S[k]()}</div>` };

  // ---------- диаграмма Ганта: сцены «Инструкции» (hg-…) и разделов ⚙ (g-…) ----------
  const BLUE = "#257bc1", ORANGE = "#f5a836", GREEN = "#3f9d5a";
  // Строка списка и полоса напротив неё (строки по 26 px, диаграмма правее x = 92)
  const gy = i => 12 + i * 26;
  const grow = (i, t, frames) => el("", 10, gy(i), "width:76px;height:26px;border-bottom:1px solid var(--line);font-weight:700;line-height:26px;white-space:nowrap;", t, frames);
  const gsplit = () => el("", 92, 8, "width:0;height:112px;border-left:1px solid var(--line);", "");
  const gbar = (i, x, w, c = BLUE, frames, style = "") => el("", x, gy(i) + 6, `width:${w}px;height:13px;border-radius:4px;background:${c};${style}`, "", frames);
  const glist = (...names) => names.map((n, i) => grow(i, n)).join("") + gsplit();
  const gline = (d, x, y, a = 0, b = 100, c = "") => svg(`<path d="${d}"${c}/><path class="h" d="M${x - 4} ${y - 7}h8l-4 7z"/>`, vis(a, b));
  const gtext = (x, y, t, a = 0, b = 100, more = "") => el("", x, y, "color:var(--muted);white-space:nowrap;" + more, t, vis(a, b));
  const shift = (dx, a = 22, b = 42) => mv([[0, 0, 0], [a, 0, 0], [b, dx, 0], [94, dx, 0], [97, 0, 0], [100, 0, 0]]);
  const panel = (a = 0, b = 100) => el("hw-menu", 232, 12, "width:80px;height:92px;", "", vis(a, b));
  const chain = () => glist("Схема", "Разводка", "Заказ") + gbar(0, 102, 62) + gbar(1, 164, 54, ORANGE) + gbar(2, 236, 50) +
    gline("M164 25Q170 25 170 31V44", 170, 44) + gline("M212 57V60Q212 65 217 65H237Q242 65 242 70V70", 242, 70);

  const GS = {
    "hg-zoom": () => {
      const wide = [[0, "transform:scaleX(1)"], [20, "transform:scaleX(1)"], [42, "transform:scaleX(1.8)"], [62, "transform:scaleX(1.8)"], [82, "transform:scaleX(1)"], [100, "transform:scaleX(1)"]];
      return glist("Схема", "Разводка", "Заказ") + `<div class="hw-world" style="transform-origin:104px 60px;${run(wide)}">${gbar(0, 104, 46)}${gbar(1, 150, 40, ORANGE)}${gbar(2, 192, 34)}</div>` +
        ["Дни", "Недели", "Месяцы"].map((t, i) => el("hw-btn", 100 + i * 62, 100, "background:var(--card);color:var(--text);border:1px solid var(--line);", t)).join("") +
        key("Ctrl + колесо", 14, 62) + cap("даты растягиваются под курсором", 10, 96) + cur([[0, ...HOME], [14, 160, 50], [88, 160, 50], [100, ...HOME]]);
    },
    "hg-pan": () => glist("Схема", "Разводка", "Заказ") + `<div class="hw-world" style="${run(mv([[0, 0, 0], [24, 0, 0], [48, -46, 0], [62, -46, 0], [84, 0, 0], [100, 0, 0]]))}clip-path:inset(0 0 0 0)">` +
      gbar(0, 140, 54) + gbar(1, 194, 46, ORANGE) + gbar(2, 242, 40) + `</div>` +
      key("Shift + колесо", 18, 52) + cap("список слева остаётся на месте", 16, 92) + cur([[0, ...HOME], [18, 200, 70], [86, 200, 70], [100, ...HOME]]),
    "hg-rel": S.rel,
    "hg-dock": S.dock,
    "hg-pct": () => glist("Схема", "Разводка", "Заказ") + ["100%", "45%", "0%"].map((t, i) => {
        const x = 108 + i * 34, w = 96, c = [BLUE, ORANGE, BLUE][i], p = [96, 43, 0][i];
        return el("", x, gy(i) + 5, `width:${w}px;height:15px;border-radius:4px;background:linear-gradient(90deg,${c} ${p}px,color-mix(in srgb,${c} 45%,var(--card)) ${p}px);`, "") +
          el("", x, gy(i) + 5, `width:${w}px;text-align:center;font-size:10.5px;font-weight:700;line-height:15px;`, t, vis(24, 96));
      }).join("") + cap("закрашено — сколько сделано", 2, 24) + cap("и число в середине", 26, 96) + cur([[0, ...HOME], [100, ...HOME]]),
    "hg-bar": () => glist("Схема", "Разводка", "Заказ") + gbar(0, 108, 64) + gbar(2, 200, 60) +
      gbar(1, 140, 60, ORANGE, [[0, "width:60px;transform:translate(0,0)"], [16, "width:60px;transform:translate(0,0)"], [32, "width:60px;transform:translate(30px,0)"], [54, "width:60px;transform:translate(30px,0)"], [70, "width:92px;transform:translate(30px,0)"], [94, "width:92px;transform:translate(30px,0)"], [97, "width:60px;transform:translate(0,0)"], [100, "width:60px;transform:translate(0,0)"]]) +
      cap("за середину — обе даты", 6, 40) + cap("за край — только одна", 48, 94) + cur([[0, ...HOME], [12, 170, 45], [16, 170, 45], [32, 200, 45], [44, 200, 45], [52, 229, 45], [56, 229, 45], [70, 261, 45], [86, 261, 45], [100, ...HOME]]),
    "hg-save": () => glist("Схема", "Разводка", "Заказ") + gbar(0, 108, 50) + gbar(2, 196, 44) +
      el("", 128, gy(1) + 6, "width:52px;height:11px;border-radius:4px;border:1px dashed var(--muted);", "", vis(30, 70)) + gbar(1, 128, 54, ORANGE, shift(38, 12, 30)) + panel(30, 95) +
      el("hw-btn", 240, 56, `background:${BLUE};z-index:7;`, "Сохранить", vis(32, 68)) + gtext(240, 56, "✓ записано", 70, 95, "z-index:7;") + click(266, 66, 66) +
      cap("пунктир — где полоса была", 30, 64) + cap("только теперь — в OpenProject", 70, 95) + cur([[0, ...HOME], [8, 154, 45], [12, 154, 45], [30, 192, 45], [44, 192, 45], [62, 266, 66], [84, 266, 66], [100, ...HOME]]),
    "hg-undo": () => glist("Схема", "Разводка", "Заказ") + gbar(0, 108, 50) + gbar(2, 208, 44) +
      gbar(1, 160, 54, ORANGE, [[0, T(0, 0)], [14, T(0, 0)], [28, T(50, 0)], [44, T(50, 0)], [50, T(0, 0)], [68, T(0, 0)], [74, T(50, 0)], [95, T(50, 0)], [100, T(0, 0)]]) +
      key("Ctrl+Z", 40, 64) + key("Ctrl+Y", 66, 94) + cap("отменить и повторить") + cur([[0, ...HOME], [10, 186, 45], [14, 186, 45], [28, 236, 45], [38, ...HOME], [100, ...HOME]]),
    "hg-auto": () => glist("Фаза", "Схема", "Заказ") + gbar(0, 116, 140, GREEN) + gbar(1, 116, 60) + gbar(2, 196, 60) +
      click(186, 25, 18) + el("hw-menu", 104, 40, "z-index:7;", "Сроки считает OpenProject", vis(20, 52)) +
      el("hw-btn", 104, 98, `background:${BLUE};`, "Закрепить даты", vis(54, 95)) + click(150, 108, 68) + gtext(214, 101, "теперь двигается", 72, 95) +
      cur([[0, ...HOME], [15, 186, 25], [46, 186, 25], [64, 150, 108], [88, 150, 108], [100, ...HOME]]),
    "hg-scope": () => glist("Фаза", "Отчёт", "Макет") + gbar(0, 112, 110, GREEN) +
      el("", 112, gy(0) + 20, "height:4px;width:110px;border:1.5px solid var(--muted);border-top:0;box-sizing:border-box;", "", vis(0, 40)) +
      el("", 112, gy(0) + 20, "height:4px;width:150px;border:1.5px solid var(--err,#e5484d);border-top:0;box-sizing:border-box;", "", vis(42, 100)) +
      gbar(1, 128, 66, BLUE, null, "box-shadow:0 0 0 2px var(--err,#e5484d);") + gbar(2, 110, 56, "var(--muted)", null, "opacity:.55;") +
      cap("скобка — охват вложенных", 4, 38) + cap("красная — вышли за сроки; обводка — просрочка", 44, 74) + cap("серая — закрыта", 78, 98),
    "hg-arrows": () => chain() + click(170, 40, 22) + el("hw-menu", 196, 90, "z-index:7;", "<div>Изменить</div><div>Удалить связь</div>", vis(26, 90)) +
      cap("щелчок по стрелке", 6, 92) + cur([[0, ...HOME], [18, 171, 40], [40, 171, 40], [58, 224, 116], [88, 224, 116], [100, ...HOME]]),
    "hg-projects": () => {
      const head = (i, t, a) => el("", 10, gy(i), "width:302px;height:24px;border-radius:4px;background:var(--chip);font-weight:800;line-height:24px;text-indent:6px;", "▾ " + t, vis(a, 95));
      return el("hw-btn", 10, 118, `background:${BLUE};`, "Включить проекты") + head(0, "Болид", 40) + grow(1, "Схема") + gbar(1, 108, 60) + head(2, "Стенд", 42) + grow(3, "Монтаж") +
        gbar(3, 176, 56, ORANGE, vis(44, 95)) +
        el("hw-menu", 10, 36, "width:120px;z-index:8;", `<div>☑ Болид</div><div>☑ Стенд</div><div style="font-weight:700">Применить</div>`, vis(14, 38)) +
        click(56, 128, 10) + click(46, 62, 22) + click(46, 86, 34) + gtext(150, 122, "задачи двух проектов", 46, 95) +
        cur([[0, ...HOME], [8, 56, 128], [14, 56, 128], [20, 46, 62], [26, 46, 62], [32, 46, 86], [38, 46, 86], [56, ...HOME], [100, ...HOME]]);
    },
    "hg-info": () => {
      const hide = [[0, "opacity:1"], [56, "opacity:1"], [58, "opacity:0"], [95, "opacity:0"], [97, "opacity:1"], [100, "opacity:1"]];
      return el("", 8, 6, `width:20px;height:20px;border-radius:50%;background:${ORANGE};color:#2b1a00;font:800 13px/20px sans-serif;text-align:center;`, "!") +
        el("hw-menu", 36, 4, "width:276px;height:34px;", "", vis(20, 95)) + gtext(46, 14, "Всего 8 · Задача 6 · Веха 2", 22, 95, "z-index:7;") +
        gtext(262, 14, "👁", 30, 95, "z-index:7;") + click(18, 16, 16) + click(270, 20, 52) +
        el("", 10, 48, "width:76px;font-weight:700;", "Схема") + gbar(2, 110, 70, BLUE, null, "") + el("", 10, 92, "width:76px;font-weight:700;", "Веха", hide) +
        el("", 196, 92, `width:13px;height:13px;background:${ORANGE};rotate:45deg;`, "", hide) + gsplit() +
        cap("глазик убирает тип из списка и диаграммы", 36, 95) + cur([[0, ...HOME], [13, 18, 16], [28, 18, 16], [48, 270, 20], [70, 270, 20], [90, ...HOME], [100, ...HOME]]);
    },
    "hg-multi": () => {
      const on = a => [[0, "outline:2px solid transparent"], [a, "outline:2px solid transparent"], [a + 1, `outline:2px solid ${ORANGE}`], [94, `outline:2px solid ${ORANGE}`], [97, "outline:2px solid transparent"], [100, "outline:2px solid transparent"]];
      return glist("Схема", "Разводка", "Заказ") + gbar(0, 110, 50, BLUE, on(16)) + gbar(1, 150, 54, BLUE, on(34)) + gbar(2, 196, 44) + panel(42, 94) +
        gtext(240, 22, "Выбрано: 2", 42, 94, "z-index:7;color:var(--text);font-weight:700;") + gtext(240, 46, "Статус ▾", 46, 94, "z-index:7;") + gtext(240, 66, "Сроки ▾", 46, 94, "z-index:7;") +
        key("Ctrl", 8, 52, 100, 100) + click(134, 25, 15) + click(176, 51, 33) + cap("меняете сразу у всех", 48, 94) +
        cur([[0, ...HOME], [13, 134, 25], [22, 134, 25], [31, 176, 51], [44, 176, 51], [64, ...HOME], [100, ...HOME]]);
    },
    "hg-menu": () => glist("Схема", "Разводка", "Заказ") + gbar(0, 110, 54) + gbar(1, 164, 54, ORANGE) +
      click(200, 90, 18) + menu(204, 58, ["Создать задачу", "Создать фазу", "Создать веху"], 22, 56, 0, 44) + gbar(2, 200, 40, ORANGE, vis(58, 94), "border:1px dashed var(--text);box-sizing:border-box;") +
      cap("правая кнопка по пустому месту", 6, 54) + cap("черновик — в OpenProject по кнопке «Создать»", 60, 94) + cur([[0, ...HOME], [15, 200, 90], [28, 200, 90], [44, 240, 70], [54, 240, 70], [70, ...HOME], [100, ...HOME]]),
    "hg-voice": () => S.voice(),
    "hg-md": () => S.md(),
    "hg-ro": () => glist("Схема", "Разводка", "Заказ") + gbar(0, 108, 60) + gbar(1, 160, 60, ORANGE) + gbar(2, 214, 46) +
      el("hw-tgl", 262, 112, "", "") + el("", 266, 116, "width:16px;height:16px;border-radius:50%;background:var(--muted);", "", [[0, T(0, 0)], [20, T(0, 0)], [26, T(24, 0)], [94, T(24, 0)], [100, T(0, 0)]]) +
      click(286, 124, 20) + cap("включите глазик", 4, 30) + cap("полосу тянут — она на месте", 38, 94) + cur([[0, ...HOME], [16, 286, 124], [24, 286, 124], [42, 186, 45], [48, 186, 45], [62, 236, 70], [78, 186, 45], [90, 186, 45], [100, ...HOME]]),
  };
  for (const k in GS) window.LazyOPhowto[k] = { st: `<div class="sh-w">${GS[k]()}</div>` };

  // Разделы настроек диаграммы
  const gs = (key, st, text, eff) => { window.LazyOPhowto[key] = { st: `<div class="sh-w">${st}</div>`, text, eff }; };
  const cb = (t, a, b) => `<div class="sh-cb" style="left:10px;top:131px"><span class="bx"><i style="${run(vis(a, b))}">✓</i></span>${t}</div>`;
  gs("g-view", glist("Схема", "Разводка", "Заказ") + gbar(0, 140, 56) + gbar(1, 176, 60, ORANGE) + gbar(2, 208, 40) +
    gtext(108, 19, "01.10", 30, 94) + gtext(202, 19, "09.10 Схема", 30, 94) + gtext(142, 45, "08.10", 30, 94) + gtext(242, 45, "19.10", 30, 94) +
    cb("даты у полос", 28, 94) + click(18, 138, 25) + cur([[0, ...HOME], [20, 18, 138], [34, 18, 138], [56, ...HOME], [100, ...HOME]]),
    "Что подписано у полос и в списке слева, писать ли % в середине полосы и подсвечены ли суббота с воскресеньем. Двойной щелчок по границе списка подгоняет его под названия.",
    "Только вид диаграммы. «% завершения» и шаг колеса — те же, что в конструкторе; число на полосе — только здесь.");
  gs("g-parents", glist("Фаза", "Схема", "Заказ") + gbar(0, 112, 150, GREEN) + gbar(1, 112, 70) + gbar(2, 190, 72) +
    el("", 112, gy(0) + 20, "height:4px;width:150px;border:1.5px solid var(--muted);border-top:0;box-sizing:border-box;", "", vis(26, 94)) +
    cb("скобка охвата", 24, 94) + click(18, 138, 21) + cur([[0, ...HOME], [17, 18, 138], [30, 18, 138], [52, ...HOME], [100, ...HOME]]),
    "Скобка под полосой показывает, какие дни занимают вложенные задачи. Автоматический % считает процент родителя по ним.",
    "Скобка меняет только вид. Автоматический % записывается в OpenProject вместе с вашей правкой подзадачи.");
  gs("g-links", glist("Схема", "Разводка", "Заказ") + gbar(0, 102, 62) + gbar(1, 164, 54, ORANGE) + gbar(2, 236, 50) +
    gline("M164 25Q170 25 170 31V44", 170, 44, 0, 40) + gline("M212 57V60Q212 65 217 65H237Q242 65 242 70V70", 242, 70, 0, 40) +
    gline("M164 25Q170 25 170 31V44", 170, 44, 70, 100) + gline("M212 57V60Q212 65 217 65H237Q242 65 242 70V70", 242, 70, 70, 100) +
    cb("показывать связи", 0, 36) + cb("показывать связи", 68, 100) + click(18, 138, 36) + click(18, 138, 66) + cur([[0, ...HOME], [32, 18, 138], [72, 18, 138], [92, ...HOME], [100, ...HOME]]),
    "Стрелки «сначала → потом» между полосами.", "Связи в OpenProject остаются, меняется только вид. Добавить связь — в панели задачи: «Связи» → «+ добавить».");
  gs("g-open", gsplit() + ["Схема", "Разводка", "Заказ"].map((n, i) => grow(i, n)).join("") +
    `<div class="hw-world" style="transform-origin:96px 60px;${run([[0, "transform:scaleX(1)"], [40, "transform:scaleX(1)"], [50, "transform:scaleX(.55)"], [92, "transform:scaleX(.55)"], [96, "transform:scaleX(1)"], [100, "transform:scaleX(1)"]])}">` +
    gbar(0, 130, 90) + gbar(1, 224, 80, ORANGE) + gbar(2, 310, 80) + `</div>` + el("", 188, 8, "width:2px;height:92px;background:#f5a836;", "", vis(0, 42)) +
    cap("«сегодня»", 2, 42) + cap("вся диаграмма", 50, 92),
    "Что видно, когда открываете раздел или другой проект: участок вокруг сегодняшнего дня или все задачи сразу.", "Только начальный вид; масштаб потом меняется как обычно.");

  // Раздел настроек «Голосовой ввод»: счётчик 1 → 2 → 3 и результат
  const step = (i, a, b) => el("", 20 + i * 98, 44, "width:26px;height:26px;border-radius:50%;box-sizing:border-box;border:2px solid var(--muted);text-align:center;line-height:22px;font-weight:700;", i + 1, vis(0, b)) +
    el("", 20 + i * 98, 44, "width:26px;height:26px;border-radius:50%;background:#2f9e5b;color:#fff;text-align:center;line-height:26px;font-weight:700;", "✓", vis(b, 95)) +
    `<div class="sh-bar" style="left:${52 + i * 98}px;top:54px;width:58px"><i style="background:#f5a836;${run([[0, "width:0"], [a, "width:0"], [b, "width:100%"], [97, "width:100%"], [100, "width:0"]])}"></i></div>`;
  window.LazyOPhowto.voice = {
    st: `<div class="sh-w">${el("", 20, 14, "font-weight:700;", "Как писать: Discharge Panel") + step(0, 14, 26) + step(1, 32, 44) + step(2, 50, 62) +
      el("", 20, 88, "font-weight:600;", "Модель слышит: «дисчардж панель»", vis(66, 95)) + cap("скажите слово, когда загорится цифра", 4, 62) + cap("сохраните — дальше пишется правильно", 68, 95)}</div>`,
    text: "Микрофоны в поиске и у полей с названием и описанием. «Мои слова» учат LazyOP названиям, которые модель пишет неправильно: впишите, как надо, и произнесите три раза.",
    eff: "Работает на этом компьютере, запись никуда не отправляется. Если выключить, микрофоны исчезнут, а модель останется на диске, пока вы её не удалите. «Мои слова» действуют только при диктовке.",
  };

  // Раздел настроек «Подписи связей»
  const purple = "stroke:#a374db;stroke-dasharray:5 4;", lock = (x, y) => `<svg viewBox="0 0 20 20" style="left:${x}px;top:${y}px;width:20px;height:20px;z-index:4"><circle cx="10" cy="10" r="9" style="fill:var(--card);stroke:#a374db;stroke-width:1.5"/><rect x="6.5" y="9" width="7" height="5" rx="1" fill="#a374db"/><path d="M8 9V7.5a2 2 0 0 1 4 0V9" fill="none" stroke="#a374db" stroke-width="1.4"/></svg>`;
  const tip = (x, y, text, c, a, b) => el("hw-key", x, y, `border:1px solid ${c};`, text, vis(a, b));
  window.LazyOPhowto.labels = {
    st: `<div class="sh-w">${tile(12, 14, "Схема") + tile(216, 14, "Разводка") + tile(12, 74, "Заказ") + tile(216, 74, "Сборка") +
      svg(`<path d="M104 34H208" style="${purple}"/><path class="h" d="M207 30l9 4-9 4z" style="fill:#a374db"/>`) + svg(arrow(104, 216, 94)) + lock(150, 24) +
      el("", 134, 7, "font-weight:700;color:#a374db;", "блокирует", vis(0, 24)) + tip(168, 6, "блокирует", "#a374db", 40, 58) + tip(150, 66, "предшествует", "#4291d0", 68, 90) +
      `<div class="sh-cb" style="left:10px;top:131px"><span class="bx"><i style="${run([[0, "opacity:1"], [22, "opacity:1"], [24, "opacity:0"], [96, "opacity:0"], [100, "opacity:1"]])}">✓</i></span>показывать названия</div>` + click(18, 138, 21) +
      cur([[0, ...HOME], [18, 18, 138], [26, 18, 138], [39, 160, 34], [58, 160, 34], [67, 146, 94], [90, 146, 94], [100, ...HOME]])}</div>`,
    text: "С галочкой у стрелок со значком всегда видно название связи. Без неё название появляется рядом с курсором, если навести его на значок. У стрелок без значка — только при наведении.",
    eff: "Меняется только вид схемы: плитки с такой стрелкой между ними стоят чуть шире, чтобы подпись поместилась. Связи и OpenProject остаются прежними.",
  };
  const st = document.createElement("style");
  st.textContent = `
  .hw-key { padding: 2px 8px; border-radius: 6px; border: 1px solid var(--muted); border-bottom-width: 3px; background: var(--card); font-weight: 700; white-space: nowrap; z-index: 8; }
  .hw-ring { width: 22px; height: 22px; border-radius: 50%; border: 2px solid var(--brt-orange); z-index: 8; }
  .hw-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--brt-blue-light); border: 2px solid var(--card); z-index: 4; }
  .hw-menu { padding: 3px; border-radius: 7px; border: 1px solid var(--line); background: var(--card); box-shadow: 0 6px 18px rgba(0,0,0,.35); white-space: nowrap; z-index: 6; }
  .hw-menu div { padding: 3px 9px; border-radius: 5px; }
  .hw-btn { padding: 3px 8px; border-radius: 6px; color: #fff; font-weight: 700; white-space: nowrap; z-index: 7; }
  .hw-seg { width: 142px; height: 26px; border-radius: 7px; border: 1px solid var(--line); background: var(--card); }
  .hw-w { font-weight: 700; padding: 1px 0; }
  .hw-ghost { border: 1.5px dashed var(--line); border-radius: 7px; }
  .hw-tgl { width: 48px; height: 24px; border-radius: 12px; border: 1px solid var(--muted); }
  .hw-world { left: 0; top: 0; width: 320px; height: 150px; transform-origin: 160px 80px; }
  .hw-world > * { position: absolute; }
  .sh-w > .sh-cap { z-index: 5; left: 6px; padding: 0 5px; border-radius: 4px; background: var(--bg); }
  ` + KF;
  document.head.appendChild(st);
})();
