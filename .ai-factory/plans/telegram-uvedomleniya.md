# План реализации: Telegram-уведомления

Branch: master
Created: 2026-06-22

## Settings
- Testing: yes
- Logging: verbose
- Docs: yes

## Roadmap Linkage
Milestone: "Telegram-уведомления"
Rationale: Реализует открытую в `.ai-factory/ROADMAP.md` веху: оповещение в Telegram о создании и изменении анкеты гостя через бота и chat id из окружения.

## Scope

Добавить серверную интеграцию с Telegram Bot API для уведомлений организаторов о двух событиях RSVP: новая анкета и обновление существующей анкеты. Интеграция должна жить в server/service слое, использовать секреты только из окружения и не ломать успешный ответ API, если Telegram временно недоступен.

Основное решение:
- Использовать встроенный в Node.js `fetch`, без новой runtime-зависимости.
- Хранить `TELEGRAM_BOT_TOKEN` и `TELEGRAM_CHAT_ID` в env; если оба отсутствуют, уведомления отключены.
- Считать частично заполненную Telegram-конфигурацию ошибкой конфигурации или явно контролируемым disabled-state, чтобы продакшен не молчал случайно.
- Отправлять сообщения после успешного сохранения RSVP в PostgreSQL, но не откатывать сохранение и не возвращать клиенту ошибку при сбое Telegram.
- В Telegram-сообщении можно показывать ФИО/телефон для организаторов, но server logs не должны содержать ФИО, телефоны, bot token, chat id и полный payload.

## Commit Plan
- **Commit 1** (after tasks 1-3): "feat: add telegram notification service"
- **Commit 2** (after tasks 4-5): "feat: notify telegram on rsvp changes"
- **Commit 3** (after tasks 6-8): "test: cover telegram notifications"
- **Commit 4** (after task 9): "docs: document telegram notification setup"

## Tasks

### Phase 1: Конфигурация и контракт уведомлений

- [x] Task 1: Добавить конфигурацию Telegram в `server/config/env.js` и `.env.example`.

  Deliverable:
  - Добавить в `env` значения `telegramBotToken` и `telegramChatId`, полученные из `TELEGRAM_BOT_TOKEN` и `TELEGRAM_CHAT_ID`.
  - Оставить оба значения опциональными: если оба пустые, уведомления считаются выключенными.
  - Обработать частичную конфигурацию: если задана только одна из двух переменных, сервер должен получить понятную ошибку конфигурации или сервис должен явно перейти в disabled-state с `WARN`; выбранное поведение зафиксировать в тестах.
  - Обновить `.env.example`: показать обе переменные без реальных секретов и кратко описать, что они нужны для RSVP-уведомлений.

  Logging requirements:
  - Не логировать `TELEGRAM_BOT_TOKEN`, полный `TELEGRAM_CHAT_ID`, `.env` значения и другие секреты.
  - Для отсутствующей конфигурации логировать только безопасный статус `telegramNotificationsEnabled: false`.
  - Для частичной конфигурации логировать `WARN`/ошибку с именами переменных, но без значений.

- [x] Task 2: Создать модель/контракт события уведомления в `server/models` или внутри нового сервиса без нарушения слоёв.

  Deliverable:
  - Описать JSDoc-тип события RSVP-уведомления: `type` (`created`/`updated`), `token`, `contactPhone`, `guests`, `createdAt`, `updatedAt`.
  - Зафиксировать helper'ы для безопасной сводки: количество гостей, количество детей, список взрослых/детей для текста Telegram.
  - Не добавлять доступ к БД или HTTP в модельный слой.

  Logging requirements:
  - В модели runtime-логирование не добавлять.
  - Если helper возвращает log summary, он должен содержать только `token`, counts и boolean-флаги, без ФИО и телефона.

### Phase 2: Telegram service

- [x] Task 3: Реализовать `server/services/telegram-notifications.service.js`.

  Deliverable:
  - Создать `createTelegramNotificationsService(options)` с dependency injection для `fetch`, `env` и logger-friendly тестов.
  - Экспортировать методы `notifyRsvpCreated(rsvp)` и `notifyRsvpUpdated(rsvp)`.
  - Формировать человекочитаемое Telegram-сообщение на русском: тип события, число гостей, дети, телефон при наличии, список имён, время обновления и token/короткая техническая ссылка при необходимости.
  - Использовать Telegram Bot API `sendMessage` через `POST https://api.telegram.org/bot<TOKEN>/sendMessage`.
  - Экранировать пользовательский текст перед отправкой, если используется `parse_mode`; либо не использовать `parse_mode`, чтобы избежать HTML/Markdown-инъекций.
  - Обрабатывать non-2xx и сетевые ошибки как controlled failure: возвращать `{ sent: false, reason }` или бросать доменную ошибку, которую вызывающий RSVP-сервис поймает.

  Logging requirements:
  - DEBUG: старт отправки с `eventType`, `token`, `guestCount`, `childCount`, `enabled`.
  - INFO: успешная отправка с `eventType`, `token`, `durationMs`, безопасным `telegramMessageId` при наличии.
  - WARN: уведомления выключены или Telegram вернул контролируемую ошибку; без ФИО, телефона, bot token, chat id и текста сообщения.
  - ERROR: неожиданный сбой fetch/парсинга с `name`, `code`, `durationMs`, без секретов и персональных данных.

### Phase 3: Интеграция с RSVP service

- [x] Task 4: Подключить Telegram service к `server/services/guests.service.js` через dependency injection.

  Deliverable:
  - Расширить `createGuestsService(repository = defaultRepository, notifications = defaultNotificationsService)` или совместимый options-подход, сохранив существующие тесты и вызовы `createGuestsService(repository)`.
  - После успешного `repository.createRsvp(normalized)` вызвать `notifications.notifyRsvpCreated(created)`.
  - После успешного `repository.updateByToken(normalizedToken, normalized)` вызвать `notifications.notifyRsvpUpdated(updated)`.
  - Не отправлять уведомление при validation error, 404 или любой ошибке repository до фактического сохранения.
  - Сбой Telegram не должен менять HTTP-статус `POST /api/guests` и `PUT /api/guests/:token`.

  Logging requirements:
  - DEBUG: перед вызовом уведомления с `eventType`, `token`, `guestCount`.
  - INFO: после успешного уведомления с `eventType`, `token`, `durationMs`.
  - WARN: если уведомление не отправлено из-за disabled-state или Telegram error, с `eventType`, `token`, безопасной причиной.
  - Не логировать ФИО, телефоны, payload анкеты и текст Telegram-сообщения.

- [x] Task 5: При необходимости обновить `server/app.js`/routes только для проброса зависимостей в тестах.

  Deliverable:
  - Если текущего `createApp({ guestsService })` достаточно, не добавлять новый app-level wiring.
  - Если нужен default service с notification dependency, оставить это в `guests.service.js`, чтобы routes/controllers не знали о Telegram.
  - Сохранить зависимость `routes → controllers → services`; не добавлять Telegram-вызовы в controller или route.

  Logging requirements:
  - В `app.js` не добавлять логов с секретами.
  - Если добавляется диагностический лог конфигурации, он должен содержать только `telegramNotificationsEnabled: boolean`, без token/chat id.

### Phase 4: Тесты backend

- [x] Task 6: Добавить unit-тесты Telegram service в `test/telegram-notifications.service.test.js`.

  Deliverable:
  - Проверить disabled-state при пустой конфигурации.
  - Проверить успешный `sendMessage`: URL, HTTP method, JSON body, `chat_id`, `text`, отсутствие token в логах.
  - Проверить экранирование или безопасный plain-text режим на именах с символами `<`, `>`, `&`, `_`, `*`.
  - Проверить non-2xx ответ Telegram и сетевую ошибку.
  - Проверить, что service не пишет ФИО/телефон/token бота/chat id в server logs.

  Logging requirements:
  - Использовать `captureConsole()` по существующему паттерну.
  - Проверять наличие технических metadata (`eventType`, `guestCount`, `durationMs`) без привязки к точному timestamp.
  - Явно проверять отсутствие `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, ФИО и телефона в captured logs.

- [x] Task 7: Расширить `test/guests.service.test.js` для событий создания и обновления RSVP.

  Deliverable:
  - Проверить, что `createRsvp` вызывает `notifyRsvpCreated` ровно один раз после успешного сохранения.
  - Проверить, что `updateRsvpByToken` вызывает `notifyRsvpUpdated` ровно один раз после успешного обновления.
  - Проверить, что validation error и 404 не отправляют уведомления.
  - Проверить, что ошибка notification service не ломает результат `createRsvp`/`updateRsvpByToken`.
  - Сохранить существующую проверку, что server logs не содержат ФИО гостей.

  Logging requirements:
  - Тесты должны проверять предупреждение о сбое уведомления без персональных данных.
  - Не фиксировать полный текст Telegram-сообщения в логах или snapshots.

- [x] Task 8: Расширить интеграционные тесты в `test/server.test.js`, если требуется покрыть HTTP-поведение.

  Deliverable:
  - Проверить через injected fake `guestsService`, что `POST /api/guests` и `PUT /api/guests/:token` продолжают возвращать прежний JSON и статусы.
  - Если уведомления интегрируются только на уровне `guests.service.js`, ограничиться unit-тестами service и не дублировать transport в server.test.
  - Проверить, что публичные ответы API не раскрывают Telegram status и секреты.

  Logging requirements:
  - При сценарии падения notification service проверить, что HTTP-ответ успешен, а логи содержат только безопасную причину.
  - Не логировать request body, имена гостей, телефон, bot token и chat id.

### Phase 5: Документация и проверка

- [x] Task 9: Обновить документацию и локальную проверку.

  Deliverable:
  - Обновить `docs/getting-started.md`: добавить `TELEGRAM_BOT_TOKEN` и `TELEGRAM_CHAT_ID` в таблицу env-переменных и описать, как включить уведомления.
  - Обновить `docs/api.md`: указать, что успешные `POST /api/guests` и `PUT /api/guests/:token` инициируют best-effort Telegram-уведомление, но ответ API не зависит от доступности Telegram.
  - При необходимости обновить `README.md` одной строкой об уведомлениях.
  - Запустить `npm test` после реализации.
  - Не отмечать веху в `.ai-factory/ROADMAP.md` как завершённую в рамках реализации; это делает verify/archive поток после проверки.

  Logging requirements:
  - Документация должна явно закрепить, что runtime logs не содержат bot token, chat id, ФИО, телефон и текст сообщения.
  - В инструкции по ручной проверке не вставлять реальные секреты; использовать placeholders.

## Verification

- `npm test`
- Ручная проверка с тестовым Telegram-ботом:
  - заполнить `.env` значениями `TELEGRAM_BOT_TOKEN` и `TELEGRAM_CHAT_ID`;
  - отправить `POST /api/guests` с тестовым гостем;
  - обновить ту же анкету через `PUT /api/guests/:token`;
  - убедиться, что в Telegram пришли два разных сообщения, а server logs не содержат секреты и персональные данные.
