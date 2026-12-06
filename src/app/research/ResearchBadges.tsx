import { BadgeCheck } from 'lucide-react'
import {
  PUBLICATION_STATUSES,
  RESEARCH_KINDS,
  isPeerReviewed,
  type ResearchItem,
} from '@/lib/research'

// Kind, status and review are always shown together so a technical report is
// never mistaken for a peer-reviewed paper.
export default function ResearchBadges({ item }: { item: ResearchItem }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
      <span className="rounded-full border border-[#C9D3DC] bg-[#EEF1F3] px-2.5 py-0.5 text-[#3E5871] dark:border-primary-500/30 dark:bg-primary-500/10 dark:text-primary-300">
        {RESEARCH_KINDS[item.kind]}
      </span>
      <span className="rounded-full border border-[#DDD7CC] px-2.5 py-0.5 text-[#667384] dark:border-dark-700 dark:text-dark-300">
        {PUBLICATION_STATUSES[item.status]}
      </span>
      {isPeerReviewed(item) ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#BFD5C4] bg-[#EFF7F1] px-2.5 py-0.5 text-[#356244] dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-300">
          <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Peer-reviewed
        </span>
      ) : (
        <span className="rounded-full border border-dashed border-[#DDD7CC] px-2.5 py-0.5 text-[#7C8792] dark:border-dark-700 dark:text-dark-400">
          Not peer-reviewed
        </span>
      )}
      {item.draft && (
        <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-amber-700 dark:text-amber-300">
          Draft — not public
        </span>
      )}
    </div>
  )
}
