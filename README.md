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
npm start                   # запуск сервера на PORT (по умолчанию 3000)
```

Проверка работоспособности:

```bash
curl http://localhost:3000/api/health   # -> { "status": "ok" }
```

## Переменные окружения

См. `.env.example`. Обязательные: `DATABASE_URL`. Опциональные: `PORT`, `LOG_LEVEL`.

## Структура проекта

Слоистая архитектура (Layered). Подробности — в
[`.ai-factory/ARCHITECTURE.md`](.ai-factory/ARCHITECTURE.md).

```
public/   — статика фронтенда
server/   — Express-приложение (routes → controllers → services → repositories)
```

---

## Документация

| Руководство | Описание |
|-------------|----------|
| [Начало работы](docs/getting-started.md) | Установка, переменные окружения, запуск, проверка, структура |
| [Архитектура](.ai-factory/ARCHITECTURE.md) | Правила слоёв, зависимости, анти-паттерны |
