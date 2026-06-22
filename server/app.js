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
const { createVisitCounterMiddleware } = require('./middleware/visit-counter');
const { createAdminAuthMiddleware } = require('./middleware/admin-auth');
const { notFound } = require('./middleware/not-found');
const { errorHandler } = require('./middleware/error-handler');
const { logger } = require('./config/logger');
const defaultDb = require('./db/pool');
const { createAdminRouter } = require('./routes/admin.routes');
const { createGuestsRouter } = require('./routes/guests.routes');
const { createVisitsRouter } = require('./routes/visits.routes');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const ADMIN_HTML = path.join(PUBLIC_DIR, 'admin.html');

/**
 * Создаёт и конфигурирует экземпляр Express-приложения.
 * @param {{
 *   db?: { healthCheck: () => Promise<boolean|{ ok: true, durationMs?: number }> },
 *   adminService?: object,
 *   adminAuth?: { username?: string|null, password?: string|null, realm?: string },
 *   adminAuthMiddleware?: import('express').RequestHandler,
 *   guestsService?: object,
 *   visitsService?: object,
 * }} [options]
 * @returns {import('express').Express}
 */
function createApp(options = {}) {
  const app = express();
  const db = options.db || defaultDb;
  const adminAuthMiddleware = options.adminAuthMiddleware || createAdminAuthMiddleware(options.adminAuth);

  // 1. Логирование запросов
  app.use(requestLogger);

  // 2. Разбор JSON-тела с разумным лимитом размера
  app.use(express.json({ limit: '100kb' }));

  // 3. Учёт успешных загрузок лендинга
  app.use(createVisitCounterMiddleware(options.visitsService));

  // 4. Защищённая HTML-страница админки до общей статики
  app.get(['/admin', '/admin.html'], adminAuthMiddleware, (req, res, next) => {
    const startedAt = process.hrtime.bigint();
    logger.debug('[AdminPage.serve] отдача admin HTML начата', {
      method: req.method,
      path: req.originalUrl,
    });

    res.sendFile(ADMIN_HTML, (err) => {
      if (err) {
        logger.error('[AdminPage.serve] ошибка отдачи admin HTML', {
          name: err.name,
          code: err.code,
          durationMs: getDurationMs(startedAt),
        });
        next(err);
        return;
      }

      logger.info('[AdminPage.serve] admin HTML отдан', {
        status: res.statusCode,
        durationMs: getDurationMs(startedAt),
      });
    });
  });

  // 5. Статика фронтенда
  app.use(express.static(PUBLIC_DIR));

  // 6. Health-check (инфраструктурный эндпоинт)
  app.get('/api/health', async (req, res) => {
    const startedAt = process.hrtime.bigint();
    logger.debug('[HealthController.check] проверка состояния начата');

    try {
      const dbHealth = await db.healthCheck();
      const durationMs = normalizeDuration(dbHealth, startedAt);

      logger.info('[HealthController.check] проверка состояния успешна', { durationMs });
      res.status(200).json({
        status: 'ok',
        database: {
          status: 'ok',
          durationMs,
        },
      });
    } catch (err) {
      const durationMs = getDurationMs(startedAt);
      logger.warn('[HealthController.check] база данных недоступна', {
        durationMs,
        name: err.name,
        code: err.code,
      });
      res.status(503).json({
        status: 'error',
        database: {
          status: 'unavailable',
        },
        error: 'База данных временно недоступна',
      });
    }
  });

  // 7. Доменные маршруты API
  app.use('/api/guests', createGuestsRouter({ service: options.guestsService }));
  app.use('/api/visits', createVisitsRouter({ service: options.visitsService }));
  app.use(
    '/api/admin',
    adminAuthMiddleware,
    createAdminRouter({ service: options.adminService }),
  );

  // 8. Необработанный путь -> 404
  app.use(notFound);

  // 9. Централизованная обработка ошибок (строго последним)
  app.use(errorHandler);

  logger.debug('Express-приложение сконфигурировано', { publicDir: PUBLIC_DIR });
  return app;
}

/**
 * @param {boolean|{ durationMs?: number }} dbHealth
 * @param {bigint} fallbackStartedAt
 * @returns {number}
 */
function normalizeDuration(dbHealth, fallbackStartedAt) {
  if (dbHealth && typeof dbHealth === 'object' && Number.isFinite(dbHealth.durationMs)) {
    return dbHealth.durationMs;
  }
  return getDurationMs(fallbackStartedAt);
}

/**
 * @param {bigint} startedAt
 * @returns {number}
 */
function getDurationMs(startedAt) {
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
  return Math.round(durationMs * 100) / 100;
}

module.exports = { createApp };
