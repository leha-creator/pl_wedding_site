'use strict';

const defaultService = require('../services/visits.service');
const { logger } = require('../config/logger');

function createVisitsController(service = defaultService) {
  return {
    getSummary: createHandler((req) => getVisitSummary(service, req)),
  };
}

async function getVisitSummary(service, req) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[VisitsController.getSummary] HTTP получение сводки посещений начато', {
    method: req.method,
    path: req.originalUrl,
  });

  const summary = await service.getVisitSummary();
  logger.info('[VisitsController.getSummary] HTTP получение сводки посещений завершено', {
    status: 200,
    totalVisits: summary.totalVisits,
    durationMs: getDurationMs(startedAt),
  });

  return { status: 200, body: summary };
}

function createHandler(action) {
  return async (req, res, next) => {
    try {
      const result = await action(req);
      res.status(result.status).json(result.body);
    } catch (err) {
      if ((err.status || err.statusCode || 500) < 500) {
        logger.warn('[VisitsController] контролируемая HTTP ошибка счётчика посещений', {
          method: req.method,
          path: req.originalUrl,
          status: err.status || err.statusCode,
          message: err.message,
        });
      }
      next(err);
    }
  };
}

function getDurationMs(startedAt) {
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
  return Math.round(durationMs * 100) / 100;
}

module.exports = { createVisitsController };
