[Назад к README](../README.md) · [API анкеты гостя →](api.md)

# Начало работы

Руководство по запуску каркаса свадебного приглашения: установка зависимостей,
настройка окружения, старт сервера и проверка работоспособности.

## Требования

- **Node.js** ≥ 18 (проверено на v24)
- **PostgreSQL** — доступная база данных и строка подключения

## Установка

```bash
npm install
```

## Переменные окружения

Скопируйте шаблон и заполните значения:

```bash
cp .env.example .env
```

| Переменная | Обязательна | По умолчанию | Описание |
|------------|:-----------:|--------------|----------|
| `DATABASE_URL` | да | — | Строка подключения к PostgreSQL (`postgres://user:pass@host:5432/db`) |
| `PORT` | нет | `3000` | Порт HTTP-сервера (целое 1..65535) |
| `LOG_LEVEL` | нет | `info` | Уровень логов: `error`, `warn`, `info`, `debug` |
| `TELEGRAM_BOT_TOKEN` | для уведомлений | — | Токен Telegram-бота для RSVP-уведомлений |
| `TELEGRAM_CHAT_ID` | для уведомлений | — | Chat id, куда бот отправляет RSVP-уведомления |
| `ADMIN_USER` | для админки | — | Логин Basic Auth для `/admin` и `/api/admin/*` |
| `ADMIN_PASSWORD` | для админки | — | Пароль Basic Auth для `/admin` и `/api/admin/*` |

Конфигурация загружается и валидируется в `server/config/env.js`. Если обязательная
переменная не задана или значение некорректно — сервер падает с понятной ошибкой
ещё до старта (fail-fast).

Telegram-уведомления включаются только когда заполнены обе переменные:
`TELEGRAM_BOT_TOKEN` и `TELEGRAM_CHAT_ID`. Если обе пустые, интеграция отключена.
Если задана только одна из них, сервер падает до старта с понятной ошибкой
конфигурации.

## Запуск

```bash
npm start      # обычный запуск
npm run dev    # запуск с авто-перезагрузкой (node --watch)
npm test       # серверные проверки на node:test
```

При старте в лог пишется структурированная запись `сервер запущен` с портом,
окружением и уровнем логов.

## Проверка работоспособности

Health-check эндпоинт:

```bash
curl http://localhost:3000/api/health
# -> {"status":"ok","database":{"status":"ok","durationMs":1.23}}
```

Если PostgreSQL недоступна, endpoint возвращает `503`:

```bash
curl http://localhost:3000/api/health
# -> {"status":"error","database":{"status":"unavailable"},"error":"База данных временно недоступна"}
```

Лендинг отдаётся из `public/`:

```bash
curl http://localhost:3000/
# -> HTML страницы «Павел и Елизавета»
```

Для быстрого предпросмотра вёрстки без БД есть отдельный сервер статики:

```bash
npm run preview        # http://localhost:4173
```

Несуществующий путь возвращает структурированный JSON с кодом 404:

```bash
curl http://localhost:3000/api/nope
# -> {"error":"Маршрут не найден: GET /api/nope"}
```

## Проверка RSVP API

После применения `server/db/schema.sql` можно проверить API анкеты:

```bash
curl -X POST http://localhost:3000/api/guests \
  -H "content-type: application/json" \
  -d '{"contactPhone":"+7 999 000-00-00","guests":[{"fullName":"Иван Петров","isChild":false}]}'
```

Ответ содержит `token`, который frontend сохраняет в `localStorage` устройства для чтения и обновления:

```bash
curl http://localhost:3000/api/guests/<token>
curl -X PUT http://localhost:3000/api/guests/<token> \
  -H "content-type: application/json" \
  -d '{"contactPhone":"+7 999 000-00-00","guests":[{"fullName":"Иван Петров","isChild":false}]}'
```

Если Telegram-настройки заполнены, успешные `POST` и `PUT` отправляют
best-effort уведомление организаторам. Недоступность Telegram не меняет успешный
ответ RSVP API: анкета сохраняется, а ошибка уведомления пишется в безопасные
server logs.

Полная спецификация — в [API анкеты гостя](api.md).

## Проверка админ-панели

После настройки `ADMIN_USER` и `ADMIN_PASSWORD` защищённая страница доступна по
адресу:

```bash
curl -u "$ADMIN_USER:$ADMIN_PASSWORD" http://localhost:3000/admin
```

Данные для таблицы берутся из защищённых endpoint'ов:

```bash
curl -u "$ADMIN_USER:$ADMIN_PASSWORD" http://localhost:3000/api/admin/responses
curl -u "$ADMIN_USER:$ADMIN_PASSWORD" http://localhost:3000/api/admin/summary
```

## Применение схемы БД

Таблицы RSVP и гостей создаются вручную из исполняемой схемы:

```bash
psql "$DATABASE_URL" -f server/db/schema.sql
```

`psql` не читает `.env` автоматически. Перед применением схемы экспортируйте
`DATABASE_URL` в текущий shell или подставьте строку подключения явно.

Схема создаёт:

| Таблица | Назначение |
|---------|------------|
| `rsvp_responses` | RSVP-заявка с уникальным `token`, телефоном, техническим `attendance="attending"` и timestamps |
| `rsvp_guests` | Гости и дети заявки с FK, порядком отображения и обязательным именем |
| `site_visit_stats` | Singleton-счётчик успешных загрузок лендинга без IP/user-agent и истории визитов |

`updated_at` поддерживается триггерами. Токен генерируется через `pgcrypto`
(`gen_random_uuid()`), поэтому схема включает `CREATE EXTENSION IF NOT EXISTS pgcrypto`.

После запуска сервера агрегированное число загрузок лендинга доступно через:

```bash
curl http://localhost:3000/api/visits/summary
# -> {"totalVisits":42,"updatedAt":"2026-06-20T00:00:00.000Z"}
```

## Логирование и приватность

`LOG_LEVEL` принимает `error`, `warn`, `info`, `debug` (по умолчанию `info`).
Серверные логи структурированы JSON-строками и не должны содержать:

- строку подключения `DATABASE_URL`;
- admin credentials (`ADMIN_USER`, `ADMIN_PASSWORD`);
- ФИО гостей и детей в открытом виде;
- телефоны из RSVP;
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` и полный текст Telegram-сообщения;
- SQL-текст и значения параметров запросов.

DB-модуль логирует только метаданные: durationMs, количество строк, имя/код ошибки.
Health-check логирует успешную проверку БД и безопасный `503`, если подключение
недоступно.
Telegram-интеграция логирует только техническую сводку (`eventType`, `token`,
`guestCount`, `childCount`, `durationMs`, статус отправки), без ФИО и телефона.

## Структура проекта

Слоистая архитектура (Layered). Поток зависимостей строго вниз:
`routes → controllers → services → repositories → PostgreSQL`.

```
public/                  # Статика фронтенда (отдаётся Express)
├── index.html           # Лендинг: 8 секций + модалка анкеты
├── admin.html           # Защищённая таблица RSVP для организаторов
├── css/styles.css       # Дизайн-система лендинга в @layer
├── css/admin.css        # Плотная вёрстка админ-панели
├── js/main.js           # scroll-reveal, плавный скролл, параллакс, модалка
├── js/rsvp-form.js      # Клиентская RSVP-анкета
├── js/admin.js          # Клиентская таблица админки
├── fonts/               # Self-host шрифты (woff2, кириллица)
└── images/              # Оптимизированные responsive-изображения
scripts/                 # optimize-images.js (sharp), preview.js
server/
├── index.js             # Точка входа: listen(PORT), graceful shutdown
├── app.js               # Сборка приложения и middleware
├── config/
│   ├── env.js           # Загрузка и валидация окружения
│   └── logger.js        # Логгер с уровнем из LOG_LEVEL
├── middleware/
│   ├── logger.js        # request-логгер
│   ├── admin-auth.js    # Basic Auth для админки
│   ├── error-handler.js # централизованная обработка ошибок
│   ├── visit-counter.js # учёт успешных загрузок лендинга
│   └── not-found.js     # 404
├── db/
│   ├── pool.js          # pg.Pool, query(), withTransaction(), healthCheck(), close()
│   └── schema.sql       # DDL таблиц RSVP, гостей и счётчика посещений
├── models/
│   ├── rsvp.js          # JSDoc-контракт, статусы и лимиты RSVP API
│   ├── telegram-notifications.js # Контракт и formatter RSVP-уведомлений
│   └── visits.js        # Контракт агрегированного счётчика
├── routes/admin.routes.js
├── routes/guests.routes.js
├── routes/visits.routes.js
├── controllers/
├── services/            # guests, visits, admin, telegram-notifications
└── repositories/
```

Полные правила слоёв и анти-паттерны — в
[`.ai-factory/ARCHITECTURE.md`](../.ai-factory/ARCHITECTURE.md).

## See Also

- [Фронтенд и вёрстка](frontend.md) — секции лендинга, дизайн-система, шрифты, изображения
- [API анкеты гостя](api.md) — endpoint'ы RSVP и форматы запросов
- [README](../README.md) — обзор проекта и быстрый старт
- [Архитектура](../.ai-factory/ARCHITECTURE.md) — правила слоёв и зависимости
