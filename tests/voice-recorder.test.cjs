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

const { createSpeechDetector, encodeWav } = load('src/lib/voice-recorder.ts')
const FRAME = 85 // ms, like 4096 samples at 48 kHz

function run(detector, levels) {
  return levels.map(level => detector.push(level, FRAME)).filter(Boolean)
}
const repeat = (level, ms) => Array(Math.ceil(ms / FRAME)).fill(level)

test('a spoken sentence between quiet stretches is cut out once', () => {
  const d = createSpeechDetector()
  const events = run(d, [...repeat(0.004, 1000), ...repeat(0.12, 1500), ...repeat(0.004, 1200)])
  assert.deepEqual(events, ['start', 'end'])
})

test('a short click is dropped, room noise never starts speech', () => {
  const d = createSpeechDetector()
  assert.deepEqual(run(d, [...repeat(0.004, 800), ...repeat(0.12, 170), ...repeat(0.004, 1200)]), ['start', 'drop'])
  assert.deepEqual(run(createSpeechDetector(), repeat(0.006, 5000)), [])
})

test('a short pause inside a sentence does not end it', () => {
  const d = createSpeechDetector()
  const events = run(d, [...repeat(0.004, 800), ...repeat(0.1, 800), ...repeat(0.004, 400), ...repeat(0.1, 800), ...repeat(0.004, 1200)])
  assert.deepEqual(events, ['start', 'end'])
})

test("while the AI talks, its voice from the speaker is not taken for the visitor's", () => {
  const d = createSpeechDetector()
  run(d, repeat(0.004, 800))
  d.setAiSpeaking(true)
  // The assistant's voice at a steady level: no speech.
  assert.deepEqual(run(d, repeat(0.05, 3000)), [])
  // The visitor talks over it, clearly louder: speech.
  assert.deepEqual(run(d, [...repeat(0.2, 1000), ...repeat(0.05, 1200)]), ['start', 'end'])
})

test('a long sentence with natural pauses is cut at the limit', () => {
  const d = createSpeechDetector({ maxMs: 3000 })
  const talking = [...repeat(0.1, 900), ...repeat(0.004, 340), ...repeat(0.1, 900), ...repeat(0.004, 340), ...repeat(0.1, 1500)]
  assert.deepEqual(run(d, [...repeat(0.004, 800), ...talking]), ['start', 'end', 'start'])
})

test('music with no pause is noise, not a sentence, and the visitor can still talk over it', () => {
  const d = createSpeechDetector()
  // A song playing nearby: loud and never pausing.
  assert.deepEqual(run(d, [...repeat(0.004, 800), ...repeat(0.06, 16000)]), ['start', 'noise'])
  // The same music goes on: it no longer starts anything.
  assert.deepEqual(run(d, repeat(0.06, 6000)), [])
  // The visitor speaks up, clearly above the music, then stops.
  assert.deepEqual(run(d, [...repeat(0.25, 1500), ...repeat(0.06, 1500)]), ['start', 'end'])
})

test('Whisper parts marked as not speech are left out', () => {
  const { spokenText, looksLikeNoise } = load('src/lib/voice-activity.ts')
  assert.equal(spokenText({ text: 'x', segments: [
    { text: ' What does Emmanuel build?', no_speech_prob: 0.05, avg_logprob: -0.2 },
    { text: ' baby baby oh', no_speech_prob: 0.8, avg_logprob: -0.9 },
  ] }), 'What does Emmanuel build?')
  assert.equal(spokenText({ text: ' Hello there ' }), 'Hello there')
  assert.equal(looksLikeNoise('♪ dancing in the moonlight ♪'), true)
  assert.equal(looksLikeNoise('[Music]'), true)
  assert.equal(looksLikeNoise('(upbeat music playing)'), true)
  assert.equal(looksLikeNoise('Can he build a music player app?'), false)
})

test('audio is packed as 16 kHz mono WAV', () => {
  const samples = new Float32Array(48000).map((_, i) => Math.sin(i / 10))
  const buffer = encodeWav(samples, 48000)
  const view = new DataView(buffer)
  const text = (o, n) => String.fromCharCode(...new Uint8Array(buffer, o, n))
  assert.equal(text(0, 4), 'RIFF')
  assert.equal(text(8, 4), 'WAVE')
  assert.equal(view.getUint16(22, true), 1)
  assert.equal(view.getUint32(24, true), 16000)
  assert.equal(view.getUint32(40, true), 16000 * 2)
  assert.equal(buffer.byteLength, 44 + 32000)
})

test('Whisper noise and loops are not taken as speech', () => {
  const { looksLikeNoise } = load('src/lib/voice-activity.ts')
  assert.equal(looksLikeNoise('And now, the link to the information and the information and the information and information to the topic.'), true)
  assert.equal(looksLikeNoise('Thanks for watching!'), true)
  assert.equal(looksLikeNoise('What can Emmanuel build for my business?'), false)
  assert.equal(looksLikeNoise('Thank you very much.'), false)
})

test("over the AI's voice, a short sound is dropped but a clear phrase counts", () => {
  const d = createSpeechDetector()
  run(d, repeat(0.004, 800))
  d.setAiSpeaking(true)
  run(d, repeat(0.05, 1000))
  assert.deepEqual(run(d, [...repeat(0.3, 500), ...repeat(0.05, 1200)]), ['start', 'drop'])
  assert.deepEqual(run(d, [...repeat(0.3, 1200), ...repeat(0.05, 1200)]), ['start', 'end'])
})
