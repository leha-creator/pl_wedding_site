'use strict';

const defaultService = require('../services/guests.service');
const { logger } = require('../config/logger');

function createGuestsController(service = defaultService) {
  return {
    create: createHandler((req) => createRsvp(service, req)),
    getByToken: createHandler((req) => getRsvpByToken(service, req)),
    updateByToken: createHandler((req) => updateRsvpByToken(service, req)),
  };
}

async function createRsvp(service, req) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[GuestsController.create] HTTP создание RSVP начато', {
    method: req.method,
    path: req.originalUrl,
    guestCount: getGuestCount(req.body),
  });

  const rsvp = await service.createRsvp(req.body);
  logger.info('[GuestsController.create] HTTP создание RSVP завершено', {
    status: 201,
    token: rsvp.token,
    guestCount: rsvp.guests.length,
    durationMs: getDurationMs(startedAt),
  });
  return { status: 201, body: rsvp };
}

async function getRsvpByToken(service, req) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[GuestsController.getByToken] HTTP получение RSVP начато', {
    method: req.method,
    path: req.originalUrl,
    token: req.params.token,
  });

  const rsvp = await service.getRsvpByToken(req.params.token);
  logger.info('[GuestsController.getByToken] HTTP получение RSVP завершено', {
    status: 200,
    token: rsvp.token,
    guestCount: rsvp.guests.length,
    durationMs: getDurationMs(startedAt),
  });
  return { status: 200, body: rsvp };
}

async function updateRsvpByToken(service, req) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[GuestsController.updateByToken] HTTP обновление RSVP начато', {
    method: req.method,
    path: req.originalUrl,
    token: req.params.token,
    guestCount: getGuestCount(req.body),
  });

  const rsvp = await service.updateRsvpByToken(req.params.token, req.body);
  logger.info('[GuestsController.updateByToken] HTTP обновление RSVP завершено', {
    status: 200,
    token: rsvp.token,
    guestCount: rsvp.guests.length,
    durationMs: getDurationMs(startedAt),
  });
  return { status: 200, body: rsvp };
}

function createHandler(action) {
  return async (req, res, next) => {
    try {
      const result = await action(req);
      res.status(result.status).json(result.body);
    } catch (err) {
      if ((err.status || err.statusCode || 500) < 500) {
        logger.warn('[GuestsController] контролируемая HTTP ошибка RSVP', {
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

function getGuestCount(body) {
  return body && Array.isArray(body.guests) ? body.guests.length : undefined;
}

function getDurationMs(startedAt) {
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
  return Math.round(durationMs * 100) / 100;
}

module.exports = { createGuestsController };
