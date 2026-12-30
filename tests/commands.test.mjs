import test from 'node:test'
import assert from 'node:assert/strict'
import { parseProgram } from '../src/commands.ts'

test('practice code accepts Persian and Arabic digits, common quotes and blank lines', () => {
  const result = parseProgram('say(«پی‌تن»)\r\n\ncolor("Blue");\nmove(−۸۰)\nmove(٨٠)\n jump() ')
  assert.deepEqual(result, {
    commands: [
      { op: 'say', text: 'پی‌تن' },
      { op: 'color', color: 'blue' },
      { op: 'move', x: -80 },
      { op: 'move', x: 80 },
      { op: 'jump' },
    ],
  })
})

test('practice reports the first offending source line before applying changes', () => {
  for (const invalid of [
    'move(81)',
    'move(1.5)',
    'move(2+3)',
    'jump(1)',
    'color("grey")',
    'say("")',
    'say(123)',
    'say("hi") jump()',
    'say("a" + "b")',
    'unknown()',
    'color("constructor")',
    'say("' + 'ب'.repeat(33) + '")',
  ]) {
    const result = parseProgram('jump()\n\n' + invalid + '\nmove(0)')
    assert.equal(result.line, 3, invalid)
    assert.ok(result.error)
    assert.equal(result.commands, undefined)
  }
})
test('practice is limited to 12 lines, 700 characters and four explicit commands', () => {
  assert.equal(parseProgram('  ').line, 1)
  assert.equal(parseProgram(' '.repeat(701)).line, 1)
  assert.equal(parseProgram('jump()\n'.repeat(12)).line, 13)
  assert.equal(parseProgram('jump()\n'.repeat(11) + 'jump()').commands.length, 12)
  assert.deepEqual(parseProgram('say("<b>سلام</b>")'), {
    commands: [{ op: 'say', text: '<b>سلام</b>' }],
  })
})
