'use strict';

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://test:test@localhost:5432/test_db';
process.env.LOG_LEVEL = 'debug';

const assert = require('node:assert/strict');
const test = require('node:test');

const { createVisitsService } = require('../server/services/visits.service');

test('recordLandingVisit increments only successful landing page loads', async () => {
  let incrementCount = 0;
  const service = createVisitsService({
    async incrementTotal() {
      incrementCount += 1;
      return { totalVisits: incrementCount, updatedAt: '2026-06-20T00:00:00.000Z' };
    },
    async getSummary() {
      return { totalVisits: incrementCount, updatedAt: null };
    },
  });

  const trackedRoot = await service.recordLandingVisit({ method: 'GET', path: '/', statusCode: 200 });
  const trackedIndex = await service.recordLandingVisit({ method: 'GET', path: '/index.html', statusCode: 304 });
  const skippedApi = await service.recordLandingVisit({ method: 'GET', path: '/api/health', statusCode: 200 });
  const skippedStatic = await service.recordLandingVisit({ method: 'GET', path: '/js/main.js', statusCode: 200 });
  const skippedPost = await service.recordLandingVisit({ method: 'POST', path: '/', statusCode: 200 });
  const skippedStatus = await service.recordLandingVisit({ method: 'GET', path: '/', statusCode: 404 });

  assert.equal(trackedRoot.tracked, true);
  assert.equal(trackedIndex.tracked, true);
  assert.equal(skippedApi.tracked, false);
  assert.equal(skippedStatic.tracked, false);
  assert.equal(skippedPost.tracked, false);
  assert.equal(skippedStatus.tracked, false);
  assert.equal(incrementCount, 2);
});

test('recordLandingVisit logs technical metadata without visitor personal data', async () => {
  const logs = captureConsole();
  const service = createVisitsService({
    async incrementTotal() {
      return { totalVisits: 5, updatedAt: '2026-06-20T00:00:00.000Z' };
    },
    async getSummary() {
      return { totalVisits: 5, updatedAt: null };
    },
  });

  try {
    await service.recordLandingVisit({
      method: 'GET',
      path: '/',
      statusCode: 200,
      ip: '127.0.0.1',
      userAgent: 'Secret Browser',
      cookie: 'session=secret',
    });

    const output = logs.output();
    assert.equal(output.includes('totalVisits'), true);
    assert.equal(output.includes('127.0.0.1'), false);
    assert.equal(output.includes('Secret Browser'), false);
    assert.equal(output.includes('session=secret'), false);
  } finally {
    logs.restore();
  }
});

test('getVisitSummary returns repository summary', async () => {
  const service = createVisitsService({
    async incrementTotal() {
      throw new Error('not expected');
    },
    async getSummary() {
      return { totalVisits: 12, updatedAt: '2026-06-20T00:00:00.000Z' };
    },
  });

  const summary = await service.getVisitSummary();

  assert.deepEqual(summary, {
    totalVisits: 12,
    updatedAt: '2026-06-20T00:00:00.000Z',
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
