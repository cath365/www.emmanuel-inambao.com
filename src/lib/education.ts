// Formal education and training, shown on the homepage, CV, hire dossier and in
// structured data. Only entries Emmanuel has confirmed belong here: no grades,
// honours or dates that have not been stated.

export interface EducationEntry {
  id: string
  title: string
  institution: string
  /** Shown after the institution, e.g. a partner body. */
  note?: string
  location?: string
  /** Human-readable period, e.g. "May 2022 – May 2024". */
  period?: string
  /** Award statement, e.g. "Awarded May 2024". */
  status?: string
  kind: 'qualification' | 'training'
}

export const educationEntries: EducationEntry[] = [
  {
    id: 'chalimbana-diploma-it',
    title: 'Diploma in Information Technology',
    institution: 'Chalimbana University',
    location: 'Lusaka, Zambia',
    period: 'May 2022 – May 2024',
    status: 'Awarded May 2024',
    kind: 'qualification',
  },
  {
    id: 'tme-electronics-programming',
    title: 'Basic Electronics and Programming',
    institution: 'TME Education',
    period: '2023',
    status: 'Certificate of Participation',
    kind: 'training',
  },
  {
    id: 'tech-master-software-engineering',
    title: 'Software Engineering',
    institution: 'Tech Master Event',
    period: '2023',
    status: 'Six-month programme',
    kind: 'training',
  },
]

export const formalQualifications = educationEntries.filter(entry => entry.kind === 'qualification')

/** One line under the title: institution, partner, location. */
export function educationSource(entry: EducationEntry): string {
  return [
    entry.note ? `${entry.institution} ${entry.note}` : entry.institution,
    entry.location,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** One line for dates and status, e.g. "May 2022 – May 2024 · Awarded May 2024". */
export function educationDates(entry: EducationEntry): string {
  return [entry.period, entry.status].filter(Boolean).join(' · ')
}
