# План реализации: Каркас проекта и окружение

Branch: none (git отключён)
Created: 2026-06-16

## Settings
- Testing: no
- Logging: verbose
- Docs: yes  # обязательный чекпоинт документации в /aif-implement

## Roadmap Linkage
Milestone: "Каркас проекта и окружение"
Rationale: Это первая веха дорожной карты — фундамент Express + структуры папок + окружения для всех последующих фич.

## Commit Plan
> Git отключён (`git.enabled: false`) — коммиты не создаются. Чекпоинты ниже даны как логические точки завершения этапов.
- **Этап 1** (задачи 1–2): каркас проекта и структура папок — "chore: scaffold project structure"
- **Этап 2** (задачи 3–6): окружение, логгер, БД, обработка ошибок — "feat: add config, logging, db pool, error handling"
- **Этап 3** (задачи 7–8): сборка приложения и запуск — "feat: wire express app and server entrypoint"

## Tasks

### Этап 1: Каркас
- [x] Задача 1: Инициализация Node.js проекта и зависимостей (package.json, express/pg/dotenv, npm-скрипты, .gitignore, README-заглушка)
- [x] Задача 2: Структура папок по слоям — public/ и server/{routes,controllers,services,repositories,models,middleware,db}/ (зависит от 1)
<!-- Чекпоинт этапа: задачи 1–2 -->

### Этап 2: Окружение и инфраструктура
- [x] Задача 3: Конфигурация окружения — .env.example + server/config/env.js с валидацией (зависит от 1, 2)
- [x] Задача 4: Логгер с уровнем из LOG_LEVEL + request-логгер middleware (зависит от 3)
- [x] Задача 5: Подключение к PostgreSQL — server/db/pool.js (pg.Pool) + schema.sql заглушка (зависит от 3, 4)
- [x] Задача 6: Error-handler middleware + not-found 404 (зависит от 4)
<!-- Чекпоинт этапа: задачи 3–6 -->

### Этап 3: Сборка и запуск
- [x] Задача 7: Сборка Express-приложения — server/app.js (статика, json, логгер, /api/health, обработчик ошибок) (зависит от 5, 6)
- [x] Задача 8: Точка входа server/index.js — listen(PORT), graceful shutdown, обработка фатальных ошибок (зависит от 7)
<!-- Чекпоинт этапа: задачи 7–8 -->

## Критерий готовности вехи
- `npm install` ставит зависимости, `npm start` поднимает сервер на `PORT`.
- `GET /api/health` отвечает `200 { "status": "ok" }`.
- Статика из `public/` отдаётся (открывается заглушка index.html).
- При отсутствии обязательных переменных окружения сервер падает с понятной ошибкой.
- Уровень логов управляется через `LOG_LEVEL` без правки кода.
