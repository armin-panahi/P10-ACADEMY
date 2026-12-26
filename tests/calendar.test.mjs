import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  conflicts,
  freeSlots,
  jalaliDate,
  moveDate,
  startMinutes,
  visibleDates,
} from '../src/calendar-helpers.ts'

const row = (id, time, minutes, status = 'planned', date = '2026-03-20') => ({
  id,
  date,
  time,
  minutes,
  status,
})

test('week starts Saturday and crosses Gregorian year without skipping a day', () => {
  assert.deepEqual(visibleDates('2026-12-31', 'week'), [
    '2026-12-26',
    '2026-12-27',
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
  ])
  assert.equal(moveDate('2026-12-31', 'week', -1), '2026-12-24')
  assert.deepEqual(visibleDates('2027-01-01', 'day'), ['2027-01-01'])
  assert.equal(moveDate('2026-12-31', 'day', 1), '2027-01-01')
})

test('Jalali month navigation respects leap Esfand and clamps days 31/30/29', () => {
  const leap = visibleDates('2025-03-12', 'month')
  assert.equal(leap.length, 30)
  assert.equal(leap.at(-1), '2025-03-20')
  assert.equal(visibleDates('2026-03-20', 'month').length, 29)
  assert.equal(visibleDates('2025-03-21', 'month').length, 31)
  assert.deepEqual(jalaliDate(moveDate('2025-03-21', 'month', -1)), { jy: 1403, jm: 12, jd: 1 })
  assert.deepEqual(jalaliDate(moveDate('2025-09-22', 'month', 1)), { jy: 1404, jm: 7, jd: 30 })
  assert.deepEqual(jalaliDate(moveDate('2025-03-20', 'month', 12)), { jy: 1404, jm: 12, jd: 29 })
})

test('conflicts compare only overlapping active intervals on the destination date, excluding the moving lesson', () => {
  const selected = row('moving', '09:00', 60)
  const rows = [
    selected,
    row('before', '08:00', 60),
    row('after', '10:00', 60),
    row('left', '08:59', 2),
    row('right', '09:59', 2, 'held'),
    row('no', '09:15', 30, 'cancelled'),
    row('missed', '09:50', 30, 'absent'),
    row('another', '09:00', 60, 'planned', '2026-03-21'),
  ]
  assert.deepEqual(
    conflicts(selected, rows).map((l) => l.id),
    ['left', 'right'],
  )
  assert.equal(conflicts({ ...selected, status: 'absent' }, rows).length, 0)
  assert.deepEqual(
    conflicts({ ...selected, date: '2026-03-21' }, rows).map((l) => l.id),
    ['another'],
  )
})

test('free time merges nested, adjacent and unsorted classes and clips them to the workday', () => {
  const rows = [
    row('a', '10:00', 90),
    row('b', '09:00', 120),
    row('c', '10:15', 20),
    row('d', '11:30', 30, 'held'),
    row('e', '07:00', 90),
    row('f', '15:30', 120),
    row('g', '08:30', 30, 'absent'),
    row('h', '13:00', 30, 'cancelled'),
  ]
  const from = startMinutes('08:00'),
    to = startMinutes('16:00')
  assert.deepEqual(freeSlots(rows, from, to), [
    { start: 510, end: 540 },
    { start: 720, end: 930 },
  ])
  assert.deepEqual(freeSlots([], from, to), [{ start: 480, end: 960 }])
  assert.deepEqual(freeSlots([row('all', '00:00', 1440)], from, to), [])
})
import { calendarFile } from '../src/calendar-export.ts'
test('calendar export only includes planned classes, hides names by default, escapes labels and strips notes', () => {
  const l = {
    id: 'a',
    studentId: 'b',
    date: '2026-03-21',
    time: '09:45',
    minutes: 90,
    status: 'planned',
    topic: 'private',
  }
  const output = calendarFile([l, { ...l, status: 'cancelled' }], new Map())
  assert.equal(output.match(/BEGIN:VEVENT/g).length, 1)
  assert.match(output, /DTSTART;TZID=Asia\/Tehran:20260321T094500/)
  assert.match(output, /DURATION:PT90M/)
  assert.doesNotMatch(output, /private/)
  assert.doesNotMatch(calendarFile([l], new Map([['b', 'نام\nINJECT:1']])), /\r\nINJECT/)
})
