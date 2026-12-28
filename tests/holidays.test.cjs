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

const { holidayFor, easterSunday, welcomeText } = load('src/lib/holidays.ts')
const on = (y, m, d, tz) => holidayFor(new Date(y, m - 1, d, 12), tz)?.name ?? null

test('Easter Sunday dates', () => {
  assert.equal(easterSunday(2026).toDateString(), new Date(2026, 3, 5).toDateString())
  assert.equal(easterSunday(2027).toDateString(), new Date(2027, 2, 28).toDateString())
})

test('worldwide holidays reach every visitor', () => {
  assert.equal(on(2026, 12, 25, 'Europe/London'), 'Christmas')
  assert.equal(on(2026, 12, 28, 'America/New_York'), 'New Year')
  assert.match(holidayFor(new Date(2026, 11, 28)).wish, /2027/)
  assert.equal(on(2026, 12, 31, ''), "New Year's Eve")
  assert.equal(on(2027, 1, 2, 'Asia/Tokyo'), 'New Year')
  assert.equal(on(2026, 4, 3, 'Europe/Berlin'), 'Easter') // Good Friday
  assert.equal(on(2026, 4, 6, 'Europe/Berlin'), 'Easter') // Easter Monday
  assert.equal(on(2026, 4, 7, 'Europe/Berlin'), null)
  assert.equal(on(2026, 6, 15, 'Europe/Berlin'), null)
})

test('Zambian holidays only for visitors in Zambia, Africa Day for Africa', () => {
  assert.equal(on(2026, 10, 24, 'Africa/Lusaka'), 'Independence Day')
  assert.equal(on(2026, 10, 24, 'Europe/London'), null)
  assert.equal(on(2026, 7, 6, 'Africa/Lusaka'), "Heroes' Day") // first Monday of July 2026
  assert.equal(on(2026, 7, 7, 'Africa/Lusaka'), 'Unity Day')
  assert.equal(on(2026, 8, 3, 'Africa/Lusaka'), "Farmers' Day")
  assert.equal(on(2026, 5, 25, 'Africa/Nairobi'), 'Africa Day')
  assert.equal(on(2026, 5, 25, 'Europe/Paris'), null)
})

test('only first-time visitors get the holiday introduction', () => {
  const holiday = holidayFor(new Date(2026, 11, 28))
  assert.match(welcomeText(true, holiday), /^Hi there, and welcome! 👋 Happy New Year in advance/)
  assert.match(welcomeText(true, null), /^Hi! 👋 I'm Emmanuel's AI client assistant/)
  assert.doesNotMatch(welcomeText(false, holiday), /New Year/)
  assert.match(welcomeText(false, holiday), /Welcome back/)
})

test('Troy greets on a holiday only', () => {
  const { spokenHolidayGreeting } = load('src/lib/holidays.ts')
  assert.match(spokenHolidayGreeting(holidayFor(new Date(2026, 11, 28))), /^Hi there, and welcome! Happy New Year in advance! .* Ask me anything about his work\.$/)
  assert.equal(spokenHolidayGreeting(null), '')
})
