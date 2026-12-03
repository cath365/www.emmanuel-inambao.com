// Live GitHub activity for the portfolio.
//
// GitHub's REST API has no public contributions endpoint, so the calendar is
// read from the public profile contribution page, which renders one cell per
// active day with a numeric count and an intensity level. Blocks with no
// activity are collapsed into one cell per week, so the response is compact.
// Everything degrades to `null` on failure: the section then shows only the
// profile facts, never invented numbers.

export type ContributionDay = {
  date: string
  count: number
  /** 0-4 intensity, as GitHub renders it. */
  level: number
}

export type ContributionWeek = Array<ContributionDay | null>

export type Repository = {
  name: string
  description: string | null
  language: string | null
  stars: number
  url: string
  pushedAt: string
}

export type GitHubActivity = {
  username: string
  totalContributions: number
  /** Calendar weeks, each holding seven days (Sunday first). */
  weeks: ContributionWeek[]
  repositories: Repository[]
  repoCount: number
  lastUpdated: string
}

const GITHUB_USER = 'cath365'
const TIMEOUT_MS = 8000

function withTimeout(): AbortSignal {
  return AbortSignal.timeout(TIMEOUT_MS)
}

function startOfWeek(date: Date): Date {
  const copy = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  copy.setUTCDate(copy.getUTCDate() - copy.getUTCDay())
  return copy
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** Extracts `{date, count, level}` for every day GitHub reports. */
export function parseContributionCalendar(html: string): ContributionDay[] {
  // No `s` flag: the project targets a pre-ES2018 TS target, so `.` never
  // matches a newline here. Capturing the tail up to the next cell keeps each
  // day paired with its own tooltip.
  const dayPattern =
    /data-date="(\d{4}-\d{2}-\d{2})"[^>]*?data-level="(\d)"([^<]*(?:<(?![tT][dD])[^<]*)*)/g
  const tooltipPattern = /<tool-tip[^>]*>([^<]*)<\/tool-tip>/

  const days: ContributionDay[] = []
  let match: RegExpExecArray | null
  while ((match = dayPattern.exec(html)) !== null) {
    const [, date, level, tail] = match
    const tooltip = tooltipPattern.exec(tail)?.[1] ?? ''
    const countMatch = /^(\d+)\s+contributions?/.exec(tooltip.trim())
    const count = countMatch ? Number(countMatch[1]) : 0
    days.push({ date, count, level: Number(level) })
  }
  return days
}

/** Reads the "668 contributions in the last year" summary. */
export function parseContributionTotal(html: string): number | null {
  const match = /([\d,]+)\s*contributions\s*in the last year/i.exec(html)
  return match ? Number(match[1].replace(/,/g, '')) : null
}

/**
 * Places the reported days onto a true calendar grid. Days GitHub omitted had
 * no activity, and they must still occupy their slot so the graph lines up.
 */
export function buildWeeks(days: ContributionDay[]): { weeks: ContributionWeek[]; total: number } {
  if (days.length === 0) return { weeks: [], total: 0 }

  const byDate = new Map(days.map((day) => [day.date, day]))
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date))
  const first = startOfWeek(new Date(`${sorted[0].date}T00:00:00Z`))
  const last = new Date(`${sorted[sorted.length - 1].date}T00:00:00Z`)

  const weeks: ContributionWeek[] = []
  const cursor = new Date(first)
  while (cursor <= last) {
    const week: ContributionWeek = []
    for (let day = 0; day < 7; day++) {
      const current = new Date(cursor)
      current.setUTCDate(current.getUTCDate() + day)
      week.push(byDate.get(isoDate(current)) ?? null)
    }
    weeks.push(week)
    cursor.setUTCDate(cursor.getUTCDate() + 7)
  }

  const total = days.reduce((sum, day) => sum + day.count, 0)
  return { weeks, total }
}

function parseRepositories(payload: unknown): { repositories: Repository[]; repoCount: number } {
  if (!Array.isArray(payload)) return { repositories: [], repoCount: 0 }
  const repositories: Repository[] = payload
    .filter((repo): repo is Record<string, unknown> => Boolean(repo) && typeof repo === 'object')
    .map((repo) => ({
      name: String(repo.name ?? ''),
      description: typeof repo.description === 'string' ? repo.description : null,
      language: typeof repo.language === 'string' ? repo.language : null,
      stars: Number(repo.stargazers_count ?? 0),
      url: String(repo.html_url ?? ''),
      pushedAt: String(repo.pushed_at ?? ''),
    }))
    .filter((repo) => repo.name && repo.url)
  return { repositories, repoCount: repositories.length }
}

export async function fetchGitHubActivity(username = GITHUB_USER): Promise<GitHubActivity | null> {
  try {
    const [calendarResponse, reposResponse, profileResponse] = await Promise.all([
      fetch(`https://github.com/users/${encodeURIComponent(username)}/contributions`, {
        signal: withTimeout(),
        headers: { 'User-Agent': 'emmanuel-inambao-portfolio' },
        next: { revalidate: 1800 },
      }),
      fetch(
        `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=pushed&per_page=6&type=owner`,
        {
          signal: withTimeout(),
          headers: {
            'User-Agent': 'emmanuel-inambao-portfolio',
            Accept: 'application/vnd.github+json',
          },
          next: { revalidate: 1800 },
        }
      ),
      fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, {
        signal: withTimeout(),
        headers: {
          'User-Agent': 'emmanuel-inambao-portfolio',
          Accept: 'application/vnd.github+json',
        },
        next: { revalidate: 1800 },
      }),
    ])

    if (!calendarResponse.ok) return null

    const html = await calendarResponse.text()
    const { weeks, total } = buildWeeks(parseContributionCalendar(html))
    if (weeks.length === 0) return null

    const recent = reposResponse.ok ? parseRepositories(await reposResponse.json()) : null
    // The list above is capped at six entries; the real total comes from the
    // profile so the "Repositories" figure is not silently the list length.
    const totalRepos = profileResponse.ok
      ? Number(((await profileResponse.json()) as { public_repos?: number }).public_repos)
      : NaN

    return {
      username,
      totalContributions: parseContributionTotal(html) ?? total,
      weeks,
      repositories: recent?.repositories ?? [],
      repoCount: Number.isFinite(totalRepos) ? totalRepos : 0,
      lastUpdated: new Date().toISOString(),
    }
  } catch {
    // A private or rate-limited profile must not break the page.
    return null
  }
}
