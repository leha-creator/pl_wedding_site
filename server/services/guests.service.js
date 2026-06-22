'use strict';

const {
  RSVP_ATTENDANCE_STATUSES,
  RSVP_LIMITS,
  RSVP_TOKEN_PATTERN,
} = require('../models/rsvp');
const defaultRepository = require('../repositories/guests.repository');
const defaultNotificationsService = require('./telegram-notifications.service');
const { logger } = require('../config/logger');

/**
 * @param {object} [repository]
 * @param {object} [notifications]
 * @returns {{
 *   createRsvp: (payload: unknown) => Promise<object>,
 *   getRsvpByToken: (token: string) => Promise<object>,
 *   updateRsvpByToken: (token: string, payload: unknown) => Promise<object>,
 *   normalizeRsvpPayload: (payload: unknown) => object,
 *   validateToken: (token: string) => string,
 * }}
 */
function createGuestsService(repository = defaultRepository, notifications = defaultNotificationsService) {
  return {
    createRsvp: (payload) => createRsvp(repository, notifications, payload),
    getRsvpByToken: (token) => getRsvpByToken(repository, token),
    updateRsvpByToken: (token, payload) => updateRsvpByToken(repository, notifications, token, payload),
    normalizeRsvpPayload,
    validateToken,
  };
}

/**
 * @param {{ createRsvp: (payload: object) => Promise<object> }} repository
 * @param {{ notifyRsvpCreated?: (rsvp: object) => Promise<object> }} notifications
 * @param {unknown} payload
 * @returns {Promise<object>}
 */
async function createRsvp(repository, notifications, payload) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[GuestsService.createRsvp] создание RSVP начато', summarizePayload(payload));

  try {
    const normalized = normalizeRsvpPayload(payload);
    const created = await repository.createRsvp(normalized);
    await notifyRsvpChange(notifications, 'notifyRsvpCreated', 'created', created);

    logger.info('[GuestsService.createRsvp] RSVP создано', {
      token: created.token,
      guestCount: created.guests.length,
      durationMs: getDurationMs(startedAt),
    });
    return created;
  } catch (err) {
    logServiceError('[GuestsService.createRsvp]', err, startedAt);
    throw err;
  }
}

/**
 * @param {{ findByToken: (token: string) => Promise<object|null> }} repository
 * @param {string} token
 * @returns {Promise<object>}
 */
async function getRsvpByToken(repository, token) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[GuestsService.getRsvpByToken] получение RSVP начато', {
    token: safeTokenMeta(token),
  });

  try {
    const normalizedToken = validateToken(token);
    const rsvp = await repository.findByToken(normalizedToken);
    if (!rsvp) {
      throw createHttpError(404, 'Анкета не найдена');
    }

    logger.debug('[GuestsService.getRsvpByToken] RSVP получено', {
      token: normalizedToken,
      guestCount: rsvp.guests.length,
      durationMs: getDurationMs(startedAt),
    });
    return rsvp;
  } catch (err) {
    logServiceError('[GuestsService.getRsvpByToken]', err, startedAt);
    throw err;
  }
}

/**
 * @param {{ updateByToken: (token: string, payload: object) => Promise<object|null> }} repository
 * @param {{ notifyRsvpUpdated?: (rsvp: object) => Promise<object> }} notifications
 * @param {string} token
 * @param {unknown} payload
 * @returns {Promise<object>}
 */
async function updateRsvpByToken(repository, notifications, token, payload) {
  const startedAt = process.hrtime.bigint();
  logger.debug('[GuestsService.updateRsvpByToken] обновление RSVP начато', {
    token: safeTokenMeta(token),
    ...summarizePayload(payload),
  });

  try {
    const normalizedToken = validateToken(token);
    const normalized = normalizeRsvpPayload(payload);
    const updated = await repository.updateByToken(normalizedToken, normalized);
    if (!updated) {
      throw createHttpError(404, 'Анкета не найдена');
    }
    await notifyRsvpChange(notifications, 'notifyRsvpUpdated', 'updated', updated);

    logger.info('[GuestsService.updateRsvpByToken] RSVP обновлено', {
      token: updated.token,
      guestCount: updated.guests.length,
      durationMs: getDurationMs(startedAt),
    });
    return updated;
  } catch (err) {
    logServiceError('[GuestsService.updateRsvpByToken]', err, startedAt);
    throw err;
  }
}

/**
 * @param {unknown} payload
 * @returns {{
 *   attendance: string,
 *   contactPhone: string|null,
 *   guests: Array<{ displayOrder: number, fullName: string, isChild: boolean }>,
 * }}
 */
function normalizeRsvpPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createValidationError('Некорректное тело анкеты');
  }

  const source = payload;
  const attendance = RSVP_ATTENDANCE_STATUSES.ATTENDING;
  const contactPhone = normalizeOptionalText(
    source.contactPhone,
    RSVP_LIMITS.CONTACT_PHONE_MAX_LENGTH,
    'Телефон контактного гостя',
  );
  const guests = normalizeGuests(source.guests);

  return { attendance, contactPhone, guests };
}

/**
 * @param {string} token
 * @returns {string}
 */
function validateToken(token) {
  if (typeof token !== 'string') {
    throw createValidationError('Некорректный токен анкеты');
  }
  const normalized = token.trim();
  if (normalized.length !== RSVP_LIMITS.TOKEN_LENGTH || !RSVP_TOKEN_PATTERN.test(normalized)) {
    throw createValidationError('Некорректный токен анкеты');
  }
  return normalized;
}

function normalizeOptionalText(value, maxLength, label) {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw createValidationError(`${label}: ожидается строка`);
  }
  const normalized = value.trim();
  if (normalized === '') {
    return null;
  }
  if (normalized.length > maxLength) {
    throw createValidationError(`${label}: превышен лимит ${maxLength} символов`);
  }
  return normalized;
}

function normalizeGuests(value) {
  if (!Array.isArray(value) || value.length === 0) {
    throw createValidationError('Укажите хотя бы одного гостя');
  }

  return value.map((guest, index) => {
    if (!guest || typeof guest !== 'object' || Array.isArray(guest)) {
      throw createValidationError(`Гость #${index + 1}: некорректные данные`);
    }

    const fullName = normalizeRequiredText(
      guest.fullName,
      RSVP_LIMITS.GUEST_FULL_NAME_MAX_LENGTH,
      `Гость #${index + 1}: имя`,
    );

    if (guest.isChild !== undefined && typeof guest.isChild !== 'boolean') {
      throw createValidationError(`Гость #${index + 1}: признак ребёнка должен быть boolean`);
    }

    return {
      displayOrder: index + RSVP_LIMITS.MIN_DISPLAY_ORDER,
      fullName,
      isChild: guest.isChild === true,
    };
  });
}

function normalizeRequiredText(value, maxLength, label) {
  if (typeof value !== 'string') {
    throw createValidationError(`${label}: ожидается строка`);
  }
  const normalized = value.trim();
  if (normalized === '') {
    throw createValidationError(`${label}: обязательное поле`);
  }
  if (normalized.length > maxLength) {
    throw createValidationError(`${label}: превышен лимит ${maxLength} символов`);
  }
  return normalized;
}

function createValidationError(message) {
  return createHttpError(400, message);
}

function createHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function notifyRsvpChange(notifications, methodName, eventType, rsvp) {
  if (!notifications || typeof notifications[methodName] !== 'function') {
    logger.warn('[GuestsService.notifyRsvpChange] сервис Telegram-уведомлений недоступен', {
      eventType,
      token: rsvp.token,
      guestCount: Array.isArray(rsvp.guests) ? rsvp.guests.length : undefined,
      reason: 'notification_service_unavailable',
    });
    return;
  }

  const startedAt = process.hrtime.bigint();
  logger.debug('[GuestsService.notifyRsvpChange] отправка RSVP-уведомления начата', {
    eventType,
    token: rsvp.token,
    guestCount: Array.isArray(rsvp.guests) ? rsvp.guests.length : undefined,
  });

  try {
    const result = await notifications[methodName](rsvp);
    if (result && result.sent) {
      logger.info('[GuestsService.notifyRsvpChange] RSVP-уведомление отправлено', {
        eventType,
        token: rsvp.token,
        durationMs: getDurationMs(startedAt),
      });
      return;
    }

    logger.warn('[GuestsService.notifyRsvpChange] RSVP-уведомление не отправлено', {
      eventType,
      token: rsvp.token,
      reason: result && result.reason ? result.reason : 'unknown',
      durationMs: getDurationMs(startedAt),
    });
  } catch (err) {
    logger.warn('[GuestsService.notifyRsvpChange] ошибка RSVP-уведомления не влияет на сохранение анкеты', {
      eventType,
      token: rsvp.token,
      name: err.name,
      code: err.code,
      durationMs: getDurationMs(startedAt),
    });
  }
}

function logServiceError(scope, err, startedAt) {
  const meta = {
    status: err.status || err.statusCode,
    name: err.name,
    durationMs: getDurationMs(startedAt),
  };

  if (meta.status && meta.status < 500) {
    logger.warn(`${scope} контролируемая ошибка`, meta);
    return;
  }

  logger.error(`${scope} неожиданная ошибка`, {
    ...meta,
    code: err.code,
  });
}

function summarizePayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { payloadType: typeof payload };
  }
  return {
    guestCount: Array.isArray(payload.guests) ? payload.guests.length : undefined,
    hasContactPhone: Boolean(payload.contactPhone),
  };
}

function safeTokenMeta(token) {
  return typeof token === 'string' && token.trim() !== '' ? token.trim() : '<invalid>';
}

function getDurationMs(startedAt) {
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
  return Math.round(durationMs * 100) / 100;
}

const defaultService = createGuestsService();

module.exports = {
  createGuestsService,
  normalizeRsvpPayload,
  validateToken,
  createRsvp: defaultService.createRsvp,
  getRsvpByToken: defaultService.getRsvpByToken,
  updateRsvpByToken: defaultService.updateRsvpByToken,
};
