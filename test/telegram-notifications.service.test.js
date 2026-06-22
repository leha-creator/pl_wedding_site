'use strict';

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://test:test@localhost:5432/test_db';
process.env.LOG_LEVEL = 'debug';

const assert = require('node:assert/strict');
const test = require('node:test');

const {
  createTelegramNotificationsService,
  getTelegramConfigState,
} = require('../server/services/telegram-notifications.service');

const RSVP_TOKEN = '123e4567-e89b-42d3-a456-426614174000';
const BOT_TOKEN = '123456:secret-bot-token';
const CHAT_ID = '-1009876543210';
const GUEST_NAME = 'Иван <Петров> & _семья_*';
const CHILD_NAME = 'Маша Петрова';
const PHONE = '+7 999 000-00-00';

test('getTelegramConfigState treats empty and partial config safely', () => {
  assert.deepEqual(
    getTelegramConfigState({ telegramBotToken: null, telegramChatId: null }, async () => {}),
    { enabled: false, reason: 'disabled' },
  );
  assert.deepEqual(
    getTelegramConfigState({ telegramBotToken: BOT_TOKEN, telegramChatId: null }, async () => {}),
    { enabled: false, reason: 'partial_config' },
  );
  assert.deepEqual(
    getTelegramConfigState({ telegramBotToken: BOT_TOKEN, telegramChatId: CHAT_ID }, null),
    { enabled: false, reason: 'fetch_unavailable' },
  );
});

test('notifyRsvpCreated returns disabled result without calling fetch or leaking PII', async () => {
  let fetchCalled = false;
  const service = createTelegramNotificationsService({
    config: { telegramBotToken: null, telegramChatId: null },
    async fetchImpl() {
      fetchCalled = true;
      throw new Error('fetch should not be called');
    },
  });

  const logs = captureConsole();
  try {
    const result = await service.notifyRsvpCreated(createRsvpFixture());

    assert.deepEqual(result, { sent: false, reason: 'disabled' });
    assert.equal(fetchCalled, false);
    assert.equal(logs.output().includes(GUEST_NAME), false);
    assert.equal(logs.output().includes(PHONE), false);
  } finally {
    logs.restore();
  }
});

test('notifyRsvpCreated sends Telegram payload and keeps logs sanitized', async () => {
  const requests = [];
  const service = createTelegramNotificationsService({
    config: { telegramBotToken: BOT_TOKEN, telegramChatId: CHAT_ID },
    async fetchImpl(url, options) {
      requests.push({ url, options });
      return {
        ok: true,
        status: 200,
        async json() {
          return { ok: true, result: { message_id: 77 } };
        },
      };
    },
  });

  const logs = captureConsole();
  try {
    const result = await service.notifyRsvpCreated(createRsvpFixture());

    assert.deepEqual(result, { sent: true, telegramMessageId: 77 });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`);
    assert.equal(requests[0].options.method, 'POST');

    const body = JSON.parse(requests[0].options.body);
    assert.equal(body.chat_id, CHAT_ID);
    assert.equal(body.parse_mode, undefined);
    assert.equal(body.text.includes('Новая анкета RSVP'), true);
    assert.equal(body.text.includes(GUEST_NAME), true);
    assert.equal(body.text.includes(CHILD_NAME), true);
    assert.equal(body.text.includes(PHONE), true);

    const output = logs.output();
    assert.equal(output.includes(BOT_TOKEN), false);
    assert.equal(output.includes(CHAT_ID), false);
    assert.equal(output.includes(GUEST_NAME), false);
    assert.equal(output.includes(CHILD_NAME), false);
    assert.equal(output.includes(PHONE), false);
    assert.equal(output.includes('guestCount'), true);
    assert.equal(output.includes('durationMs'), true);
  } finally {
    logs.restore();
  }
});

test('notifyRsvpUpdated handles Telegram non-2xx response without leaking secrets', async () => {
  const service = createTelegramNotificationsService({
    config: { telegramBotToken: BOT_TOKEN, telegramChatId: CHAT_ID },
    async fetchImpl() {
      return {
        ok: false,
        status: 401,
        async json() {
          return { ok: false, description: 'Unauthorized' };
        },
      };
    },
  });

  const logs = captureConsole();
  try {
    const result = await service.notifyRsvpUpdated(createRsvpFixture());

    assert.deepEqual(result, { sent: false, reason: 'telegram_error', status: 401 });
    const output = logs.output();
    assert.equal(output.includes(BOT_TOKEN), false);
    assert.equal(output.includes(CHAT_ID), false);
    assert.equal(output.includes(GUEST_NAME), false);
    assert.equal(output.includes(PHONE), false);
    assert.equal(output.includes('telegram_error'), true);
  } finally {
    logs.restore();
  }
});

test('notifyRsvpUpdated handles network errors as controlled failure', async () => {
  const service = createTelegramNotificationsService({
    config: { telegramBotToken: BOT_TOKEN, telegramChatId: CHAT_ID },
    async fetchImpl() {
      const err = new Error('network down');
      err.code = 'ECONNRESET';
      throw err;
    },
  });

  const logs = captureConsole();
  try {
    const result = await service.notifyRsvpUpdated(createRsvpFixture());

    assert.deepEqual(result, { sent: false, reason: 'fetch_error' });
    const output = logs.output();
    assert.equal(output.includes('ECONNRESET'), true);
    assert.equal(output.includes(BOT_TOKEN), false);
    assert.equal(output.includes(CHAT_ID), false);
    assert.equal(output.includes(GUEST_NAME), false);
    assert.equal(output.includes(PHONE), false);
  } finally {
    logs.restore();
  }
});

function createRsvpFixture() {
  return {
    id: 1,
    token: RSVP_TOKEN,
    attendance: 'attending',
    contactPhone: PHONE,
    guests: [
      { id: 1, rsvpId: 1, displayOrder: 1, fullName: GUEST_NAME, isChild: false },
      { id: 2, rsvpId: 1, displayOrder: 2, fullName: CHILD_NAME, isChild: true },
    ],
    createdAt: '2026-06-22T10:00:00.000Z',
    updatedAt: '2026-06-22T11:00:00.000Z',
  };
}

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
