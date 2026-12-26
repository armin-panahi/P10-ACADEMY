import type { Lesson } from './model.ts'

function fold(line: string) {
  const encoder = new TextEncoder()
  let out = '',
    length = 0
  for (const char of line) {
    const size = encoder.encode(char).length
    if (length + size > 75) {
      out += '\r\n '
      length = 1
    }
    out += char
    length += size
  }
  return out
}
function escapeText(value: string) {
  return value
    .replaceAll('\\', '\\\\')
    .replace(/[,;]/g, '\\$&')
    .replace(/[\r\n]+/g, '\\n')
}
export function calendarFile(rows: Lesson[], names: Map<string, string>) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//P10 Academy//Classes//FA',
    'CALSCALE:GREGORIAN',
  ]
  for (const row of rows) {
    if (row.status !== 'planned') continue
    const name = names.get(row.studentId)
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + encodeURIComponent(row.id) + '@p10academy',
      'DTSTAMP:' + stamp,
      'DTSTART;TZID=Asia/Tehran:' +
        row.date.replaceAll('-', '') +
        'T' +
        row.time.replace(':', '') +
        '00',
      'DURATION:PT' + row.minutes + 'M',
      'SUMMARY:' + escapeText(name ? 'کلاس ' + name : 'P10 Academy'),
      'CLASS:PRIVATE',
      'END:VEVENT',
    )
  }
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n')
}
