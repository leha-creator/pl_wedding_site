# Implementation Plan: Обновление анкеты по устройству

Branch: master
Created: 2026-06-22

## Settings
- Testing: yes
- Logging: verbose
- Docs: yes

## Roadmap Linkage
Milestone: "none"
Rationale: Переделка уточняет уже реализованные RSVP и админ-таблицу, но не совпадает с открытыми вехами Telegram/Excel/QA.

## Commit Plan
- **Commit 1** (after tasks 1-3): "feat: simplify rsvp payload and admin data"
- **Commit 2** (after tasks 4-6): "feat: load rsvp from device storage"
- **Commit 3** (after task 7): "test: update rsvp device-bound coverage"

## Tasks

### Phase 1: Server Contract
- [x] Task 1: Упростить серверный контракт RSVP под правило "заполнил анкету = будет".
  - Deliverable: `POST /api/guests` and `PUT /api/guests/:token` больше не требуют и не используют `attendance`, `contactName`, `comment`; сервер нормализует каждую новую и обновленную анкету как `attendance: "attending"` для обратной совместимости с текущей схемой БД.
  - Files: `server/models/rsvp.js`, `server/services/guests.service.js`, `server/controllers/guests.controller.js`.
  - Details: оставить `contactPhone` и `guests`; неизвестные/устаревшие поля `attendance`, `contactName`, `comment` игнорировать или приводить к безопасным значениям, чтобы старые клиенты/ссылки не ломали API.
  - LOGGING REQUIREMENTS: в `GuestsService.createRsvp`, `GuestsService.updateRsvpByToken`, `GuestsService.getRsvpByToken` логировать `DEBUG` входные метаданные без ФИО и телефона, `INFO` факт create/update с `token`, `guestCount`, `durationMs`, `WARN` контролируемые ошибки валидации. Убрать из summary-функций `hasContactName` и `hasComment`.

- [x] Task 2: Синхронизировать repository и SQL-выборки с новым контрактом без разрушительной миграции.
  - Deliverable: запись RSVP больше не сохраняет пользовательские значения `contact_name` и `comment`; если колонки остаются в `server/db/schema.sql`, они считаются legacy nullable fields. `findByToken` возвращает только нужные публичному клиенту поля: `token`, `contactPhone`, `guests`, даты и при необходимости legacy `attendance: "attending"`.
  - Files: `server/repositories/guests.repository.js`, `server/db/schema.sql`.
  - Details: SQL должен остаться параметризованным через `pg`; не удалять колонки из существующей схемы без отдельной миграционной политики, чтобы не потерять уже собранные данные.
  - LOGGING REQUIREMENTS: в `GuestsRepository.createRsvp`, `GuestsRepository.updateByToken`, `GuestsRepository.findByToken` логировать `DEBUG` начало SQL-операций, `INFO` успешные create/update, `ERROR` ошибки БД с `code`, `durationMs`, без ФИО гостей, телефона, IP и user-agent.

### Phase 2: Frontend RSVP
- [x] Task 3: Убрать лишние поля и тексты из модалки анкеты.
  - Deliverable: из `public/index.html` удалены выбор присутствия, "Контактное имя", "Комментарий", блок отдельной ссылки обновления и кнопка копирования; текст заметки заменен на `Данные можно будет обновить позже`.
  - Files: `public/index.html`, `public/css/styles.css`.
  - Details: оставить поля гостей/детей и контактный телефон; удалить или безопасно оставить неиспользуемые CSS-селекторы только если они больше нигде не применяются. Проверить, что мобильная модалка не получает пустых зазоров после удаления блоков.
  - LOGGING REQUIREMENTS: runtime-логов для HTML/CSS нет; при реализации не добавлять console-логи в разметку. Если меняются JS-зависимые `data-*`, отразить это в задаче 4 и логировать там отсутствие обязательных DOM-узлов на `WARN`.

- [x] Task 4: Перевести клиентскую анкету на привязку к устройству через сохраненный token.
  - Deliverable: после первого успешного `POST` токен сохраняется в `localStorage` как устройство-привязка; при загрузке сайта `public/js/rsvp-form.js` читает сохраненный token и загружает анкету в фоновом режиме, а при открытии модалки показывает уже заполненные данные и отправляет `PUT`.
  - Files: `public/js/rsvp-form.js`, при необходимости `public/js/main.js`.
  - Details: `?rsvp=`/`?token=` оставить как legacy fallback: если старая ссылка открыта, загрузить ее, сохранить token в `localStorage`, но больше не показывать пользователю отдельную ссылку и не делать `history.replaceState` для нового token. Если сохраненный token дает 404/400, удалить его из `localStorage` и перейти в режим новой анкеты.
  - LOGGING REQUIREMENTS: логировать `DEBUG` выбор источника token (`url`, `localStorage`, `none`), начало фоновой загрузки, результат client validation; `INFO` успешную загрузку/создание/обновление с `token`, `guestCount`, `durationMs`; `WARN` недоступный `localStorage`, устаревший или невалидный token, 4xx API; `ERROR` неожиданные ошибки API. Не логировать ФИО гостей и телефон.

- [x] Task 5: Обновить клиентские helper'ы RSVP под новый payload.
  - Deliverable: `buildRsvpPayload`, `normalizeFormState`, `validateClientPayload`, `summarizePayload`, `fillForm` больше не зависят от `attendance`, `contactName`, `comment` и не обращаются к удаленным DOM-элементам.
  - Files: `public/js/rsvp-form.js`.
  - Details: payload содержит `contactPhone` и `guests`; валидация проверяет минимум одного гостя, ФИО гостей, флаг ребенка и лимит телефона. Функции, связанные с `buildEditUrl`, `renderSuccess`, `copyEditLink`, либо удалить, либо оставить только для legacy-тестов, если они реально нужны для обратной совместимости.
  - LOGGING REQUIREMENTS: `summarizePayload` должен возвращать только безопасные метаданные (`guestCount`, `hasContactPhone`), а все новые debug/info logs должны использовать этот summary вместо сырого payload.

### Phase 3: Admin View
- [x] Task 6: Убрать лишние поля из admin API и таблицы.
  - Deliverable: админка больше не показывает контактное имя, статус присутствия и комментарий; таблица содержит практичные колонки вроде `Телефон`, `Гости`, `Обновлено`. Сводка не показывает `Будут/Думают/Не смогут`, если все анкеты теперь означают присутствие.
  - Files: `server/repositories/admin.repository.js`, `server/services/admin.service.js`, `public/admin.html`, `public/js/admin.js`, `public/css/admin.css`.
  - Details: summary сохраняет `totalResponses`, `totalGuests`, `childGuests`, `totalVisits`, `visitsUpdatedAt`; если backend временно возвращает `attendance`, frontend его игнорирует. `normalizeResponse` не должен требовать `contactName`, `attendance`, `comment`.
  - LOGGING REQUIREMENTS: в `AdminRepository.listResponses` и `AdminService.listResponses/getSummary` логировать `DEBUG` начало чтения, `INFO` успешную подготовку списка/summary с aggregate counts и `durationMs`, `ERROR` ошибки БД/API без персональных данных.

### Phase 4: Tests And Docs
- [x] Task 7: Обновить тесты и документацию под новую механику.
  - Deliverable: серверные и клиентские тесты покрывают device-bound update flow: create сохраняет token на клиенте, повторная загрузка сайта читает `localStorage`, успешный fetch переводит форму в режим update, 404 очищает token, payload не содержит `attendance/contactName/comment`, админка не нормализует и не рисует удаленные поля.
  - Files: `test/server.test.js`, `test/guests.service.test.js`, `test/guests.repository.test.js`, `test/rsvp-form.test.js`, `test/admin.test.js`, `test/admin-ui.test.js`, `docs/api.md`, `docs/frontend.md`, `docs/getting-started.md` or `README.md` if they mention saved edit links/status/comment fields.
  - Details: запустить `npm test`; для визуального контроля модалки и админки использовать `npm run preview` или существующий dev/preview flow, затем проверить мобильную ширину. Документы должны говорить "Данные можно будет обновить позже" и объяснять, что обновление привязано к устройству через сохраненный браузером token.
  - LOGGING REQUIREMENTS: тесты должны проверять безопасные summary/helper outputs без ФИО и телефона; новые реализации не должны добавлять обязательные DEBUG-логи, которые ломают production при обычном `LOG_LEVEL=info`.

## Notes
- Основной механизм обновления: token остается серверным идентификатором записи, но пользователь больше не взаимодействует с отдельной ссылкой. Браузер хранит token локально и сам загружает анкету.
- Старые ссылки с `?rsvp=` желательно оставить рабочими как migration fallback, чтобы уже сохраненные ссылки не стали бесполезными.
- Приватный режим браузера, очистка `localStorage` или другое устройство создадут новую анкету. Это ожидаемое ограничение device-bound подхода без авторизации.
