[← Начало работы](getting-started.md) · [Назад к README](../README.md) · [Фронтенд и вёрстка →](frontend.md)

# API анкеты гостя

RSVP API работает под префиксом `/api/guests` и сохраняет анкеты в PostgreSQL через слои
`routes → controllers → services → repositories`. Если анкета отправлена, это означает, что гости будут на торжестве; отдельный выбор присутствия больше не используется. Ответы возвращаются в JSON, ошибки — в формате `{ "error": "<сообщение>" }`.

## Endpoint'ы

| Метод | Путь | Назначение |
|-------|------|------------|
| `POST` | `/api/guests` | Создать RSVP и получить `token` |
| `GET` | `/api/guests/:token` | Получить сохранённую анкету по токену |
| `PUT` | `/api/guests/:token` | Обновить телефон и список гостей по токену |
| `GET` | `/api/visits/summary` | Получить агрегированное число загрузок лендинга |
| `GET` | `/api/admin/responses` | Получить список RSVP для админ-панели (Basic Auth) |
| `GET` | `/api/admin/summary` | Получить сводку RSVP и посещений для админ-панели (Basic Auth) |

## Формат RSVP

```json
{
  "contactPhone": "+7 999 000-00-00",
  "guests": [
    { "fullName": "Иван Петров", "isChild": false },
    { "fullName": "Мария Петрова", "isChild": true }
  ]
}
```

| Поле | Тип | Правила |
|------|-----|---------|
| `contactPhone` | string/null | Опционально, до 32 символов |
| `guests` | array | Минимум один гость; `fullName` обязателен, `isChild` — boolean |

`attendance` технически сохраняется как `"attending"` для совместимости с текущей схемой БД. Устаревшие поля `attendance`, `contactName` и `comment` в новых запросах не нужны.

Если заполнены `TELEGRAM_BOT_TOKEN` и `TELEGRAM_CHAT_ID`, успешные создание и
обновление RSVP инициируют best-effort уведомление в Telegram для организаторов.
Доступность Telegram не влияет на публичный ответ API: анкета уже сохранена, а
сбой уведомления логируется отдельно.

## Создание

```bash
curl -X POST http://localhost:3000/api/guests \
  -H "content-type: application/json" \
  -d '{"contactPhone":"+7 999 000-00-00","guests":[{"fullName":"Иван Петров","isChild":false}]}'
```

Успешный ответ:

```json
{
  "id": 1,
  "token": "123e4567-e89b-42d3-a456-426614174000",
  "attendance": "attending",
  "contactPhone": "+7 999 000-00-00",
  "guests": [
    {
      "id": 1,
      "rsvpId": 1,
      "displayOrder": 1,
      "fullName": "Иван Петров",
      "isChild": false,
      "createdAt": "2026-06-19T00:00:00.000Z",
      "updatedAt": "2026-06-19T00:00:00.000Z"
    }
  ],
  "createdAt": "2026-06-19T00:00:00.000Z",
  "updatedAt": "2026-06-19T00:00:00.000Z"
}
```

## Чтение И Обновление

```bash
curl http://localhost:3000/api/guests/123e4567-e89b-42d3-a456-426614174000
```

```bash
curl -X PUT http://localhost:3000/api/guests/123e4567-e89b-42d3-a456-426614174000 \
  -H "content-type: application/json" \
  -d '{"contactPhone":"+7 999 000-00-00","guests":[{"fullName":"Иван Петров","isChild":false}]}'
```

Публичный frontend сохраняет `token` в `localStorage` устройства. При повторной загрузке сайта или открытии анкеты с того же браузера `public/js/rsvp-form.js` загружает сохранённую анкету через `GET /api/guests/:token` и отправляет изменения через `PUT /api/guests/:token`. Старые ссылки `?rsvp=<token>` и `?token=<token>` поддерживаются как fallback: при открытии такой ссылки token сохраняется на текущем устройстве.

Telegram-уведомления отправляются после успешного сохранения в PostgreSQL. Если
Telegram API вернул ошибку или сеть временно недоступна, `POST`/`PUT` всё равно
возвращают успешный RSVP-ответ, а server logs содержат только безопасную
техническую причину сбоя.

## Ошибки

| Статус | Когда возникает |
|--------|-----------------|
| `400` | Некорректный JSON/body, пустой список гостей, превышение лимитов, неверный token |
| `404` | Анкета с указанным token не найдена |
| `500` | Неожиданная серверная ошибка; клиенту возвращается общее сообщение |

Логи управляются через `LOG_LEVEL`. В логах пишутся технические метаданные
(`token`, `eventType`, `guestCount`, `childCount`, `durationMs`, HTTP-статусы),
но не ФИО гостей, телефоны, полный payload анкеты, `TELEGRAM_BOT_TOKEN`,
`TELEGRAM_CHAT_ID` и полный текст Telegram-сообщения.

## Учёт Посещений

Сервер считает успешные загрузки главной страницы (`GET /` и `GET /index.html`) после отдачи HTML. API-запросы, изображения, CSS, JS, шрифты и неизвестные маршруты не увеличивают счётчик.

```bash
curl http://localhost:3000/api/visits/summary
```

```json
{
  "totalVisits": 42,
  "updatedAt": "2026-06-20T00:00:00.000Z"
}
```

## Админ-Панель

HTML-страница `/admin` и API `/api/admin/*` защищены Basic Auth. Логин и пароль берутся из `ADMIN_USER` и `ADMIN_PASSWORD`.

```bash
curl -u "$ADMIN_USER:$ADMIN_PASSWORD" http://localhost:3000/api/admin/responses
```

Ответ `/api/admin/responses`:

```json
{
  "responses": [
    {
      "id": 1,
      "token": "123e4567-e89b-42d3-a456-426614174000",
      "contactPhone": "+7 999 000-00-00",
      "guests": [
        { "id": 1, "rsvpId": 1, "displayOrder": 1, "fullName": "Иван Петров", "isChild": false }
      ],
      "createdAt": "2026-06-19T00:00:00.000Z",
      "updatedAt": "2026-06-20T00:00:00.000Z"
    }
  ]
}
```

```bash
curl -u "$ADMIN_USER:$ADMIN_PASSWORD" http://localhost:3000/api/admin/summary
```

Ответ `/api/admin/summary`:

```json
{
  "totalVisits": 42,
  "visitsUpdatedAt": "2026-06-20T00:00:00.000Z",
  "totalResponses": 3,
  "totalGuests": 5,
  "childGuests": 2
}
```

Серверные логи админки содержат технические метаданные (`rowCount`, `durationMs`, агрегаты и HTTP-статусы), но не пароль, ФИО и телефоны.

## See Also

- [Начало работы](getting-started.md) — запуск сервера и применение схемы БД
- [Фронтенд и вёрстка](frontend.md) — блок 8 и модальное окно анкеты
- [Архитектура](../.ai-factory/ARCHITECTURE.md) — правила слоёв и зависимости
