'use strict';

const defaultDb = require('../db/pool');
const { logger } = require('../config/logger');

/**
 * @param {{
 *   query: (text: string, params?: Array<unknown>) => Promise<import('pg').QueryResult>,
 *   withTransaction: (callback: (client: { query: (text: string, params?: Array<unknown>) => Promise<import('pg').QueryResult> }) => Promise<unknown>) => Promise<unknown>,
 * }} [db]
 */
function createGuestsRepository(db = defaultDb) {
  return {
    createRsvp: (payload) => createRsvp(db, payload),
    findByToken: (token) => findByToken(db, token),
    updateByToken: (token, payload) => updateByToken(db, token, payload),
  };
}

/**
 * @param {object} db
 * @param {object} payload
 * @returns {Promise<object>}
 */
async function createRsvp(db, payload) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[GuestsRepository.createRsvp] создание RSVP в БД начато', summarizePayload(payload));

  try {
    const created = await db.withTransaction(async (tx) => {
      const responseResult = await tx.query(
        `INSERT INTO rsvp_responses (attendance, contact_phone)
         VALUES ($1, $2)
         RETURNING id, token, attendance, contact_phone, created_at, updated_at`,
        [payload.attendance, payload.contactPhone],
      );
      const response = responseResult.rows[0];

      await insertGuests(tx, response.id, payload.guests);
      return findById(tx, response.id);
    });

    logger.info('[GuestsRepository.createRsvp] RSVP создано в БД', {
      token: created.token,
      rsvpId: created.id,
      guestCount: created.guests.length,
      durationMs: getDurationMs(startedAt),
    });
    return created;
  } catch (err) {
    logRepositoryError('[GuestsRepository.createRsvp]', err, startedAt);
    throw err;
  }
}

/**
 * @param {object} db
 * @param {string} token
 * @returns {Promise<object|null>}
 */
async function findByToken(db, token) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[GuestsRepository.findByToken] поиск RSVP по токену начат', { token });

  try {
    const responseResult = await db.query(
      `SELECT id, token, attendance, contact_phone, created_at, updated_at
       FROM rsvp_responses
       WHERE token = $1`,
      [token],
    );

    if (responseResult.rowCount === 0) {
      logger.debug('[GuestsRepository.findByToken] RSVP не найдено', {
        token,
        durationMs: getDurationMs(startedAt),
      });
      return null;
    }

    const rsvp = await buildRsvpFromResponseRow(db, responseResult.rows[0]);
    logger.debug('[GuestsRepository.findByToken] RSVP найдено', {
      token,
      rsvpId: rsvp.id,
      guestCount: rsvp.guests.length,
      durationMs: getDurationMs(startedAt),
    });
    return rsvp;
  } catch (err) {
    logRepositoryError('[GuestsRepository.findByToken]', err, startedAt);
    throw err;
  }
}

/**
 * @param {object} db
 * @param {string} token
 * @param {object} payload
 * @returns {Promise<object|null>}
 */
async function updateByToken(db, token, payload) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[GuestsRepository.updateByToken] обновление RSVP в БД начато', {
    token,
    ...summarizePayload(payload),
  });

  try {
    const updated = await db.withTransaction(async (tx) => {
      const responseResult = await tx.query(
        `UPDATE rsvp_responses
         SET attendance = $2,
             contact_phone = $3,
             contact_name = NULL,
             comment = NULL
         WHERE token = $1
         RETURNING id, token, attendance, contact_phone, created_at, updated_at`,
        [token, payload.attendance, payload.contactPhone],
      );

      if (responseResult.rowCount === 0) {
        return null;
      }

      const response = responseResult.rows[0];
      await tx.query('DELETE FROM rsvp_guests WHERE rsvp_id = $1', [response.id]);
      await insertGuests(tx, response.id, payload.guests);
      return findById(tx, response.id);
    });

    if (!updated) {
      logger.debug('[GuestsRepository.updateByToken] RSVP для обновления не найдено', {
        token,
        durationMs: getDurationMs(startedAt),
      });
      return null;
    }

    logger.info('[GuestsRepository.updateByToken] RSVP обновлено в БД', {
      token: updated.token,
      rsvpId: updated.id,
      guestCount: updated.guests.length,
      durationMs: getDurationMs(startedAt),
    });
    return updated;
  } catch (err) {
    logRepositoryError('[GuestsRepository.updateByToken]', err, startedAt);
    throw err;
  }
}

async function insertGuests(db, rsvpId, guests) {
  for (const guest of guests) {
    await db.query(
      `INSERT INTO rsvp_guests (rsvp_id, display_order, full_name, is_child)
       VALUES ($1, $2, $3, $4)`,
      [rsvpId, guest.displayOrder, guest.fullName, guest.isChild],
    );
  }
}

async function findById(db, id) {
  const responseResult = await db.query(
    `SELECT id, token, attendance, contact_phone, created_at, updated_at
     FROM rsvp_responses
     WHERE id = $1`,
    [id],
  );

  if (responseResult.rowCount === 0) {
    return null;
  }
  return buildRsvpFromResponseRow(db, responseResult.rows[0]);
}

async function buildRsvpFromResponseRow(db, responseRow) {
  const guestsResult = await db.query(
    `SELECT id, rsvp_id, display_order, full_name, is_child, created_at, updated_at
     FROM rsvp_guests
     WHERE rsvp_id = $1
     ORDER BY display_order ASC`,
    [responseRow.id],
  );

  return {
    ...mapResponseRow(responseRow),
    guests: guestsResult.rows.map(mapGuestRow),
  };
}

function mapResponseRow(row) {
  return {
    id: Number(row.id),
    token: String(row.token),
    attendance: row.attendance,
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

function summarizePayload(payload) {
  return {
    attendance: payload.attendance,
    guestCount: Array.isArray(payload.guests) ? payload.guests.length : undefined,
    hasContactPhone: Boolean(payload.contactPhone),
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

const defaultRepository = createGuestsRepository();

module.exports = {
  createGuestsRepository,
  createRsvp: defaultRepository.createRsvp,
  findByToken: defaultRepository.findByToken,
  updateByToken: defaultRepository.updateByToken,
};
