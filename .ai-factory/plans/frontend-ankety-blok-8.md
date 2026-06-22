# План реализации: Фронтенд анкеты (блок 8)

Branch: none (создание веток отключено — `git.create_branches: false`, работаем в `master`)
Created: 2026-06-20

## Settings
- Testing: yes  # добавить focused tests для клиентских helper'ов и ручной visual/API QA
- Logging: verbose  # DEBUG/INFO/WARN/ERROR в клиентском RSVP-модуле через существующий `LOG_LEVEL`
- Docs: yes  # обязательный чекпоинт документации в /aif-implement, изменения через /aif-docs

## Roadmap Linkage
Milestone: "Фронтенд анкеты (блок 8)"
Rationale: Это первая незавершённая веха roadmap после готового RSVP API; нужно превратить каркас модального окна в рабочую анкету с созданием, чтением и обновлением данных по сохранённой ссылке.

## Контекст
Backend RSVP API уже реализован и задокументирован: `POST /api/guests`, `GET /api/guests/:token`, `PUT /api/guests/:token`. Ответы используют поля `attendance`, `contactName`, `contactPhone`, `comment`, `guests[]`, `token`, timestamps; сервер валидирует минимум одного гостя и лимиты из `server/models/rsvp.js`.

Во frontend сейчас уже есть блок `#rsvp`, готовый shell модального окна `<dialog id="rsvp-modal">`, базовые стили `.modal*`/`.guest-row`/`.field*` и JS для открытия/закрытия в `public/js/main.js`. Разметка пока каркасная: один disabled input, disabled-кнопки добавления/отправки, без полей `attendance`, `contactName`, `contactPhone`, `comment`, без controls для детей, без submit/API-логики и восстановления по token.

## Границы вехи (scope)
- **В этой вехе:** полноценная модалка анкеты, динамические гости/дети, валидация на клиенте, create/update через API, загрузка существующей анкеты по token из URL, сохранённая ссылка для редактирования, понятные состояния loading/success/error.
- **Вне вехи:** Telegram-уведомления, учёт посещений, админ-панель, экспорт Excel, изменение DB-схемы RSVP.
- **Архитектурное правило:** frontend остаётся vanilla HTML/CSS/JS; backend-слои не обходить и не дублировать серверную бизнес-валидацию на клиенте как единственный источник истины.

## Commit Plan
> Git включён, ветка `master` (ветки не создаются). Чекпоинты — точки коммитов на `master`.
- **Этап 1** (задачи 1-3): UI и состояние формы RSVP — `feat(frontend): build rsvp form interactions`
- **Этап 2** (задачи 4-7): API-интеграция, тесты и документация — `feat(frontend): connect rsvp form to api`

## Tasks

### Этап 1: UI формы и клиентское состояние

- [x] Задача 1: Расширить существующий markup модального окна анкеты в `public/index.html` под реальные поля RSVP.

  Deliverable:
  - Переиспользовать текущий `<dialog id="rsvp-modal">`, `.modal__inner`, `.modal__guests`, `.guest-row`, `.field` и кнопку открытия `[data-open-rsvp]`; не пересобирать модалку с нуля.
  - Убрать disabled-состояние каркасных controls и расширить форму полями `attendance` (`attending` / `declined`), `contactName`, `contactPhone`, `comment`.
  - Оставить обязательный список гостей с первым гостем по умолчанию.
  - Добавить controls для признака ребёнка (`isChild`) у каждого гостя и удаления дополнительных строк.
  - Добавить контейнеры для inline validation errors, общего submit-status и блока сохранённой ссылки после успешной отправки.
  - Подключить новый frontend script после `main.js`, например `public/js/rsvp-form.js`, не ломая существующие scroll/reveal interactions.

  Files:
  - `public/index.html`
  - `public/js/rsvp-form.js`

  Logging requirements:
  - Runtime-логов в HTML нет.
  - В data-атрибутах предусмотреть стабильные селекторы для JS-логов (`data-rsvp-form`, `data-rsvp-status`, `data-guest-list`).
  - Не выводить ФИО гостей в console или DOM-status кроме самих пользовательских полей формы.

- [x] Задача 2: Доработать стили модалки, полей, ошибок и адаптивных controls в `public/css/styles.css`.

  Deliverable:
  - Сохранить текущую визуальную систему (`@layer`, цвета, шрифты, compact mobile-first layout).
  - Добавить стили для radio/segmented attendance, checkbox/toggle ребёнка, guest-row actions, error/success/loading states.
  - Обеспечить стабильные размеры кнопок и строк, чтобы добавление/удаление гостей не вызывало резких layout shifts.
  - Проверить, что тексты кнопок и ошибок не вылезают за контейнер на 375-430px.

  Files:
  - `public/css/styles.css`

  Logging requirements:
  - Runtime-логов в CSS нет.
  - Визуальные состояния должны соответствовать JS-state классам (`is-loading`, `is-error`, `is-success`) без необходимости логировать персональные данные.

- [x] Задача 3: Реализовать клиентское состояние формы и динамический список гостей в `public/js/rsvp-form.js`.

  Deliverable:
  - Инициализировать форму после `DOMContentLoaded`, включить поля и submit controls.
  - Добавлять/удалять guest rows, сохранять минимум одного гостя, перенумеровывать `legend`/labels.
  - Собрать pure helpers для `normalizeFormState`, `buildRsvpPayload`, `validateClientPayload`, `getTokenFromUrl`, чтобы их можно было покрыть `node:test` без browser DOM.
  - Клиентская валидация должна повторять UX-часть серверных правил: непустое имя гостя, лимиты 120/32/1000 символов, минимум один гость, boolean `isChild`.

  Files:
  - `public/js/rsvp-form.js`
  - `public/index.html`

  Dependencies:
  - Depends on Task 1.

  Logging requirements:
  - DEBUG: старт инициализации RSVP-модуля, добавление/удаление строк, результат валидации с `guestCount`, `hasContactPhone`, `hasComment`.
  - WARN: клиентская валидация не прошла, только количество ошибок и имена полей без ФИО.
  - ERROR: неожиданные ошибки инициализации с `name`/`message`.
  - Формат: `[RsvpForm.method] message {meta}` через клиентский logger или локальный logger с тем же `LOG_LEVEL`.

### Этап 2: API-интеграция, восстановление и проверка

- [x] Задача 4: Подключить create/update/load сценарии к существующему `/api/guests`.

  Deliverable:
  - `POST /api/guests` для новой анкеты, `PUT /api/guests/:token` для редактирования уже сохранённой.
  - При наличии token в URL (`?rsvp=<token>` или `?token=<token>`) выполнить `GET /api/guests/:token`, заполнить форму и открыть/подготовить режим редактирования.
  - После успешного создания показать гостю ссылку для редактирования на текущую страницу с token-параметром; сохранить token в `localStorage` как удобный fallback.
  - Обработать `400/404/500`, network errors и повторный submit без дублей.

  Files:
  - `public/js/rsvp-form.js`
  - `public/index.html`
  - `docs/api.md` только если фактический URL-параметр редактирования нужно зафиксировать рядом с API-сценариями.

  Dependencies:
  - Depends on Task 3.

  Logging requirements:
  - DEBUG: начало/конец API-вызовов с endpoint type (`create`, `load`, `update`), `guestCount`, `hasToken`, `durationMs`.
  - INFO: успешное создание/обновление с token и количеством гостей, без ФИО.
  - WARN: ожидаемые API-ошибки `400/404` с кодом статуса и безопасным сообщением.
  - ERROR: network/неожиданные ошибки с `name`, `status`, `durationMs`, без payload с персональными данными.

- [x] Задача 5: Улучшить UX модалки: состояния отправки, успеха, ошибок, доступность и закрытие.

  Deliverable:
  - Блокировать submit во время запроса, показывать понятный loading label и не терять введённые данные при ошибке.
  - Показывать success-state с текстом о возможности вернуться по ссылке, кнопкой копирования ссылки и безопасным fallback, если Clipboard API недоступен.
  - Добавить `aria-live` для статусов, связать ошибки с полями через `aria-describedby`, сохранить клавиатурную доступность dialog.
  - При закрытии/повторном открытии сохранять режим: новая анкета или редактирование найденного token.

  Files:
  - `public/index.html`
  - `public/css/styles.css`
  - `public/js/rsvp-form.js`

  Dependencies:
  - Depends on Task 4.

  Logging requirements:
  - DEBUG: переходы state machine (`idle`, `loading`, `success`, `error`, `editing`) с безопасными метаданными.
  - INFO: успешное копирование ссылки или fallback-показ ссылки.
  - WARN: Clipboard API недоступен или copy failed, без персональных данных.

- [x] Задача 6: Добавить тесты для клиентских pure helpers и не сломать существующие server tests.

  Deliverable:
  - Добавить `test/rsvp-form.test.js` на `node:test` для `buildRsvpPayload`, `validateClientPayload`, token parsing и лимитов полей.
  - Экспортировать helper'ы из `public/js/rsvp-form.js` только в CommonJS/test environment через безопасный guard, не влияя на browser runtime.
  - Проверить, что `npm test` проходит вместе с существующими `test/server.test.js`, `test/guests.service.test.js`, `test/guests.repository.test.js`.
  - Добавить тест на отсутствие ФИО в debug/error meta, если logger helper возвращает sanitised meta.

  Files:
  - `public/js/rsvp-form.js`
  - `test/rsvp-form.test.js`
  - `package.json` только если нужен новый script; новые зависимости не добавлять без необходимости.

  Dependencies:
  - Depends on Task 3 and Task 4.

  Logging requirements:
  - Тесты не должны печатать console output.
  - Проверять только безопасные logging meta: `guestCount`, flags, status, duration; не snapshot'ить ФИО гостей.

- [x] Задача 7: Провести visual/API QA и обновить документацию frontend-вехи.

  Deliverable:
  - Запустить `npm test`.
  - Запустить локальный сервер (`npm start` с реальной/тестовой PostgreSQL) или `npm run preview` для визуальной части; для API-сценариев нужен Express + DB.
  - Проверить mobile 375/390/430px и desktop 1280px: открытие модалки, длинные имена, несколько гостей, ребёнок, declined status, ошибки сервера, success link.
  - Обновить `docs/frontend.md` и при необходимости `docs/visual-qa.md` описанием готового блока 8 и QA-сценариев.
  - Обновить `AGENTS.md` только если появятся новые ключевые файлы (`public/js/rsvp-form.js`, `test/rsvp-form.test.js`).

  Files:
  - `docs/frontend.md`
  - `docs/visual-qa.md`
  - `AGENTS.md`
  - `public/js/rsvp-form.js`
  - `test/rsvp-form.test.js`

  Dependencies:
  - Depends on Task 5 and Task 6.

  Logging requirements:
  - Новых runtime-логов в docs нет.
  - В документации зафиксировать, что клиентские и серверные логи не должны содержать ФИО гостей, телефоны или полный payload анкеты.

## Критерий готовности вехи
- Гость может открыть модалку, добавить/удалить взрослых и детей, выбрать статус присутствия и отправить анкету.
- После создания гость получает ссылку для последующего редактирования, а открытие страницы с token загружает сохранённые данные и обновляет их через `PUT`.
- Клиент показывает понятные состояния загрузки, успеха и ошибок, не теряет введённые данные при сбое.
- UI блока 8 и модалки выглядит аккуратно на мобильных ширинах и desktop, без переполнений текста и incoherent overlaps.
- `npm test` проходит, включая новые тесты frontend helper'ов.
- Документация frontend/visual QA отражает рабочую анкету и сценарии проверки.
