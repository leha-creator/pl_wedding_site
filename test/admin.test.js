'use strict';

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://test:test@localhost:5432/test_db';
process.env.LOG_LEVEL = 'debug';

const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');

const { createApp } = require('../server/app');
const { createAdminRepository } = require('../server/repositories/admin.repository');
const { createAdminService } = require('../server/services/admin.service');

const ADMIN_USER = 'admin';
const ADMIN_PASSWORD = 'secret-password';
const GUEST_NAME = 'Иван Петров';
const GUEST_PHONE = '+7 999 111-22-33';

test('admin routes reject missing Basic Auth credentials', async () => {
  const app = createAdminTestApp();
  const logs = captureConsole();
  const { baseUrl, close } = await listen(app);

  try {
    const response = await fetch(`${baseUrl}/api/admin/responses`);
    const body = await response.json();
    const output = logs.output();

    assert.equal(response.status, 401);
    assert.match(response.headers.get('www-authenticate'), /Basic/);
    assert.deepEqual(body, { error: 'Требуется авторизация' });
    assert.equal(output.includes(ADMIN_PASSWORD), false);
    assert.equal(output.includes(GUEST_NAME), false);
  } finally {
    logs.restore();
    await close();
  }
});

test('admin routes reject invalid Basic Auth credentials without leaking secrets', async () => {
  const app = createAdminTestApp();
  const logs = captureConsole();
  const { baseUrl, close } = await listen(app);

  try {
    const response = await fetch(`${baseUrl}/api/admin/summary`, {
      headers: { authorization: basicAuth(ADMIN_USER, 'wrong-secret') },
    });
    const body = await response.json();
    const output = logs.output();

    assert.equal(response.status, 401);
    assert.deepEqual(body, { error: 'Требуется авторизация' });
    assert.equal(output.includes('wrong-secret'), false);
    assert.equal(output.includes(ADMIN_PASSWORD), false);
  } finally {
    logs.restore();
    await close();
  }
});

test('GET /api/admin/responses returns protected RSVP list without logging personal data', async () => {
  const app = createAdminTestApp();
  const logs = captureConsole();
  const { baseUrl, close } = await listen(app);

  try {
    const response = await fetch(`${baseUrl}/api/admin/responses`, {
      headers: { authorization: basicAuth(ADMIN_USER, ADMIN_PASSWORD) },
    });
    const body = await response.json();
    const output = logs.output();

    assert.equal(response.status, 200);
    assert.equal(body.responses.length, 1);
    assert.equal(body.responses[0].contactPhone, GUEST_PHONE);
    assert.equal(body.responses[0].guests[0].fullName, GUEST_NAME);
    assert.match(output, /responseCount/);
    assert.equal(output.includes(ADMIN_PASSWORD), false);
    assert.equal(output.includes(GUEST_NAME), false);
    assert.equal(output.includes(GUEST_PHONE), false);
  } finally {
    logs.restore();
    await close();
  }
});

test('GET /api/admin/summary returns visits and RSVP aggregates', async () => {
  const app = createAdminTestApp();
  const { baseUrl, close } = await listen(app);

  try {
    const response = await fetch(`${baseUrl}/api/admin/summary`, {
      headers: { authorization: basicAuth(ADMIN_USER, ADMIN_PASSWORD) },
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body, {
      totalVisits: 42,
      visitsUpdatedAt: '2026-06-20T00:00:00.000Z',
      totalResponses: 3,
      totalGuests: 5,
      childGuests: 2,
    });
  } finally {
    await close();
  }
});

test('GET /admin serves protected admin HTML only with credentials', async () => {
  const app = createAdminTestApp();
  const { baseUrl, close } = await listen(app);

  try {
    const rejected = await fetch(`${baseUrl}/admin`);
    const accepted = await fetch(`${baseUrl}/admin`, {
      headers: { authorization: basicAuth(ADMIN_USER, ADMIN_PASSWORD) },
    });
    const html = await accepted.text();

    assert.equal(rejected.status, 401);
    assert.equal(accepted.status, 200);
    assert.equal(html.includes('Ответы гостей'), true);
    assert.equal(html.includes('/js/admin.js'), true);
  } finally {
    await close();
  }
});

test('admin repository maps RSVP rows and uses parameterized guest lookup', async () => {
  const calls = [];
  const repository = createAdminRepository({
    async query(text, params) {
      calls.push({ text, params });
      if (text.includes('FROM rsvp_responses') && text.includes('ORDER BY updated_at')) {
        return { rowCount: 1, rows: [responseRow()] };
      }
      return { rowCount: 1, rows: [guestRow()] };
    },
  });

  const responses = await repository.listResponses();

  assert.equal(responses.length, 1);
  assert.equal(responses[0].guests[0].fullName, GUEST_NAME);
  assert.match(calls[1].text, /\$1::bigint\[\]/);
  assert.deepEqual(calls[1].params, [[7]]);
});

test('admin service combines response stats and visit summary', async () => {
  const service = createAdminService(
    {
      async listResponses() {
        return [];
      },
      async getResponseStats() {
        return {
          totalResponses: 3,
          totalGuests: 5,
          childGuests: 2,
        };
      },
    },
    {
      async getVisitSummary() {
        return { totalVisits: 42, updatedAt: '2026-06-20T00:00:00.000Z' };
      },
    },
  );

  const summary = await service.getSummary();

  assert.deepEqual(summary, {
    totalVisits: 42,
    visitsUpdatedAt: '2026-06-20T00:00:00.000Z',
    totalResponses: 3,
    totalGuests: 5,
    childGuests: 2,
  });
});

function createAdminTestApp() {
  return createApp({
    db: {
      async healthCheck() {
        return { ok: true, durationMs: 1 };
      },
    },
    adminAuth: {
      username: ADMIN_USER,
      password: ADMIN_PASSWORD,
    },
    adminService: {
      async listResponses() {
        return [createAdminResponseFixture()];
      },
      async getSummary() {
        return {
          totalVisits: 42,
          visitsUpdatedAt: '2026-06-20T00:00:00.000Z',
          totalResponses: 3,
          totalGuests: 5,
          childGuests: 2,
        };
      },
    },
  });
}

function createAdminResponseFixture() {
  return {
    id: 7,
    token: '123e4567-e89b-42d3-a456-426614174000',
    contactPhone: GUEST_PHONE,
    guests: [{ id: 11, rsvpId: 7, displayOrder: 1, fullName: GUEST_NAME, isChild: false }],
    createdAt: '2026-06-19T00:00:00.000Z',
    updatedAt: '2026-06-20T00:00:00.000Z',
  };
}

function responseRow() {
  return {
    id: '7',
    token: '123e4567-e89b-42d3-a456-426614174000',
    contact_phone: GUEST_PHONE,
    created_at: '2026-06-19T00:00:00.000Z',
    updated_at: '2026-06-20T00:00:00.000Z',
  };
}

function guestRow() {
  return {
    id: '11',
    rsvp_id: '7',
    display_order: 1,
    full_name: GUEST_NAME,
    is_child: false,
    created_at: '2026-06-19T00:00:00.000Z',
    updated_at: '2026-06-20T00:00:00.000Z',
  };
}

function basicAuth(username, password) {
  return `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
}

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
