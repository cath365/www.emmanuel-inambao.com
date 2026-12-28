// Holidays the chat greets visitors for, worked out from the visitor's own local date.
// Worldwide ones are wished to everyone; Africa Day to visitors in Africa; Zambian
// holidays to visitors in Zambia (judged by the browser's time zone).

export type Holiday = { name: string; wish: string }

function sameDay(a: Date, month: number, day: number) {
  return a.getMonth() === month && a.getDate() === day
}

// Western Easter Sunday (the anonymous Gregorian algorithm).
export function easterSunday(year: number) {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month, day)
}

// The first Monday of a month (0 = January).
function firstMonday(year: number, month: number) {
  const first = new Date(year, month, 1)
  return 1 + ((8 - first.getDay()) % 7)
}

function daysBetween(from: Date, to: Date) {
  const start = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())
  const end = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate())
  return Math.round((end - start) / 86_400_000)
}

export function holidayFor(date: Date, timeZone = ''): Holiday | null {
  const year = date.getFullYear()
  const month = date.getMonth()
  const day = date.getDate()
  const inAfrica = /^Africa\//.test(timeZone)
  const inZambia = timeZone === 'Africa/Lusaka'

  // Christmas and New Year
  if (month === 11 && day >= 24 && day <= 26) {
    return { name: 'Christmas', wish: 'Merry Christmas! 🎄 I hope you are enjoying the season with the people you love.' }
  }
  if (month === 11 && day >= 27 && day <= 30) {
    return { name: 'New Year', wish: `Happy New Year in advance! 🎉 Wishing you a wonderful ${year + 1}.` }
  }
  if (month === 11 && day === 31) {
    return { name: "New Year's Eve", wish: `Happy New Year's Eve! 🎉 Wishing you a wonderful ${year + 1}.` }
  }
  if (month === 0 && day <= 7) {
    return { name: 'New Year', wish: `Happy New Year! 🎉 I hope ${year} brings you good health and great things.` }
  }

  // Easter: Good Friday to Easter Monday
  const fromEaster = daysBetween(easterSunday(year), date)
  if (fromEaster >= -2 && fromEaster <= 1) {
    return { name: 'Easter', wish: 'Happy Easter! 🐣 I hope you are having a peaceful and joyful holiday.' }
  }

  if (sameDay(date, 2, 8)) {
    return { name: "International Women's Day", wish: "Happy International Women's Day! 💜" }
  }
  if (sameDay(date, 4, 1)) {
    return { name: 'Labour Day', wish: 'Happy Labour Day! I hope you get a good rest today.' }
  }
  if (inAfrica && sameDay(date, 4, 25)) {
    return { name: 'Africa Day', wish: 'Happy Africa Day! 🌍' }
  }

  if (inZambia) {
    if (sameDay(date, 2, 12)) return { name: 'Youth Day', wish: 'Happy Youth Day! 🇿🇲' }
    if (sameDay(date, 3, 28)) return { name: 'Kenneth Kaunda Day', wish: 'Happy Kenneth Kaunda Day! 🇿🇲' }
    const heroes = firstMonday(year, 6)
    if (month === 6 && day === heroes) return { name: "Heroes' Day", wish: "Happy Heroes' Day! 🇿🇲" }
    if (month === 6 && day === heroes + 1) return { name: 'Unity Day', wish: 'Happy Unity Day! 🇿🇲' }
    if (month === 7 && day === firstMonday(year, 7)) return { name: "Farmers' Day", wish: "Happy Farmers' Day! 🇿🇲" }
    if (sameDay(date, 9, 18)) return { name: 'National Day of Prayer', wish: 'Wishing you a blessed National Day of Prayer. 🙏' }
    if (sameDay(date, 9, 24)) return { name: 'Independence Day', wish: 'Happy Independence Day, Zambia! 🇿🇲' }
  }
  return null
}

const NEW_INTRO =
  "I'm Emmanuel's AI client assistant. I can explain what Emmanuel builds, discuss your project idea, show relevant work, answer technical questions, and prepare a professional project quotation using fixed pricing rules.\n\nWhat would you like to do?"

/** The chat's first message: a warm introduction (with any holiday wish) for first-time visitors, a short one for people coming back. */
export function welcomeText(isNewVisitor: boolean, holiday: Holiday | null) {
  if (!isNewVisitor) return 'Welcome back! 👋 Good to see you again. How can I help you today?'
  return holiday ? `Hi there, and welcome! 👋 ${holiday.wish}\n\n${NEW_INTRO}` : `Hi! 👋 ${NEW_INTRO}`
}

/** What Troy says the first time a visitor taps the mic on a holiday: short, as it is heard, not read. */
export function spokenHolidayGreeting(holiday: Holiday | null) {
  if (!holiday) return ''
  return `Hi there, and welcome! ${holiday.wish} I'm Emmanuel's assistant. Ask me anything about his work.`
}
