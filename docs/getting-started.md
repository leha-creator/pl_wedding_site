[Назад к README](../README.md) · [Фронтенд и вёрстка →](frontend.md)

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

Конфигурация загружается и валидируется в `server/config/env.js`. Если обязательная
переменная не задана или значение некорректно — сервер падает с понятной ошибкой
ещё до старта (fail-fast).

> Будущие фичи (Telegram-уведомления, админка) добавят переменные
> `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, доступы админки — см. `.env.example`.

## Запуск

```bash
npm start      # обычный запуск
npm run dev    # запуск с авто-перезагрузкой (node --watch)
```

При старте в лог пишется структурированная запись `сервер запущен` с портом,
окружением и уровнем логов.

## Проверка работоспособности

Health-check эндпоинт:

```bash
curl http://localhost:3000/api/health
# -> {"status":"ok"}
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

## Применение схемы БД

Таблицы создаются вручную из заглушки схемы (реальные таблицы добавляются в
последующих фичах):

```bash
psql "$DATABASE_URL" -f server/db/schema.sql
```

## Структура проекта

Слоистая архитектура (Layered). Поток зависимостей строго вниз:
`routes → controllers → services → repositories → PostgreSQL`.

```
public/                  # Статика фронтенда (отдаётся Express)
├── index.html           # Лендинг: 8 секций + модалка анкеты (каркас)
├── css/styles.css       # Дизайн-система в @layer
├── js/main.js           # scroll-reveal, плавный скролл, параллакс, модалка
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
│   ├── error-handler.js # централизованная обработка ошибок
│   └── not-found.js     # 404
├── db/
│   ├── pool.js          # pg.Pool, query(), healthCheck(), close()
│   └── schema.sql       # DDL (заглушка)
└── routes/ controllers/ services/ repositories/ models/   # слои (наполняются по фичам)
```

Полные правила слоёв и анти-паттерны — в
[`.ai-factory/ARCHITECTURE.md`](../.ai-factory/ARCHITECTURE.md).

## See Also

- [Фронтенд и вёрстка](frontend.md) — секции лендинга, дизайн-система, шрифты, изображения
- [README](../README.md) — обзор проекта и быстрый старт
- [Архитектура](../.ai-factory/ARCHITECTURE.md) — правила слоёв и зависимости
