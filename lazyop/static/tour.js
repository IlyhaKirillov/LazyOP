// Приветствие для новых пользователей: короткие анимированные шаги «как пользоваться».
// Показывается само при первом запуске (нет следов работы в localStorage), потом — из настроек ⚙.
// Анимации — только CSS (requestAnimationFrame в скрытом окне WebView не приходит).
(function () {
  "use strict";
  const DONE = "lazyop.tourDone";

  const css = `
  .tr-bg { position: fixed; inset: 0; z-index: 3000; display: flex; align-items: center; justify-content: center;
    background: rgba(8, 14, 24, .62); }
  .tr { width: min(960px, calc(100vw - 32px)); max-height: calc(100vh - 32px); overflow: hidden; background: var(--card);
    color: var(--text); border-radius: 14px; box-shadow: 0 18px 60px rgba(0,0,0,.45); border-top: 4px solid var(--brt-orange);
    display: flex; flex-direction: column; }
  .tr-head { display: flex; align-items: center; gap: 10px; padding: 14px 18px 4px; }
  .tr-head h2 { margin: 0; font-size: 19px; flex: 1; }
  .tr-step { color: var(--muted); font-size: 12.5px; white-space: nowrap; }
  .tr-x { border: 0; background: transparent; color: var(--muted); font-size: 22px; cursor: pointer; line-height: 1; padding: 2px 6px; border-radius: 6px; }
  .tr-x:hover { color: var(--text); background: var(--chip); }
  .tr-body { display: flex; min-height: 0; flex: 1; }
  .tr-main { flex: 1; min-width: 0; overflow: auto; }
  .tr-nav { flex: none; width: 200px; overflow: auto; margin: 10px 0 0; padding: 0 8px 0 10px; border-right: 1px solid var(--line); display: flex; flex-direction: column; gap: 1px; }
  .tr-nav button { flex: none; border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 13px; line-height: 1.3; text-align: left; padding: 5px 9px;
    border-radius: 7px; cursor: pointer; }
  .tr-nav button:hover { background: var(--chip); color: var(--text); }
  .tr-nav button.on { background: color-mix(in srgb, var(--brt-orange) 22%, transparent); color: var(--text); font-weight: 700; }
  @media (max-width: 860px) { .tr-nav { display: none; } }   /* узкое окно: остаются точки и кнопки */
  .tr-stage { position: relative; width: 600px; max-width: calc(100% - 36px); height: 260px; margin: 10px auto 0; border-radius: 10px; overflow: hidden;
    background: var(--bg); border: 1px solid var(--line);
    background-image: radial-gradient(color-mix(in srgb, var(--muted) 35%, transparent) 1px, transparent 1px); background-size: 16px 16px; }
  .tr-text { padding: 12px 18px 4px; font-size: 14px; line-height: 1.55; min-height: 92px; }
  .tr-text p { margin: 0 0 6px; }
  .tr-text kbd { font: 600 12px/1 inherit; font-family: inherit; padding: 2px 6px; border-radius: 5px; border: 1px solid var(--line);
    background: var(--chip); }
  .tr-foot { display: flex; align-items: center; gap: 10px; padding: 10px 18px 16px; }
  .tr-dots { flex: 1; display: flex; gap: 6px; }
  .tr-dot { width: 9px; height: 9px; border-radius: 50%; border: 0; padding: 0; background: var(--line); cursor: pointer; }
  .tr-dot.on { background: var(--brt-orange); }
  .tr-foot button.tr-btn { padding: 7px 16px; border-radius: 8px; border: 1px solid var(--line); background: var(--chip); color: var(--text);
    font: inherit; cursor: pointer; }
  .tr-foot button.tr-btn:disabled { opacity: .4; cursor: default; }
  .tr-foot button.tr-go { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
  .tr-foot button.tr-go:hover { background: var(--accent-hover); }

  /* детали макета */
  .tr-stage * { box-sizing: border-box; }
  .tr-a { position: absolute; }
  .tr-tile { position: absolute; width: 128px; height: 58px; border-radius: 8px; background: var(--card); border: 1px solid var(--line);
    border-left: 4px solid var(--brt-blue-mid); padding: 6px 8px; font-size: 11px; box-shadow: var(--shadow); }
  .tr-tile b { display: block; font-size: 11.5px; margin-bottom: 3px; }
  .tr-tile i { font-style: normal; color: var(--muted); }
  .tr-frame { position: absolute; border: 1.5px solid var(--brt-orange); border-radius: 10px;
    background: color-mix(in srgb, var(--brt-orange) 7%, transparent); }
  .tr-frame > .tr-ft { position: absolute; top: 5px; left: 9px; font-size: 11.5px; font-weight: 700; }
  .tr-frame > .tr-ft small { color: var(--brt-orange); font-weight: 700; margin-left: 4px; font-size: 9.5px; }
  .tr-menu { position: absolute; width: 150px; background: var(--card); border: 1px solid var(--line); border-radius: 8px;
    box-shadow: 0 8px 24px rgba(0,0,0,.28); padding: 4px; font-size: 11.5px; }
  .tr-menu div { padding: 5px 8px; border-radius: 5px; }
  .tr-menu .sep { height: 1px; padding: 0; margin: 3px 4px; background: var(--line); }
  .tr-panel { position: absolute; right: 0; top: 0; bottom: 0; width: 196px; background: var(--card); border-left: 1px solid var(--line);
    padding: 10px; font-size: 11px; }
  .tr-panel h5 { margin: 0 0 6px; font-size: 12.5px; }
  .tr-panel .lbl { color: var(--muted); font-size: 9.5px; text-transform: uppercase; letter-spacing: .04em; margin: 8px 0 3px; }
  .tr-box { border: 1px solid var(--line); background: var(--chip); border-radius: 7px; padding: 4px 7px; }
  .tr-btnm { display: inline-block; background: var(--accent); color: #fff; border-radius: 6px; padding: 4px 8px; font-size: 10.5px; font-weight: 600; }
  .tr-confirm { border: 1px solid var(--brt-orange); border-radius: 8px; padding: 6px 7px; margin-top: 8px;
    background: color-mix(in srgb, var(--brt-orange) 9%, transparent); }
  .tr-cur { position: absolute; left: 0; top: 0; width: 18px; height: 22px; z-index: 50; pointer-events: none;
    filter: drop-shadow(0 1px 1px rgba(0,0,0,.5)); }
  .tr-click { position: absolute; width: 26px; height: 26px; margin: -13px 0 0 -13px; border-radius: 50%;
    border: 2px solid var(--brt-orange); opacity: 0; z-index: 49; }
  .tr-cap { position: absolute; left: 10px; bottom: 8px; font-size: 11px; color: var(--muted); }
  .tr-key { position: absolute; padding: 3px 8px; border-radius: 6px; background: var(--card); border: 1px solid var(--line);
    font-size: 11px; font-weight: 700; box-shadow: var(--shadow); opacity: 0; }

  /* у каждого шага свой цикл; D — длительность */
  .tr-stage { --D: 7s; }
  .tr-stage .tr-anim, .tr-stage .tr-cur, .tr-stage .tr-click { animation-duration: var(--D); animation-iteration-count: infinite;
    animation-timing-function: ease-in-out; animation-fill-mode: both; }

  /* 0 — привет */
  @keyframes tr0-in { 0%,8% { opacity: 0; transform: translateY(8px); } 18%,90% { opacity: 1; transform: none; } 100% { opacity: 0; } }
  .s0 .tr-anim { animation-name: tr0-in; }
  .s0 .d1 { animation-delay: 0s; } .s0 .d2 { animation-delay: -.5s; } .s0 .d3 { animation-delay: -1s; }
  @keyframes tr0-arrow { 0%,30% { stroke-dashoffset: 160; } 55%,90% { stroke-dashoffset: 0; } 100% { stroke-dashoffset: 0; opacity: 0; } }
  .s0 path.tr-anim { animation-name: tr0-arrow; stroke-dasharray: 160; }

  /* 1 — проект */
  @keyframes tr1-cur { 0% { transform: translate(60px,200px); } 22% { transform: translate(420px,30px); } 30% { transform: translate(420px,30px); }
    45% { transform: translate(420px,86px); } 55%,100% { transform: translate(420px,86px); } }
  @keyframes tr1-click { 0%,27% { opacity: 0; transform: translate(425px,35px) scale(.4); } 30% { opacity: 1; } 36%,100% { opacity: 0; transform: translate(425px,35px) scale(1.4); } }
  @keyframes tr1-click2 { 0%,50% { opacity: 0; transform: translate(425px,91px) scale(.4); } 53% { opacity: 1; } 60%,100% { opacity: 0; transform: translate(425px,91px) scale(1.4); } }
  @keyframes tr1-dd { 0%,29% { opacity: 0; transform: translateY(-6px); } 33%,53% { opacity: 1; transform: none; } 57%,100% { opacity: 0; } }
  @keyframes tr1-hl { 0%,42% { background: transparent; color: inherit; } 45%,100% { background: #f5a836; color: #13233a; } }
  @keyframes tr1-name { 0%,55% { opacity: 0; } 58%,100% { opacity: 1; } }
  @keyframes tr1-board { 0%,58% { opacity: 0; transform: translateY(10px); } 70%,95% { opacity: 1; transform: none; } 100% { opacity: 0; } }
  .s1 .tr-cur { animation-name: tr1-cur; } .s1 .c1 { animation-name: tr1-click; } .s1 .c2 { animation-name: tr1-click2; }
  .s1 .dd { animation-name: tr1-dd; } .s1 .hl { animation-name: tr1-hl; } .s1 .nm { animation-name: tr1-name; } .s1 .bd { animation-name: tr1-board; }

  /* 2 — ПКМ: фаза и задача */
  @keyframes tr2-cur { 0% { transform: translate(380px,210px); } 14%,20% { transform: translate(120px,90px); } 30%,36% { transform: translate(140px,104px); }
    50%,56% { transform: translate(424px,166px); } 70%,100% { transform: translate(424px,166px); } }
  @keyframes tr2-click { 0%,17% { opacity: 0; transform: translate(122px,92px) scale(.4); } 20% { opacity: 1; } 26%,100% { opacity: 0; transform: translate(122px,92px) scale(1.4); } }
  @keyframes tr2-click2 { 0%,33% { opacity: 0; transform: translate(142px,106px) scale(.4); } 36% { opacity: 1; } 42%,100% { opacity: 0; transform: translate(142px,106px) scale(1.4); } }
  @keyframes tr2-click3 { 0%,53% { opacity: 0; transform: translate(426px,168px) scale(.4); } 56% { opacity: 1; } 62%,100% { opacity: 0; transform: translate(426px,168px) scale(1.4); } }
  @keyframes tr2-menu { 0%,19% { opacity: 0; transform: scale(.9); } 22%,37% { opacity: 1; transform: none; } 40%,100% { opacity: 0; } }
  @keyframes tr2-hl { 0%,30% { background: transparent; } 32%,100% { background: color-mix(in srgb, var(--accent) 25%, transparent); } }
  @keyframes tr2-draft { 0%,38% { opacity: 0; } 42%,95% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes tr2-solid { 0%,56% { border-style: dashed; border-color: var(--muted); background: transparent; }
    60%,100% { border-style: solid; border-color: var(--brt-orange); background: color-mix(in srgb, var(--brt-orange) 7%, transparent); } }
  @keyframes tr2-badge { 0%,56% { opacity: 1; } 60%,100% { opacity: 0; } }
  @keyframes tr2-num { 0%,58% { opacity: 0; } 62%,100% { opacity: 1; } }
  @keyframes tr2-panel { 0%,40% { opacity: 0; transform: translateX(14px); } 45%,95% { opacity: 1; transform: none; } 100% { opacity: 0; } }
  .s2 .tr-cur { animation-name: tr2-cur; } .s2 .c1 { animation-name: tr2-click; } .s2 .c2 { animation-name: tr2-click2; } .s2 .c3 { animation-name: tr2-click3; }
  .s2 .menu { animation-name: tr2-menu; } .s2 .hl { animation-name: tr2-hl; } .s2 .draft { animation-name: tr2-draft; }
  .s2 .solid { animation-name: tr2-solid; } .s2 .badge { animation-name: tr2-badge; } .s2 .num { animation-name: tr2-num; }
  .s2 .pn { animation-name: tr2-panel; }

  /* 3 — задача в фазу */
  @keyframes tr3-cur { 0% { transform: translate(300px,230px); } 15% { transform: translate(60px,196px); } 22% { transform: translate(60px,196px); }
    55% { transform: translate(330px,96px); } 62%,100% { transform: translate(330px,96px); } }
  @keyframes tr3-tile { 0%,22% { transform: translate(20px,176px); box-shadow: var(--shadow); }
    25% { transform: translate(20px,172px) rotate(-1.5deg); box-shadow: 0 10px 24px rgba(0,0,0,.35); }
    55% { transform: translate(290px,72px) rotate(-1.5deg); box-shadow: 0 10px 24px rgba(0,0,0,.35); }
    60%,100% { transform: translate(290px,76px); box-shadow: var(--shadow); } }
  @keyframes tr3-frame { 0%,40% { box-shadow: none; } 45%,58% { box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 55%, transparent); } 62%,100% { box-shadow: none; } }
  @keyframes tr3-conf { 0%,60% { opacity: 0; transform: translateY(6px); } 65%,95% { opacity: 1; transform: none; } 100% { opacity: 0; } }
  .s3 .tr-cur { animation-name: tr3-cur; } .s3 .mv { animation-name: tr3-tile; } .s3 .fr { animation-name: tr3-frame; } .s3 .conf { animation-name: tr3-conf; }

  /* 3а — подзадачи: с Shift, потом через правую кнопку */
  .tr-stage:has(.s9) { --D: 11s; }
  @keyframes tr9-cur { 0% { transform: translate(150px,240px); } 7%,11% { transform: translate(90px,206px); } 26%,34% { transform: translate(110px,86px); }
    46%,50% { transform: translate(400px,60px); } 60%,64% { transform: translate(440px,121px); } 74%,100% { transform: translate(450px,225px); } }
  @keyframes tr9-tile { 0%,11% { transform: translate(24px,176px); } 26%,31% { transform: translate(44px,70px); box-shadow: 0 10px 24px rgba(0,0,0,.35); }
    35%,100% { transform: translate(38px,66px); } }
  @keyframes tr9-key { 0%,5% { opacity: 0; } 8%,32% { opacity: 1; } 36%,100% { opacity: 0; } }
  @keyframes tr9-hint { 0%,22% { opacity: 0; } 25%,31% { opacity: 1; } 34%,100% { opacity: 0; } }
  @keyframes tr9-leaf { 0%,31% { opacity: 1; } 35%,100% { opacity: 0; } }
  @keyframes tr9-frame { 0%,31% { opacity: 0; } 35%,100% { opacity: 1; } }
  @keyframes tr9-k1 { 0%,47% { opacity: 0; transform: translate(402px,62px) scale(.4); } 49% { opacity: 1; } 55%,100% { opacity: 0; transform: translate(402px,62px) scale(1.4); } }
  @keyframes tr9-k2 { 0%,61% { opacity: 0; transform: translate(442px,123px) scale(.4); } 63% { opacity: 1; } 69%,100% { opacity: 0; transform: translate(442px,123px) scale(1.4); } }
  @keyframes tr9-menu { 0%,49% { opacity: 0; transform: scale(.9); } 52%,65% { opacity: 1; transform: none; } 68%,100% { opacity: 0; } }
  @keyframes tr9-hl { 0%,58% { background: transparent; } 60%,100% { background: color-mix(in srgb, var(--accent) 25%, transparent); } }
  @keyframes tr9-leaf2 { 0%,68% { opacity: 1; } 72%,100% { opacity: 0; } }
  @keyframes tr9-frame2 { 0%,68% { opacity: 0; } 72%,100% { opacity: 1; } }
  .s9 .tr-cur { animation-name: tr9-cur; } .s9 .mv { animation-name: tr9-tile; } .s9 .key { animation-name: tr9-key; } .s9 .hint { animation-name: tr9-hint; }
  .s9 .leaf { animation-name: tr9-leaf; } .s9 .fr { animation-name: tr9-frame; } .s9 .c1 { animation-name: tr9-k1; } .s9 .c2 { animation-name: tr9-k2; }
  .s9 .menu { animation-name: tr9-menu; } .s9 .hl { animation-name: tr9-hl; } .s9 .leaf2 { animation-name: tr9-leaf2; } .s9 .fr2 { animation-name: tr9-frame2; }

  /* 4 — сроки и люди */
  @keyframes tr4-cur { 0% { transform: translate(200px,220px); } 10%,14% { transform: translate(420px,56px); }
    24%,27% { transform: translate(408px,128px); } 34%,37% { transform: translate(330px,164px); }
    50%,53% { transform: translate(420px,140px); } 62%,65% { transform: translate(312px,186px); } 80%,100% { transform: translate(312px,186px); } }
  @keyframes tr4-cal { 0%,13% { opacity: 0; transform: translateY(-6px); } 16%,42% { opacity: 1; transform: none; } 46%,100% { opacity: 0; } }
  @keyframes tr4-d1 { 0%,25% { background: transparent; color: inherit; } 27%,100% { background: var(--accent); color: #fff; } }
  @keyframes tr4-d2 { 0%,35% { background: transparent; color: inherit; } 37%,100% { background: var(--accent); color: #fff; } }
  @keyframes tr4-rng { 0%,35% { background: transparent; } 37%,100% { background: color-mix(in srgb, var(--accent) 22%, transparent); } }
  @keyframes tr4-dates { 0%,42% { opacity: 0; } 45%,100% { opacity: 1; } }
  @keyframes tr4-old { 0%,42% { opacity: 1; } 45%,100% { opacity: 0; } }
  @keyframes tr4-pp { 0%,52% { opacity: 0; transform: translateY(-6px); } 55%,72% { opacity: 1; transform: none; } 76%,100% { opacity: 0; } }
  @keyframes tr4-chk { 0%,63% { background: transparent; } 65%,100% { background: var(--accent); } }
  @keyframes tr4-chip { 0%,72% { opacity: 0; transform: scale(.6); } 76%,100% { opacity: 1; transform: none; } }
  @keyframes tr4-conf { 0%,76% { opacity: 0; } 80%,96% { opacity: 1; } 100% { opacity: 0; } }
  .s4 .tr-cur { animation-name: tr4-cur; } .s4 .cal { animation-name: tr4-cal; } .s4 .d1 { animation-name: tr4-d1; } .s4 .d2 { animation-name: tr4-d2; }
  .s4 .rng { animation-name: tr4-rng; } .s4 .nd { animation-name: tr4-dates; } .s4 .od { animation-name: tr4-old; }
  .s4 .pp { animation-name: tr4-pp; } .s4 .chk { animation-name: tr4-chk; } .s4 .chip2 { animation-name: tr4-chip; } .s4 .conf { animation-name: tr4-conf; }
  .s4 .tr-click.c1 { animation-name: tr4-k1; } @keyframes tr4-k1 { 0%,11% { opacity: 0; transform: translate(422px,58px) scale(.4); } 13% { opacity: 1; } 19%,100% { opacity: 0; transform: translate(422px,58px) scale(1.4); } }
  .s4 .tr-click.c2 { animation-name: tr4-k2; } @keyframes tr4-k2 { 0%,49% { opacity: 0; transform: translate(422px,142px) scale(.4); } 51% { opacity: 1; } 57%,100% { opacity: 0; transform: translate(422px,142px) scale(1.4); } }

  /* 5 — связи */
  .tr-stage:has(.s14) { --D: 9s; }
  .s14 .lst { animation-name: tr14-lst; } .s14 .knd { animation-name: tr14-knd; } .s14 .row, .s14 .prt { animation-name: tr14-end; }
  @keyframes tr14-lst { 0%, 10% { opacity: 0; } 14%, 42% { opacity: 1; } 46%, 100% { opacity: 0; } }
  @keyframes tr14-knd { 0%, 44% { opacity: 0; } 48%, 68% { opacity: 1; } 72%, 100% { opacity: 0; } }
  @keyframes tr14-end { 0%, 72% { opacity: 0; } 76%, 97% { opacity: 1; } 100% { opacity: 0; } }
  .tr-stage:has(.s5) { --D: 11s; }
  @keyframes tr5-cur { 0% { transform: translate(120px,220px); } 9% { transform: translate(150px,60px); } 14%,17% { transform: translate(184px,86px); }
    35%,56% { transform: translate(330px,150px); } 67%,100% { transform: translate(434px,226px); } }
  @keyframes tr5-dot { 0%,7% { opacity: 0; } 10%,36% { opacity: 1; } 40%,100% { opacity: 0; } }
  @keyframes tr5-line { 0%,17% { stroke-dashoffset: 260; opacity: 1; } 35% { stroke-dashoffset: 0; opacity: 1; } 36%,100% { stroke-dashoffset: 0; opacity: 0; } }
  @keyframes tr5-arrow { 0%,35% { opacity: 0; } 38%,71% { opacity: 1; } 75%,100% { opacity: 0; } }
  @keyframes tr5-glow { 0%,24% { box-shadow: var(--shadow); } 28%,36% { box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 55%, transparent); } 39%,100% { box-shadow: var(--shadow); } }
  @keyframes tr5-dlg { 0%,37% { opacity: 0; transform: translateY(6px); } 40%,56% { opacity: 1; transform: none; } 60%,100% { opacity: 0; } }
  @keyframes tr5-sw { 0%,58% { opacity: 0; transform: translateY(6px); } 62%,96% { opacity: 1; transform: none; } 100% { opacity: 0; } }
  @keyframes tr5-knob { 0%,69% { left: 24px; } 73%,100% { left: 2px; } }
  @keyframes tr5-tr { 0%,69% { background: #257BC1; } 73%,100% { background: #F5A836; } }
  @keyframes tr5-port { 0%,71% { opacity: 0; transform: scale(.6); } 76%,96% { opacity: 1; transform: none; } 100% { opacity: 0; } }
  .s5 .tr-cur { animation-name: tr5-cur; } .s5 .dot { animation-name: tr5-dot; } .s5 .ln { animation-name: tr5-line; stroke-dasharray: 260; }
  .s5 .ar { animation-name: tr5-arrow; } .s5 .tg { animation-name: tr5-glow; } .s5 .dlg { animation-name: tr5-dlg; }
  .s5 .sw { animation-name: tr5-sw; } .s5 .kn { animation-name: tr5-knob; } .s5 .trk { animation-name: tr5-tr; } .s5 .prt { animation-name: tr5-port; }
  .s5 .prt { background: #F5A836; color: #2b1a00; font-size: 9.5px; font-weight: 700; line-height: 15px; border-radius: 8px; padding: 0 6px; }

  /* 4а — люди: щелчок по имени, назначение */
  .tr-stage:has(.s10) { --D: 10s; }
  @keyframes tr10-cur { 0% { transform: translate(250px,230px); } 10%,16% { transform: translate(84px,92px); } 28%,34% { transform: translate(150px,184px); }
    50%,56% { transform: translate(400px,90px); } 72%,100% { transform: translate(470px,225px); } }
  @keyframes tr10-k1 { 0%,12% { opacity: 0; transform: translate(86px,94px) scale(.4); } 14% { opacity: 1; } 20%,100% { opacity: 0; transform: translate(86px,94px) scale(1.4); } }
  @keyframes tr10-k2 { 0%,30% { opacity: 0; transform: translate(152px,186px) scale(.4); } 32% { opacity: 1; } 38%,100% { opacity: 0; transform: translate(152px,186px) scale(1.4); } }
  @keyframes tr10-k3 { 0%,52% { opacity: 0; transform: translate(402px,92px) scale(.4); } 54% { opacity: 1; } 60%,100% { opacity: 0; transform: translate(402px,92px) scale(1.4); } }
  @keyframes tr10-menu { 0%,14% { opacity: 0; transform: scale(.9); } 17%,33% { opacity: 1; transform: none; } 36%,100% { opacity: 0; } }
  @keyframes tr10-hl { 0%,26% { background: transparent; } 28%,100% { background: color-mix(in srgb, var(--accent) 25%, transparent); } }
  @keyframes tr10-bar { 0%,34% { opacity: 0; } 38%,54% { opacity: 1; } 57%,100% { opacity: 0; } }
  @keyframes tr10-aim { 0%,46% { outline: 0 solid transparent; } 49%,55% { outline: 3px solid var(--brt-orange); } 58%,100% { outline: 0 solid transparent; } }
  @keyframes tr10-new { 0%,55% { opacity: 0; } 58%,96% { opacity: 1; } 100% { opacity: 0; } }
  .s10 .tr-cur { animation-name: tr10-cur; } .s10 .c1 { animation-name: tr10-k1; } .s10 .c2 { animation-name: tr10-k2; } .s10 .c3 { animation-name: tr10-k3; }
  .s10 .menu { animation-name: tr10-menu; } .s10 .hl { animation-name: tr10-hl; } .s10 .bar { animation-name: tr10-bar; }
  .s10 .aim { animation-name: tr10-aim; } .s10 .new { animation-name: tr10-new; }

  /* 15 — общий черновик */
  .tr-stage:has(.s16), .tr-stage:has(.s17) { --D: 9s; }
  @keyframes tr16-cur { 0%,100% { transform: translate(400px,190px); } 14%,52% { transform: translate(487px,64px); } }
  @keyframes tr16-mic { 0%,15% { background: transparent; color: var(--text); box-shadow: 0 0 0 0 rgba(245,168,54,0); } 18%,30%,42% { background: #F5A836; color: #2b1a00; box-shadow: 0 0 0 4px rgba(245,168,54,.3); } 24%,36%,48% { background: #F5A836; color: #2b1a00; box-shadow: 0 0 0 10px rgba(245,168,54,.22); } 53%,100% { background: transparent; color: var(--text); box-shadow: 0 0 0 0 rgba(245,168,54,0); } }
  @keyframes tr16-say { 0%,20% { opacity: 0; } 24%,50% { opacity: 1; } 54%,100% { opacity: 0; } }
  @keyframes tr16-txt { 0%,54% { opacity: 0; } 58%,95% { opacity: 1; } 100% { opacity: 0; } }
  .s16 .tr-cur { animation-name: tr16-cur; } .s16 .mc { animation-name: tr16-mic; } .s16 .sy { animation-name: tr16-say; } .s16 .tx { animation-name: tr16-txt; }
  @keyframes tr17-a { 0%,6% { opacity: 0; } 9%,36% { opacity: 1; } 37%,100% { opacity: 0; } }
  @keyframes tr17-b { 0%,36% { opacity: 0; } 37%,95% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes tr17-c { 0%,44% { opacity: 0; } 48%,64% { opacity: 1; } 65%,100% { opacity: 0; } }
  @keyframes tr17-d { 0%,64% { opacity: 0; } 65%,95% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes tr17-cur { 0%,48%,100% { transform: translate(470px,200px); } 60%,76% { transform: translate(243px,176px); } }
  .s17 .a { animation-name: tr17-a; } .s17 .b { animation-name: tr17-b; } .s17 .c { animation-name: tr17-c; } .s17 .d { animation-name: tr17-d; } .s17 .tr-cur { animation-name: tr17-cur; }
  .tr-stage:has(.s15) { --D: 9s; }
  @keyframes tr15-cur { 0% { transform: translate(300px,120px); } 12%,18% { transform: translate(96px,72px); } 32%,38% { transform: translate(300px,72px); } 60%,84% { transform: translate(515px,205px); } 100% { transform: translate(300px,120px); } }
  @keyframes tr15-a { 0%,14% { opacity: 0; } 18%,95% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes tr15-b { 0%,34% { opacity: 0; } 38%,95% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes tr15-bar { 0%,14% { opacity: 0; transform: translateY(14px); } 20%,95% { opacity: 1; transform: none; } 100% { opacity: 0; transform: translateY(14px); } }
  @keyframes tr15-n1 { 0%,36% { opacity: 1; } 37%,100% { opacity: 0; } }
  @keyframes tr15-n2 { 0%,36% { opacity: 0; } 37%,66% { opacity: 1; } 67%,100% { opacity: 0; } }
  @keyframes tr15-n3 { 0%,66% { opacity: 0; } 67%,100% { opacity: 1; } }
  @keyframes tr15-btn { 0%,62% { transform: none; } 64% { transform: scale(.93); } 66% { transform: none; opacity: 1; } 68%,100% { opacity: 0; } }
  .s15 .tr-cur { animation-name: tr15-cur; } .s15 .a { animation-name: tr15-a; } .s15 .b { animation-name: tr15-b; } .s15 .bar { animation-name: tr15-bar; }
  .s15 .n1 { animation-name: tr15-n1; } .s15 .n2 { animation-name: tr15-n2; } .s15 .n3 { animation-name: tr15-n3; } .s15 .btn { animation-name: tr15-btn; }

  /* 6 — двигать плитки и схему */
  @keyframes tr6-cur { 0% { transform: translate(300px,230px); } 10%,14% { transform: translate(90px,96px); } 36%,40% { transform: translate(300px,156px); }
    52%,70% { transform: translate(400px,214px); } 84%,100% { transform: translate(340px,190px); } }
  @keyframes tr6-tile { 0%,14% { transform: translate(52px,72px); } 36%,100% { transform: translate(262px,132px); } }
  @keyframes tr6-frame { 0%,20% { width: 200px; height: 130px; } 36%,100% { width: 420px; height: 178px; } }
  @keyframes tr6-zoom { 0%,52% { transform: scale(1) translate(0,0); } 62%,70% { transform: scale(.82) translate(0,0); } 84%,100% { transform: scale(.82) translate(-40px,-14px); } }
  @keyframes tr6-k { 0%,50% { opacity: 0; } 54%,68% { opacity: 1; } 72%,100% { opacity: 0; } }
  @keyframes tr6-k2 { 0%,70% { opacity: 0; } 74%,90% { opacity: 1; } 94%,100% { opacity: 0; } }
  .s6 .tr-cur { animation-name: tr6-cur; } .s6 .mv { animation-name: tr6-tile; } .s6 .grow { animation-name: tr6-frame; }
  .s6 .zm { animation-name: tr6-zoom; transform-origin: 0 0; } .s6 .k1 { animation-name: tr6-k; } .s6 .k2 { animation-name: tr6-k2; }

  /* 7 — несколько задач и % */
  @keyframes tr7-cur { 0% { transform: translate(200px,230px); } 12%,15% { transform: translate(80px,70px); } 28%,31% { transform: translate(80px,150px); }
    48%,100% { transform: translate(470px,94px); } }
  @keyframes tr7-s1 { 0%,13% { outline: 0 solid transparent; } 15%,96% { outline: 2px solid var(--accent); } 100% { outline: 0 solid transparent; } }
  @keyframes tr7-s2 { 0%,29% { outline: 0 solid transparent; } 31%,96% { outline: 2px solid var(--accent); } 100% { outline: 0 solid transparent; } }
  @keyframes tr7-ctrl { 0%,8% { opacity: 0; } 12%,34% { opacity: 1; } 38%,100% { opacity: 0; } }
  @keyframes tr7-pn { 0%,30% { opacity: 0; } 34%,96% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes tr7-bar { 0%,50% { width: 10%; background: #d9534f; } 65% { width: 45%; background: #e0a03a; } 80%,96% { width: 80%; background: #6fbf4a; } 100% { width: 80%; } }
  @keyframes tr7-wheel { 0%,48% { opacity: 0; } 52%,82% { opacity: 1; } 86%,100% { opacity: 0; } }
  @keyframes tr7-conf { 0%,80% { opacity: 0; } 84%,96% { opacity: 1; } 100% { opacity: 0; } }
  .s7 .tr-cur { animation-name: tr7-cur; } .s7 .t1 { animation-name: tr7-s1; } .s7 .t2 { animation-name: tr7-s2; } .s7 .ctrl { animation-name: tr7-ctrl; }
  .s7 .pn { animation-name: tr7-pn; } .s7 .bar { animation-name: tr7-bar; } .s7 .wh { animation-name: tr7-wheel; } .s7 .conf { animation-name: tr7-conf; }

  /* 7а — окно «О проекте» */
  .tr-stage:has(.s11) { --D: 10s; }
  @keyframes tr11-cur { 0% { transform: translate(300px,230px); } 14%,22% { transform: translate(20px,22px); } 44%,54% { transform: translate(184px,151px); }
    74%,100% { transform: translate(330px,200px); } }
  @keyframes tr11-k1 { 0%,17% { opacity: 0; transform: translate(22px,24px) scale(.4); } 19% { opacity: 1; } 25%,100% { opacity: 0; transform: translate(22px,24px) scale(1.4); } }
  @keyframes tr11-k2 { 0%,49% { opacity: 0; transform: translate(186px,153px) scale(.4); } 51% { opacity: 1; } 57%,100% { opacity: 0; transform: translate(186px,153px) scale(1.4); } }
  @keyframes tr11-win { 0%,19% { opacity: 0; } 23%,96% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes tr11-list { 0%,19% { transform: none; } 23%,96% { transform: translateY(142px); } 100% { transform: none; } }
  @keyframes tr11-off { 0%,52% { opacity: 1; } 54%,96% { opacity: .4; } 100% { opacity: 1; } }
  @keyframes tr11-slash { 0%,52% { opacity: 0; } 54%,96% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes tr11-gone { 0%,54% { opacity: 1; max-height: 20px; } 58%,96% { opacity: 0; max-height: 0; } 100% { opacity: 1; max-height: 20px; } }
  .s11 .tr-cur { animation-name: tr11-cur; } .s11 .c1 { animation-name: tr11-k1; } .s11 .c2 { animation-name: tr11-k2; }
  .s11 .win { animation-name: tr11-win; } .s11 .list { animation-name: tr11-list; } .s11 .off { animation-name: tr11-off; }
  .s11 .slash { animation-name: tr11-slash; } .s11 .gone { animation-name: tr11-gone; overflow: hidden; line-height: 20px; }

  /* 7б — диаграмма Ганта: список разделов → полосы → перенос → «Сохранить» */
  .tr-stage:has(.s12) { --D: 11s; }
  @keyframes tr12-cur { 0% { transform: translate(300px,230px); } 10%,16% { transform: translate(96px,62px); } 34%,40% { transform: translate(330px,122px); }
    56%,62% { transform: translate(402px,122px); } 74%,82% { transform: translate(500px,206px); } 94%,100% { transform: translate(300px,230px); } }
  @keyframes tr12-k1 { 0%,12% { opacity: 0; transform: translate(98px,64px) scale(.4); } 14% { opacity: 1; } 20%,100% { opacity: 0; transform: translate(98px,64px) scale(1.4); } }
  @keyframes tr12-k2 { 0%,76% { opacity: 0; transform: translate(502px,208px) scale(.4); } 78% { opacity: 1; } 84%,100% { opacity: 0; transform: translate(502px,208px) scale(1.4); } }
  @keyframes tr12-menu { 0%,15% { opacity: 1; } 19%,96% { opacity: 0; } 100% { opacity: 1; } }
  @keyframes tr12-body { 0%,17% { opacity: 0; } 23%,96% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes tr12-mv { 0%,39% { transform: none; } 58%,96% { transform: translateX(72px); } 100% { transform: none; } }
  @keyframes tr12-ghost { 0%,40% { opacity: 0; } 46%,79% { opacity: 1; } 82%,100% { opacity: 0; } }
  @keyframes tr12-save { 0%,58% { opacity: 0; } 63%,79% { opacity: 1; } 82%,100% { opacity: 0; } }
  @keyframes tr12-done { 0%,80% { opacity: 0; } 85%,96% { opacity: 1; } 100% { opacity: 0; } }
  .s12 .tr-cur { animation-name: tr12-cur; } .s12 .c1 { animation-name: tr12-k1; } .s12 .c2 { animation-name: tr12-k2; }
  .s12 .menu { animation-name: tr12-menu; } .s12 .body { animation-name: tr12-body; } .s12 .mv { animation-name: tr12-mv; }
  .s12 .ghost { animation-name: tr12-ghost; } .s12 .save { animation-name: tr12-save; } .s12 .done { animation-name: tr12-done; }

  /* 8 — настройки */
  @keyframes tr8-cur { 0% { transform: translate(200px,200px); } 22%,100% { transform: translate(570px,20px); } }
  @keyframes tr8-k { 0%,20% { opacity: 0; transform: translate(573px,22px) scale(.4); } 23% { opacity: 1; } 30%,100% { opacity: 0; transform: translate(573px,22px) scale(1.4); } }
  @keyframes tr8-win { 0%,24% { opacity: 0; transform: translateY(8px); } 30%,95% { opacity: 1; transform: none; } 100% { opacity: 0; } }
  @keyframes tr8-row { 0%,30% { opacity: 0; transform: translateX(-6px); } 40%,95% { opacity: 1; transform: none; } 100% { opacity: 0; } }
  .s8 .tr-cur { animation-name: tr8-cur; } .s8 .tr-click { animation-name: tr8-k; } .s8 .win { animation-name: tr8-win; }
  .s8 .row { animation-name: tr8-row; }
  .s8 .r2 { animation-delay: .25s; } .s8 .r3 { animation-delay: .5s; } .s8 .r4 { animation-delay: .75s; } .s8 .r5 { animation-delay: 1s; }
  `;

  const CUR = `<svg class="tr-cur" viewBox="0 0 18 22"><path d="M1 1 L1 17 L5.5 13 L8.5 20 L11 19 L8 12 L14 12 Z" fill="#fff" stroke="#111" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
  const tile = (x, y, name, sub, cls = "", extra = "") =>
    `<div class="tr-tile ${cls}" style="left:${x}px;top:${y}px;${extra}"><b>${name}</b><i>${sub}</i></div>`;

  const STEPS = [
    {
      title: "Добро пожаловать в LazyOP",
      nav: "Добро пожаловать",
      stage: `<div class="s0">
        <div class="tr-frame tr-anim d1" style="left:40px;top:34px;width:300px;height:190px"><div class="tr-ft">Плата BMS<small>ФАЗА</small></div></div>
        ${tile(60, 70, "Схема", "10.01 – 15.01", "tr-anim d2")}
        ${tile(196, 140, "Разводка", "16.01 – 24.01", "tr-anim d3")}
        <svg class="tr-a" style="left:0;top:0" width="560" height="260"><path class="tr-anim" d="M188 99 C 230 99, 200 169, 196 169" fill="none" stroke="var(--brt-blue-light)" stroke-width="2"/></svg>
        <div class="tr-panel tr-anim d2" style="width:180px"><h5>Разводка</h5><div class="lbl">Статус</div><div class="tr-box">Открыта</div>
          <div class="lbl">Сроки</div><div class="tr-box">16.01 – 24.01</div><div class="lbl">Исполнитель</div><div class="tr-box">Иван Тестов</div></div>
      </div>`,
      text: `<p>LazyOP — быстрый способ работать с OpenProject команды: фазы и задачи видны схемой, сроки, люди и связи меняются прямо на ней.</p>
        <p>Всё, что вы меняете, уходит в OpenProject <b>только после подтверждения</b> — кнопки «Создать», «Сохранить в OpenProject» или «Сохранить всё». Дальше — по шагу на каждый инструмент; нужный раздел можно сразу открыть в списке слева.</p>`,
    },
    {
      title: "Выбор проекта",
      stage: `<div class="s1">
        <div class="tr-a" style="left:0;top:0;right:0;height:46px;background:var(--header);color:var(--header-text);display:flex;align-items:center;padding:0 12px;font-size:12px">
          <b>LazyOP</b>
          <span class="tr-a" style="left:76px;top:9px;width:150px;height:28px;box-sizing:border-box;border-radius:8px;background:rgba(255,255,255,.14);padding:2px 7px 2px 2px;display:flex;align-items:center;gap:5px;font-size:11px"><span style="display:flex;align-items:center;flex:1;height:24px;padding:0 8px;border-radius:6px;background:#f5a836;color:#13233a;font-weight:600;white-space:nowrap">Конструктор работ</span><span style="margin-left:auto;font-size:10px">▾</span></span>
          <span class="tr-a" style="left:234px;top:9px;width:110px;height:28px;box-sizing:border-box;border-radius:8px;background:rgba(255,255,255,.14);padding:2px 7px 2px 2px;display:flex;align-items:center;gap:5px;font-size:11px"><span style="display:flex;align-items:center;flex:1;height:24px;padding:0 8px;border-radius:6px;background:#f5a836;color:#13233a;font-weight:600;white-space:nowrap">BRT-9D SC</span><span style="margin-left:auto;font-size:10px">▾</span></span>
          <span class="tr-a" style="left:352px;top:9px;width:190px;height:28px;box-sizing:border-box;border-radius:8px;background:rgba(255,255,255,.14);padding:2px 7px 2px 2px;display:flex;align-items:center;gap:5px;font-size:11px"><span style="position:relative;flex:1;height:24px"><span class="tr-anim nm" style="position:absolute;inset:0;display:flex;align-items:center;flex:1;height:24px;padding:0 8px;border-radius:6px;background:#f5a836;color:#13233a;font-weight:600;white-space:nowrap">Electrics &amp; Electronics</span></span><span style="margin-left:auto;font-size:10px">▾</span></span></div>
        <div class="tr-menu tr-anim dd" style="left:352px;top:40px;width:190px;background:var(--header);color:var(--header-text);border-color:rgba(255,255,255,.22)">
          <div>BRT-9D SC (сам проект)</div><div>Chassis</div><div class="tr-anim hl">Electrics &amp; Electronics</div><div>Mechatronics</div></div>
        <div class="tr-anim bd">
          <div class="tr-frame" style="left:30px;top:96px;width:250px;height:140px"><div class="tr-ft">Плата BMS<small>ФАЗА</small></div></div>
          ${tile(48, 128, "Схема", "10.01 – 15.01")} ${tile(320, 110, "Заказ компонентов", "16.01 – 28.01")}</div>
        <div class="tr-click c1"></div><div class="tr-click c2"></div>${CUR}
      </div>`,
      text: `<p>Разделы («Конструктор работ», «Диаграмма Ганта», «Совещания») — в первом списке шапки. Открывается LazyOP с конструктора. Проект выбирается двумя следующими: сначала главный проект, потом подпроект в нём (первым пунктом — сам главный проект). LazyOP запомнит выбор и в следующий раз откроет то же самое.</p>
        <p>Поиск <kbd>Ctrl</kbd>+<kbd>F</kbd> ищет задачу или фазу по названию или номеру во всём OpenProject.</p>`,
    },
    {
      title: "Фаза и задача — правой кнопкой мыши",
      nav: "Фаза и задача",
      stage: `<div class="s2">
        <div class="tr-menu tr-anim menu" style="left:122px;top:92px;width:190px">
          <div class="tr-anim hl">Создать фазу</div><div>Создать задачу</div><div>Создать контрольную точку</div><div>Создать мероприятие</div>
          <div class="sep"></div><div style="color:var(--muted)">Вставить</div></div>
        <div class="tr-frame tr-anim draft solid" style="left:40px;top:60px;width:250px;height:150px;border-width:1.5px">
          <div class="tr-ft">Новая фаза <small class="tr-anim badge" style="color:var(--muted)">ЧЕРНОВИК</small><small class="tr-anim num">#6101</small></div></div>
        <div class="tr-panel tr-anim pn"><h5>Новая фаза</h5><div class="lbl">Название</div><div class="tr-box">Плата BMS</div>
          <div class="lbl">Сроки</div><div class="tr-box">10.01 – 31.01</div>
          <div style="margin-top:12px;position:absolute;left:10px;top:150px"><span class="tr-btnm">Создать</span> <span class="tr-box" style="display:inline-block">Отмена</span></div></div>
        <div class="tr-click c1"></div><div class="tr-click c2"></div><div class="tr-click c3"></div>${CUR}
        <div class="tr-cap">ПКМ по пустому месту → «Создать фазу» → черновик → «Создать»</div>
      </div>`,
      text: `<p>Нажмите <b>правой кнопкой</b> по пустому месту схемы и выберите, что создать: фазу, задачу, контрольную точку или мероприятие. Правой кнопкой <b>по фазе</b> — новая задача появится сразу внутри неё.</p>
        <p>Сначала это <b>черновик</b> (пунктир) — он есть только в LazyOP. Заполните название, сроки и людей в панели справа и нажмите «Создать»: тогда задача появится в OpenProject и получит номер.</p>`,
    },
    {
      title: "Задачи в фазу",
      stage: `<div class="s3">
        <div class="tr-frame tr-anim fr" style="left:260px;top:30px;width:270px;height:170px"><div class="tr-ft">Плата BMS<small>ФАЗА</small></div></div>
        ${tile(276, 140, "Схема", "10.01 – 15.01", "", "opacity:.9")}
        <div class="tr-tile tr-anim mv" style="left:0;top:0;z-index:5"><b>Разводка</b><i>16.01 – 24.01</i></div>
        <div class="tr-confirm tr-anim conf tr-a" style="left:20px;top:40px;width:200px;font-size:11px;background:var(--card)">
          <b>Перенести в «Плата BMS»?</b><div style="color:var(--muted);margin:3px 0 6px">Номер задачи не изменится.</div><span class="tr-btnm">Сохранить в OpenProject</span></div>
        ${CUR}
      </div>`,
      text: `<p>Перетащите плитку на фазу — фаза подсветится. После подтверждения задача окажется внутри, <b>номер сохранится</b>. Вынести задачу на верхний уровень — перетащить её за рамку фазы.</p>
        <p>Клавишами: <kbd>Ctrl</kbd>+<kbd>X</kbd> на задаче, выделить фазу, <kbd>Ctrl</kbd>+<kbd>V</kbd>. <kbd>Ctrl</kbd>+<kbd>C</kbd> / <kbd>Ctrl</kbd>+<kbd>V</kbd> — копия задачи (с новым номером, связи — только между копиями).</p>`,
    },
    {
      title: "Подзадачи: задача внутри задачи",
      nav: "Подзадачи",
      stage: `<div class="s9">
        <div class="tr-frame tr-anim fr" style="left:24px;top:30px;width:200px;height:108px;border-color:var(--brt-blue-mid)"><div class="tr-ft">Стенд<small>ЗАДАЧА</small></div></div>
        ${tile(40, 40, "Стенд", "10.01 – 31.01", "tr-anim leaf")}
        <div class="tr-a tr-anim hint" style="left:36px;top:36px;width:136px;height:66px;border:3px solid var(--brt-orange);border-radius:10px">
          <span class="tr-a" style="left:0;bottom:calc(100% + 5px);background:var(--brt-orange);color:#2b1a00;font-size:10.5px;font-weight:700;border-radius:7px;padding:1px 7px;white-space:nowrap">вложить сюда</span></div>
        <div class="tr-tile tr-anim mv" style="left:0;top:0;z-index:5"><b>Разводка</b><i>16.01 – 24.01</i></div>
        <div class="tr-key tr-anim key" style="left:176px;top:196px">Shift + перетащить</div>
        <div class="tr-frame tr-anim fr2" style="left:330px;top:30px;width:200px;height:108px;border-color:var(--brt-blue-mid)"><div class="tr-ft">Прошивка<small>ЗАДАЧА</small></div>
          ${tile(14, 36, "Новая задача", "черновик", "", "border-style:dashed")}</div>
        ${tile(340, 40, "Прошивка", "12.01 – 28.01", "tr-anim leaf2")}
        <div class="tr-menu tr-anim menu" style="left:402px;top:62px;width:184px;z-index:6">
          <div>Вложить вырезанное</div><div class="sep"></div><div class="tr-anim hl">Создать подзадачу</div><div>Вложить задачу…</div></div>
        <div class="tr-click c1"></div><div class="tr-click c2"></div>${CUR}
        <div class="tr-cap" style="left:340px">или правой кнопкой по задаче</div>
      </div>`,
      text: `<p>Зажмите <kbd>Shift</kbd> и перетащите плитку на другую задачу — она станет подзадачей. Без <kbd>Shift</kbd> подержите её над серединой задачи, пока не появится «вложить сюда».</p>
        <p>То же <b>правой кнопкой</b>: «Вырезать» на одной задаче и «Вложить вырезанное в эту задачу» на другой; «Вложить задачу…» — выбрать готовые из списка, можно сразу несколько; «Создать подзадачу» — новая внутри этой.</p>`,
    },
    {
      title: "Сроки и ответственные",
      stage: `<div class="s4">
        ${tile(30, 60, "Разводка", "16.01 – 24.01", "", "outline:2px solid var(--accent)")}
        <div class="tr-panel" style="width:250px"><h5>Разводка</h5>
          <div class="lbl">Сроки</div><div class="tr-box" style="position:relative;height:22px">
            <span class="tr-anim od" style="position:absolute;left:7px;top:4px">16.01 – 24.01 ▾</span>
            <span class="tr-anim nd" style="position:absolute;left:7px;top:4px">20.01 – 31.01 ▾</span></div>
          <div class="lbl" style="margin-top:42px">Исполнитель</div><div class="tr-box" style="display:flex;gap:4px;align-items:center;height:24px">
            <span style="background:var(--tag);border-radius:9px;padding:1px 6px">Иван Тестов</span>
            <span class="tr-anim chip2" style="background:var(--tag);border-radius:9px;padding:1px 6px">Пётр Тестов</span></div>
          <div class="tr-confirm tr-anim conf"><b>Сохранить изменения?</b><div style="margin-top:4px"><span class="tr-btnm">Сохранить в OpenProject</span></div></div>
        </div>
        <div class="tr-menu tr-anim cal" style="left:262px;top:96px;width:196px;padding:6px">
          <div style="display:flex;gap:6px;padding:0 0 4px"><span class="tr-box" style="padding:2px 6px;border-color:var(--accent)">Начало</span><span class="tr-box" style="padding:2px 6px">Окончание</span></div>
          <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center;font-size:10px;position:relative">
            ${Array.from({ length: 21 }, (_, i) => {
              const d = i + 15, cls = d === 20 ? "tr-anim d1" : d === 31 ? "tr-anim d2" : (d > 20 && d < 31 ? "tr-anim rng" : "");
              const style = d > 31 ? "color:var(--muted)" : "";
              return `<div class="${cls}" style="padding:2px 0;border-radius:4px;${style}">${d > 31 ? d - 31 : d}</div>`;
            }).join("")}</div></div>
        <div class="tr-menu tr-anim pp" style="left:300px;top:150px;width:180px">
          <div style="display:flex;gap:6px;align-items:center"><span class="tr-box" style="width:12px;height:12px;padding:0;background:var(--accent)"></span>Иван Тестов</div>
          <div style="display:flex;gap:6px;align-items:center"><span class="tr-box tr-anim chk" style="width:12px;height:12px;padding:0"></span>Пётр Тестов</div>
          <div style="display:flex;gap:6px;align-items:center"><span class="tr-box" style="width:12px;height:12px;padding:0"></span>Анна Тестова</div></div>
        <div class="tr-click c1"></div><div class="tr-click c2"></div>${CUR}
      </div>`,
      text: `<p>Выделите задачу — справа откроется её панель. <b>Сроки</b>: нажмите на даты, в календаре выберите поле «Начало» или «Окончание», затем день. <b>Люди</b>: нажмите на имена — откроется список участников с галочками, искать можно по-русски.</p>
        <p>Название и описание меняются кнопкой «✎ изменить», статус и приоритет — в списках вверху панели. Перед записью LazyOP всегда покажет «Сохранить в OpenProject».</p>`,
    },
    {
      title: "Люди: щелчок по имени",
      nav: "Люди",
      stage: `<div class="s10">
        <div class="tr-tile" style="left:30px;top:44px;width:170px;height:66px"><b>Схема</b><i>10.01 – 15.01</i><i style="display:block;margin-top:4px;text-decoration:underline">Тестов И.</i></div>
        <div class="tr-tile tr-anim aim" style="left:330px;top:64px;width:170px;height:66px"><b>Разводка</b><i>16.01 – 24.01</i>
          <i class="tr-anim new" style="display:block;margin-top:4px;color:var(--brt-orange);font-weight:700">Тестов И.</i></div>
        <div class="tr-menu tr-anim menu" style="left:88px;top:98px;width:200px">
          <div style="color:var(--muted)">Иван Тестов</div><div>Профиль</div><div>Просмотр задач</div>
          <div class="tr-anim hl">Назначить исполнителем…</div><div>Назначить проверяющим…</div></div>
        <div class="tr-box tr-anim bar" style="position:absolute;left:190px;top:10px;border-color:var(--brt-orange)">Щёлкните по задаче: <b>Иван Тестов</b> — исполнитель</div>
        <div class="tr-confirm tr-anim new" style="position:absolute;left:330px;top:150px;width:200px"><b>Не сохранено в OpenProject</b><div style="margin-top:4px"><span class="tr-btnm">Сохранить в OpenProject</span></div></div>
        <div class="tr-click c1"></div><div class="tr-click c2"></div><div class="tr-click c3"></div>${CUR}
      </div>`,
      text: `<p>Имена на плитках, в панели и в «Обзоре» нажимаются. <b>«Назначить исполнителем…»</b> или <b>«проверяющим…»</b> — и щёлкните по задаче: имя появится на плитке, а в OpenProject уйдёт после «Сохранить в OpenProject».</p>
        <p><b>«Просмотр задач»</b> — список задач человека: щелчок переносит к задаче, внизу «＋ Новая задача или фаза» — сразу с этим исполнителем. <b>«Профиль»</b> — почта, проекты и всё, за чем человек закреплён.</p>`,
    },
    {
      title: "Связи между задачами",
      stage: `<div class="s5">
        ${tile(40, 60, "Схема", "10.01 – 15.01")}
        <div class="tr-tile tr-anim tg" style="left:330px;top:120px"><b>Разводка</b><i>16.01 – 24.01</i></div>
        <div class="tr-a tr-anim dot" style="left:162px;top:83px;width:12px;height:12px;border-radius:50%;background:var(--brt-blue-light);border:2px solid #fff"></div>
        <svg class="tr-a" style="left:0;top:0" width="560" height="260">
          <path class="tr-anim ln" d="M168 89 C 250 89, 250 150, 330 150" fill="none" stroke="var(--brt-blue-light)" stroke-width="2" stroke-dasharray="5 4"/>
          <g class="tr-anim ar"><path d="M168 89 C 250 89, 250 149, 322 149" fill="none" stroke="var(--brt-blue-light)" stroke-width="2.2"/>
            <path d="M330 149 L320 144 L320 154 Z" fill="var(--brt-blue-light)"/></g></svg>
        <div class="tr-menu tr-anim dlg" style="left:40px;top:150px;width:240px;padding:7px">
          <b style="font-size:11.5px">Что значит стрелка?</b>
          <div style="background:color-mix(in srgb,var(--accent) 22%,transparent);margin-top:4px">● Сначала «Схема», потом «Разводка»</div>
          <div>○ «Схема» блокирует «Разводку»</div><div>○ Просто связаны</div></div>
        <div class="tr-a tr-anim prt" style="left:101px;top:66px">↗ Разводка</div><div class="tr-a tr-anim prt" style="left:399px;top:126px">↙ Схема</div>
        <div class="tr-a tr-anim sw" style="left:340px;top:214px;display:flex;align-items:center;gap:8px;font-size:11.5px;font-weight:700;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:6px 10px">
          порт <span class="tr-anim trk" style="position:relative;width:44px;height:22px;border-radius:11px"><span class="tr-a tr-anim kn" style="top:2px;width:18px;height:18px;border-radius:50%;background:#fff"></span></span> стрелка</div>
        ${CUR}
      </div>`,
      text: `<p>Наведите на задачу: у края плитки появится <b>синяя точка</b>. Потяните её к другой задаче — LazyOP спросит, что значит стрелка. До сохранения новая связь нарисована пунктиром. С зажатым <kbd>Ctrl</kbd> — одна связь сразу к нескольким задачам.</p>
        <p>Нажмите на стрелку — справа пояснение, «Изменить» и «Удалить связь». Кружки на концах выделенной стрелки тянутся по краю плитки, кружок в середине изгибает её.</p>
        <p>Там же переключатель <b>«порт ↔ стрелка»</b>: в режиме порта вместо линии на плитках появляются значки <b>↗</b> и <b>↙</b>, и схема не путается. <kbd>Ctrl</kbd>+щелчок по стрелкам и значкам выделяет несколько — вид переключится у всех сразу.</p>`,
    },
    {
      title: "Связь из панели справа",
      stage: `<div class="s14">
        ${tile(24, 60, "Заказ плат", "16.01 – 24.01")}
        <div class="tr-a tr-anim prt" style="left:92px;top:112px;background:#F5A836;color:#2b1a00;font-size:10px;font-weight:700;line-height:17px;border-radius:9px;padding:0 7px">↗ Маркетинг</div>
        <div class="tr-panel pn" style="opacity:1;transform:none"><h5>Заказ плат</h5><div class="lbl">Связи <b style="color:var(--accent)">+ добавить</b></div>
          <div class="tr-anim row" style="font-size:11px;margin-top:6px">→ После неё начнётся «Стикеры» <span style="color:var(--muted)">(Маркетинг)</span></div></div>
        <div class="tr-menu tr-anim lst" style="left:196px;top:70px;width:186px;padding:7px;font-size:11.5px"><div class="tr-box" style="margin-bottom:4px">стикеры</div>
          <small style="color:var(--muted)">В других проектах</small><div style="background:var(--chip)"><b>Стикеры</b><br><small>#3104 · Маркетинг</small></div></div>
        <div class="tr-menu tr-anim knd" style="left:196px;top:70px;width:186px;padding:7px;font-size:11.5px"><b>Какая связь?</b>
          <div style="background:color-mix(in srgb,var(--accent) 22%,transparent);margin-top:4px">● Наследник (после)</div><div>○ Блокирует</div><div>○ Связан с</div></div>
        <div class="tr-cap">«+ добавить» → задача из списка или поиска → вид связи</div>
      </div>`,
      text: `<p>В панели задачи или фазы, у раздела <b>«Связи»</b>, нажмите <b>«+ добавить»</b>. Вторую задачу выберите из списка или найдите по названию или номеру — в том числе <b>в другом проекте</b>. Потом выберите вид связи. ✎ меняет его, × удаляет связь.</p>
        <p>Связь с задачей другого проекта видна на плитке значком с названием проекта; двойной щелчок по нему открывает тот проект. На диаграмме Ганта добавлять связи можно так же.</p>`,
    },
    {
      title: "Плитки и схема",
      stage: `<div class="s6"><div class="tr-a tr-anim zm" style="left:0;top:0;width:560px;height:260px">
          <div class="tr-frame tr-anim grow" style="left:30px;top:30px"><div class="tr-ft">Плата BMS<small>ФАЗА</small></div></div>
          ${tile(52, 140, "Схема", "10.01 – 15.01", "", "top:120px;opacity:.9")}
          <div class="tr-tile tr-anim mv" style="left:0;top:0"><b>Разводка</b><i>16.01 – 24.01</i></div></div>
        <div class="tr-key tr-anim k1" style="right:12px;top:228px">Ctrl + колесо — масштаб</div>
        <div class="tr-key tr-anim k2" style="right:12px;top:228px">тяните пустое место — сдвиг</div>
        ${CUR}
      </div>`,
      text: `<p>Плитку можно поставить <b>куда угодно</b> внутри фазы — фаза растянется, мешающие соседи уедут вниз. Расположение хранится у вас, а на другом вашем устройстве LazyOP предложит его взять. «Сбросить расположение» выстроит задачи цепочками по связям и датам; стрелки сами обходят чужие плитки.</p>
        <p>Колесо — прокрутка (с <kbd>Shift</kbd> — вбок), <kbd>Ctrl</kbd>+колесо — масштаб, перетаскивание пустого места — сдвиг схемы. <kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> — отменить / повторить.</p>`,
    },
    {
      title: "Несколько задач и % завершения",
      nav: "Несколько задач, %",
      stage: `<div class="s7">
        <div class="tr-tile tr-anim t1" style="left:30px;top:44px"><b>Схема</b><i>10.01 – 15.01</i></div>
        <div class="tr-tile tr-anim t2" style="left:30px;top:124px"><b>Разводка</b><i>16.01 – 24.01</i></div>
        <div class="tr-key tr-anim ctrl" style="left:170px;top:100px;opacity:0">Ctrl + щелчок</div>
        <div class="tr-panel tr-anim pn" style="width:230px"><h5>Выбрано: 2</h5>
          <div class="lbl">Статус · Приоритет</div><div class="tr-box">разные ▾ &nbsp; Normal ▾</div>
          <div class="lbl">% завершения</div>
          <div style="height:9px;border-radius:5px;background:var(--line);overflow:hidden"><div class="tr-anim bar" style="height:100%"></div></div>
          <div class="tr-anim wh" style="font-size:10px;color:var(--muted);margin-top:3px">колесо мыши: +5%</div>
          <div class="tr-confirm tr-anim conf"><b>Изменить % завершения?</b><div style="margin-top:4px"><span class="tr-btnm">Сохранить в OpenProject</span></div></div></div>
        ${CUR}
      </div>`,
      text: `<p><kbd>Ctrl</kbd>+щелчок по задачам выделяет несколько. Им сразу можно поменять статус, приоритет, сроки, людей, описание и % завершения, а <kbd>Ctrl</kbd>+<kbd>C</kbd> и <kbd>Ctrl</kbd>+<kbd>V</kbd> скопируют их все. Фазу можно скопировать вместе с вложенными задачами и связями между ними.</p>
        <p><b>% завершения</b> — полоска внизу плитки, от красного к зелёному. В панели меняется колесом мыши, щелчком или протяжкой по полосе; в OpenProject — после подтверждения.</p>`,
    },
    {
      title: "Черновик: «Сохранить всё»",
      nav: "Черновик",
      stage: `<div class="s15">
        <div class="tr-tile" style="left:30px;top:44px"><b>Схема</b><i class="tr-anim a" style="color:var(--brt-orange)">80% завершения</i></div>
        <div class="tr-tile" style="left:234px;top:44px"><b>Разводка</b><i class="tr-anim b" style="color:var(--brt-orange)">срок — 20.01</i></div>
        <div class="tr-anim bar" style="position:absolute;left:30px;top:182px;width:550px;height:46px;border-radius:10px;background:var(--card);border:1px solid var(--brt-orange);font-size:13px">
          <b class="tr-anim n1" style="position:absolute;left:14px;top:14px">Не сохранено: 1</b><b class="tr-anim n2" style="position:absolute;left:14px;top:14px">Не сохранено: 2</b>
          <b class="tr-anim n3" style="position:absolute;left:14px;top:14px;color:var(--brt-orange)">Записано в OpenProject</b>
          <span class="tr-btnm tr-anim btn" style="position:absolute;right:12px;top:11px">Сохранить всё</span></div>
        ${CUR}
      </div>`,
      text: `<p>Правки разных задач, связи, переносы и новые задачи копятся в одном черновике — полоса <b>«Не сохранено»</b> внизу. <b>«Сохранить всё»</b> отправляет их вместе, <kbd>Ctrl</kbd>+<kbd>Z</kbd> потом вернёт всё одним шагом.</p>
        <p>Щелчок по «Не сохранено» открывает список: любую правку можно убрать крестиком. Если OpenProject что-то не принял, остальное запишется, а отказ останется в списке с причиной.</p>`,
    },
    {
      title: "Голосовой ввод",
      nav: "Голосовой ввод",
      stage: `<div class="s16">
        <div class="tr-a" style="left:90px;top:46px;width:372px;height:38px;border:1px solid var(--line);border-radius:9px;background:var(--card)"></div>
        <div class="tr-a tr-anim tx" style="left:104px;top:55px;font-size:14px;font-weight:600">Заказать разъёмы для CMUX</div>
        <div class="tr-a tr-anim mc" style="left:472px;top:48px;width:34px;height:34px;border-radius:50%;text-align:center"><svg viewBox="0 0 16 16" style="width:19px;height:19px;margin-top:7px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round"><rect x="5.75" y="1.5" width="4.5" height="8" rx="2.25"/><path d="M3.25 7.5a4.75 4.75 0 0 0 9.5 0M8 12.25v2.25M5.75 14.5h4.5"/></svg></div>
        <div class="tr-a tr-anim sy" style="left:170px;top:122px;padding:8px 14px;border-radius:14px;border:1px solid var(--brt-orange);background:var(--card);font-size:14px">«заказать разъёмы для симукс»</div>
        ${CUR}
      </div>`,
      text: `<p><b>Микрофон</b> есть в поиске, у названия и у описания. Нажмите и говорите, второе нажатие — стоп, <kbd>Esc</kbd> — отмена. Знаки можно назвать: «запятая», «новая строка». В Linux-системах голосовой ввод недоступен.</p>
        <p>При первом нажатии LazyOP предложит скачать модель (227 МБ), дальше речь распознаётся на этом компьютере без интернета. Названия, которые она пишет неправильно, добавьте в <b>⚙ → «Мои слова»</b>.</p>`,
    },
    {
      title: "Описание с оформлением",
      nav: "Оформление описаний",
      stage: `<div class="s17">
        <div class="tr-a" style="left:60px;top:26px;width:490px;height:128px;border:1px solid var(--brt-blue-light);border-radius:9px 9px 0 0;background:var(--card)"></div>
        <div class="tr-a tr-anim a" style="left:78px;top:44px;font-size:15px">Сверить <span style="color:var(--muted)">**</span><b>питание</b><span style="color:var(--muted)">**</span></div>
        <div class="tr-a tr-anim b" style="left:78px;top:44px;font-size:15px">Сверить <b>питание</b></div>
        <div class="tr-a tr-anim c" style="left:78px;top:76px;font-size:15px;line-height:1.7">разъёмы<br>предохранители</div>
        <div class="tr-a tr-anim d" style="left:78px;top:76px;font-size:15px;line-height:1.7">• разъёмы<br>• предохранители</div>
        <div class="tr-a" style="left:60px;top:153px;width:490px;height:36px;box-sizing:border-box;border:1px solid var(--brt-blue-light);border-radius:0 0 9px 9px;background:var(--card);padding:7px 14px;font-size:14px;white-space:pre"><b>Ж</b>    <i>К</i>    <s>З</s>    H1   H2   H3    •—    1—    ☑</div>
        ${CUR}
      </div>`,
      text: `<p>Описание выглядит готовым прямо во время набора: <b>**слово**</b> сразу становится жирным, а знаки прячутся. Поставьте на слово курсор, и они появятся.</p>
        <p>Кнопки под полем — жирный, курсив, заголовки, списки, чек-лист, цитата, код, ссылка. <kbd>Ctrl</kbd>+<kbd>B</kbd> и <kbd>Ctrl</kbd>+<kbd>I</kbd> тоже работают, <kbd>Enter</kbd> продолжает список. В OpenProject уходит обычный Markdown.</p>`,
    },
    {
      title: "О проекте: значок «!»",
      nav: "О проекте: «!»",
      stage: (() => {
        const eye = (y, cls = "") => `<svg class="tr-a" style="left:176px;top:${y}px;width:16px;height:16px;fill:none;stroke:var(--text);stroke-width:1.4" viewBox="0 0 16 16">` +
          `<path d="M1.5 8S4 3.7 8 3.7 14.5 8 14.5 8 12 12.3 8 12.3 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>${cls ? `<path class="tr-anim ${cls}" d="M2.2 13.8L13.8 2.2"/>` : ""}</svg>`;
        return `<div class="s11">
        <div class="tr-a" style="left:0;top:0;right:0;height:40px;background:var(--card);border-bottom:1px solid var(--line);font-size:11px">
          <span class="tr-a" style="left:8px;top:8px;width:24px;height:24px;border-radius:50%;background:var(--brt-orange);color:#2b1a00;font:800 15px/24px sans-serif;text-align:center">!</span>
          <span class="tr-box tr-a" style="left:40px;top:8px">Обновить</span></div>
        <div class="tr-a" style="left:0;top:40px;bottom:0;width:204px;background:var(--card);border-right:1px solid var(--line)"></div>
        <div class="tr-a tr-anim list" style="left:10px;top:46px;width:184px;font-size:11.5px">
          <div class="tr-anim gone">▪ <b>Плата BMS</b></div><div style="line-height:20px;padding-left:14px">▪ Схема</div><div style="line-height:20px;padding-left:14px">▪ Разводка</div></div>
        <div class="tr-a tr-anim win" style="left:0;top:40px;width:204px;height:142px;background:var(--card);border-bottom:1px solid var(--line);border-right:1px solid var(--line);font-size:11px">
          <b class="tr-a" style="left:10px;top:6px;font-size:12px">О проекте</b>
          <svg class="tr-a" style="left:10px;top:28px;width:64px;height:64px" viewBox="0 0 120 120"><g fill="none" stroke-width="13" stroke-linecap="round">
            <path stroke="var(--ok)" d="M68.07 14.71A46 46 0 0 1 93.15 91.9"/><path stroke="var(--brt-blue-light)" d="M80.09 101.38A46 46 0 1 1 51.93 14.71"/></g>
            <text x="60" y="68" text-anchor="middle" font-size="24" font-weight="700" fill="var(--text)">40%</text></svg>
          <div class="tr-a" style="left:86px;top:36px;line-height:17px;white-space:nowrap">Закрыто 2<br>Открыто 3<br>Всего 5</div>
          <div class="tr-a tr-anim off" style="left:10px;top:103px">▪ Фаза · 0/1</div>
          <div class="tr-a" style="left:10px;top:122px">▪ Задача · 2/4</div>${eye(103, "slash")}${eye(122)}</div>
        <div class="tr-frame" style="left:236px;top:66px;width:300px;height:150px"><div class="tr-ft">Плата BMS<small>ФАЗА</small></div></div>
        ${tile(252, 100, "Схема", "10.01 – 15.01")} ${tile(394, 140, "Разводка", "16.01 – 24.01")}
        <div class="tr-click c1"></div><div class="tr-click c2"></div>${CUR}
      </div>`;
      })(),
      text: `<p>Оранжевый значок <b>«!»</b> открывает над списком окно <b>«О проекте»</b>: сколько задач всего и сколько закрыто — кольцом, по типам или по статусам — и кнопку <b>«Просрочено»</b>. Красное число на значке — сколько задач просрочено. Щелчок по разделу статистики или по «Просрочено» открывает рядом список этих задач: щёлкайте по строкам — схема переходит к задаче.</p>
        <p><b>Глазик</b> у типа убирает этот тип из списка слева, схема не меняется. Окно остаётся открытым и в других проектах; закрыли — список снова полный.</p>`,
    },
    {
      title: "Диаграмма Ганта",
      stage: (() => {
        const names = ["Плата BMS", "Схема", "Разводка", "Заказ"], y = i => 62 + i * 32;
        const bar = (x, i, w, c, cls = "") => `<div class="tr-a ${cls ? "tr-anim " + cls : ""}" style="left:${x}px;top:${y(i) + 8}px;width:${w}px;height:16px;border-radius:5px;background:${c}"></div>`;
        return `<div class="s12">
        <div class="tr-a tr-anim body" style="left:0;top:0;right:0;bottom:0;font-size:11.5px">
          <div class="tr-a" style="left:0;top:36px;right:0;height:1px;background:var(--line)"></div>
          <div class="tr-a" style="left:176px;top:36px;bottom:0;width:1px;background:var(--line)"></div>
          ${["Янв 05", "12", "19", "26"].map((t, i) => `<div class="tr-a" style="left:${190 + i * 100}px;top:42px;color:var(--muted)">${t}</div>`).join("")}
          ${names.map((n, i) => `<div class="tr-a" style="left:${i ? 26 : 12}px;top:${y(i)}px;line-height:32px;${i ? "" : "font-weight:700"}">${n}</div>`).join("")}
          ${bar(196, 0, 290, "#3f9d5a")}${bar(196, 1, 90, "var(--brt-blue-mid)")}
          <div class="tr-a tr-anim ghost" style="left:290px;top:${y(2) + 8}px;width:92px;height:14px;border:1px dashed var(--muted);border-radius:5px"></div>
          ${bar(290, 2, 92, "var(--brt-orange)", "mv")}${bar(486, 3, 60, "var(--brt-blue-mid)")}
          <svg class="tr-a" style="left:0;top:0;width:100%;height:100%;fill:none;stroke:var(--brt-blue-light);stroke-width:1.6" viewBox="0 0 600 250"><path d="M286 ${y(1) + 16}H290Q296 ${y(1) + 16} 296 ${y(1) + 22}V${y(2) + 8}"/></svg>
          <div class="tr-a tr-anim save" style="left:452px;top:196px"><span class="tr-btnm">Сохранить в OpenProject</span></div>
          <div class="tr-a tr-anim done" style="left:464px;top:200px;color:var(--ok);font-weight:700">✓ Сохранено</div></div>
        <div class="tr-a" style="left:8px;top:7px"><span class="tr-box">Диаграмма Ганта ▾</span></div>
        <div class="tr-menu tr-anim menu" style="left:8px;top:32px;width:180px;font-size:11.5px">
          <div>Конструктор работ</div><div style="background:var(--chip)">Диаграмма Ганта</div><div>Совещания</div></div>
        <div class="tr-click c1"></div><div class="tr-click c2"></div>${CUR}
      </div>`;
      })(),
      text: `<p><b>Диаграмма Ганта</b> — второй раздел в первом списке шапки: слева задачи, напротив каждой — полоса сроков по календарю, стрелки — «начнётся после».</p>
        <p>Полосу можно двигать и тянуть за края; в OpenProject новые даты уйдут после «Сохранить в OpenProject». Кнопка «Включить проекты» показывает на одном поле несколько проектов в том же порядке, что в списке. На полосе — % завершения: закраской и числом. Прокрутка — колесом, вбок — <kbd>Shift</kbd>+колесо или перетаскивание пустого места. У раздела свои настройки и инструкция в ⚙.</p>`,
    },
    {
      title: "Настройки и режим просмотра",
      nav: "Настройки, просмотр",
      stage: `<div class="s8">
        <div class="tr-a" style="left:0;top:0;right:0;height:44px;background:var(--card);border-bottom:1px solid var(--line);display:flex;align-items:center;gap:8px;padding:0 12px;font-size:11px">
          <span style="width:22px;height:22px;border-radius:50%;background:var(--brt-orange);color:#2b1a00;font:800 14px/22px sans-serif;text-align:center">!</span>
          <span class="tr-box">Обновить</span><span class="tr-box">Сбросить расположение</span><span style="flex:1"></span>
          <span>✎ / просмотр</span><span class="tr-box" style="font-size:13px;padding:1px 7px;border-color:var(--brt-orange)">⚙</span></div>
        <div class="tr-menu tr-anim win" style="left:230px;top:56px;width:340px;padding:10px;font-size:11.5px">
          <b style="font-size:12.5px">Настройки LazyOP</b>
          <div class="tr-anim row r1" style="margin-top:6px">Версия, «Что нового», «Проверить обновления»</div>
          <div class="tr-anim row r2">☑ показывать % завершения · шаг колеса</div>
          <div class="tr-anim row r3">Автораскладка: слева направо / сверху вниз / снизу вверх</div>
          <div class="tr-anim row r4">Инструкция — все клавиши и жесты</div>
          <div class="tr-anim row r5" style="color:var(--brt-orange);font-weight:700">Показать приветствие ещё раз</div></div>
        <div class="tr-click"></div>${CUR}
      </div>`,
      text: `<p>Шестерёнка <b>⚙</b> справа от переключателя с карандашом открывает настройки: версия, «Что нового» и «Проверить обновления», показ % завершения и шаг колеса, направление автоматической раскладки, инструкция со всеми клавишами — и кнопка <b>«Показать приветствие»</b>, чтобы вернуться к этому гайду. У Диаграммы Ганта настройки и инструкция свои.</p>
        <p><b>Режим просмотра</b> (переключатель «карандаш — глазик») — когда нужно только посмотреть: ничего не двигается и ничего не меняется в OpenProject.</p>
        <p><b>Скрепка</b> вверху левой и правой панели открепляет её: панель уезжает за край и освобождает место, а выезжает, если упереть курсор в край окна.</p>`,
    },
  ];

  let i = 0, root = null;
  function draw() {
    const s = STEPS[i], last = i === STEPS.length - 1;
    root.querySelector(".tr-head h2").textContent = s.title;
    root.querySelector(".tr-step").textContent = `${i + 1} из ${STEPS.length}`;
    // заново вставляем макет — анимация начинается с начала
    root.querySelector(".tr-stage").innerHTML = s.stage;
    root.querySelector(".tr-text").innerHTML = s.text;
    root.querySelector(".tr-main").scrollTop = 0;
    root.querySelectorAll(".tr-dot").forEach((d, k) => d.classList.toggle("on", k === i));
    root.querySelectorAll(".tr-nav button").forEach((b, k) => {
      b.classList.toggle("on", k === i);
      k === i ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current");
      if (k === i) b.scrollIntoView({ block: "nearest" });
    });
    root.querySelector(".tr-prev").disabled = i === 0;
    const next = root.querySelector(".tr-next");
    next.textContent = last ? "Приступить к работе" : "Далее →";
    next.classList.toggle("tr-go", true);
  }
  function go(k) { i = Math.max(0, Math.min(STEPS.length - 1, k)); draw(); }
  function close() {
    localStorage.setItem(DONE, "1");
    document.removeEventListener("keydown", onKey, true);
    root?.remove();
    root = null;
  }
  function onKey(e) {
    if (!root) return;
    if (e.key === "Enter" && e.target.closest?.(".tr-nav")) return;   // раздел в списке выбрали с клавиатуры
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); i === STEPS.length - 1 ? close() : go(i + 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); e.stopPropagation(); go(i - 1); }
  }
  function open(start = 0) {
    if (!document.getElementById("tr-css")) {
      const st = document.createElement("style");
      st.id = "tr-css";
      st.textContent = css;
      document.head.appendChild(st);
    }
    root?.remove();
    root = document.createElement("div");
    root.className = "tr-bg";
    root.innerHTML = `<div class="tr" role="dialog" aria-label="Знакомство с LazyOP">
      <div class="tr-head"><h2></h2><span class="tr-step"></span><button class="tr-x" title="Закрыть (Esc)">×</button></div>
      <div class="tr-body"><nav class="tr-nav" aria-label="Разделы">${STEPS.map((s, k) => `<button type="button" data-k="${k}">${s.nav || s.title}</button>`).join("")}</nav>
        <div class="tr-main"><div class="tr-stage"></div><div class="tr-text"></div></div></div>
      <div class="tr-foot"><div class="tr-dots">${STEPS.map((_, k) => `<button class="tr-dot" data-k="${k}" title="${STEPS[k].nav || STEPS[k].title}"></button>`).join("")}</div>
        <button class="tr-btn tr-prev">← Назад</button><button class="tr-btn tr-next tr-go"></button></div></div>`;
    document.body.appendChild(root);
    root.querySelector(".tr-x").onclick = close;
    root.querySelector(".tr-prev").onclick = () => go(i - 1);
    root.querySelector(".tr-next").onclick = () => (i === STEPS.length - 1 ? close() : go(i + 1));
    root.querySelectorAll(".tr-dot").forEach(d => d.onclick = () => go(+d.dataset.k));
    // После щелчка мышью фокус со списка убираем, чтобы Enter снова листал дальше
    root.querySelectorAll(".tr-nav button").forEach(b => b.onclick = e => { go(+b.dataset.k); if (e.detail) b.blur(); });
    document.addEventListener("keydown", onKey, true);
    // Высота — по самому длинному тексту: окно и список не прыгают при переходах
    const text = root.querySelector(".tr-text");
    let h = 0;
    for (const s of STEPS) { text.innerHTML = s.text; h = Math.max(h, text.offsetHeight); }
    text.style.minHeight = h + "px";
    go(start);
  }

  // Новый пользователь: приветствие ещё не закрывали и следов работы в LazyOP нет
  // (у тех, кто обновился, уже есть сохранённые настройки — им покажется «Что нового»).
  function isNewUser() {
    if (localStorage.getItem(DONE)) return false;
    return !Object.keys(localStorage).some(k => k.startsWith("lazyop.") && !k.startsWith("lazyop.cache.") && !k.startsWith("lazyop.sub.") && !k.startsWith("lazyop.sync") && !["lazyop.theme", "lazyop.seenVersion", "lazyop.project", "lazyop.main"].includes(k));
  }

  window.LazyOPtour = { open, isNewUser, steps: STEPS.length };
  if (isNewUser()) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => open(0));
    else open(0);
  }
})();
