const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function load(relative) {
  const file = path.resolve(__dirname, '..', relative)
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', output)(require, module, module.exports)
  return module.exports
}

const { redactPersonal, topicOf, buildWeeklyReport } = load('src/lib/question-report.ts')

test('emails and phone numbers are never kept, prices and model names are', () => {
  assert.equal(redactPersonal('Email me at jane.doe@example.com or call +260 977 123 456'), 'Email me at [email] or call [phone]')
  assert.equal(redactPersonal('Can he do it for K 5000 with an ESP32 in 2027?'), 'Can he do it for K 5000 with an ESP32 in 2027?')
  assert.equal(redactPersonal('x'.repeat(300)).length, 200)
})

test('questions fall into topics', () => {
  assert.equal(topicOf('How much would a water tank alert cost?'), 'Prices & quotes')
  assert.equal(topicOf('Is Emmanuel available for a remote job?'), 'Hiring & availability')
  assert.equal(topicOf('Can he build a chatbot for my shop?'), 'AI assistants & chatbots')
  assert.equal(topicOf('Can he build something with ESP32 sensors?'), 'IoT & hardware')
  assert.equal(topicOf('Who is Emmanuel?'), 'Projects & experience')
  assert.equal(topicOf('hello'), 'Other')
})

test('the weekly report counts the last 7 days and lists real questions once', () => {
  const now = new Date('2027-01-04T07:00:00Z')
  const at = days => new Date(now.getTime() - days * 86_400_000).toISOString()
  const questions = [
    { at: at(1), text: 'How much would a water tank alert cost?', country: 'ZM' },
    { at: at(2), text: 'How much would a water tank alert cost?', country: 'ZM', voice: true },
    { at: at(3), text: 'Can he build a chatbot for my shop?', country: 'US' },
    { at: at(3), text: 'hi' },
    { at: at(9), text: 'An old question from last month' },
  ]
  const report = buildWeeklyReport(questions, now)
  assert.match(report, /^📊 Weekly AI report \(28 Dec - 4 Jan\)/)
  assert.match(report, /asked your AI assistant 4 questions \(1 by voice\)/)
  assert.match(report, /• Prices & quotes - 2/)
  assert.match(report, /Where from - Zambia 2, USA 1/)
  assert.equal((report.match(/water tank alert/g) || []).length, 1) // repeats listed once
  assert.doesNotMatch(report, /"hi"/) // one-word messages are counted, not listed
  assert.doesNotMatch(report, /old question/)
  // No line may start like an HTTP header: CallMeBot drops those messages.
  assert.equal(report.split('\n').some(line => /^[A-Za-z-]+\s*:/.test(line)), false)
})

test('no report when nobody asked anything', () => {
  assert.equal(buildWeeklyReport([], new Date()), '')
})
