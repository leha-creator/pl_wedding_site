# Свадебное приглашение «Павел и Елизавета»

Сайт-визитка (одностраничное приглашение) на свадьбу с анкетой гостя,
админ-панелью и уведомлениями в Telegram.

## Технологический стек

- **Frontend:** HTML + CSS + ванильный JavaScript (статика из `public/`)
- **Сервер:** Node.js + Express
- **База данных:** PostgreSQL (драйвер `pg`, без ORM)

## Быстрый старт

```bash
npm install                 # установка зависимостей
cp .env.example .env        # заполните переменные окружения
psql "$DATABASE_URL" -f server/db/schema.sql  # DATABASE_URL должен быть в окружении shell
npm start                   # запуск сервера на PORT (по умолчанию 3000)
```

Проверка работоспособности:

```bash
curl http://localhost:3000/api/health
# -> { "status": "ok", "database": { "status": "ok", "durationMs": 1.23 } }
```

RSVP API доступно по `/api/guests`: создание, чтение и обновление анкеты по
токену. Форматы запросов — в [API анкеты гостя](docs/api.md).
Сервер также ведёт агрегированный счётчик загрузок лендинга без хранения IP,
user-agent и истории отдельных визитов.
При заполненных `TELEGRAM_BOT_TOKEN` и `TELEGRAM_CHAT_ID` создание и обновление
RSVP отправляют best-effort уведомления организаторам в Telegram.
Закрытая админ-панель доступна по `/admin` после настройки `ADMIN_USER` и
`ADMIN_PASSWORD`; она показывает таблицу RSVP и общее число посещений.

## npm-скрипты

| Скрипт | Назначение |
|--------|------------|
| `npm start` / `npm run dev` | Запуск сервера (`dev` — с авто-перезагрузкой) |
| `npm test` | Серверные проверки на `node:test` |
| `npm run images:optimize` | Сжатие `photo_*` в responsive `webp`/`jpg` (`public/images/`) |
| `npm run preview` | Превью статики `public/` без БД (`http://localhost:4173`) |

## Переменные окружения

См. `.env.example`. Обязательные: `DATABASE_URL`; для закрытой админ-панели
также задайте `ADMIN_USER` и `ADMIN_PASSWORD`. Опциональные: `PORT`, `LOG_LEVEL`,
`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`.
Уровни логирования: `error`, `warn`, `info`, `debug`; персональные данные гостей
и admin credentials не пишутся в открытом виде.

## Структура проекта

Слоистая архитектура (Layered). Подробности — в
[`.ai-factory/ARCHITECTURE.md`](.ai-factory/ARCHITECTURE.md).

```
public/   — статика фронтенда (лендинг, админка, стили, шрифты, images, JS)
server/   — Express-приложение (routes → controllers → services → repositories)
scripts/  — оптимизация изображений, превью-сервер
```

Лендинг: одностраничное приглашение из 8 секций (обложка, приглашение, дата с
календарём, локация, тайминг, контакты, детали, анкета) в editorial-свадебном
стиле. Детали вёрстки — в [Фронтенд и вёрстка](docs/frontend.md).

---

## Документация

| Руководство | Описание |
|-------------|----------|
| [Начало работы](docs/getting-started.md) | Установка, переменные окружения, запуск, проверка, структура |
| [API анкеты гостя](docs/api.md) | Endpoint'ы RSVP, форматы запросов и ошибок |
| [Фронтенд и вёрстка](docs/frontend.md) | Секции лендинга, дизайн-система `@layer`, шрифты, изображения, JS |
| [Визуальный контроль](docs/visual-qa.md) | Превью, прогон Playwright, эталонные скриншоты |
| [Архитектура](.ai-factory/ARCHITECTURE.md) | Правила слоёв, зависимости, анти-паттерны |
