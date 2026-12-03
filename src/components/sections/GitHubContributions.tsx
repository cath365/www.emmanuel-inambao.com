import { ExternalLink, Star, ArrowUpRight, Github, Activity } from 'lucide-react'
import { fetchGitHubActivity, type ContributionWeek } from '@/lib/github-activity'

// Intensity ramp for the contribution grid (0 = no activity).
const LEVEL_CLASSES = [
  'bg-[#EBE6DC] dark:bg-dark-800',
  'bg-[#B7C7B4] dark:bg-primary-900',
  'bg-[#8AA787] dark:bg-primary-700',
  'bg-[#5D8659] dark:bg-primary-500',
  'bg-[#376B36] dark:bg-primary-400',
]

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function describe(day: { date: string; count: number }): string {
  const formatted = new Date(`${day.date}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
  if (day.count === 0) return `No contributions on ${formatted}`
  return `${day.count} contribution${day.count === 1 ? '' : 's'} on ${formatted}`
}

/** Month labels positioned above the week that starts each month. */
function monthLabels(weeks: ContributionWeek[]) {
  const labels: Array<{ index: number; label: string }> = []
  let lastMonth = -1
  weeks.forEach((week, index) => {
    const firstDay = week.find(Boolean)
    if (!firstDay) return
    const month = new Date(`${firstDay.date}T00:00:00Z`).getUTCMonth()
    if (month !== lastMonth) {
      labels.push({ index, label: MONTHS[month] })
      lastMonth = month
    }
  })
  // Drop a label that would collide with the very first column.
  return labels.filter((label, i) => i === 0 || label.index - labels[i - 1].index >= 3)
}

export default async function GitHubContributions() {
  const activity = await fetchGitHubActivity()

  // Fail soft: if GitHub is unreachable the section is omitted rather than
  // showing stale or invented numbers.
  if (!activity) return null

  const { username, totalContributions, weeks, repositories, repoCount } = activity
  const labels = monthLabels(weeks)
  const activeDays = weeks
    .flat()
    .filter((day): day is NonNullable<typeof day> => Boolean(day && day.count > 0))
  const busiest = activeDays.reduce<(typeof activeDays)[number] | null>(
    (best, day) => (!best || day.count > best.count ? day : best),
    null
  )

  return (
    <section id="github" className="py-16 lg:py-24" aria-labelledby="github-heading">
      <div className="section-container">
        <div className="mx-auto max-w-4xl">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#526E8A] dark:text-primary-400">
                Engineering activity
              </p>
              <h2
                id="github-heading"
                className="mt-3 font-display text-3xl font-medium tracking-tight text-[#10243E] dark:text-white sm:text-4xl"
              >
                Building in public
              </h2>
            </div>
            <a
              href={`https://github.com/${username}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#526E8A] transition-colors hover:text-[#10243E] dark:text-primary-400 dark:hover:text-white"
            >
              <Github className="h-4 w-4" aria-hidden="true" />@{username}
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>

          <div className="mt-8 rounded-xl border border-[#DDD7CC] bg-[#FCFBF7] p-5 dark:border-dark-800 dark:bg-dark-950/40 sm:p-6">
            {/* Headline figures */}
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <dt className="text-xs uppercase tracking-wide text-[#7D8791] dark:text-dark-500">
                  Contributions
                </dt>
                <dd className="mt-1 font-display text-2xl font-medium text-[#10243E] dark:text-white">
                  {totalContributions.toLocaleString('en-US')}
                </dd>
                <p className="text-xs text-[#8A918F] dark:text-dark-600">in the last year</p>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-[#7D8791] dark:text-dark-500">
                  Active days
                </dt>
                <dd className="mt-1 font-display text-2xl font-medium text-[#10243E] dark:text-white">
                  {activeDays.length}
                </dd>
                <p className="text-xs text-[#8A918F] dark:text-dark-600">days with commits</p>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-[#7D8791] dark:text-dark-500">
                  Repositories
                </dt>
                <dd className="mt-1 font-display text-2xl font-medium text-[#10243E] dark:text-white">
                  {repoCount || '—'}
                </dd>
                <p className="text-xs text-[#8A918F] dark:text-dark-600">public repositories</p>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-[#7D8791] dark:text-dark-500">
                  Busiest day
                </dt>
                <dd className="mt-1 font-display text-2xl font-medium text-[#10243E] dark:text-white">
                  {busiest ? busiest.count : '—'}
                </dd>
                <p className="text-xs text-[#8A918F] dark:text-dark-600">
                  {busiest
                    ? new Date(`${busiest.date}T00:00:00Z`).toLocaleDateString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                        timeZone: 'UTC',
                      })
                    : 'no activity'}
                </p>
              </div>
            </dl>

            {/* Contribution grid */}
            <div className="mt-6 overflow-x-auto">
              <div className="min-w-[680px]">
                <div className="relative mb-1 h-4" aria-hidden="true">
                  {labels.map((label) => (
                    <span
                      key={`${label.label}-${label.index}`}
                      className="absolute text-[10px] text-[#8A918F] dark:text-dark-600"
                      style={{ left: `${(label.index / Math.max(weeks.length, 1)) * 100}%` }}
                    >
                      {label.label}
                    </span>
                  ))}
                </div>
                <div
                  className="grid grid-flow-col gap-[3px]"
                  style={{ gridTemplateRows: 'repeat(7, 11px)' }}
                  role="img"
                  aria-label={`GitHub contribution calendar for ${username}: ${totalContributions} contributions in the last year across ${activeDays.length} active days.`}
                >
                  {weeks.flatMap((week, weekIndex) =>
                    Array.from({ length: 7 }, (_, dayIndex) => {
                      const day = week[dayIndex]
                      if (!day) {
                        return (
                          <span
                            key={`${weekIndex}-${dayIndex}`}
                            className="h-[11px] w-[11px] rounded-[2px] bg-transparent"
                          />
                        )
                      }
                      return (
                        <span
                          key={day.date}
                          title={describe(day)}
                          className={`h-[11px] w-[11px] rounded-[2px] ${LEVEL_CLASSES[Math.min(day.level, 4)]}`}
                        />
                      )
                    })
                  )}
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between gap-4">
              <p className="flex items-center gap-1.5 text-xs text-[#8A918F] dark:text-dark-600">
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                Live from GitHub · updated every 30 minutes
              </p>
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span className="text-[10px] text-[#8A918F] dark:text-dark-600">Less</span>
                {LEVEL_CLASSES.map((className, index) => (
                  <span key={index} className={`h-[10px] w-[10px] rounded-[2px] ${className}`} />
                ))}
                <span className="text-[10px] text-[#8A918F] dark:text-dark-600">More</span>
              </div>
            </div>
          </div>

          {/* Recent repositories */}
          {repositories.length > 0 && (
            <>
              <h3 className="mt-10 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-[#7D8791] dark:text-dark-500">
                <Github className="h-4 w-4" aria-hidden="true" />
                Recently pushed
              </h3>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {repositories.map((repo) => (
                  <li key={repo.name}>
                    <a
                      href={repo.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex h-full flex-col rounded-xl border border-[#DDD7CC] bg-white p-4 transition-colors hover:border-[#B9C2CC] hover:bg-[#FCFBF7] dark:border-dark-800 dark:bg-dark-950/40 dark:hover:border-dark-700"
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#10243E] group-hover:text-[#526E8A] dark:text-white dark:group-hover:text-primary-400">
                          {repo.name}
                        </span>
                        <ExternalLink
                          className="h-3.5 w-3.5 shrink-0 text-[#8A918F] dark:text-dark-600"
                          aria-hidden="true"
                        />
                      </span>
                      {repo.description && (
                        <span className="mt-1 line-clamp-2 text-sm leading-relaxed text-[#667384] dark:text-dark-400">
                          {repo.description}
                        </span>
                      )}
                      <span className="mt-3 flex items-center gap-3 text-xs text-[#8A918F] dark:text-dark-600">
                        {repo.language && (
                          <span className="flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-full bg-[#526E8A] dark:bg-primary-500"
                              aria-hidden="true"
                            />
                            {repo.language}
                          </span>
                        )}
                        {repo.stars > 0 && (
                          <span className="flex items-center gap-1">
                            <Star className="h-3 w-3" aria-hidden="true" />
                            {repo.stars}
                          </span>
                        )}
                        <span>
                          updated{' '}
                          {new Date(repo.pushedAt).toLocaleDateString('en-GB', {
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
