import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  dayIndex,
  dayName,
  daysBetween,
  formatLong,
  formatShort,
  formatWeekRange,
  isInWeek,
  joinSpanish,
  monday,
  nextWeek,
  relativeDayName,
  today,
  weekDays,
  weekKey,
  weekStart,
} from '../core/dates.ts';
import { FRIDAY, MONDAY, WEEK } from './helpers.ts';

test('today() is the date in Madrid, not in UTC', () => {
  // 23:30 UTC in December is already the next day in Madrid (UTC+1).
  assert.equal(today(new Date('2026-12-11T23:30:00Z')), '2026-12-12');
  assert.equal(today(new Date('2026-12-11T10:00:00Z')), '2026-12-11');
  // And in summer Madrid is UTC+2.
  assert.equal(today(new Date('2026-06-30T22:30:00Z')), '2026-07-01');
});

test('weeks start on Monday', () => {
  assert.equal(dayIndex(MONDAY), 0);
  assert.equal(dayIndex(FRIDAY), 4);
  assert.equal(dayName(FRIDAY), 'viernes');
  assert.equal(monday(FRIDAY), MONDAY);
  assert.equal(monday(MONDAY), MONDAY);
});

test('the week of the mockup is 2026-W50, Monday the 7th to Sunday the 13th', () => {
  assert.equal(weekKey(FRIDAY), WEEK);
  assert.equal(weekStart(WEEK), MONDAY);
  assert.deepEqual(weekDays(WEEK), [
    '2026-12-07', '2026-12-08', '2026-12-09',
    '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13',
  ]);
  assert.ok(isInWeek(FRIDAY, WEEK));
  assert.ok(!isInWeek('2026-12-14', WEEK));
  assert.equal(nextWeek(WEEK), '2026-W51');
});

test('every date lands in the ISO week that starts on its own Monday', () => {
  // Covers the year boundary, where the ISO week belongs to the year of its Thursday.
  let date = '2026-11-01';
  for (let i = 0; i < 120; i++) {
    const key = weekKey(date);
    assert.equal(weekStart(key), monday(date), `${date} -> ${key}`);
    assert.deepEqual(weekDays(key).includes(date), true, `${date} missing from ${key}`);
    date = addDays(date, 1);
  }
});

test('date arithmetic survives the end of a month and a year', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(daysBetween(MONDAY, FRIDAY), 4);
  assert.equal(daysBetween(FRIDAY, MONDAY), -4);
});

test('the Spanish date lines read as in the mockup', () => {
  assert.equal(formatLong(FRIDAY), 'Viernes, 11 de diciembre');
  assert.equal(formatWeekRange(WEEK), 'Semana del 7 al 13 de diciembre');
  assert.equal(formatWeekRange('2026-W53'), 'Semana del 28 de diciembre al 3 de enero');
});

test('days are named relative to today, and lists join with "y"', () => {
  assert.equal(relativeDayName(FRIDAY, FRIDAY), 'hoy');
  assert.equal(relativeDayName('2026-12-12', FRIDAY), 'mañana');
  assert.equal(relativeDayName('2026-12-13', FRIDAY), 'domingo');
  assert.equal(joinSpanish(['hoy']), 'hoy');
  assert.equal(joinSpanish(['hoy', 'mañana']), 'hoy y mañana');
  assert.equal(joinSpanish(['hoy', 'sábado', 'domingo']), 'hoy, sábado y domingo');
});

test('the short date names the day, and says so when it is today', () => {
  assert.equal(formatShort('2026-12-12', '2026-12-12'), 'Hoy, sábado 12');
  assert.equal(formatShort('2026-12-14', '2026-12-12'), 'Lunes 14');
  assert.equal(formatShort('2026-12-14'), 'Lunes 14', 'no today, no "Hoy"');
});
