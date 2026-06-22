'use strict';

const { env } = require('../config/env');
const { logger } = require('../config/logger');
const {
  TELEGRAM_RSVP_EVENT_TYPES,
  createRsvpNotificationEvent,
  formatRsvpTelegramMessage,
  summarizeRsvpNotificationEvent,
} = require('../models/telegram-notifications');

const TELEGRAM_API_BASE_URL = 'https://api.telegram.org';

/**
 * @param {{
 *   config?: { telegramBotToken?: string|null, telegramChatId?: string|null },
 *   fetchImpl?: typeof fetch,
 *   logger?: typeof logger,
 * }} [options]
 */
function createTelegramNotificationsService(options = {}) {
  const config = options.config || env;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const serviceLogger = options.logger || logger;

  return {
    notifyRsvpCreated: (rsvp) => notifyRsvp(serviceLogger, fetchImpl, config, TELEGRAM_RSVP_EVENT_TYPES.CREATED, rsvp),
    notifyRsvpUpdated: (rsvp) => notifyRsvp(serviceLogger, fetchImpl, config, TELEGRAM_RSVP_EVENT_TYPES.UPDATED, rsvp),
  };
}

async function notifyRsvp(serviceLogger, fetchImpl, config, eventType, rsvp) {
  const startedAt = process.hrtime.bigint();
  const event = createRsvpNotificationEvent(eventType, rsvp);
  const summary = summarizeRsvpNotificationEvent(event);
  const state = getTelegramConfigState(config, fetchImpl);

  serviceLogger.debug('[TelegramNotificationsService.notifyRsvp] отправка RSVP-уведомления начата', {
    ...summary,
    enabled: state.enabled,
  });

  if (!state.enabled) {
    serviceLogger.warn('[TelegramNotificationsService.notifyRsvp] Telegram-уведомления отключены', {
      ...summary,
      reason: state.reason,
      durationMs: getDurationMs(startedAt),
    });
    return { sent: false, reason: state.reason };
  }

  try {
    const response = await fetchImpl(buildTelegramSendMessageUrl(state.botToken), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: state.chatId,
        text: formatRsvpTelegramMessage(event),
        disable_web_page_preview: true,
      }),
    });

    const responseBody = await readTelegramResponseBody(response);
    if (!response.ok) {
      serviceLogger.warn('[TelegramNotificationsService.notifyRsvp] Telegram API вернул ошибку', {
        ...summary,
        status: response.status,
        reason: 'telegram_error',
        durationMs: getDurationMs(startedAt),
      });
      return { sent: false, reason: 'telegram_error', status: response.status };
    }

    const telegramMessageId = responseBody && responseBody.result
      ? responseBody.result.message_id
      : undefined;
    serviceLogger.info('[TelegramNotificationsService.notifyRsvp] Telegram-уведомление отправлено', {
      ...summary,
      telegramMessageId,
      durationMs: getDurationMs(startedAt),
    });
    return { sent: true, telegramMessageId };
  } catch (err) {
    serviceLogger.error('[TelegramNotificationsService.notifyRsvp] неожиданная ошибка отправки Telegram-уведомления', {
      ...summary,
      name: err.name,
      code: err.code,
      durationMs: getDurationMs(startedAt),
    });
    return { sent: false, reason: 'fetch_error' };
  }
}

function getTelegramConfigState(config, fetchImpl) {
  const botToken = normalizeOptionalSecret(config.telegramBotToken);
  const chatId = normalizeOptionalSecret(config.telegramChatId);

  if (!botToken && !chatId) {
    return { enabled: false, reason: 'disabled' };
  }

  if (!botToken || !chatId) {
    return { enabled: false, reason: 'partial_config' };
  }

  if (typeof fetchImpl !== 'function') {
    return { enabled: false, reason: 'fetch_unavailable' };
  }

  return { enabled: true, botToken, chatId };
}

function buildTelegramSendMessageUrl(botToken) {
  return `${TELEGRAM_API_BASE_URL}/bot${botToken}/sendMessage`;
}

async function readTelegramResponseBody(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function normalizeOptionalSecret(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = value.trim();
  return normalized === '' ? null : normalized;
}

function getDurationMs(startedAt) {
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
  return Math.round(durationMs * 100) / 100;
}

const defaultService = createTelegramNotificationsService();

module.exports = {
  createTelegramNotificationsService,
  notifyRsvpCreated: defaultService.notifyRsvpCreated,
  notifyRsvpUpdated: defaultService.notifyRsvpUpdated,
  getTelegramConfigState,
};
