'use strict';

const defaultService = require('../services/visits.service');
const { logger } = require('../config/logger');

function createVisitCounterMiddleware(service = defaultService) {
  logger.debug('[VisitCounterMiddleware] middleware счётчика посещений подключён');

  return (req, res, next) => {
    const startedAt = process.hrtime.bigint();
    const visitContext = {
      method: req.method,
      path: req.path,
    };

    logger.debug('[VisitCounterMiddleware] запрос прошёл через счётчик посещений', visitContext);

    res.on('finish', () => {
      const context = {
        ...visitContext,
        statusCode: res.statusCode,
      };

      Promise.resolve(service.recordLandingVisit(context)).catch((err) => {
        logger.warn('[VisitCounterMiddleware] не удалось записать посещение после ответа', {
          ...context,
          durationMs: getDurationMs(startedAt),
          name: err.name,
          code: err.code,
        });
      });
    });

    next();
  };
}

function getDurationMs(startedAt) {
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
  return Math.round(durationMs * 100) / 100;
}

module.exports = { createVisitCounterMiddleware };
