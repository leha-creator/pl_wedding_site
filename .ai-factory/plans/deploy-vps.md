# План реализации: деплой проекта на VPS

Branch: current
Created: 2026-06-22

## Settings
- Testing: yes
- Logging: standard
- Docs: yes

## Roadmap Linkage
Milestone: "Деплой"
Rationale: План закрывает размещение приложения и БД на удаленном VPS, настройку окружения, reverse proxy и проверку работоспособности.

## Tasks

### Phase 1: Подготовка артефактов
- [x] Task 1: Создать инструкцию деплоя в `docs/deployment.md`: описать требования VPS, переменные окружения, PostgreSQL, systemd, nginx, проверку и обновление. Logging requirements: указать, где смотреть `journalctl -u pavel-elizabeth`, `nginx` logs и health-check; секреты не публиковать.
- [x] Task 2: Проверить локальный проект перед публикацией через `npm test`, чтобы на сервер ушло состояние без очевидных регрессий. Logging requirements: сохранить в итоговом сообщении только статус проверки, без персональных данных и секретов.

### Phase 2: Настройка VPS
- [x] Task 3: Подключиться к VPS из `.env`, установить системные зависимости `nodejs`, `npm`, `postgresql`, `nginx`, `rsync`, создать системного пользователя и рабочие каталоги `/opt/pavel-elizabeth/current`, `/opt/pavel-elizabeth/shared`. Logging requirements: при ошибках фиксировать имя шага и команду без вывода паролей.
- [x] Task 4: Создать локальную PostgreSQL-базу и пользователя приложения, применить `server/db/schema.sql`. Logging requirements: проверять подключение через `psql`/health-check, не выводить пароль БД.

### Phase 3: Публикация приложения
- [x] Task 5: Загрузить проект на сервер без `.env`, `.git`, `node_modules` и QA-скриншотов, установить production-зависимости, создать server `.env` с `DATABASE_URL`, `PORT`, `LOG_LEVEL`, `ADMIN_USER`, `ADMIN_PASSWORD`. Logging requirements: проверить `npm start` через systemd logs, секреты не логировать.
- [x] Task 6: Настроить `pavel-elizabeth.service` и nginx reverse proxy на порт `3000`, открыть HTTP-доступ и перезапустить сервисы. Logging requirements: проверять `systemctl status`, `nginx -t`, `curl /api/health`.

### Phase 4: Проверка результата
- [x] Task 7: Проверить публичный лендинг, `/api/health`, защищенность `/admin` без credentials и доступность админки с Basic Auth. Logging requirements: в итоговом отчете указать URL, HTTP-статусы и команды диагностики, без admin password.

## Deployment Result
- URL: `http://161.104.18.167/`
- Health-check: `http://161.104.18.167/api/health`
- Systemd: `pavel-elizabeth` active
- Nginx: active
- PostgreSQL: active
- Admin credentials: stored on the VPS at `/root/pavel-elizabeth-admin.txt`
- Swap: `/swapfile` 1 GB enabled

## Commit Plan
- Один commit после завершения документации и плана: `docs: add vps deployment guide`.
