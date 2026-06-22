'use strict';

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://test:test@localhost:5432/test_db';
process.env.LOG_LEVEL = 'error';

const assert = require('node:assert/strict');
const test = require('node:test');

const { createVisitsRepository } = require('../server/repositories/visits.repository');

test('incrementTotal uses parameterized SQL and maps visit summary DTO', async () => {
  const calls = [];
  const repository = createVisitsRepository({
    async query(text, params) {
      calls.push({ text, params });
      return {
        rowCount: 1,
        rows: [{ total_count: '8', updated_at: '2026-06-20T00:00:00.000Z' }],
      };
    },
  });

  const summary = await repository.incrementTotal();

  assert.deepEqual(summary, {
    totalVisits: 8,
    updatedAt: '2026-06-20T00:00:00.000Z',
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].params, [1]);
  assert.match(calls[0].text, /\$1/);
  assert.match(calls[0].text, /ON CONFLICT/);
  assert.match(calls[0].text, /total_count = total_count \+ 1/);
});

test('getSummary ensures singleton row and reads summary by id', async () => {
  const calls = [];
  const repository = createVisitsRepository({
    async query(text, params) {
      calls.push({ text, params });
      if (text.includes('SELECT total_count')) {
        return {
          rowCount: 1,
          rows: [{ total_count: '3', updated_at: null }],
        };
      }
      return { rowCount: 1, rows: [] };
    },
  });

  const summary = await repository.getSummary();

  assert.deepEqual(summary, {
    totalVisits: 3,
    updatedAt: null,
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].params, [1]);
  assert.deepEqual(calls[1].params, [1]);
  assert.match(calls[0].text, /ON CONFLICT/);
  assert.match(calls[1].text, /WHERE id = \$1/);
});

test('repository logs errors without visitor personal data', async () => {
  const logs = captureConsole();
  const repository = createVisitsRepository({
    async query() {
      const err = new Error('database failed');
      err.code = 'ECONNRESET';
      throw err;
    },
  });

  try {
    await assert.rejects(() => repository.incrementTotal(), /database failed/);
    const output = logs.output();

    assert.equal(output.includes('ECONNRESET'), true);
    assert.equal(output.includes('127.0.0.1'), false);
    assert.equal(output.includes('Secret Browser'), false);
    assert.equal(output.includes('cookie'), false);
  } finally {
    logs.restore();
  }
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
