# AGENTS.md

> Карта проекта для AI-агентов и новых разработчиков. Поддерживайте файл в
> актуальном состоянии при существенных изменениях структуры. Раздел
> «Документация» ведётся командой `/aif-docs`.

## Обзор проекта

Сайт-визитка (одностраничное приглашение) на свадьбу Павла и Елизаветы с анкетой
гостя, данные которой сохраняются и могут быть обновлены позже. Подробности — в
`.ai-factory/DESCRIPTION.md`.

## Технологический стек

- **Язык / Frontend:** HTML + CSS + ванильный JavaScript
- **Сервер:** Node.js + Express
- **База данных:** PostgreSQL (драйвер `pg`, без ORM)
- **Интеграции:** Telegram Bot API для RSVP-уведомлений

## Структура проекта

```
pavel-elizabeth/
├── project.md              # Исходное ТЗ (описание блоков сайта)
├── reference.png           # Основной дизайн-референс
├── reference_2.png         # Дополнительный референс
├── photo_1.jpg             # Фон обложки (блок 1)
├── photo_2.jpg             # Фото перед блоком «Контакты»
├── photo_3.jpg             # Фото перед блоком «Детали»
├── photo_4.jpg             # Доп. фото
├── photo_place.PNG         # Фото локации (геокупол)
├── package.json            # Зависимости и npm-скрипты (start, dev, test, images:optimize, preview)
├── .env.example            # Шаблон переменных окружения
├── scripts/                # Вспомогательные скрипты
│   ├── optimize-images.js  # sharp: responsive webp/jpg из photo_* в public/images
│   └── preview.js          # Статический сервер public/ для визуального контроля (без БД)
├── public/                 # Статика фронтенда (отдаётся Express)
│   ├── index.html          # Лендинг: 8 секций, модалка анкеты
│   ├── admin.html          # Защищённая админ-страница с таблицей RSVP
│   ├── css/styles.css      # Дизайн-система в @layer (tokens/base/layout/components/sections)
│   ├── css/admin.css       # Плотная вёрстка админ-панели
│   ├── js/main.js          # scroll-reveal, плавный скролл, параллакс, модалка
│   ├── js/rsvp-form.js     # Клиентская логика анкеты: гости/дети, API, ссылка редактирования
│   ├── js/admin.js         # Клиентская логика таблицы ответов админки
│   ├── fonts/              # Self-host шрифты (Cormorant Garamond, PT Serif; woff2, кириллица)
│   └── images/             # Оптимизированные responsive-изображения (480/768/1280)
├── server/                 # Express-приложение (слоистая архитектура)
│   ├── index.js            # Точка входа: listen(PORT), graceful shutdown
│   ├── app.js              # Сборка приложения и middleware
│   ├── config/             # env.js (валидация окружения), logger.js
│   ├── db/                 # pool.js (pg.Pool, transactions), schema.sql (RSVP + visits DDL)
│   ├── middleware/         # logger, admin-auth, error-handler, not-found, visit-counter
│   ├── models/             # rsvp.js, visits.js, telegram-notifications.js (JSDoc-контракты)
│   ├── routes/             # guests.routes.js, visits.routes.js, admin.routes.js
│   ├── controllers/        # HTTP-слой RSVP, счётчика посещений и админки
│   ├── services/           # бизнес-операции RSVP, учёта посещений, админки и Telegram-уведомлений
│   ├── repositories/       # SQL через pg для RSVP, visits и admin read-only выборок
├── test/                   # Серверные тесты node:test
├── .ai-factory/            # Контекст AI Factory (конфиг, описание, правила)
├── .mcp.json               # Конфигурация MCP-серверов
└── .claude/                # Скиллы и агенты Claude Code
```

> RSVP API реализован по слоистой схеме
> `routes → controllers → services → repositories → PostgreSQL`; модельный
> контракт и лимиты живут в `server/models/rsvp.js`.

## Ключевые точки входа

| Файл | Назначение |
|------|------------|
| server/index.js | Точка входа сервера (listen, graceful shutdown) |
| server/app.js | Сборка Express-приложения и middleware |
| server/config/env.js | Загрузка и валидация переменных окружения |
| server/db/pool.js | Пул PostgreSQL, query, транзакции, healthCheck |
| server/db/schema.sql | DDL таблиц RSVP, гостей и агрегированного счётчика посещений |
| server/models/rsvp.js | Контракт модели RSVP, статусы и лимиты |
| server/models/visits.js | Контракт модели счётчика посещений, singleton id и trackable paths |
| server/models/telegram-notifications.js | Контракт и formatter Telegram RSVP-уведомлений |
| server/routes/guests.routes.js | Маршруты RSVP API (`POST/GET/PUT /api/guests`) |
| server/routes/visits.routes.js | Маршрут счётчика посещений (`GET /api/visits/summary`) |
| server/routes/admin.routes.js | Защищённые маршруты админки (`GET /api/admin/responses`, `GET /api/admin/summary`) |
| server/controllers/guests.controller.js | HTTP-контроллер анкеты гостя |
| server/controllers/visits.controller.js | HTTP-контроллер сводки посещений |
| server/controllers/admin.controller.js | HTTP-контроллер read-only admin API |
| server/services/guests.service.js | Валидация, нормализация и бизнес-операции RSVP |
| server/services/visits.service.js | Правила учёта посещений лендинга и чтение summary |
| server/services/admin.service.js | Сборка списка RSVP и агрегатов для админки |
| server/services/telegram-notifications.service.js | Best-effort отправка RSVP-уведомлений в Telegram Bot API |
| server/repositories/guests.repository.js | Доступ к RSVP-таблицам через параметризованный `pg` |
| server/repositories/visits.repository.js | Доступ к агрегированному счётчику посещений через параметризованный `pg` |
| server/repositories/admin.repository.js | Read-only выборки RSVP и агрегатов для админки через параметризованный `pg` |
| server/middleware/admin-auth.js | Basic Auth middleware для `/admin` и `/api/admin/*` |
| server/middleware/visit-counter.js | Middleware записи успешных загрузок лендинга после ответа |
| test/server.test.js | Интеграционные серверные тесты `node:test` |
| test/admin.test.js | Тесты admin auth, admin API, service/repository админки |
| test/guests.service.test.js | Unit-тесты сервиса RSVP |
| test/guests.repository.test.js | Unit-тесты repository RSVP |
| test/visits.service.test.js | Unit-тесты сервиса счётчика посещений |
| test/visits.repository.test.js | Unit-тесты repository счётчика посещений |
| test/telegram-notifications.service.test.js | Unit-тесты сервиса Telegram-уведомлений |
| test/rsvp-form.test.js | Unit-тесты helper'ов клиентской RSVP-формы |
| test/admin-ui.test.js | Unit-тесты helper'ов клиентской админки |
| public/index.html | Лендинг-приглашение (8 секций + модалка анкеты) |
| public/admin.html | Защищённая админ-страница с таблицей ответов |
| public/css/styles.css | Дизайн-система и вёрстка (CSS `@layer`) |
| public/css/admin.css | Стили админ-панели |
| public/js/main.js | Общие взаимодействия страницы: reveal, scroll, parallax, dialog open/close |
| public/js/rsvp-form.js | Клиентская анкета: динамические гости/дети, create/load/update `/api/guests` |
| public/js/admin.js | Клиентская таблица RSVP, summary и helper'ы форматирования |
| scripts/optimize-images.js | Оптимизация изображений (`npm run images:optimize`) |
| scripts/preview.js | Превью статики для QA (`npm run preview`) |
| project.md | Техническое задание: содержание и блоки сайта |
| .ai-factory/DESCRIPTION.md | Спецификация проекта и стек |
| .ai-factory/ARCHITECTURE.md | Архитектурные правила и структура папок |
| .mcp.json | MCP-серверы (postgres, filesystem, github и др.) |

## Документация

| Документ | Путь | Описание |
|----------|------|----------|
| README | README.md | Лендинг-страница проекта |
| Начало работы | docs/getting-started.md | Установка, окружение, запуск, проверка, структура |
| API анкеты гостя | docs/api.md | Endpoint'ы RSVP, форматы запросов и ошибок |
| Фронтенд и вёрстка | docs/frontend.md | Секции лендинга, дизайн-система @layer, шрифты, изображения, JS |
| Визуальный контроль | docs/visual-qa.md | Превью, прогон Playwright, эталонные скриншоты, сверка с reference |

## AI-контекстные файлы

| Файл | Назначение |
|------|------------|
| AGENTS.md | Карта проекта для AI-агентов |
| .ai-factory/DESCRIPTION.md | Описание проекта и стек |
| .ai-factory/ARCHITECTURE.md | Архитектурные правила (Layered Architecture) |
| .ai-factory/rules/base.md | Базовые конвенции кода |

## Правила для агентов

- Разбивайте составные shell-команды на отдельные шаги, не объединяйте их через `&&`.
  - Неверно: `git checkout main && git pull`
  - Верно: сначала `git checkout main`, затем `git pull origin main`
- Git включён (`git.enabled: true`), но автосоздание веток отключено
  (`git.create_branches: false`) — работа идёт в текущей ветке.
- Для SQL используйте только параметризованные запросы `pg` — без конкатенации строк.
