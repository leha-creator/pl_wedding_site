'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const {
  buildRsvpPayload,
  getSavedToken,
  getTokenFromUrl,
  resolveDeviceToken,
  summarizePayload,
  validateClientPayload,
} = require('../public/js/rsvp-form');

const RSVP_TOKEN = '123e4567-e89b-42d3-a456-426614174000';

test('buildRsvpPayload trims optional fields and preserves guest child flag', () => {
  const payload = buildRsvpPayload({
    contactPhone: '',
    guests: [
      { fullName: ' Иван Петров ', isChild: false },
      { fullName: ' Маша Петрова ', isChild: true },
    ],
  });

  assert.deepEqual(payload, {
    contactPhone: null,
    guests: [
      { fullName: 'Иван Петров', isChild: false },
      { fullName: 'Маша Петрова', isChild: true },
    ],
  });
});

test('validateClientPayload accepts valid RSVP payload', () => {
  const validation = validateClientPayload(buildRsvpPayload({
    guests: [{ fullName: 'Иван Петров', isChild: false }],
  }));

  assert.equal(validation.valid, true);
  assert.deepEqual(validation.errors, []);
});

test('validateClientPayload rejects missing guest and long fields', () => {
  const validation = validateClientPayload(buildRsvpPayload({
    contactPhone: '1'.repeat(33),
    guests: [{ fullName: ' ', isChild: false }],
  }));

  assert.equal(validation.valid, false);
  assert.deepEqual(
    validation.errors.map((error) => error.field),
    ['contactPhone', 'guests.0.fullName'],
  );
});

test('getTokenFromUrl reads rsvp or token query param only when UUID-like', () => {
  assert.equal(getTokenFromUrl(`https://example.test/?rsvp=${RSVP_TOKEN}`), RSVP_TOKEN);
  assert.equal(getTokenFromUrl(`https://example.test/?token=${RSVP_TOKEN}`), RSVP_TOKEN);
  assert.equal(getTokenFromUrl('https://example.test/?rsvp=bad-token'), '');
  assert.equal(getTokenFromUrl('not a url'), '');
});

test('resolveDeviceToken prefers URL token over localStorage token', () => {
  const otherToken = '123e4567-e89b-42d3-a456-426614174001';
  const env = {
    location: { href: `https://example.test/invite?token=${RSVP_TOKEN}#rsvp` },
    localStorage: createStorage({ RSVP_TOKEN: otherToken }),
  };

  assert.deepEqual(resolveDeviceToken(env), { token: RSVP_TOKEN, source: 'url' });
});

test('resolveDeviceToken reads UUID-like token from localStorage', () => {
  const env = {
    location: { href: 'https://example.test/invite' },
    localStorage: createStorage({ RSVP_TOKEN }),
  };

  assert.equal(getSavedToken(env), RSVP_TOKEN);
  assert.deepEqual(resolveDeviceToken(env), { token: RSVP_TOKEN, source: 'localStorage' });
});

test('resolveDeviceToken ignores invalid localStorage token', () => {
  const env = {
    location: { href: 'https://example.test/invite' },
    localStorage: createStorage({ RSVP_TOKEN: 'bad-token' }),
  };

  assert.equal(getSavedToken(env), '');
  assert.deepEqual(resolveDeviceToken(env), { token: '', source: 'none' });
});

test('summarizePayload exposes safe metadata without guest names', () => {
  const summary = summarizePayload(buildRsvpPayload({
    contactPhone: '+7 999 000-00-00',
    guests: [{ fullName: 'Иван Петров', isChild: false }],
  }));

  assert.deepEqual(summary, {
    guestCount: 1,
    hasContactPhone: true,
  });
  assert.equal(JSON.stringify(summary).includes('Иван'), false);
});

function createStorage(values) {
  return {
    getItem(key) {
      return values[key] || null;
    },
  };
}
