# Деплой на Ubuntu VPS

Инструкция рассчитана на VPS Ubuntu 26.04 LTS с 1 vCPU, 1 GB RAM и 20 GB disk.
Приложение запускается как systemd-сервис на `127.0.0.1:3000`, PostgreSQL стоит
на том же сервере, nginx принимает публичный HTTP-трафик на 80 порту.

## Схема

- Код проекта: `/opt/pavel-elizabeth/current`
- Секреты окружения: `/opt/pavel-elizabeth/shared/.env`
- Runtime-пользователь: `pavel-elizabeth`
- Node.js app: `npm start`
- Systemd unit: `/etc/systemd/system/pavel-elizabeth.service`
- Nginx site: `/etc/nginx/sites-available/pavel-elizabeth`
- PostgreSQL database: `pavel_elizabeth`

## Переменные окружения

На сервере файл `/opt/pavel-elizabeth/shared/.env` должен содержать:

```bash
NODE_ENV=production
PORT=3000
LOG_LEVEL=info
DATABASE_URL=postgres://pavel_elizabeth:<db-password>@127.0.0.1:5432/pavel_elizabeth
ADMIN_USER=<admin-user>
ADMIN_PASSWORD=<admin-password>
```

`DATABASE_URL`, `ADMIN_USER` и `ADMIN_PASSWORD` обязательны для production.
Секреты не коммитятся и не должны попадать в shell history, логи или документацию.

## Первичная настройка сервера

Подключитесь к серверу по SSH и установите системные зависимости:

```bash
sudo apt update
sudo apt install -y nodejs npm postgresql postgresql-contrib nginx rsync tar
```

Создайте пользователя приложения и каталоги:

```bash
sudo useradd --system --home /opt/pavel-elizabeth --shell /usr/sbin/nologin pavel-elizabeth
sudo mkdir -p /opt/pavel-elizabeth/current /opt/pavel-elizabeth/shared
sudo chown -R pavel-elizabeth:pavel-elizabeth /opt/pavel-elizabeth
```

Для VPS с 1 GB RAM рекомендуется включить swap 1 GB:

```bash
sudo fallocate -l 1G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo "/swapfile none swap sw 0 0" | sudo tee -a /etc/fstab
```

Создайте БД и пользователя PostgreSQL. Подставьте свой пароль вместо
`<db-password>`:

```bash
sudo -u postgres psql
```

```sql
CREATE USER pavel_elizabeth WITH PASSWORD '<db-password>';
CREATE DATABASE pavel_elizabeth OWNER pavel_elizabeth;
\q
```

Создайте `/opt/pavel-elizabeth/shared/.env` с переменными из раздела выше:

```bash
sudo install -o pavel-elizabeth -g pavel-elizabeth -m 600 /dev/null /opt/pavel-elizabeth/shared/.env
sudo nano /opt/pavel-elizabeth/shared/.env
```

Если credentials генерируются автоматическим deploy-скриптом, admin-доступ можно
посмотреть на сервере только под `root`:

```bash
sudo cat /root/pavel-elizabeth-admin.txt
```

## Загрузка проекта

С локальной машины загрузите проект на сервер, исключая локальные секреты,
зависимости и тяжелые QA-артефакты:

```bash
rsync -az --delete \
  --exclude ".git" \
  --exclude ".env" \
  --exclude "node_modules" \
  --exclude "docs/qa" \
  ./ <ssh-user>@<server-host>:/opt/pavel-elizabeth/current/
```

На сервере выставьте владельца и установите production-зависимости:

```bash
sudo chown -R pavel-elizabeth:pavel-elizabeth /opt/pavel-elizabeth/current
cd /opt/pavel-elizabeth/current
sudo -u pavel-elizabeth npm ci --omit=dev
```

Примените схему БД:

```bash
set -a
. /opt/pavel-elizabeth/shared/.env
set +a
psql "$DATABASE_URL" -f /opt/pavel-elizabeth/current/server/db/schema.sql
```

## Systemd

Создайте `/etc/systemd/system/pavel-elizabeth.service`:

```ini
[Unit]
Description=Pavel and Elizabeth wedding invitation
After=network.target postgresql.service
Wants=postgresql.service

[Service]
Type=simple
User=pavel-elizabeth
Group=pavel-elizabeth
WorkingDirectory=/opt/pavel-elizabeth/current
EnvironmentFile=/opt/pavel-elizabeth/shared/.env
ExecStart=/usr/bin/npm start
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

Запустите сервис:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now pavel-elizabeth
sudo systemctl status pavel-elizabeth --no-pager
```

Проверка локального health-check:

```bash
curl http://127.0.0.1:3000/api/health
```

## Nginx

Создайте `/etc/nginx/sites-available/pavel-elizabeth`:

```nginx
server {
    listen 80;
    server_name _;

    client_max_body_size 1m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Включите сайт:

```bash
sudo ln -sfn /etc/nginx/sites-available/pavel-elizabeth /etc/nginx/sites-enabled/pavel-elizabeth
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

Если включен firewall:

```bash
sudo ufw allow OpenSSH
sudo ufw allow "Nginx Full"
sudo ufw status
```

## Проверка

```bash
curl -i http://<server-host>/
curl -i http://<server-host>/api/health
curl -i http://<server-host>/admin
```

Ожидаемо:

- `/` возвращает `200 OK`.
- `/api/health` возвращает JSON со `status: "ok"` и `database.status: "ok"`.
- `/admin` без Basic Auth возвращает `401 Unauthorized`.
- `/admin` с корректными `ADMIN_USER`/`ADMIN_PASSWORD` возвращает HTML админки.

## Обновление проекта

Повторите загрузку через `rsync`, затем на сервере:

```bash
cd /opt/pavel-elizabeth/current
sudo -u pavel-elizabeth npm ci --omit=dev
set -a
. /opt/pavel-elizabeth/shared/.env
set +a
psql "$DATABASE_URL" -f /opt/pavel-elizabeth/current/server/db/schema.sql
sudo systemctl restart pavel-elizabeth
curl http://127.0.0.1:3000/api/health
```

## Диагностика

Логи приложения:

```bash
sudo journalctl -u pavel-elizabeth -n 100 --no-pager
sudo journalctl -u pavel-elizabeth -f
```

Статус сервисов:

```bash
sudo systemctl status pavel-elizabeth --no-pager
sudo systemctl status nginx --no-pager
sudo systemctl status postgresql --no-pager
```

Проверка nginx:

```bash
sudo nginx -t
sudo tail -n 100 /var/log/nginx/error.log
```

Проверка PostgreSQL:

```bash
sudo -u postgres psql -c "\l"
psql "$DATABASE_URL" -c "SELECT COUNT(*) FROM rsvp_responses;"
```

## HTTPS после привязки домена

Когда домен будет указывать на VPS, замените `server_name _;` на домен и
выпустите сертификат:

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d example.com
```
