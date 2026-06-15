# Архитектура: Layered Architecture (слоистая)

## Обзор

Серверная часть приглашения построена по слоистой архитектуре — самому простому
паттерну разделения ответственности. Каждый слой зависит только от слоя ниже:
HTTP-обработка отделена от бизнес-логики, а бизнес-логика — от доступа к данным.
Этого достаточно для небольшого приложения с одной сущностью (анкета гостя) и
простыми CRUD-операциями. Фронтенд — статические HTML/CSS/JS, которые сервер
Express отдаёт как статику.

## Обоснование выбора

- **Тип проекта:** сайт-визитка (одностраничное приглашение) + небольшое REST API
- **Стек:** HTML/CSS/JS (frontend), Node.js + Express (server), PostgreSQL (`pg`)
- **Ключевой фактор:** один разработчик, простой домен, низкая нагрузка, по сути
  CRUD над одной таблицей гостей — слоистая архитектура даёт максимум скорости
  и минимум накладных расходов.

## Структура папок

```
pavel-elizabeth/
├── public/                      # Статика фронтенда (отдаётся Express)
│   ├── index.html               # Лендинг с блоками 1–8
│   ├── css/
│   │   └── styles.css
│   ├── js/
│   │   ├── main.js              # Логика страницы (календарь, плавный скролл)
│   │   └── guest-form.js        # Модальное окно анкеты, вызовы API
│   └── images/                  # Оптимизированные изображения
│
├── server/
│   ├── index.js                 # Точка входа: создаёт app, подключает статику, слушает PORT
│   ├── app.js                   # Сборка Express-приложения и middleware
│   ├── routes/                  # Слой представления: определения маршрутов
│   │   └── guests.routes.js     # /api/guests ...
│   ├── controllers/             # Обработка req/res, валидация входа
│   │   └── guests.controller.js
│   ├── services/                # Бизнес-логика (правила анкеты)
│   │   └── guests.service.js
│   ├── repositories/            # Доступ к данным: SQL-запросы через pg
│   │   └── guests.repository.js
│   ├── models/                  # Структуры/DTO данных (без логики)
│   │   └── guest.js
│   ├── middleware/              # Кросс-срезы: обработка ошибок, логирование
│   │   ├── error-handler.js
│   │   └── logger.js
│   └── db/
│       ├── pool.js              # pg.Pool из DATABASE_URL
│       └── schema.sql           # DDL таблиц
│
├── .ai-factory/                 # Контекст AI Factory
└── .mcp.json                    # MCP-серверы
```

## Правила зависимостей

```
Routes → Controllers → Services → Repositories → PostgreSQL
            ↓                ↓
        middleware         models
```

- ✅ Поток зависимостей строго вниз: `routes → controllers → services → repositories`.
- ✅ `models` (структуры данных) используются совместно сервисами и репозиториями.
- ✅ `middleware` подключается маршрутами/приложением, но не вызывает сервисы напрямую.
- ❌ Пропуск слоёв: контроллер не обращается к репозиторию напрямую, минуя сервис.
- ❌ Зависимости вверх: сервис не импортирует контроллер, репозиторий не импортирует сервис.

## Взаимодействие слоёв

- **Routes** объявляют URL и HTTP-методы, делегируют в контроллеры.
- **Controllers** разбирают и валидируют вход, вызывают один-два метода сервиса,
  форматируют ответ (JSON). Никакой бизнес-логики.
- **Services** содержат правила анкеты (например, минимум один гость, лимиты длины),
  оркестрируют вызовы репозитория.
- **Repositories** выполняют параметризованные SQL-запросы через `pg.Pool`,
  возвращают данные в виде моделей/простых объектов.

## Ключевые принципы

1. **Строго нисходящие зависимости:** каждый слой зависит только от слоя ниже;
   пропуск слоёв и импорты вверх запрещены.
2. **Тонкие контроллеры:** контроллер валидирует вход, вызывает сервис, отдаёт ответ.
   Любые `if/else` по доменному состоянию и расчёты — в сервис.
3. **Stateless-сервисы:** сервисы не хранят состояние запроса, всё передаётся параметрами.
4. **Безопасность БД:** только параметризованные запросы `pg` (`$1, $2, …`).
5. **Конфигурация через окружение:** `DATABASE_URL`, `PORT`, `LOG_LEVEL` — не хардкодить.

## Примеры кода

### Репозиторий (доступ к данным через pg)

```javascript
// server/repositories/guests.repository.js
const { pool } = require('../db/pool');

async function createRsvp({ token, attending, guests }) {
  const result = await pool.query(
    `INSERT INTO rsvp (token, attending, guests, updated_at)
     VALUES ($1, $2, $3, NOW())
     RETURNING id, token, attending, guests`,
    [token, attending, JSON.stringify(guests)]
  );
  return result.rows[0];
}

async function findByToken(token) {
  const result = await pool.query(
    `SELECT id, token, attending, guests FROM rsvp WHERE token = $1`,
    [token]
  );
  return result.rows[0] ?? null;
}

module.exports = { createRsvp, findByToken };
```

### Контроллер → сервис (без логики в контроллере)

```javascript
// server/controllers/guests.controller.js
const guestsService = require('../services/guests.service');

async function submitRsvp(req, res, next) {
  try {
    const { attending, guests } = req.body;            // вход
    const saved = await guestsService.saveRsvp({ attending, guests });
    res.status(201).json(saved);                        // форматирование ответа
  } catch (err) {
    next(err);                                          // в error-handler middleware
  }
}

module.exports = { submitRsvp };
```

```javascript
// server/services/guests.service.js — бизнес-правила здесь
const repo = require('../repositories/guests.repository');
const crypto = require('crypto');

async function saveRsvp({ attending, guests }) {
  if (!Array.isArray(guests) || guests.length === 0) {
    const err = new Error('Укажите хотя бы одного гостя');
    err.status = 400;
    throw err;
  }
  const token = crypto.randomUUID();                    // ссылка для обновления позже
  return repo.createRsvp({ token, attending, guests });
}

module.exports = { saveRsvp };
```

## Анти-паттерны

- ❌ **God Controller:** контроллер с бизнес-логикой, SQL и форматированием в одном методе.
- ❌ **Бизнес-логика в routes/middleware:** правила анкеты в обработчике маршрута или middleware.
- ❌ **Пропуск слоёв:** контроллер вызывает репозиторий напрямую.
- ❌ **Зависимости вверх:** сервис импортирует контроллер.
- ❌ **Конкатенация SQL:** сборка запроса строкой вместо параметров `$1, $2` (риск инъекций).
```
