'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const {
  countChildren,
  countGuests,
  formatCount,
  formatDateTime,
  formatGuests,
  normalizeResponse,
} = require('../public/js/admin');

test('normalizeResponse trims fields and sorts guests by displayOrder', () => {
  const response = normalizeResponse({
    id: '7',
    token: 'token',
    attendance: 'attending',
    contactName: ' Анна ',
    contactPhone: ' +7 ',
    comment: ' Комментарий ',
    guests: [
      { displayOrder: 2, fullName: ' Маша ', isChild: true },
      { displayOrder: 1, fullName: ' Иван ', isChild: false },
    ],
    createdAt: '2026-06-19T00:00:00.000Z',
    updatedAt: '2026-06-20T00:00:00.000Z',
  });

  assert.equal(response.id, 7);
  assert.equal(response.contactPhone, '+7');
  assert.equal(response.contactName, undefined);
  assert.equal(response.comment, undefined);
  assert.equal(response.attendance, undefined);
  assert.deepEqual(response.guests.map((guest) => guest.fullName), ['Иван', 'Маша']);
  assert.deepEqual(response.guests.map((guest) => guest.isChild), [false, true]);
});

test('formatGuests marks children and handles empty guest list', () => {
  assert.equal(formatGuests([]), '—');
  assert.equal(
    formatGuests([
      { fullName: 'Иван', isChild: false },
      { fullName: 'Маша', isChild: true },
    ]),
    'Иван\nМаша (ребёнок)',
  );
});

test('formatDateTime returns readable Russian date or dash', () => {
  assert.match(formatDateTime('2026-06-20T00:00:00.000Z'), /\d{2}\.\d{2}\.\d{4}/);
  assert.equal(formatDateTime('not-a-date'), '—');
  assert.equal(formatDateTime(null), '—');
});

test('count helpers and plural forms handle admin summary labels', () => {
  const responses = [
    { guests: [{ isChild: false }, { isChild: true }] },
    { guests: [{ isChild: true }] },
  ];

  assert.equal(countGuests(responses), 3);
  assert.equal(countChildren(responses), 2);
  assert.equal(formatCount(1, ['анкета', 'анкеты', 'анкет']), '1 анкета');
  assert.equal(formatCount(3, ['анкета', 'анкеты', 'анкет']), '3 анкеты');
  assert.equal(formatCount(12, ['анкета', 'анкеты', 'анкет']), '12 анкет');
});
