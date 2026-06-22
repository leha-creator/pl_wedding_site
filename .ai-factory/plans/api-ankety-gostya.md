# Implementation Plan: API анкеты гостя

Branch: master
Created: 2026-06-19

## Settings
- Testing: yes
- Logging: verbose
- Docs: yes

## Roadmap Linkage
Milestone: "API анкеты гостя"
Rationale: Это следующая незакрытая веха после завершения серверного каркаса и PostgreSQL: нужно реализовать создание, чтение и обновление RSVP с валидацией и токеном для последующего редактирования.

## Scope

Цель: реализовать backend REST API для анкеты гостя поверх существующих таблиц `rsvp_responses` и `rsvp_guests`, сохранив слоистую архитектуру `routes -> controllers -> services -> repositories`.

Ожидаемые endpoint'ы:
- `POST /api/guests` — создать RSVP и вернуть сохранённую анкету с `token`.
- `GET /api/guests/:token` — получить RSVP по токену для повторного открытия анкеты.
- `PUT /api/guests/:token` — обновить RSVP и список гостей по токену.

Границы:
- Фронтенд модального окна не входит в эту веху.
- Telegram-уведомления и админ-панель не входят в эту веху.
- SQL должен оставаться параметризованным через `pg`; ФИО гостей не логировать в открытом виде.

## Commit Plan
- **Commit 1** (после задач 1-3): "feat: add RSVP API service and repository"
- **Commit 2** (после задач 4-6): "feat: expose RSVP API routes and tests"

## Tasks

### Phase 1: Domain Contract And Validation

- [x] Task 1: Уточнить runtime-контракт RSVP API в `server/models/rsvp.js` и подготовить доменные helpers в `server/services/guests.service.js`.

  Deliverable:
  - Добавить или использовать существующие статусы `pending`, `attending`, `declined` и лимиты `RSVP_LIMITS`.
  - Нормализовать входные данные: `attendance`, `contactName`, `contactPhone`, `comment`, `guests`.
  - Валидировать минимум одного гостя для `attending`, непустые имена гостей, лимиты длины, boolean `isChild`, последовательный `displayOrder`.
  - Возвращать ошибки валидации как `Error` со статусом `400` без деталей SQL.

  Files:
  - `server/models/rsvp.js`
  - `server/services/guests.service.js`

  Logging requirements:
  - DEBUG: вход в публичные методы сервиса с метаданными без ФИО: `attendance`, `guestCount`, наличие контактов, наличие комментария.
  - WARN: причина отказа валидации без персональных данных.
  - ERROR: не логировать на этом уровне валидационные ошибки; неожиданные ошибки пусть проходят в `errorHandler`.
  - Формат: `[GuestsService.method] message {meta}`.

### Phase 2: Data Access

- [x] Task 2: Реализовать repository для RSVP в `server/repositories/guests.repository.js`.

  Deliverable:
  - `createRsvp(payload)` создаёт строку `rsvp_responses` и связанные строки `rsvp_guests` в одной транзакции через `db.withTransaction`.
  - `findByToken(token)` возвращает RSVP вместе с гостями, отсортированными по `display_order`, или `null`.
  - `updateByToken(token, payload)` обновляет ответ и атомарно заменяет список гостей в транзакции.
  - Добавить mapper'ы DB snake_case -> JS camelCase.
  - Использовать только параметризованные запросы `$1`, `$2`, ... .

  Files:
  - `server/repositories/guests.repository.js`
  - `server/db/pool.js` только если текущего transaction API недостаточно.

  Logging requirements:
  - DEBUG: старт/успех каждой repository-операции с `token` или `rsvpId`, `guestCount`, `durationMs`, `rowCount`.
  - INFO: успешное создание и обновление RSVP без ФИО гостей.
  - ERROR: ошибка SQL с `name`, `code`, `durationMs`, без значений полей анкеты.
  - Формат: `[GuestsRepository.method] message {meta}`.

- [x] Task 3: Собрать бизнес-операции сервиса поверх repository.

  Deliverable:
  - `createRsvp(payload)` валидирует и нормализует payload, вызывает repository, возвращает DTO для API.
  - `getRsvpByToken(token)` валидирует формат токена, возвращает RSVP или ошибку `404`.
  - `updateRsvpByToken(token, payload)` валидирует токен и payload, обновляет существующую анкету или возвращает `404`.
  - Обеспечить одинаковый shape ответа для create/read/update.

  Files:
  - `server/services/guests.service.js`
  - `server/repositories/guests.repository.js`

  Dependencies:
  - Depends on Task 1 and Task 2.

  Logging requirements:
  - DEBUG: начало/конец service-операций с `token`, `guestCount`, `attendance`, `durationMs`.
  - WARN: `404` по неизвестному токену и `400` по некорректному токену без раскрытия персональных данных.
  - ERROR: неожиданные ошибки перед пробросом в middleware с `name` и `code`.
  - Формат: `[GuestsService.method] message {meta}`.

### Phase 3: HTTP API Integration

- [x] Task 4: Добавить controller и routes для `/api/guests`.

  Deliverable:
  - Создать `server/controllers/guests.controller.js` с методами `create`, `getByToken`, `updateByToken`.
  - Создать `server/routes/guests.routes.js` с маршрутами `POST /`, `GET /:token`, `PUT /:token`.
  - Подключить router в `server/app.js` до `notFound`.
  - Ответы: `201` для создания, `200` для чтения/обновления, `400/404` через существующий `errorHandler`.

  Files:
  - `server/controllers/guests.controller.js`
  - `server/routes/guests.routes.js`
  - `server/app.js`

  Dependencies:
  - Depends on Task 3.

  Logging requirements:
  - DEBUG: вход в controller-метод с HTTP-метаданными и `guestCount`, без тела с ФИО.
  - INFO: успешный HTTP сценарий с `status`, `token`, `guestCount`.
  - WARN: контролируемые ошибки входа перед `next(err)`, если ошибка возникает до сервиса.
  - Формат: `[GuestsController.method] message {meta}`.

### Phase 4: Tests

- [x] Task 5: Покрыть сервис и repository unit-тестами с моками.

  Deliverable:
  - Добавить тесты в `test/server.test.js` или отдельный файл `test/guests.service.test.js`.
  - Проверить успешную нормализацию payload, ошибки пустого списка гостей, лимиты длины, неизвестный/некорректный token, DTO shape.
  - Для repository использовать fake `db`/transaction API или выделить factory-инъекцию, если это нужно для тестируемости без реальной PostgreSQL.

  Files:
  - `test/server.test.js`
  - `test/guests.service.test.js` или `test/guests.repository.test.js`
  - `server/services/guests.service.js`
  - `server/repositories/guests.repository.js`

  Dependencies:
  - Depends on Task 1, Task 2 and Task 3.

  Logging requirements:
  - DEBUG-логи в тестах можно перехватывать через существующий `captureConsole`, когда нужно проверить отсутствие ФИО/секретов.
  - Проверить, что ошибки API/логов не содержат `DATABASE_URL` и полные ФИО гостей.
  - Не добавлять шумные тестовые console-выводы.

- [x] Task 6: Покрыть HTTP API интеграционными тестами через `createApp`.

  Deliverable:
  - Проверить `POST /api/guests`, `GET /api/guests/:token`, `PUT /api/guests/:token` с mock service/repository или test double БД.
  - Проверить статусы `201`, `200`, `400`, `404`.
  - Проверить, что `notFound` по-прежнему работает для неизвестных маршрутов, а `/api/health` не сломан.
  - Запустить `npm test`.

  Files:
  - `test/server.test.js`
  - `server/app.js`
  - `server/routes/guests.routes.js`
  - `server/controllers/guests.controller.js`

  Dependencies:
  - Depends on Task 4 and Task 5.

  Logging requirements:
  - INFO: успешные HTTP-запросы уже покрываются `requestLogger`; убедиться, что новые маршруты не логируют персональные данные.
  - WARN/ERROR: тесты ошибок должны проходить через существующий `errorHandler`, без утечки внутренних ошибок клиенту.
  - При необходимости расширить `captureConsole` для проверки отсутствия ФИО и секретов.

## Verification

- `npm test`
- Ручная проверка JSON-сценариев через локальный сервер:
  - `POST /api/guests` с одной взрослой записью.
  - `POST /api/guests` с несколькими гостями и ребёнком.
  - `GET /api/guests/:token` после создания.
  - `PUT /api/guests/:token` с изменением статуса и списка гостей.
  - Ошибки: пустой `guests`, слишком длинные поля, неизвестный token.

## Documentation Checkpoint

После реализации обновить документацию через `/aif-docs` или вручную в её стиле:
- `README.md` — кратко упомянуть RSVP API, если README описывает backend capabilities.
- `docs/getting-started.md` — добавить команды/пример проверки API, если там есть раздел проверки.
- `AGENTS.md` — обновить карту проекта, если появятся новые ключевые файлы или изменится структура.
