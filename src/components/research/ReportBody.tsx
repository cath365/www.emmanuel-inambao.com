import { Fragment } from 'react'
import { parseInline, type Block, type Inline, type ParsedReport } from '@/lib/report-format'

function Text({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.t) {
          case 'text': return <Fragment key={i}>{n.v}</Fragment>
          case 'b': return <strong key={i} className="font-semibold text-[#10243E] dark:text-white"><Text nodes={n.v} /></strong>
          case 'i': return <em key={i}><Text nodes={n.v} /></em>
          case 'sub': return <sub key={i}>{n.v}</sub>
          case 'code': return <code key={i} className="rounded bg-[#EEF1F3] px-1.5 py-0.5 font-mono text-[0.9em] dark:bg-dark-800">{n.v}</code>
          case 'link': {
            const external = /^https?:/.test(n.href)
            return (
              <a key={i} href={n.href} className="font-medium text-[#3E5871] underline underline-offset-4 dark:text-primary-300"
                {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                <Text nodes={n.v} />
              </a>
            )
          }
        }
      })}
    </>
  )
}

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case 'h2':
      return <h2 id={block.id} className="scroll-mt-28 border-b border-[#E3DED4] pb-2 pt-6 text-2xl font-semibold text-[#10243E] dark:border-dark-800 dark:text-white">{block.text}</h2>
    case 'h3':
      return <h3 id={block.id} className="scroll-mt-28 pt-2 text-lg font-semibold text-[#10243E] dark:text-white">{block.text}</h3>
    case 'p':
      return <p><Text nodes={block.content} /></p>
    case 'ul':
    case 'ol': {
      const List = block.type
      return (
        <List className={`space-y-1.5 pl-6 ${block.type === 'ul' ? 'list-disc' : 'list-decimal'} marker:text-[#7C8792]`}>
          {block.items.map((item, i) => <li key={i}><Text nodes={item} /></li>)}
        </List>
      )
    }
    case 'callout':
      return (
        <aside className="rounded-r-lg border-l-4 border-[#3E5871] bg-[#EEF1F3] px-5 py-4 text-[15px] dark:border-primary-400 dark:bg-primary-500/10">
          <Text nodes={block.content} />
        </aside>
      )
    case 'formula':
      // Three or more spaces separate equations shown side by side.
      return (
        <p className="flex flex-wrap justify-center gap-x-12 gap-y-1 overflow-x-auto rounded-lg bg-[#F1EEE7] px-5 py-3 text-center font-serif text-lg italic text-[#10243E] dark:bg-dark-900 dark:text-white">
          {block.text.split(/\s{3,}/).map((eq, i) => <span key={i}><Text nodes={parseInline(eq)} /></span>)}
        </p>
      )
    case 'figure':
      return (
        <figure className="my-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- report figures may be SVG diagrams or remote photos */}
          <img src={block.src} alt={block.caption || `Figure ${block.number}`} loading="lazy"
            className="w-full rounded-xl border border-[#E3DED4] bg-white object-contain dark:border-dark-800" />
          <figcaption className="mt-2 text-sm text-[#667384] dark:text-dark-400">
            <span className="font-semibold text-[#10243E] dark:text-white">Figure {block.number}.</span> {block.caption}
          </figcaption>
        </figure>
      )
    case 'table':
      return (
        <figure className="my-2">
          {block.caption && (
            <figcaption className="mb-2 text-sm text-[#667384] dark:text-dark-400">
              <span className="font-semibold text-[#10243E] dark:text-white">Table {block.number}.</span> {block.caption}
            </figcaption>
          )}
          <div className="overflow-x-auto rounded-xl border border-[#E3DED4] dark:border-dark-800">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-[#EEF1F3] dark:bg-dark-900">
                <tr>{block.head.map((c, i) => <th key={i} className="px-4 py-2.5 font-semibold text-[#10243E] dark:text-white"><Text nodes={c} /></th>)}</tr>
              </thead>
              <tbody>
                {block.rows.map((row, r) => (
                  <tr key={r} className="border-t border-[#E3DED4] align-top dark:border-dark-800">
                    {row.map((c, i) => <td key={i} className="px-4 py-2.5"><Text nodes={c} /></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </figure>
      )
  }
}

export default function ReportBody({ report }: { report: ParsedReport }) {
  return (
    <div className="space-y-5 text-[16.5px] leading-8 text-[#3F4B59] dark:text-dark-200">
      {report.blocks.map((block, i) => <BlockView key={i} block={block} />)}
    </div>
  )
}
