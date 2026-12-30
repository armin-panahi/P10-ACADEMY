import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paths, questions, recommend } from '../src/learning.ts'

test('all six learning paths have four concrete steps and are reachable from the quiz', () => {
  const examples = [
    [[3, 0, 0, 0], 'شروع برنامه‌نویسی', 'Python'],
    [[3, 1, 0, 0], 'طراحی سایت', 'HTML'],
    [[3, 1, 2, 0], 'فرانت‌اند', 'React'],
    [[3, 3, 1, 2], 'بک‌اند', 'SQL'],
    [[3, 2, 0, 0], 'هوش مصنوعی', 'scikit-learn'],
    [[3, 0, 3, 3], 'ابزارهای توسعه', 'GitHub'],
  ]
  assert.equal(questions.length, 4)
  assert.deepEqual(paths.map((path) => path.title), examples.map(([, title]) => title))
  for (const [answers, title, technology] of examples) {
    const path = paths[recommend(answers).index]
    assert.equal(path.title, title)
    assert.ok(path.summary)
    assert.equal(path.steps.length, 4)
    assert.ok(path.steps.every(([heading, detail]) => heading && detail))
    assert.ok(path.steps.flat().join(' ').includes(technology))
  }
})

test('every answer combination yields a repeatable result, with age affecting the tip only', () => {
  for (const interest of questions[1].options.keys()) {
    for (const experience of questions[2].options.keys()) {
      for (const goal of questions[3].options.keys()) {
        const results = questions[0].options.map((_, age) => {
          const choices = Object.freeze([age, interest, experience, goal])
          const result = recommend(choices)
          assert.ok(paths[result.index])
          assert.ok(result.reason)
          assert.deepEqual(result, recommend(choices))
          return result
        })
        assert.equal(new Set(results.map((result) => result.index)).size, 1)
        assert.equal(new Set(results.map((result) => result.reason)).size, results.length)
      }
    }
  }
})

test('incomplete or invalid choices do not silently select a path', () => {
  for (const answers of [[], [3, 2, 0], [1, 1, 0, 4], [0, -1, 2, 3], [3, 3, 0.1, 3], Array(4)]) {
    assert.throws(() => recommend(answers), RangeError)
  }
})
