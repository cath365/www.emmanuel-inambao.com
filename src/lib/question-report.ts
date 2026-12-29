// The weekly report of what visitors asked the AI assistant, sent to the owner's Telegram.
// Plain functions only (no storage), so they can be tested.

export interface VisitorQuestion {
  at: string // ISO time
  text: string // already cleaned with redactPersonal
  voice?: boolean
  country?: string // two-letter code from Vercel, never the visitor's IP
}

/** Emails and phone numbers are never stored: visitors sometimes type them into the chat. */
export function redactPersonal(text: string) {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    // 9+ digits is a phone number; shorter numbers (prices, years, "ESP32") stay.
    .replace(/\+?\d[\d\s().-]{6,}\d/g, match => (match.replace(/\D/g, '').length >= 9 ? '[phone]' : match))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}

// The first topic whose words appear wins, so the order matters.
const TOPICS: Array<[string, RegExp]> = [
  ['Prices & quotes', /\b(price|prices|pricing|cost|costs|quote|quotation|budget|how much|charge|fee|fees|rate|rates|afford)/i],
  ['Hiring & availability', /\b(hire|hiring|available|availability|job|jobs|work with|contract|freelanc|remote|cv|resume|recruit|full[- ]time|part[- ]time)/i],
  ['AI assistants & chatbots', /\b(ai|chatbot|chat bot|assistant|voice|gpt)\b/i],
  ['Robotics', /\brobot/i],
  ['IoT & hardware', /\b(iot|esp32|arduino|sensor|sensors|hardware|embedded|firmware|device|devices|electronics|alert|monitor)/i],
  ['Websites & apps', /\b(website|web|app|apps|mobile|platform|software|system|crm|dashboard)\b/i],
  ['Contact & meetings', /\b(contact|email|phone|whatsapp|call|meet|meeting|book|booking)\b/i],
  ['Projects & experience', /\b(project|projects|built|build|experience|portfolio|skills|who is|about)\b/i],
]

export function topicOf(text: string) {
  for (const [topic, pattern] of TOPICS) if (pattern.test(text)) return topic
  return 'Other'
}

const COUNTRY_NAMES: Record<string, string> = {
  ZM: 'Zambia', US: 'USA', GB: 'UK', ZA: 'South Africa', KE: 'Kenya', NG: 'Nigeria', IN: 'India',
  DE: 'Germany', CA: 'Canada', AU: 'Australia', ZW: 'Zimbabwe', MW: 'Malawi', TZ: 'Tanzania',
  BW: 'Botswana', CN: 'China', FR: 'France', NL: 'Netherlands', AE: 'UAE', IE: 'Ireland',
}

function shortDate(date: Date) {
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Lusaka' })
}

/**
 * The Telegram message for the 7 days before `now`. Returns '' when nobody asked anything,
 * so no empty report is sent.
 */
export function buildWeeklyReport(all: VisitorQuestion[], now = new Date()) {
  const from = new Date(now.getTime() - 7 * 86_400_000)
  const week = all
    .filter(q => {
      const at = new Date(q.at).getTime()
      return at >= from.getTime() && at <= now.getTime() && q.text
    })
    .sort((a, b) => b.at.localeCompare(a.at))
  if (!week.length) return ''

  const voice = week.filter(q => q.voice).length
  const topics = new Map<string, number>()
  for (const q of week) topics.set(topicOf(q.text), (topics.get(topicOf(q.text)) || 0) + 1)
  const countries = new Map<string, number>()
  for (const q of week) if (q.country) countries.set(q.country, (countries.get(q.country) || 0) + 1)

  // The questions worth reading: real questions (3+ words), no repeats, newest first.
  const seen = new Set<string>()
  const examples: string[] = []
  for (const q of week) {
    const key = q.text.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim()
    if (key.split(/\s+/).length < 3 || seen.has(key)) continue
    seen.add(key)
    examples.push(q.text.length > 120 ? q.text.slice(0, 117) + '…' : q.text)
    if (examples.length === 10) break
  }

  const lines = [
    `📊 Weekly AI report (${shortDate(from)} - ${shortDate(now)})`,
    `Visitors asked your AI assistant ${week.length} question${week.length === 1 ? '' : 's'}${voice ? ` (${voice} by voice)` : ''}.`,
    '',
    'Top topics',
    ...Array.from(topics.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([topic, n]) => `• ${topic} - ${n}`),
  ]
  if (countries.size) {
    lines.push('', 'Where from - ' + Array.from(countries.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([code, n]) => `${COUNTRY_NAMES[code] || code} ${n}`).join(', '))
  }
  if (examples.length) lines.push('', 'Recent questions', ...examples.map((text, i) => `${i + 1}. "${text}"`))
  lines.push('', 'Tip - a topic many people ask about is worth a project page, a post or a service.')
  return lines.join('\n')
}
