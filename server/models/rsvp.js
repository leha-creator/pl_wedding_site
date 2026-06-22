'use strict';

/**
 * Модельный контракт будущего RSVP API.
 *
 * Этот модуль не содержит runtime-логики и не пишет логи. Будущие слои
 * routes/controllers/services/repositories должны логировать в формате
 * "[Layer.method] message {meta}" и не выводить ФИО гостей в открытом виде.
 */

const RSVP_ATTENDANCE_STATUSES = Object.freeze({
  PENDING: 'pending',
  ATTENDING: 'attending',
  DECLINED: 'declined',
});

const RSVP_FIELD_NAMES = Object.freeze({
  ID: 'id',
  TOKEN: 'token',
  ATTENDANCE: 'attendance',
  CONTACT_PHONE: 'contactPhone',
  GUESTS: 'guests',
  CREATED_AT: 'createdAt',
  UPDATED_AT: 'updatedAt',
});

const RSVP_GUEST_FIELD_NAMES = Object.freeze({
  ID: 'id',
  RSVP_ID: 'rsvpId',
  DISPLAY_ORDER: 'displayOrder',
  FULL_NAME: 'fullName',
  IS_CHILD: 'isChild',
  CREATED_AT: 'createdAt',
  UPDATED_AT: 'updatedAt',
});

const RSVP_LIMITS = Object.freeze({
  CONTACT_PHONE_MAX_LENGTH: 32,
  GUEST_FULL_NAME_MAX_LENGTH: 120,
  MIN_DISPLAY_ORDER: 1,
  TOKEN_LENGTH: 36,
});

const RSVP_TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * @typedef {'pending'|'attending'|'declined'} RsvpAttendanceStatus
 */

/**
 * @typedef {object} RsvpGuest
 * @property {number} [id]
 * @property {number} [rsvpId]
 * @property {number} displayOrder
 * @property {string} fullName
 * @property {boolean} isChild
 * @property {Date|string} [createdAt]
 * @property {Date|string} [updatedAt]
 */

/**
 * @typedef {object} RsvpResponse
 * @property {number} [id]
 * @property {string} token
 * @property {RsvpAttendanceStatus} attendance
 * @property {string|null} [contactPhone]
 * @property {RsvpGuest[]} guests
 * @property {Date|string} [createdAt]
 * @property {Date|string} [updatedAt]
 */

module.exports = {
  RSVP_ATTENDANCE_STATUSES,
  RSVP_FIELD_NAMES,
  RSVP_GUEST_FIELD_NAMES,
  RSVP_LIMITS,
  RSVP_TOKEN_PATTERN,
};
