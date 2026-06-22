# План реализации: Учёт посещений

Branch: master
Created: 2026-06-20

## Settings
- Testing: yes
- Logging: verbose
- Docs: yes

## Roadmap Linkage
Milestone: "Учёт посещений"
Rationale: Это следующая незавершённая веха в `.ai-factory/ROADMAP.md`; счётчик посещений нужен как база для будущей админ-панели.

## Scope

Добавить серверный учёт посещений лендинга: считать успешные загрузки главной страницы в PostgreSQL, не учитывать API/static assets, не хранить персональные данные и подготовить безопасный API/сервис для будущей админки.

Основное решение:
- Хранить только агрегированное значение счётчика, без IP, user-agent и истории посещений.
- Считать только `GET /` и `GET /index.html` после успешной отдачи страницы.
- Ошибка счётчика не должна ломать загрузку лендинга.
- Сохранить слоистую архитектуру `routes → controllers → services → repositories → PostgreSQL`.

## Commit Plan
- **Commit 1** (after tasks 1-3): "feat: add visit counter storage and service"
- **Commit 2** (after tasks 4-6): "feat: track landing visits and expose summary"
- **Commit 3** (after tasks 7-8): "test: cover visit counter flow"

## Tasks

### Phase 1: Схема и модель данных

- [x] Task 1: Добавить таблицу агрегированного счётчика посещений в [server/db/schema.sql](../../server/db/schema.sql).

  Deliverable:
  - Создать таблицу `site_visit_stats` или эквивалентную singleton-таблицу с `id`, `total_count`, `created_at`, `updated_at`.
  - Добавить `INSERT ... ON CONFLICT DO NOTHING` для начальной строки счётчика.
  - Подключить существующую функцию `set_updated_at()` через trigger для `updated_at`.
  - Использовать только SQL, совместимый с PostgreSQL и текущим ручным применением `psql "$DATABASE_URL" -f server/db/schema.sql`.

  Logging requirements:
  - Runtime-логирования в SQL-файле не добавлять.
  - Оставить комментарий схемы о том, что runtime-логи операций счётчика должны жить в service/repository слоях и не должны включать IP/user-agent.

- [x] Task 2: Создать модельный контракт счётчика в `server/models/visits.js`.

  Deliverable:
  - Описать JSDoc DTO для результата счётчика: `totalVisits`, `updatedAt`.
  - Добавить константы для singleton id и допустимых trackable paths (`/`, `/index.html`) либо отдельный helper для проверки пути.
  - Экспортировать только простые константы/helper'ы без доступа к БД.

  Logging requirements:
  - В модели логирование не добавлять.
  - В комментариях явно зафиксировать, что модель не хранит и не описывает персональные данные посетителя.

### Phase 2: Repository и service

- [x] Task 3: Создать `server/repositories/visits.repository.js` для параметризованных SQL-операций счётчика.

  Deliverable:
  - Реализовать `createVisitsRepository(db = defaultDb)` по паттерну `guests.repository.js`.
  - Добавить методы `incrementTotal()` и `getSummary()`.
  - Использовать параметризованные запросы `pg`; без конкатенации SQL-строк.
  - Возвращать DTO `{ totalVisits, updatedAt }`.
  - Обработать случай отсутствующей singleton-строки через безопасный `INSERT ... ON CONFLICT DO NOTHING` перед increment или через CTE.

  Logging requirements:
  - DEBUG: старт операции `incrementTotal`/`getSummary`.
  - INFO: успешный increment с `totalVisits` и `durationMs`.
  - DEBUG: успешное чтение summary с `totalVisits` и `durationMs`.
  - ERROR: ошибки БД с `durationMs`, `name`, `code`; не логировать IP, user-agent, headers и cookies.

- [x] Task 4: Создать `server/services/visits.service.js` с бизнес-правилами учёта посещений.

  Deliverable:
  - Реализовать `createVisitsService(repository = defaultRepository)`.
  - Добавить `recordLandingVisit({ method, path, statusCode })`, который инкрементирует только успешные `GET /` и `GET /index.html`.
  - Добавить `getVisitSummary()` для будущей админки/API.
  - Для неподходящих запросов возвращать нейтральный результат без обращения к repository.
  - Ошибки repository пробрасывать вызывающему слою, чтобы middleware мог их залогировать и не сломать страницу.

  Logging requirements:
  - DEBUG: вход в `recordLandingVisit` с `method`, `path`, `statusCode`, `trackable`.
  - INFO: успешная запись посещения с `totalVisits` и `durationMs`.
  - DEBUG: пропуск неподходящего запроса с причиной (`method`, `path`, `statusCode`).
  - ERROR/WARN: ошибки записи без персональных данных.

### Phase 3: HTTP-интеграция

- [x] Task 5: Добавить middleware счётчика посещений и подключить его в [server/app.js](../../server/app.js) перед `express.static(PUBLIC_DIR)`.

  Deliverable:
  - Создать `server/middleware/visit-counter.js`.
  - Middleware должен слушать `res.on('finish')` и считать посещение только после успешной отдачи HTML-страницы.
  - Не блокировать ответ пользователю: ошибка счётчика логируется, но не передаётся в `next(err)` после завершения ответа.
  - Поддержать dependency injection через `createApp({ visitsService })` для тестов.
  - Не считать `/api/*`, изображения, CSS, JS, шрифты и неизвестные маршруты.

  Logging requirements:
  - DEBUG: middleware установлен/обработал потенциально trackable request.
  - WARN: ошибка записи счётчика после ответа с `method`, `path`, `statusCode`, `durationMs`, `name`, `code`.
  - Не логировать IP, user-agent, cookies, referer.

- [x] Task 6: Добавить route/controller для чтения summary: `GET /api/visits/summary`.

  Deliverable:
  - Создать `server/routes/visits.routes.js` и `server/controllers/visits.controller.js`.
  - Подключить route в [server/app.js](../../server/app.js) рядом с доменными API.
  - Ответ: `{ "totalVisits": number, "updatedAt": string|null }`.
  - Ошибки отдавать через существующий `errorHandler`.
  - Учесть, что endpoint временно публичный до вехи админ-панели; он не должен раскрывать ничего кроме агрегированного числа.

  Logging requirements:
  - DEBUG: старт HTTP-чтения summary.
  - INFO: успешный ответ summary с `status`, `totalVisits`, `durationMs`.
  - WARN/ERROR: контролируемые и неожиданные ошибки через текущий паттерн controller/service.

### Phase 4: Тесты

- [x] Task 7: Добавить unit-тесты для service и repository счётчика.

  Deliverable:
  - Создать `test/visits.service.test.js`.
  - Создать `test/visits.repository.test.js`.
  - Проверить, что service считает только `GET /` и `GET /index.html`, пропускает API/static/non-2xx, и не вызывает repository при пропуске.
  - Проверить SQL repository через fake `db.query`: параметризованные запросы, mapping DTO, increment и summary.
  - Проверить, что логи не содержат IP/user-agent/headers/cookies.

  Logging requirements:
  - В тестах использовать `captureConsole()` по существующему паттерну.
  - Проверять наличие технических метаданных (`totalVisits`, `durationMs`) там, где это стабильно, без привязки к точному timestamp.

- [x] Task 8: Расширить интеграционные тесты в [test/server.test.js](../../test/server.test.js).

  Deliverable:
  - Проверить, что `GET /` вызывает `visitsService.recordLandingVisit` после успешной отдачи страницы.
  - Проверить, что `GET /api/health`, `GET /api/guests/:token` и статический asset не увеличивают счётчик.
  - Проверить `GET /api/visits/summary` с injected fake service.
  - Сохранить текущие тесты RSVP без регрессий.

  Logging requirements:
  - Для сценария ошибки `recordLandingVisit` проверить, что страница всё равно отдаётся успешно, а warning не содержит приватных данных.

### Phase 5: Документация

- [x] Task 9: Обновить документацию по запуску, API и roadmap linkage.

  Deliverable:
  - Обновить [docs/api.md](../../docs/api.md): добавить `GET /api/visits/summary`, формат ответа и ограничения приватности.
  - Обновить [docs/getting-started.md](../../docs/getting-started.md): добавить таблицу `site_visit_stats` в описание схемы БД.
  - При необходимости обновить [README.md](../../README.md) одной строкой о том, что сервер учитывает посещения лендинга.
  - Не отмечать веху в `.ai-factory/ROADMAP.md` как завершённую в рамках реализации; это делает verify/archive поток после проверки.

  Logging requirements:
  - Документационные файлы не логируют runtime-события.
  - В тексте документации зафиксировать, что приложение хранит только агрегированный счётчик без IP/user-agent.

## Verification

- `npm test`
- Ручная проверка после применения схемы:
  - открыть `/`;
  - вызвать `GET /api/visits/summary`;
  - убедиться, что повторная загрузка `/` увеличивает `totalVisits`;
  - убедиться, что `/api/health` и static assets не увеличивают счётчик.

## Risks and Notes

- Если middleware будет ожидать запись в БД до отдачи страницы, лендинг может замедлиться или упасть при проблемах PostgreSQL; поэтому запись должна выполняться после `finish` и быть fail-open.
- Endpoint summary временно публичный до реализации админ-панели; он должен раскрывать только агрегированное число.
- Счётчик считает загрузки страницы, а не уникальных пользователей. Это соответствует текущей вехе и избегает хранения персональных данных.
