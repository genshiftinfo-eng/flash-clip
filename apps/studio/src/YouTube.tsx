import { ArrowUpRight, UploadSimple } from '@phosphor-icons/react'
import type { youtubePage } from '../../../packages/shared/youtube'

export function YouTube({ page, pick }: { page?: ReturnType<typeof youtubePage>; pick: () => void }) {
  return (
    <section className="youtube-options" aria-label="YouTube options">
      {page?.watch && (
        <a className="secondary wide button" target="_blank" rel="noopener noreferrer" href={page.watch}>
          Open on YouTube <ArrowUpRight size={14} weight="regular" />
        </a>
      )}
      <a
        className="secondary wide button"
        target="_blank"
        rel="noopener noreferrer"
        href="https://studio.youtube.com/"
      >
        YouTube Studio <ArrowUpRight size={14} weight="regular" />
      </a>
      <button type="button" className="primary wide" onClick={pick}>
        <UploadSimple size={15} weight="regular" />
        Import exported video
      </button>
    </section>
  )
}
