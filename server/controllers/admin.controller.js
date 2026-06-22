'use strict';

const defaultService = require('../services/admin.service');
const { logger } = require('../config/logger');

function createAdminController(service = defaultService) {
  return {
    listResponses: createHandler((req) => listResponses(service, req)),
    getSummary: createHandler((req) => getSummary(service, req)),
  };
}

async function listResponses(service, req) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[AdminController.listResponses] HTTP получение RSVP для админки начато', {
    method: req.method,
    path: req.originalUrl,
  });

  const responses = await service.listResponses();
  logger.info('[AdminController.listResponses] HTTP получение RSVP для админки завершено', {
    status: 200,
    responseCount: responses.length,
    durationMs: getDurationMs(startedAt),
  });
  return { status: 200, body: { responses } };
}

async function getSummary(service, req) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[AdminController.getSummary] HTTP получение сводки админки начато', {
    method: req.method,
    path: req.originalUrl,
  });

  const summary = await service.getSummary();
  logger.info('[AdminController.getSummary] HTTP получение сводки админки завершено', {
    status: 200,
    totalVisits: summary.totalVisits,
    totalResponses: summary.totalResponses,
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
        logger.warn('[AdminController] контролируемая HTTP ошибка админки', {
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

module.exports = { createAdminController };
