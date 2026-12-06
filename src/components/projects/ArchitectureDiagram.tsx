import { ArrowDown, ArrowRight } from 'lucide-react'

interface ArchitectureDiagramProps {
  title: string
  stages: string[]
  /** compact: project cards; full: project page header. */
  variant?: 'compact' | 'full'
}

// Shown in place of a photo when a project has none. It is drawn only from the
// architecture stages recorded for the project, and labelled as a diagram so it
// is never mistaken for a photograph of real hardware.
export default function ArchitectureDiagram({ title, stages, variant = 'full' }: ArchitectureDiagramProps) {
  const compact = variant === 'compact'
  const shown = stages.slice(0, compact ? 6 : 8)

  return (
    <div
      className="absolute inset-0 flex flex-col bg-gradient-to-br from-primary-950 via-dark-900 to-dark-950 p-4 sm:p-6"
      role="img"
      aria-label={`Architecture diagram for ${title}: ${stages.join(', then ')}`}
    >
      <div className={compact ? 'mt-10 flex-1' : 'flex-1'}>
        <ol className={`grid h-full content-center gap-2 ${compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'}`}>
          {shown.map((stage, index) => (
            <li key={stage + index} className="relative flex items-center">
              <div className="flex w-full items-center gap-2 rounded-md border border-primary-400/25 bg-dark-950/70 px-2.5 py-2">
                <span className="text-[10px] font-semibold text-primary-400">{String(index + 1).padStart(2, '0')}</span>
                <span className={`font-medium leading-snug text-dark-100 ${compact ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'}`}>
                  {stage}
                </span>
              </div>
              {index < shown.length - 1 && (
                <ArrowRight className="absolute -right-2 z-10 hidden h-3 w-3 text-primary-400/70 sm:block" aria-hidden="true" />
              )}
            </li>
          ))}
        </ol>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-dark-400">
        <ArrowDown className="h-3 w-3 -rotate-90" aria-hidden="true" />
        Architecture overview · diagram from project record, not a photograph
        {stages.length > shown.length && ` · ${stages.length - shown.length} more on the project page`}
      </p>
    </div>
  )
}
