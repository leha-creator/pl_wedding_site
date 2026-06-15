'use strict';

/**
 * Сборка Express-приложения.
 *
 * Здесь подключаются middleware и маршруты в правильном порядке:
 *   1. request-логгер
 *   2. парсер JSON-тела
 *   3. статика фронтенда (public/)
 *   4. инфраструктурный маршрут /api/health
 *   5. доменные маршруты API (добавляются в последующих фичах)
 *   6. not-found (404)
 *   7. error-handler (последним)
 *
 * Сам сервер здесь НЕ слушает порт — этим занимается server/index.js.
 * Это разделяет конфигурацию приложения и его запуск (удобно для тестов).
 */

const path = require('path');
const express = require('express');

const { requestLogger } = require('./middleware/logger');
const { notFound } = require('./middleware/not-found');
const { errorHandler } = require('./middleware/error-handler');
const { logger } = require('./config/logger');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

/**
 * Создаёт и конфигурирует экземпляр Express-приложения.
 * @returns {import('express').Express}
 */
function createApp() {
  const app = express();

  // 1. Логирование запросов
  app.use(requestLogger);

  // 2. Разбор JSON-тела с разумным лимитом размера
  app.use(express.json({ limit: '100kb' }));

  // 3. Статика фронтенда
  app.use(express.static(PUBLIC_DIR));

  // 4. Health-check (инфраструктурный эндпоинт)
  app.get('/api/health', (req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  // 5. Доменные маршруты API — подключаются здесь в последующих фичах:
  //    app.use('/api/guests', require('./routes/guests.routes'));

  // 6. Необработанный путь -> 404
  app.use(notFound);

  // 7. Централизованная обработка ошибок (строго последним)
  app.use(errorHandler);

  logger.debug('Express-приложение сконфигурировано', { publicDir: PUBLIC_DIR });
  return app;
}

module.exports = { createApp };
