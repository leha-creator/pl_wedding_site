'use strict';

const {
  isTrackableVisitPath,
} = require('../models/visits');
const defaultRepository = require('../repositories/visits.repository');
const { logger } = require('../config/logger');

/**
 * @param {{ incrementTotal: () => Promise<object>, getSummary: () => Promise<object> }} [repository]
 * @returns {{
 *   recordLandingVisit: (context: { method?: string, path?: string, statusCode?: number }) => Promise<object>,
 *   getVisitSummary: () => Promise<object>,
 * }}
 */
function createVisitsService(repository = defaultRepository) {
  return {
    recordLandingVisit: (context) => recordLandingVisit(repository, context),
    getVisitSummary: () => getVisitSummary(repository),
  };
}

/**
 * @param {{ incrementTotal: () => Promise<object> }} repository
 * @param {{ method?: string, path?: string, statusCode?: number }} context
 * @returns {Promise<{ tracked: boolean, reason?: string, summary?: object }>}
 */
async function recordLandingVisit(repository, context = {}) {
  const startedAt = process.hrtime.bigint();
  const normalized = normalizeVisitContext(context);
  const decision = getTrackingDecision(normalized);

  logger.debug('[VisitsService.recordLandingVisit] обработка посещения начата', {
    ...normalized,
    trackable: decision.trackable,
    reason: decision.reason,
  });

  if (!decision.trackable) {
    logger.debug('[VisitsService.recordLandingVisit] посещение пропущено', {
      ...normalized,
      reason: decision.reason,
      durationMs: getDurationMs(startedAt),
    });
    return { tracked: false, reason: decision.reason };
  }

  try {
    const summary = await repository.incrementTotal();
    logger.info('[VisitsService.recordLandingVisit] посещение записано', {
      totalVisits: summary.totalVisits,
      durationMs: getDurationMs(startedAt),
    });
    return { tracked: true, summary };
  } catch (err) {
    logger.error('[VisitsService.recordLandingVisit] ошибка записи посещения', {
      durationMs: getDurationMs(startedAt),
      name: err.name,
      code: err.code,
    });
    throw err;
  }
}

/**
 * @param {{ getSummary: () => Promise<object> }} repository
 * @returns {Promise<object>}
 */
async function getVisitSummary(repository) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[VisitsService.getVisitSummary] получение сводки посещений начато');

  try {
    const summary = await repository.getSummary();
    logger.debug('[VisitsService.getVisitSummary] сводка посещений получена', {
      totalVisits: summary.totalVisits,
      durationMs: getDurationMs(startedAt),
    });
    return summary;
  } catch (err) {
    logger.error('[VisitsService.getVisitSummary] ошибка получения сводки посещений', {
      durationMs: getDurationMs(startedAt),
      name: err.name,
      code: err.code,
    });
    throw err;
  }
}

function normalizeVisitContext(context) {
  return {
    method: typeof context.method === 'string' ? context.method.toUpperCase() : '',
    path: typeof context.path === 'string' ? context.path : '',
    statusCode: Number.isInteger(context.statusCode) ? context.statusCode : 0,
  };
}

function getTrackingDecision(context) {
  if (context.method !== 'GET') {
    return { trackable: false, reason: 'method' };
  }
  if (!isTrackableVisitPath(context.path)) {
    return { trackable: false, reason: 'path' };
  }
  if (context.statusCode < 200 || context.statusCode >= 400) {
    return { trackable: false, reason: 'status' };
  }
  return { trackable: true };
}

function getDurationMs(startedAt) {
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
  return Math.round(durationMs * 100) / 100;
}

const defaultService = createVisitsService();

module.exports = {
  createVisitsService,
  recordLandingVisit: defaultService.recordLandingVisit,
  getVisitSummary: defaultService.getVisitSummary,
};
