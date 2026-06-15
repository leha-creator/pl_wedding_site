'use strict';

/**
 * Request-логгер middleware.
 *
 * Логирует входящий запрос (метод, путь) на уровне debug и итог обработки
 * (статус, длительность) на уровне info. Персональные данные тела запроса
 * не логируются — только метаданные маршрута.
 */

const { logger } = require('../config/logger');

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
function requestLogger(req, res, next) {
  const startedAt = process.hrtime.bigint();

  logger.debug('запрос принят', { method: req.method, path: req.originalUrl });

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    logger.info('запрос обработан', {
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
    });
  });

  next();
}

module.exports = { requestLogger };
