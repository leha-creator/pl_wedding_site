'use strict';

const defaultDb = require('../db/pool');
const { logger } = require('../config/logger');

/**
 * @param {{
 *   query: (text: string, params?: Array<unknown>) => Promise<import('pg').QueryResult>,
 * }} [db]
 */
function createAdminRepository(db = defaultDb) {
  return {
    listResponses: () => listResponses(db),
    getResponseStats: () => getResponseStats(db),
  };
}

/**
 * @param {object} db
 * @returns {Promise<Array<object>>}
 */
async function listResponses(db) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[AdminRepository.listResponses] чтение RSVP для админки начато');

  try {
    const responsesResult = await db.query(
      `SELECT id, token, contact_phone, created_at, updated_at
       FROM rsvp_responses
       ORDER BY updated_at DESC, id DESC`,
      [],
    );

    if (responsesResult.rowCount === 0) {
      logger.debug('[AdminRepository.listResponses] RSVP для админки не найдены', {
        rowCount: 0,
        durationMs: getDurationMs(startedAt),
      });
      return [];
    }

    const responseIds = responsesResult.rows.map((row) => Number(row.id));
    const guestsResult = await db.query(
      `SELECT id, rsvp_id, display_order, full_name, is_child, created_at, updated_at
       FROM rsvp_guests
       WHERE rsvp_id = ANY($1::bigint[])
       ORDER BY rsvp_id ASC, display_order ASC`,
      [responseIds],
    );

    const guestsByResponseId = groupGuestsByResponseId(guestsResult.rows);
    const responses = responsesResult.rows.map((row) => ({
      ...mapResponseRow(row),
      guests: guestsByResponseId.get(Number(row.id)) || [],
    }));

    logger.info('[AdminRepository.listResponses] RSVP для админки прочитаны', {
      responseCount: responses.length,
      guestRowCount: guestsResult.rowCount,
      durationMs: getDurationMs(startedAt),
    });
    return responses;
  } catch (err) {
    logRepositoryError('[AdminRepository.listResponses]', err, startedAt);
    throw err;
  }
}

/**
 * @param {object} db
 * @returns {Promise<object>}
 */
async function getResponseStats(db) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[AdminRepository.getResponseStats] чтение агрегатов RSVP начато');

  try {
    const result = await db.query(
      `WITH guest_counts AS (
         SELECT
           rsvp_id,
           COUNT(*)::bigint AS total_guests,
           COUNT(*) FILTER (WHERE is_child = TRUE)::bigint AS child_guests
         FROM rsvp_guests
         GROUP BY rsvp_id
       )
       SELECT
         COUNT(r.id)::bigint AS total_responses,
         COALESCE(SUM(guest_counts.total_guests), 0)::bigint AS total_guests,
         COALESCE(SUM(guest_counts.child_guests), 0)::bigint AS child_guests
       FROM rsvp_responses r
       LEFT JOIN guest_counts ON guest_counts.rsvp_id = r.id`,
      [],
    );

    const stats = mapStatsRow(result.rows[0]);
    logger.debug('[AdminRepository.getResponseStats] агрегаты RSVP прочитаны', {
      totalResponses: stats.totalResponses,
      totalGuests: stats.totalGuests,
      childGuests: stats.childGuests,
      durationMs: getDurationMs(startedAt),
    });
    return stats;
  } catch (err) {
    logRepositoryError('[AdminRepository.getResponseStats]', err, startedAt);
    throw err;
  }
}

function groupGuestsByResponseId(rows) {
  const grouped = new Map();
  for (const row of rows) {
    const rsvpId = Number(row.rsvp_id);
    if (!grouped.has(rsvpId)) {
      grouped.set(rsvpId, []);
    }
    grouped.get(rsvpId).push(mapGuestRow(row));
  }
  return grouped;
}

function mapResponseRow(row) {
  return {
    id: Number(row.id),
    token: String(row.token),
    contactPhone: row.contact_phone,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapGuestRow(row) {
  return {
    id: Number(row.id),
    rsvpId: Number(row.rsvp_id),
    displayOrder: row.display_order,
    fullName: row.full_name,
    isChild: row.is_child,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapStatsRow(row) {
  return {
    totalResponses: Number(row.total_responses),
    totalGuests: Number(row.total_guests),
    childGuests: Number(row.child_guests),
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

const defaultRepository = createAdminRepository();

module.exports = {
  createAdminRepository,
  listResponses: defaultRepository.listResponses,
  getResponseStats: defaultRepository.getResponseStats,
};
