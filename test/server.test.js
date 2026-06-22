'use strict';

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://test:test@localhost:5432/test_db';
process.env.LOG_LEVEL = 'debug';

const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');

const { createApp } = require('../server/app');
const { parseLogLevel, parsePort, parseTelegramConfig } = require('../server/config/env');
const { errorHandler } = require('../server/middleware/error-handler');
const { createVisitsService } = require('../server/services/visits.service');

test('parsePort нормализует пустое значение и валидирует диапазон', () => {
  assert.equal(parsePort(undefined, 3000), 3000);
  assert.equal(parsePort('8080', 3000), 8080);
  assert.throws(() => parsePort('70000', 3000), /PORT/);
  assert.throws(() => parsePort('abc', 3000), /PORT/);
});

test('parseLogLevel нормализует регистр и отбрасывает неизвестные уровни', () => {
  assert.equal(parseLogLevel(undefined, 'info'), 'info');
  assert.equal(parseLogLevel(' DEBUG ', 'info'), 'debug');
  assert.throws(() => parseLogLevel('trace', 'info'), /LOG_LEVEL/);
});

test('parseTelegramConfig принимает пустую или полную пару настроек', () => {
  assert.deepEqual(parseTelegramConfig({}), {
    telegramBotToken: null,
    telegramChatId: null,
  });
  assert.deepEqual(parseTelegramConfig({ botToken: ' token ', chatId: ' chat ' }), {
    telegramBotToken: 'token',
    telegramChatId: 'chat',
  });
  assert.throws(() => parseTelegramConfig({ botToken: 'token' }), /TELEGRAM_BOT_TOKEN/);
  assert.throws(() => parseTelegramConfig({ chatId: 'chat' }), /TELEGRAM_BOT_TOKEN/);
});

test('GET /api/health возвращает 200, когда PostgreSQL доступна', async () => {
  const app = createApp({
    db: {
      async healthCheck() {
        return { ok: true, durationMs: 1.23 };
      },
    },
  });

  const { baseUrl, close } = await listen(app);
  try {
    const response = await fetch(`${baseUrl}/api/health`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body, {
      status: 'ok',
      database: {
        status: 'ok',
        durationMs: 1.23,
      },
    });
  } finally {
    await close();
  }
});

test('GET /api/health возвращает 503 без утечки DATABASE_URL', async () => {
  const secretUrl = 'postgres://secret-user:secret-pass@localhost:5432/private_db';
  const app = createApp({
    db: {
      async healthCheck() {
        const err = new Error(`connection failed for ${secretUrl}`);
        err.code = 'ECONNREFUSED';
        throw err;
      },
    },
  });

  const logs = captureConsole();
  const { baseUrl, close } = await listen(app);
  try {
    const response = await fetch(`${baseUrl}/api/health`);
    const responseText = await response.text();
    const body = JSON.parse(responseText);

    assert.equal(response.status, 503);
    assert.deepEqual(body, {
      status: 'error',
      database: {
        status: 'unavailable',
      },
      error: 'База данных временно недоступна',
    });
    assert.equal(responseText.includes(secretUrl), false);
    assert.equal(logs.output().includes(secretUrl), false);
  } finally {
    logs.restore();
    await close();
  }
});

test('GET / учитывает успешную загрузку лендинга', async () => {
  let incrementCount = 0;
  const app = createApp({
    db: {
      async healthCheck() {
        return { ok: true, durationMs: 1 };
      },
    },
    visitsService: createVisitsService({
      async incrementTotal() {
        incrementCount += 1;
        return { totalVisits: incrementCount, updatedAt: '2026-06-20T00:00:00.000Z' };
      },
      async getSummary() {
        return { totalVisits: incrementCount, updatedAt: null };
      },
    }),
  });

  const { baseUrl, close } = await listen(app);
  try {
    const response = await fetch(`${baseUrl}/`);
    const body = await response.text();
    await waitForVisitCounter();

    assert.equal(response.status, 200);
    assert.equal(body.includes('Павел'), true);
    assert.equal(incrementCount, 1);
  } finally {
    await close();
  }
});

test('API и static assets не увеличивают счётчик посещений', async () => {
  let incrementCount = 0;
  const app = createApp({
    db: {
      async healthCheck() {
        return { ok: true, durationMs: 1 };
      },
    },
    guestsService: {
      async getRsvpByToken() {
        return createRsvpFixture();
      },
    },
    visitsService: createVisitsService({
      async incrementTotal() {
        incrementCount += 1;
        return { totalVisits: incrementCount, updatedAt: '2026-06-20T00:00:00.000Z' };
      },
      async getSummary() {
        return { totalVisits: incrementCount, updatedAt: null };
      },
    }),
  });

  const { baseUrl, close } = await listen(app);
  try {
    const healthResponse = await fetch(`${baseUrl}/api/health`);
    const guestResponse = await fetch(`${baseUrl}/api/guests/${RSVP_TOKEN}`);
    const assetResponse = await fetch(`${baseUrl}/js/main.js`);
    await waitForVisitCounter();

    assert.equal(healthResponse.status, 200);
    assert.equal(guestResponse.status, 200);
    assert.equal(assetResponse.status, 200);
    assert.equal(incrementCount, 0);
  } finally {
    await close();
  }
});

test('GET /api/visits/summary возвращает агрегированный счётчик', async () => {
  const app = createApp({
    db: {
      async healthCheck() {
        return { ok: true, durationMs: 1 };
      },
    },
    visitsService: {
      async recordLandingVisit() {
        return { tracked: false, reason: 'path' };
      },
      async getVisitSummary() {
        return { totalVisits: 42, updatedAt: '2026-06-20T00:00:00.000Z' };
      },
    },
  });

  const { baseUrl, close } = await listen(app);
  try {
    const response = await fetch(`${baseUrl}/api/visits/summary`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body, {
      totalVisits: 42,
      updatedAt: '2026-06-20T00:00:00.000Z',
    });
  } finally {
    await close();
  }
});

test('ошибка записи посещения не ломает отдачу лендинга и не раскрывает приватные данные', async () => {
  const logs = captureConsole();
  const app = createApp({
    db: {
      async healthCheck() {
        return { ok: true, durationMs: 1 };
      },
    },
    visitsService: {
      async recordLandingVisit() {
        const err = new Error('write failed for 127.0.0.1 Secret Browser');
        err.code = 'ECONNRESET';
        throw err;
      },
      async getVisitSummary() {
        return { totalVisits: 0, updatedAt: null };
      },
    },
  });

  const { baseUrl, close } = await listen(app);
  try {
    const response = await fetch(`${baseUrl}/`);
    const body = await response.text();
    await waitForVisitCounter();
    const output = logs.output();

    assert.equal(response.status, 200);
    assert.equal(body.includes('Павел'), true);
    assert.equal(output.includes('не удалось записать посещение'), true);
    assert.equal(output.includes('ECONNRESET'), true);
    assert.equal(output.includes('127.0.0.1'), false);
    assert.equal(output.includes('Secret Browser'), false);
  } finally {
    logs.restore();
    await close();
  }
});

test('POST /api/guests возвращает 201 и не пишет ФИО в логи', async () => {
  const guestName = 'Иван Петров';
  const app = createApp({
    db: {
      async healthCheck() {
        return { ok: true, durationMs: 1 };
      },
    },
    guestsService: {
      async createRsvp(payload) {
        assert.equal(payload.guests[0].fullName, guestName);
        return createRsvpFixture({ guests: [{ displayOrder: 1, fullName: guestName, isChild: false }] });
      },
    },
  });

  const logs = captureConsole();
  const { baseUrl, close } = await listen(app);
  try {
    const response = await fetch(`${baseUrl}/api/guests`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        guests: [{ fullName: guestName, isChild: false }],
      }),
    });
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.token, RSVP_TOKEN);
    assert.equal(body.guests[0].fullName, guestName);
    assert.equal(logs.output().includes(guestName), false);
  } finally {
    logs.restore();
    await close();
  }
});

test('GET /api/guests/:token возвращает сохранённую анкету', async () => {
  const app = createApp({
    db: {
      async healthCheck() {
        return { ok: true, durationMs: 1 };
      },
    },
    guestsService: {
      async getRsvpByToken(token) {
        assert.equal(token, RSVP_TOKEN);
        return createRsvpFixture();
      },
    },
  });

  const { baseUrl, close } = await listen(app);
  try {
    const response = await fetch(`${baseUrl}/api/guests/${RSVP_TOKEN}`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.token, RSVP_TOKEN);
    assert.equal(body.guests.length, 1);
  } finally {
    await close();
  }
});

test('PUT /api/guests/:token обновляет анкету', async () => {
  const app = createApp({
    db: {
      async healthCheck() {
        return { ok: true, durationMs: 1 };
      },
    },
    guestsService: {
      async updateRsvpByToken(token, payload) {
        assert.equal(token, RSVP_TOKEN);
        assert.equal(payload.attendance, undefined);
        return createRsvpFixture({ attendance: 'attending' });
      },
    },
  });

  const { baseUrl, close } = await listen(app);
  try {
    const response = await fetch(`${baseUrl}/api/guests/${RSVP_TOKEN}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        guests: [{ fullName: 'Иван Петров', isChild: false }],
      }),
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.attendance, 'attending');
  } finally {
    await close();
  }
});

test('API анкеты возвращает 400 и 404 через errorHandler', async () => {
  const app = createApp({
    db: {
      async healthCheck() {
        return { ok: true, durationMs: 1 };
      },
    },
    guestsService: {
      async createRsvp() {
        const err = new Error('Укажите хотя бы одного гостя');
        err.status = 400;
        throw err;
      },
      async getRsvpByToken() {
        const err = new Error('Анкета не найдена');
        err.status = 404;
        throw err;
      },
    },
  });

  const { baseUrl, close } = await listen(app);
  try {
    const createResponse = await fetch(`${baseUrl}/api/guests`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ guests: [] }),
    });
    const createBody = await createResponse.json();

    const getResponse = await fetch(`${baseUrl}/api/guests/${RSVP_TOKEN}`);
    const getBody = await getResponse.json();

    assert.equal(createResponse.status, 400);
    assert.deepEqual(createBody, { error: 'Укажите хотя бы одного гостя' });
    assert.equal(getResponse.status, 404);
    assert.deepEqual(getBody, { error: 'Анкета не найдена' });
  } finally {
    await close();
  }
});

test('неизвестный API маршрут по-прежнему возвращает 404', async () => {
  const app = createApp({
    db: {
      async healthCheck() {
        return { ok: true, durationMs: 1 };
      },
    },
  });

  const { baseUrl, close } = await listen(app);
  try {
    const response = await fetch(`${baseUrl}/api/unknown-route`);
    const body = await response.json();

    assert.equal(response.status, 404);
    assert.deepEqual(body, { error: 'Маршрут не найден: GET /api/unknown-route' });
  } finally {
    await close();
  }
});

test('errorHandler возвращает структурированный JSON для ошибок', () => {
  const req = { method: 'GET', originalUrl: '/api/missing' };
  const res = createMockResponse();
  const err = new Error('Проверочная ошибка');
  err.status = 400;

  errorHandler(err, req, res, () => {});

  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { error: 'Проверочная ошибка' });
});

const RSVP_TOKEN = '123e4567-e89b-42d3-a456-426614174000';

function createRsvpFixture(overrides = {}) {
  return {
    id: 1,
    token: RSVP_TOKEN,
    attendance: 'attending',
    contactPhone: null,
    guests: [{ id: 1, rsvpId: 1, displayOrder: 1, fullName: 'Иван Петров', isChild: false }],
    createdAt: '2026-06-19T00:00:00.000Z',
    updatedAt: '2026-06-19T00:00:00.000Z',
    ...overrides,
  };
}

/**
 * @param {import('express').Express} app
 * @returns {Promise<{ baseUrl: string, close: () => Promise<void> }>}
 */
function listen(app) {
  const server = http.createServer(app);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((closeResolve, closeReject) => {
          server.close((err) => (err ? closeReject(err) : closeResolve()));
        }),
      });
    });
  });
}

function createMockResponse() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function waitForVisitCounter() {
  return new Promise((resolve) => {
    setTimeout(resolve, 10);
  });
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
