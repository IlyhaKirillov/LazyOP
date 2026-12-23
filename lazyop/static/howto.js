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
  };
  // Кусок схемы, который целиком двигается или меняет масштаб
  function world(pts) {
    const fr = pts.map(([p, x, y, more = "scale:1"]) => [p, T(x, y, more)]);
    return `<div class="hw-world" style="${run(fr)}">` + [[20, 20, "Схема"], [140, 20, "Разводка"], [260, 20, "Заказ"], [20, 86, "Сборка"], [140, 86, "Тесты"], [260, 86, "Отчёт"], [20, 152, "Монтаж"], [140, 152, "Пуск"], [260, 152, "Приёмка"]].map(([x, y, t]) => tile(x, y, t)).join("") +
      `<svg class="ln" viewBox="0 0 320 150" style="overflow:visible">${arrow(112, 140, 40)}${arrow(232, 260, 40)}${arrow(112, 140, 106)}</svg></div>`;
  }

  window.LazyOPhowto = {};
  for (const k in S) window.LazyOPhowto["hw-" + k] = { st: `<div class="sh-w">${S[k]()}</div>` };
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
