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
│   ├── admin.html               # Защищённая страница таблицы RSVP
│   ├── css/
│   │   ├── styles.css
│   │   └── admin.css
│   ├── js/
│   │   ├── main.js              # Логика страницы (календарь, плавный скролл)
│   │   ├── rsvp-form.js         # Модальное окно анкеты, гости/дети, вызовы API
│   │   └── admin.js             # Таблица ответов и summary админки
│   └── images/                  # Оптимизированные изображения
│
├── server/
│   ├── index.js                 # Точка входа: создаёт app, подключает статику, слушает PORT
│   ├── app.js                   # Сборка Express-приложения и middleware
│   ├── routes/                  # Слой представления: определения маршрутов
│   │   ├── admin.routes.js      # /api/admin/responses, /api/admin/summary
│   │   ├── guests.routes.js     # /api/guests ...
│   │   └── visits.routes.js     # /api/visits/summary
│   ├── controllers/             # Обработка req/res, валидация входа
│   │   ├── admin.controller.js
│   │   ├── guests.controller.js
│   │   └── visits.controller.js
│   ├── services/                # Бизнес-логика (анкета, посещения, уведомления)
│   │   ├── admin.service.js
│   │   ├── guests.service.js
│   │   ├── telegram-notifications.service.js
│   │   └── visits.service.js
│   ├── repositories/            # Доступ к данным: SQL-запросы через pg
│   │   ├── admin.repository.js
│   │   ├── guests.repository.js
│   │   └── visits.repository.js
│   ├── models/                  # Структуры/DTO данных (без логики)
│   │   ├── rsvp.js              # JSDoc-контракт, статусы и лимиты RSVP
│   │   ├── telegram-notifications.js # Контракт и formatter RSVP-уведомлений
│   │   └── visits.js            # Контракт агрегированного счётчика посещений
│   ├── middleware/              # Кросс-срезы: обработка ошибок, логирование
│   │   ├── admin-auth.js
│   │   ├── error-handler.js
│   │   ├── logger.js
│   │   └── visit-counter.js
│   └── db/
│       ├── pool.js              # pg.Pool, query(), withTransaction(), healthCheck()
│       └── schema.sql           # DDL таблиц rsvp_responses/rsvp_guests/site_visit_stats
│
├── test/                        # Тесты node:test (сервер + pure helper'ы frontend)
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
- ✅ `middleware` подключается приложением для кросс-срезов. Если middleware должен вызвать сервис (например, счётчик посещений), он делает это через dependency injection и не содержит SQL/бизнес-правил.
- ✅ Админка использует тот же слой `routes → controllers → services → repositories`; `admin-auth` защищает HTML `/admin` и маршруты `/api/admin/*` до доступа к данным.
- ❌ Пропуск слоёв: контроллер не обращается к репозиторию напрямую, минуя сервис.
- ❌ Зависимости вверх: сервис не импортирует контроллер, репозиторий не импортирует сервис.

## Взаимодействие слоёв

- **Routes** объявляют URL и HTTP-методы, делегируют в контроллеры.
- **Controllers** разбирают и валидируют вход, вызывают один-два метода сервиса,
  форматируют ответ (JSON). Никакой бизнес-логики.
- **Services** содержат правила домена (например, минимум один гость, лимиты длины,
  какие HTTP-запросы считаются посещениями лендинга),
  оркестрируют вызовы репозитория и best-effort внешние интеграции вроде
  Telegram-уведомлений.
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
6. **Внешние уведомления не ломают доменную операцию:** сбой Telegram после
   успешного сохранения RSVP логируется как безопасный side effect, но не меняет
   HTTP-ответ гостю.

## Примеры кода

### Репозиторий (доступ к данным через pg)

```javascript
// server/repositories/guests.repository.js
const db = require('../db/pool');

async function createRsvp({ attendance, contactName, guests }) {
  return db.withTransaction(async (tx) => {
    const response = await tx.query(
      `INSERT INTO rsvp_responses (attendance, contact_name)
       VALUES ($1, $2)
       RETURNING id, token, attendance`,
      [attendance, contactName]
    );

    const rsvp = response.rows[0];
    for (const guest of guests) {
      await tx.query(
        `INSERT INTO rsvp_guests (rsvp_id, display_order, full_name, is_child)
         VALUES ($1, $2, $3, $4)`,
        [rsvp.id, guest.displayOrder, guest.fullName, guest.isChild]
      );
    }

    return rsvp;
  });
}

async function findByToken(token) {
  const result = await db.query(
    `SELECT id, token, attendance FROM rsvp_responses WHERE token = $1`,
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

async function saveRsvp({ attendance, contactName, guests }) {
  if (!Array.isArray(guests) || guests.length === 0) {
    const err = new Error('Укажите хотя бы одного гостя');
    err.status = 400;
    throw err;
  }
  return repo.createRsvp({ attendance, contactName, guests });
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
