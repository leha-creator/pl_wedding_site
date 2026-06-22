'use strict';

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://test:test@localhost:5432/test_db';
process.env.LOG_LEVEL = 'error';

const assert = require('node:assert/strict');
const test = require('node:test');

const { createGuestsRepository } = require('../server/repositories/guests.repository');

const VALID_TOKEN = '123e4567-e89b-42d3-a456-426614174000';
const responseRow = {
  id: '7',
  token: VALID_TOKEN,
  attendance: 'attending',
  contact_phone: '+7',
  created_at: '2026-06-19T00:00:00.000Z',
  updated_at: '2026-06-19T00:00:00.000Z',
};
const guestRow = {
  id: '11',
  rsvp_id: '7',
  display_order: 1,
  full_name: 'Иван Петров',
  is_child: false,
  created_at: '2026-06-19T00:00:00.000Z',
  updated_at: '2026-06-19T00:00:00.000Z',
};

test('findByToken maps database rows to API DTO shape', async () => {
  const calls = [];
  const repository = createGuestsRepository({
    async query(text, params) {
      calls.push({ text, params });
      if (calls.length === 1) {
        return { rowCount: 1, rows: [responseRow] };
      }
      return { rowCount: 1, rows: [guestRow] };
    },
  });

  const rsvp = await repository.findByToken(VALID_TOKEN);

  assert.deepEqual(rsvp, {
    id: 7,
    token: VALID_TOKEN,
    attendance: 'attending',
    contactPhone: '+7',
    createdAt: '2026-06-19T00:00:00.000Z',
    updatedAt: '2026-06-19T00:00:00.000Z',
    guests: [{
      id: 11,
      rsvpId: 7,
      displayOrder: 1,
      fullName: 'Иван Петров',
      isChild: false,
      createdAt: '2026-06-19T00:00:00.000Z',
      updatedAt: '2026-06-19T00:00:00.000Z',
    }],
  });
  assert.deepEqual(calls[0].params, [VALID_TOKEN]);
  assert.match(calls[0].text, /\$1/);
});

test('createRsvp inserts response and guests inside transaction', async () => {
  const calls = [];
  const tx = {
    async query(text, params) {
      calls.push({ text, params });
      if (text.includes('INSERT INTO rsvp_responses')) {
        return { rowCount: 1, rows: [responseRow] };
      }
      if (text.includes('SELECT id, token')) {
        return { rowCount: 1, rows: [responseRow] };
      }
      if (text.includes('SELECT id, rsvp_id')) {
        return { rowCount: 1, rows: [guestRow] };
      }
      return { rowCount: 1, rows: [] };
    },
  };
  const repository = createGuestsRepository({
    async withTransaction(callback) {
      return callback(tx);
    },
  });

  const created = await repository.createRsvp({
    attendance: 'attending',
    contactPhone: '+7',
    guests: [{ displayOrder: 1, fullName: 'Иван Петров', isChild: false }],
  });

  assert.equal(created.id, 7);
  assert.equal(calls.some((call) => call.text.includes('INSERT INTO rsvp_responses')), true);
  assert.equal(calls.some((call) => call.text.includes('INSERT INTO rsvp_guests')), true);
  assert.deepEqual(calls[0].params, ['attending', '+7']);
  assert.deepEqual(calls[1].params, ['7', 1, 'Иван Петров', false]);
});

test('updateByToken returns null when token does not exist', async () => {
  const repository = createGuestsRepository({
    async withTransaction(callback) {
      return callback({
        async query() {
          return { rowCount: 0, rows: [] };
        },
      });
    },
  });

  const updated = await repository.updateByToken(VALID_TOKEN, {
    attendance: 'attending',
    contactPhone: null,
    guests: [{ displayOrder: 1, fullName: 'Иван Петров', isChild: false }],
  });

  assert.equal(updated, null);
});
