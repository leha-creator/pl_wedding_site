'use strict';

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://test:test@localhost:5432/test_db';
process.env.LOG_LEVEL = 'debug';

const assert = require('node:assert/strict');
const test = require('node:test');

const {
  createGuestsService,
  normalizeRsvpPayload,
  validateToken,
} = require('../server/services/guests.service');

const VALID_TOKEN = '123e4567-e89b-42d3-a456-426614174000';
const PHONE = '+7 999 000-00-00';

test('normalizeRsvpPayload trims strings and assigns sequential displayOrder', () => {
  const normalized = normalizeRsvpPayload({
    attendance: 'declined',
    contactName: '  Анна  ',
    contactPhone: ' +7 999 ',
    comment: '  Будем вдвоём ',
    guests: [
      { fullName: ' Павел Иванов ', isChild: false },
      { fullName: ' Маша Иванова ', isChild: true },
    ],
  });

  assert.deepEqual(normalized, {
    attendance: 'attending',
    contactPhone: '+7 999',
    guests: [
      { displayOrder: 1, fullName: 'Павел Иванов', isChild: false },
      { displayOrder: 2, fullName: 'Маша Иванова', isChild: true },
    ],
  });
});

test('normalizeRsvpPayload rejects empty guest list and long fields', () => {
  assert.throws(
    () => normalizeRsvpPayload({ attendance: 'attending', guests: [] }),
    /Укажите хотя бы одного гостя/,
  );

  assert.throws(
    () => normalizeRsvpPayload({
      attendance: 'attending',
      guests: [{ fullName: 'А'.repeat(121), isChild: false }],
    }),
    /превышен лимит 120/,
  );
});

test('validateToken accepts UUID and rejects invalid token', () => {
  assert.equal(validateToken(` ${VALID_TOKEN} `), VALID_TOKEN);
  assert.throws(() => validateToken('bad-token'), /Некорректный токен/);
});

test('createGuestsService creates RSVP with normalized payload and no PII in logs', async () => {
  let savedPayload;
  const service = createGuestsService({
    async createRsvp(payload) {
      savedPayload = payload;
      return {
        id: 1,
        token: VALID_TOKEN,
        ...payload,
        createdAt: '2026-06-19T00:00:00.000Z',
        updatedAt: '2026-06-19T00:00:00.000Z',
      };
    },
  });

  const logs = captureConsole();
  try {
    const created = await service.createRsvp({
      attendance: 'declined',
      contactName: '  Елена  ',
      guests: [{ fullName: 'Иван Петров', isChild: false }],
    });

    assert.equal(created.token, VALID_TOKEN);
    assert.equal(savedPayload.attendance, 'attending');
    assert.equal(savedPayload.contactName, undefined);
    assert.equal(savedPayload.comment, undefined);
    assert.deepEqual(savedPayload.guests, [
      { displayOrder: 1, fullName: 'Иван Петров', isChild: false },
    ]);
    assert.equal(logs.output().includes('Иван Петров'), false);
    assert.equal(logs.output().includes('Елена'), false);
  } finally {
    logs.restore();
  }
});

test('createGuestsService notifies after successful RSVP creation', async () => {
  const calls = [];
  const createdRsvp = {
    id: 1,
    token: VALID_TOKEN,
    attendance: 'attending',
    contactPhone: null,
    guests: [{ displayOrder: 1, fullName: 'Иван Петров', isChild: false }],
    createdAt: '2026-06-19T00:00:00.000Z',
    updatedAt: '2026-06-19T00:00:00.000Z',
  };
  const service = createGuestsService(
    {
      async createRsvp() {
        calls.push('repository.createRsvp');
        return createdRsvp;
      },
    },
    {
      async notifyRsvpCreated(rsvp) {
        calls.push(['notifications.notifyRsvpCreated', rsvp.token]);
        return { sent: true };
      },
    },
  );

  const created = await service.createRsvp({
    guests: [{ fullName: 'Иван Петров', isChild: false }],
  });

  assert.equal(created.token, VALID_TOKEN);
  assert.deepEqual(calls, [
    'repository.createRsvp',
    ['notifications.notifyRsvpCreated', VALID_TOKEN],
  ]);
});

test('createGuestsService notifies after successful RSVP update', async () => {
  const calls = [];
  const updatedRsvp = {
    id: 1,
    token: VALID_TOKEN,
    attendance: 'attending',
    contactPhone: '+7',
    guests: [{ displayOrder: 1, fullName: 'Иван Петров', isChild: false }],
    createdAt: '2026-06-19T00:00:00.000Z',
    updatedAt: '2026-06-20T00:00:00.000Z',
  };
  const service = createGuestsService(
    {
      async updateByToken(token) {
        calls.push(['repository.updateByToken', token]);
        return updatedRsvp;
      },
    },
    {
      async notifyRsvpUpdated(rsvp) {
        calls.push(['notifications.notifyRsvpUpdated', rsvp.token]);
        return { sent: true };
      },
    },
  );

  const updated = await service.updateRsvpByToken(VALID_TOKEN, {
    contactPhone: '+7',
    guests: [{ fullName: 'Иван Петров', isChild: false }],
  });

  assert.equal(updated.token, VALID_TOKEN);
  assert.deepEqual(calls, [
    ['repository.updateByToken', VALID_TOKEN],
    ['notifications.notifyRsvpUpdated', VALID_TOKEN],
  ]);
});

test('createGuestsService skips notifications for validation errors and 404', async () => {
  let notificationCount = 0;
  const notifications = {
    async notifyRsvpCreated() {
      notificationCount += 1;
    },
    async notifyRsvpUpdated() {
      notificationCount += 1;
    },
  };
  const service = createGuestsService(
    {
      async createRsvp() {
        throw new Error('repository should not be called for invalid payload');
      },
      async updateByToken() {
        return null;
      },
    },
    notifications,
  );

  await assert.rejects(() => service.createRsvp({ guests: [] }), {
    status: 400,
    message: 'Укажите хотя бы одного гостя',
  });
  await assert.rejects(() => service.updateRsvpByToken(VALID_TOKEN, {
    guests: [{ fullName: 'Иван Петров', isChild: false }],
  }), {
    status: 404,
    message: 'Анкета не найдена',
  });
  assert.equal(notificationCount, 0);
});

test('createGuestsService keeps RSVP result when notification service fails', async () => {
  const createdRsvp = {
    id: 1,
    token: VALID_TOKEN,
    attendance: 'attending',
    contactPhone: PHONE,
    guests: [{ displayOrder: 1, fullName: 'Иван Петров', isChild: false }],
    createdAt: '2026-06-19T00:00:00.000Z',
    updatedAt: '2026-06-19T00:00:00.000Z',
  };
  const service = createGuestsService(
    {
      async createRsvp() {
        return createdRsvp;
      },
    },
    {
      async notifyRsvpCreated() {
        const err = new Error('telegram failed for Иван Петров');
        err.code = 'ETELEGRAM';
        throw err;
      },
    },
  );

  const logs = captureConsole();
  try {
    const created = await service.createRsvp({
      contactPhone: PHONE,
      guests: [{ fullName: 'Иван Петров', isChild: false }],
    });

    assert.equal(created.token, VALID_TOKEN);
    const output = logs.output();
    assert.equal(output.includes('ETELEGRAM'), true);
    assert.equal(output.includes('Иван Петров'), false);
    assert.equal(output.includes(PHONE), false);
  } finally {
    logs.restore();
  }
});

test('createGuestsService returns 404 for unknown token and 400 for invalid token', async () => {
  const service = createGuestsService({
    async findByToken() {
      return null;
    },
    async updateByToken() {
      return null;
    },
  });

  await assert.rejects(() => service.getRsvpByToken(VALID_TOKEN), {
    status: 404,
    message: 'Анкета не найдена',
  });

  await assert.rejects(() => service.updateRsvpByToken('invalid', {
    guests: [{ fullName: 'Иван Петров', isChild: false }],
  }), {
    status: 400,
    message: 'Некорректный токен анкеты',
  });
});

function captureConsole() {
  const original = {
    log: console.log,
    warn: console.warn,
    error: console.error,
  };
  const lines = [];

  console.log = (...args) => lines.push(args.join(' '));
  console.warn = (...args) => lines.push(args.join(' '));
  console.error = (...args) => lines.push(args.join(' '));

  return {
    output: () => lines.join('\n'),
    restore() {
      console.log = original.log;
      console.warn = original.warn;
      console.error = original.error;
    },
  };
}
