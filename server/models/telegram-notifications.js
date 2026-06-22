'use strict';

const TELEGRAM_RSVP_EVENT_TYPES = Object.freeze({
  CREATED: 'created',
  UPDATED: 'updated',
});

const EVENT_TITLES = Object.freeze({
  [TELEGRAM_RSVP_EVENT_TYPES.CREATED]: 'Новая анкета RSVP',
  [TELEGRAM_RSVP_EVENT_TYPES.UPDATED]: 'Обновление анкеты RSVP',
});

/**
 * @typedef {object} TelegramRsvpGuest
 * @property {string} fullName
 * @property {boolean} isChild
 */

/**
 * @typedef {object} TelegramRsvpEvent
 * @property {'created'|'updated'} type
 * @property {string} token
 * @property {string|null} contactPhone
 * @property {TelegramRsvpGuest[]} guests
 * @property {string|Date|null|undefined} createdAt
 * @property {string|Date|null|undefined} updatedAt
 */

/**
 * @param {'created'|'updated'} type
 * @param {object} rsvp
 * @returns {TelegramRsvpEvent}
 */
function createRsvpNotificationEvent(type, rsvp) {
  if (!Object.values(TELEGRAM_RSVP_EVENT_TYPES).includes(type)) {
    throw new Error(`Unknown RSVP notification event type: ${type}`);
  }

  return {
    type,
    token: String(rsvp.token || ''),
    contactPhone: normalizeOptionalText(rsvp.contactPhone),
    guests: Array.isArray(rsvp.guests) ? rsvp.guests.map(mapGuest) : [],
    createdAt: rsvp.createdAt,
    updatedAt: rsvp.updatedAt,
  };
}

/**
 * Безопасная сводка для server logs. Не содержит ФИО, телефон и текст сообщения.
 * @param {TelegramRsvpEvent} event
 * @returns {{ eventType: string, token: string, guestCount: number, childCount: number, hasContactPhone: boolean }}
 */
function summarizeRsvpNotificationEvent(event) {
  const groups = groupGuests(event.guests);
  return {
    eventType: event.type,
    token: event.token,
    guestCount: event.guests.length,
    childCount: groups.children.length,
    hasContactPhone: Boolean(event.contactPhone),
  };
}

/**
 * @param {TelegramRsvpEvent} event
 * @returns {string}
 */
function formatRsvpTelegramMessage(event) {
  const groups = groupGuests(event.guests);
  const lines = [
    EVENT_TITLES[event.type] || 'Анкета RSVP',
    '',
    `Всего гостей: ${event.guests.length}`,
    `Взрослые: ${groups.adults.length}`,
    `Дети: ${groups.children.length}`,
  ];

  if (event.contactPhone) {
    lines.push(`Телефон: ${event.contactPhone}`);
  }

  appendGuestGroup(lines, 'Гости', groups.adults);
  appendGuestGroup(lines, 'Дети', groups.children);

  const eventDate = event.updatedAt || event.createdAt;
  if (eventDate) {
    lines.push(`Обновлено: ${formatDateForMessage(eventDate)}`);
  }

  if (event.token) {
    lines.push(`Token: ${event.token}`);
  }

  return lines.join('\n');
}

/**
 * @param {TelegramRsvpGuest[]} guests
 * @returns {{ adults: string[], children: string[] }}
 */
function groupGuests(guests) {
  return guests.reduce(
    (groups, guest) => {
      if (guest.isChild) {
        groups.children.push(guest.fullName);
      } else {
        groups.adults.push(guest.fullName);
      }
      return groups;
    },
    { adults: [], children: [] },
  );
}

function appendGuestGroup(lines, title, names) {
  if (names.length === 0) {
    return;
  }
  lines.push('', `${title}:`);
  names.forEach((name, index) => {
    lines.push(`${index + 1}. ${name}`);
  });
}

function mapGuest(guest) {
  return {
    fullName: normalizeRequiredText(guest && guest.fullName),
    isChild: Boolean(guest && guest.isChild),
  };
}

function normalizeRequiredText(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim();
}

function normalizeOptionalText(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = value.trim();
  return normalized === '' ? null : normalized;
}

function formatDateForMessage(value) {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return String(value);
}

module.exports = {
  TELEGRAM_RSVP_EVENT_TYPES,
  createRsvpNotificationEvent,
  summarizeRsvpNotificationEvent,
  formatRsvpTelegramMessage,
  groupGuests,
};
