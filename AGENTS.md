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
├── package.json            # Зависимости и npm-скрипты (start, dev, images:optimize, preview)
├── .env.example            # Шаблон переменных окружения
├── scripts/                # Вспомогательные скрипты
│   ├── optimize-images.js  # sharp: responsive webp/jpg из photo_* в public/images
│   └── preview.js          # Статический сервер public/ для визуального контроля (без БД)
├── public/                 # Статика фронтенда (отдаётся Express)
│   ├── index.html          # Лендинг: 8 секций, модалка анкеты (каркас)
│   ├── css/styles.css      # Дизайн-система в @layer (tokens/base/layout/components/sections)
│   ├── js/main.js          # scroll-reveal, плавный скролл, параллакс, модалка
│   ├── fonts/              # Self-host шрифты (Cormorant Garamond, PT Serif; woff2, кириллица)
│   └── images/             # Оптимизированные responsive-изображения (480/768/1280)
├── server/                 # Express-приложение (слоистая архитектура)
│   ├── index.js            # Точка входа: listen(PORT), graceful shutdown
│   ├── app.js              # Сборка приложения и middleware
│   ├── config/             # env.js (валидация окружения), logger.js
│   ├── db/                 # pool.js (pg.Pool), schema.sql
│   ├── middleware/         # logger, error-handler, not-found
│   ├── routes/ controllers/ services/ repositories/ models/  # слои (заполняются по фичам)
├── .ai-factory/            # Контекст AI Factory (конфиг, описание, правила)
├── .mcp.json               # Конфигурация MCP-серверов
└── .claude/                # Скиллы и агенты Claude Code
```

> Каркас слоёв (`routes/controllers/services/repositories/models`) создан, но
> доменные модули наполняются в последующих фичах согласно
> `.ai-factory/ARCHITECTURE.md`.

## Ключевые точки входа

| Файл | Назначение |
|------|------------|
| server/index.js | Точка входа сервера (listen, graceful shutdown) |
| server/app.js | Сборка Express-приложения и middleware |
| server/config/env.js | Загрузка и валидация переменных окружения |
| server/db/pool.js | Пул подключений PostgreSQL (`pg.Pool`) |
| public/index.html | Лендинг-приглашение (8 секций + модалка анкеты) |
| public/css/styles.css | Дизайн-система и вёрстка (CSS `@layer`) |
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
