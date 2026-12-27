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

const { isEchoOf, STOP_COMMAND } = load('src/lib/voice-activity.ts')

const SPOKEN =
  'Emmanuel built the smart walking stick, which uses ultrasonic sensors to warn its user about obstacles. He also built the smart cooking oil dispenser.'

test('the AI hearing its own voice is treated as echo', () => {
  assert.equal(isEchoOf('uses ultrasonic sensors to warn its user', SPOKEN), true)
  assert.equal(isEchoOf('the smart walking stick which uses', SPOKEN), true)
  assert.equal(isEchoOf('dispenser', SPOKEN), true)
})

test('a new question from the visitor is not echo, even when it shares words', () => {
  assert.equal(isEchoOf('how much does the walking stick cost', SPOKEN), false)
  assert.equal(isEchoOf('tell me about his robotics work', SPOKEN), false)
  assert.equal(isEchoOf('pricing', SPOKEN), false)
})

test('stop commands only silence the AI', () => {
  for (const text of ['stop', 'Stop.', 'okay stop', 'wait', 'hold on']) assert.equal(STOP_COMMAND.test(text), true, text)
  assert.equal(STOP_COMMAND.test('stop the project quote and tell me about IoT'), false)
})

test('voice input uses a language the speech service accepts', () => {
  const { recognitionLanguage } = load('src/lib/voice-activity.ts')
  assert.equal(recognitionLanguage('en-GB'), 'en-GB')
  assert.equal(recognitionLanguage('en-za'), 'en-ZA')
  assert.equal(recognitionLanguage('en-ZM'), 'en-US')
  assert.equal(recognitionLanguage('en'), 'en-US')
  assert.equal(recognitionLanguage(''), 'en-US')
})

test('Android repeated words are joined into one sentence', () => {
  const { joinTranscripts } = load('src/lib/voice-activity.ts')
  assert.equal(joinTranscripts(['what', 'what can', 'what can he build']), 'what can he build')
  assert.equal(joinTranscripts(['what can', ' he build']), 'what can he build')
  assert.equal(joinTranscripts(['he', 'hello there']), 'he hello there')
  assert.equal(joinTranscripts(['how much is', 'is']), 'how much is')
  assert.equal(joinTranscripts(['', 'tell me more']), 'tell me more')
})
