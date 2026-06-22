# План реализации: Админ-панель: таблица ответов

Branch: master
Created: 2026-06-20

## Settings
- Testing: yes
- Logging: verbose
- Docs: yes

## Roadmap Linkage
Milestone: "Админ-панель: таблица ответов"
Rationale: Реализует закрытую страницу организаторов со списком RSVP и общим количеством посещений, как указано в roadmap.

## Commit Plan
- **Commit 1** (after tasks 1-3): "feat: add protected admin api"
- **Commit 2** (after tasks 4-5): "feat: add admin responses page"
- **Commit 3** (after tasks 6-7): "test: cover admin panel flow"

## Tasks

### Phase 1: Backend Foundation
- [x] Task 1: Добавить конфигурацию доступа к админке в `server/config/env.js` и `.env.example`.
  - Deliverable: `env` должен читать `ADMIN_USER` и `ADMIN_PASSWORD` как обязательные только для защищённых admin routes или как явно валидируемые значения при подключении admin-модуля; `.env.example` должен показать эти переменные без реальных секретов.
  - Expected behavior: при отсутствии admin credentials запросы к админке не должны случайно открываться; ошибка конфигурации должна быть понятной и не раскрывать значения окружения.
  - Files: `server/config/env.js`, `.env.example`.
  - Logging requirements: логировать только факт отсутствующей/некорректной конфигурации на `WARN` или `ERROR`; не логировать `ADMIN_USER`, `ADMIN_PASSWORD`, `DATABASE_URL` и другие секреты.
  - Dependency notes: базовая настройка для tasks 2-4.

- [x] Task 2: Реализовать middleware Basic Auth для admin-зоны.
  - Deliverable: создать `server/middleware/admin-auth.js` с dependency-friendly функцией `createAdminAuthMiddleware(options)` и подключением к env по умолчанию.
  - Expected behavior: защищённые маршруты возвращают `401` с `WWW-Authenticate` без валидных credentials, пропускают запрос с корректной парой логин/пароль, не логируют пароль и не раскрывают, какая часть пары неверная.
  - Files: `server/middleware/admin-auth.js`, при необходимости `server/config/env.js`.
  - Logging requirements: `DEBUG` на старт проверки admin-запроса с методом и путём, `WARN` на отказ с причиной `missing_credentials`/`invalid_credentials` без персональных и секретных данных, `INFO` на успешный доступ без пароля.
  - Dependency notes: зависит от task 1; используется tasks 3-4.

- [x] Task 3: Добавить read-only admin API для списка RSVP и summary посещений.
  - Deliverable: создать `server/routes/admin.routes.js`, `server/controllers/admin.controller.js`, `server/services/admin.service.js`, `server/repositories/admin.repository.js`; подключить `/api/admin` в `server/app.js` под auth middleware.
  - Expected behavior: `GET /api/admin/responses` возвращает массив RSVP с гостями, детьми, статусом, контактными полями, comment, `createdAt`, `updatedAt`; `GET /api/admin/summary` возвращает `totalVisits` и агрегаты ответов, нужные для таблицы или футера.
  - Files: `server/app.js`, `server/routes/admin.routes.js`, `server/controllers/admin.controller.js`, `server/services/admin.service.js`, `server/repositories/admin.repository.js`, возможно `server/models/rsvp.js` или новый `server/models/admin.js`.
  - Logging requirements: в controller логировать вход/успех с количеством строк и `durationMs`; в service логировать нормализацию/агрегацию без ФИО и телефонов; в repository логировать SQL-boundary, rowCount и `durationMs`. Не писать в логи имена гостей, телефоны, comments и auth credentials.
  - Dependency notes: зависит от tasks 1-2; SQL должен быть параметризованным `pg`, даже если запрос без пользовательских параметров.

### Phase 2: Admin Page UI
- [x] Task 4: Добавить защищённую HTML-страницу админки и отдачу static asset'ов.
  - Deliverable: создать `public/admin.html`; в `server/app.js` добавить защищённую отдачу `/admin` или `/admin.html` через admin auth, при этом публичный лендинг и public assets должны работать как раньше.
  - Expected behavior: браузер запрашивает admin-страницу только после Basic Auth; страница содержит таблицу ответов, состояния загрузки/ошибки/пустого списка и нижний блок с общим количеством посещений.
  - Files: `server/app.js`, `public/admin.html`.
  - Logging requirements: сервер логирует успешную отдачу admin-страницы на `INFO` без учётных данных; клиентская страница не логирует персональные данные, только статусы загрузки и количество строк при `LOG_LEVEL=debug`.
  - Dependency notes: зависит от tasks 1-3; не ломать middleware счётчика посещений публичного `/`.

- [x] Task 5: Реализовать стили и клиентскую логику таблицы ответов.
  - Deliverable: создать `public/css/admin.css` и `public/js/admin.js`; таблица должна показывать контактное имя, телефон, статус, список гостей с пометкой детей, comment, дату обновления; на мобильном экране строки должны оставаться читаемыми без горизонтального развала.
  - Expected behavior: `admin.js` загружает `/api/admin/responses` и `/api/admin/summary`, рендерит empty/error/loading states, форматирует даты и статусы на русском, не делает запросы без credentials за пределами текущего origin.
  - Files: `public/css/admin.css`, `public/js/admin.js`, `public/admin.html`.
  - Logging requirements: клиентский логгер по аналогии с `public/js/main.js`: `DEBUG` для начала/успеха fetch с counts, `WARN` для ожидаемых HTTP-ошибок, `ERROR` для неожиданных сбоев; не логировать ФИО, телефоны и комментарии.
  - Dependency notes: зависит от task 4; UI должен использовать существующую типографику и палитру, но быть плотнее и утилитарнее лендинга.

### Phase 3: Tests And Verification
- [x] Task 6: Покрыть backend admin API и auth middleware тестами `node:test`.
  - Deliverable: добавить тесты для `401` без credentials, `401` с неверными credentials, успешного `GET /api/admin/responses`, успешного `GET /api/admin/summary`, отсутствия утечек пароля и персональных данных в логах.
  - Expected behavior: тесты используют dependency injection в `createApp`, fake services/repositories и не требуют реальной PostgreSQL.
  - Files: `test/server.test.js` или новый `test/admin.routes.test.js`, `test/admin.service.test.js`, `test/admin.repository.test.js`.
  - Logging requirements: тесты должны явно проверять, что логи содержат технический контекст (`rowCount`, `durationMs`, status/reason), но не содержат `ADMIN_PASSWORD`, ФИО гостей, телефоны и comments.
  - Dependency notes: зависит от tasks 2-3; придерживаться существующего стиля `node:test` и `assert`.

- [x] Task 7: Покрыть клиентские helper'ы админки и обновить документацию.
  - Deliverable: вынести чистые helper'ы форматирования статусов/дат/гостей из `public/js/admin.js` так, чтобы их можно было тестировать; добавить тесты и обновить документацию через `/aif-docs`.
  - Expected behavior: helper'ы корректно форматируют `pending`, `attending`, `declined`, пустые comments, детей и даты; docs описывают `/admin`, admin credentials и endpoints без публикации секретов.
  - Files: `public/js/admin.js`, новый или существующий frontend test file в `test/`, `README.md`, `docs/api.md` или отдельный docs-файл по решению `/aif-docs`.
  - Logging requirements: helper-тесты не требуют логов; при документировании указать, что runtime logs не должны содержать персональные данные и секреты.
  - Dependency notes: зависит от tasks 4-5; docs checkpoint обязателен, потому что `Docs: yes`.
