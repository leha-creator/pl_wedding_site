'use strict';

const defaultDb = require('../db/pool');
const { VISIT_STATS_SINGLETON_ID } = require('../models/visits');
const { logger } = require('../config/logger');

/**
 * @param {{
 *   query: (text: string, params?: Array<unknown>) => Promise<import('pg').QueryResult>,
 * }} [db]
 */
function createVisitsRepository(db = defaultDb) {
  return {
    incrementTotal: () => incrementTotal(db),
    getSummary: () => getSummary(db),
  };
}

/**
 * @param {object} db
 * @returns {Promise<{ totalVisits: number, updatedAt: Date|string|null }>}
 */
async function incrementTotal(db) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[VisitsRepository.incrementTotal] инкремент счётчика посещений начат', {
    statsId: VISIT_STATS_SINGLETON_ID,
  });

  try {
    const result = await db.query(
      `WITH ensured AS (
         INSERT INTO site_visit_stats (id, total_count)
         VALUES ($1, 0)
         ON CONFLICT (id) DO NOTHING
       )
       UPDATE site_visit_stats
       SET total_count = total_count + 1
       WHERE id = $1
       RETURNING total_count, updated_at`,
      [VISIT_STATS_SINGLETON_ID],
    );

    const summary = mapVisitStatsRow(result.rows[0]);
    logger.info('[VisitsRepository.incrementTotal] счётчик посещений увеличен', {
      totalVisits: summary.totalVisits,
      durationMs: getDurationMs(startedAt),
    });
    return summary;
  } catch (err) {
    logRepositoryError('[VisitsRepository.incrementTotal]', err, startedAt);
    throw err;
  }
}

/**
 * @param {object} db
 * @returns {Promise<{ totalVisits: number, updatedAt: Date|string|null }>}
 */
async function getSummary(db) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[VisitsRepository.getSummary] чтение счётчика посещений начато', {
    statsId: VISIT_STATS_SINGLETON_ID,
  });

  try {
    await ensureStatsRow(db);
    const result = await db.query(
      `SELECT total_count, updated_at
       FROM site_visit_stats
       WHERE id = $1`,
      [VISIT_STATS_SINGLETON_ID],
    );

    const summary = mapVisitStatsRow(result.rows[0]);
    logger.debug('[VisitsRepository.getSummary] счётчик посещений прочитан', {
      totalVisits: summary.totalVisits,
      durationMs: getDurationMs(startedAt),
    });
    return summary;
  } catch (err) {
    logRepositoryError('[VisitsRepository.getSummary]', err, startedAt);
    throw err;
  }
}

async function ensureStatsRow(db) {
  await db.query(
    `INSERT INTO site_visit_stats (id, total_count)
     VALUES ($1, 0)
     ON CONFLICT (id) DO NOTHING`,
    [VISIT_STATS_SINGLETON_ID],
  );
}

function mapVisitStatsRow(row) {
  return {
    totalVisits: Number(row.total_count),
    updatedAt: row.updated_at ?? null,
  };
}

function logRepositoryError(scope, err, startedAt) {
  logger.error(`${scope} ошибка БД`, {
    durationMs: getDurationMs(startedAt),
    name: err.name,
    code: err.code,
  });
}

function getDurationMs(startedAt) {
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
  return Math.round(durationMs * 100) / 100;
}

const defaultRepository = createVisitsRepository();

module.exports = {
  createVisitsRepository,
  incrementTotal: defaultRepository.incrementTotal,
  getSummary: defaultRepository.getSummary,
};
