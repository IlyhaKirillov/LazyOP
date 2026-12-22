# Карта проекта

```
LazyOP/
├─ build.ps1              сборка → dist/LazyOP.exe (из run_desktop.py + lazyop/static)
│                          → dist/LazyOP-Setup-<APP_VERSION>.exe (installer/LazyOP.iss, Inno Setup 6)
├─ installer/             LazyOP.iss + картинки мастера
├─ run_desktop.py         точка входа exe → lazyop.desktop.main()
├─ start.bat              запуск в браузере → py -m lazyop.server
├─ config.example.json    шаблон config.json (ручной вариант)
├─ lazyop/
│  ├─ desktop.py          окно pywebview (WebView2) + server.start_server() в фоне
│  ├─ server.py           HTTP-сервер 127.0.0.1:8765 (если занят — любой свободный порт)
│  │   ├─ config.json рядом с exe / в корне проекта (или путь из LAZYOP_CONFIG)
│  │   ├─ нет токена → режим настройки: отдаёт setup.html, /api/* кроме setup → 409
│  │   ├─ использует parser.parse() для /api/preview и /api/create
│  │   └─ использует OpenProjectClient для справочников и записи
│  ├─ parser.py           текст → ParsedTask (без сети)
│  ├─ board.py            ответы API → задачи/связи для конструктора; тело копии (без сети)
│  ├─ op_client.py        запросы к https://project.baumanracing.ru/api/v3
│  ├─ updates.py          проверка релизов GitHub (раз в час), скачивание и запуск установщика, CHANGELOG
│  └─ static/             отдаётся по /static/... (board.html, index.html, meetings.html, setup.html — по /, /quick, /meetings, /setup)
│     ├─ index.html       быстрый ввод (в меню не показан); ходит только в /api/* локального сервера
│     ├─ meetings.html    просмотр совещаний (предстоящие/прошедшие, вложения)
│     ├─ board.html       конструктор (схема, панель, сроки, люди, копия)
│     ├─ datepicker.js    календарь; подключён в index.html и board.html
│     ├─ setup.html       ввод токена → POST /api/setup; инструкция со скриншотами img/help/
│     ├─ brt.css          общий стиль BRT и темы (data-theme на <html>)
│     ├─ theme.js         переключатель темы
│     ├─ update.js        полоса «Вышла новая версия» и окно «Что нового» (board, index, meetings)
│     └─ img/             brt-logo.png, app.ico/app.png, help/*.png
├─ style/                 исходники стиля (potx, фото) → tools/make_assets.py → static/img/, icons/
├─ CHANGELOG.md           что нового по версиям; кладётся в exe, оттуда окно «Что нового» и текст релиза
├─ tests/                 test_parser.py, test_board.py, test_updates.py и др. (запускаются и в build.ps1)
└─ dist/LazyOP.exe        результат сборки
```

## Поток данных
1. Ввод в `index.html` → `POST /api/preview` → `parser.parse(text, meta)` → таблица предпросмотра.
2. `meta` (люди, типы, приоритеты) кэшируется в `server.App` по проекту, сброс кнопкой «Обновить списки».
3. Ctrl+Enter → `POST /api/create` → повторный разбор → создание задач по порядку
   (`POST /api/v3/work_packages`) → связи (`POST /api/v3/work_packages/{id}/relations`, type follows).
4. Настройка: `setup.html` → `POST /api/setup` → проверка токена через `/api/v3/users/me` → запись config.json.

## Маршруты локального сервера
| Маршрут | Назначение |
|---|---|
| `GET /` | интерфейс (или setup.html, если токена нет) |
| `GET /setup` | страница настройки токена |
| `GET /api/setup_info` | текущий адрес сервера, настроено ли |
| `POST /api/setup` | проверить и сохранить адрес и токен |
| `GET /api/info` | кто я, адрес сервера, версия (если видна) |
| `GET /api/projects` | список проектов |
| `GET /api/meta?project=ID[&refresh=1]` | люди, типы, приоритеты |
| `GET /api/search?project=ID&q=…` | поиск задач для подсказок `после:`/`род:` |
| `POST /api/preview` | разбор текста |
| `POST /api/create` | создание задач и связей |
| `GET /` и `/board` | конструктор (главная) |
| `GET /quick` | быстрый ввод (в меню не показан) |
| `GET /meetings` | просмотр совещаний |
| `GET /api/meetings?project=ID` | совещания проекта (предстоящие и прошедшие) |
| `GET /api/meeting_attachments?id=ID` | вложения совещания |
| `GET /attachment/ID` | содержимое вложения-картинки (только png/jpeg/gif/webp) |
| `GET /api/update/check[?force=1]` | последний релиз на GitHub (кэш 1 ч), есть ли новее |
| `POST /api/update/download` | скачать установщик в «Загрузки» и запустить |
| `GET /api/update/status` | ход скачивания |
| `GET /api/changelog?since=X` | разделы CHANGELOG.md новее X |
| `POST /api/create_one` | одна задача из черновика (board.new_body), ручной режим сроков |
| `POST /api/set_parent` | перенос в другую фазу / на верхний уровень (PATCH parent, номер тот же) |
| `POST /api/delete` | удаление навсегда; задачу с детьми сервер не удаляет |
| `POST /api/add_relation` | новая связь `{from, to, type}`; type: precedes, follows, blocks, blocked, relates |
| `POST /api/delete_relation` | удалить связь по id (задачи не меняются) |
| `GET /avatar/ID` | аватарка пользователя (картинка); переадресации сервер проходит сам, токен — только своему OpenProject (вложение), на Gravatar — без него; нет — 404 |
| `GET /api/board?project=ID` | все задачи проекта (с закрытыми) и их связи |
| `POST /api/set_dates` | сроки и режим планирования одной задачи (PATCH с lockVersion) |
| `POST /api/options` | допустимые статусы задачи (POST /work_packages/{id}/form, ничего не сохраняет) и приоритеты |
| `POST /api/set_all` | все правки задачи одним PATCH: `fields`, `dates`, `people`, `parent` (через него сохраняет конструктор) |
| `POST /api/set_fields` | статус и/или приоритет (PATCH с lockVersion) |
| `GET /api/search?q=` | поиск по всему OP (без project) — id, тема, тип, статус, проект |
| `POST /api/set_people` | исполнители / проверяющий (PATCH с lockVersion) |
| `POST /api/copy` | копия задачи: читает исходную, создаёт новую, ставит выбранные связи |

## Поток данных конструктора
1. `board.html` → `/api/board` → `GET /projects/{id}/work_packages?filters=[]` + `GET /relations?filters=[involved]`
   → `board.build_board()` → дерево, раскладка по слоям связей «сначала, потом», рамки фаз.
2. Поля людей определяются по схеме формы (`/work_packages/schemas/{project}-{type}`) по названию
   «Исполнитель»/«Проверяющий»; если их нет — стандартные assignee/responsible. Так же пишет и быстрый ввод.
3. Правки (сроки, люди) → подтверждение в панели → PATCH → перечитать доску и показать, что сдвинулось само.
