'use strict';

const defaultRepository = require('../repositories/admin.repository');
const defaultVisitsService = require('./visits.service');
const { logger } = require('../config/logger');

/**
 * @param {{ listResponses: () => Promise<Array<object>>, getResponseStats: () => Promise<object> }} [repository]
 * @param {{ getVisitSummary: () => Promise<object> }} [visitsService]
 */
function createAdminService(repository = defaultRepository, visitsService = defaultVisitsService) {
  return {
    listResponses: () => listResponses(repository),
    getSummary: () => getSummary(repository, visitsService),
  };
}

async function listResponses(repository) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[AdminService.listResponses] получение списка RSVP начато');

  try {
    const responses = await repository.listResponses();
    const normalized = responses.map(normalizeAdminResponse);

    logger.info('[AdminService.listResponses] список RSVP подготовлен', {
      responseCount: normalized.length,
      totalGuestCount: normalized.reduce((sum, response) => sum + response.guests.length, 0),
      durationMs: getDurationMs(startedAt),
    });
    return normalized;
  } catch (err) {
    logServiceError('[AdminService.listResponses]', err, startedAt);
    throw err;
  }
}

async function getSummary(repository, visitsService) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[AdminService.getSummary] получение сводки админки начато');

  try {
    const [responseStats, visitSummary] = await Promise.all([
      repository.getResponseStats(),
      visitsService.getVisitSummary(),
    ]);
    const summary = {
      totalVisits: Number(visitSummary.totalVisits || 0),
      visitsUpdatedAt: visitSummary.updatedAt ?? null,
      ...responseStats,
    };

    logger.info('[AdminService.getSummary] сводка админки подготовлена', {
      totalVisits: summary.totalVisits,
      totalResponses: summary.totalResponses,
      totalGuests: summary.totalGuests,
      childGuests: summary.childGuests,
      durationMs: getDurationMs(startedAt),
    });
    return summary;
  } catch (err) {
    logServiceError('[AdminService.getSummary]', err, startedAt);
    throw err;
  }
}

function normalizeAdminResponse(response) {
  return {
    id: Number(response.id),
    token: String(response.token),
    contactPhone: response.contactPhone ?? null,
    guests: Array.isArray(response.guests) ? response.guests.map(normalizeAdminGuest) : [],
    createdAt: response.createdAt,
    updatedAt: response.updatedAt,
  };
}

function normalizeAdminGuest(guest) {
  return {
    id: Number(guest.id),
    rsvpId: Number(guest.rsvpId),
    displayOrder: Number(guest.displayOrder),
    fullName: String(guest.fullName),
    isChild: guest.isChild === true,
    createdAt: guest.createdAt,
    updatedAt: guest.updatedAt,
  };
}

function logServiceError(scope, err, startedAt) {
  const status = err.status || err.statusCode;
  const meta = {
    status,
    name: err.name,
    durationMs: getDurationMs(startedAt),
  };

  if (status && status < 500) {
    logger.warn(`${scope} контролируемая ошибка`, meta);
    return;
  }

  logger.error(`${scope} неожиданная ошибка`, {
    ...meta,
    code: err.code,
  });
}

function getDurationMs(startedAt) {
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
  return Math.round(durationMs * 100) / 100;
}

const defaultService = createAdminService();

module.exports = {
  createAdminService,
  listResponses: defaultService.listResponses,
  getSummary: defaultService.getSummary,
};
