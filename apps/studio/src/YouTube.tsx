import { FileUp, ExternalLink } from 'lucide-react'
import type { youtubePage } from '../../../packages/shared/youtube'

export function YouTube({ page, pick }: { page?: ReturnType<typeof youtubePage>; pick: () => void }) {
  return (
    <section className="youtube-options" aria-label="YouTube options">
      <h3>YouTube Premium</h3>
      <p>
        Use Download under an eligible video on YouTube. Offline copies stay in YouTube and can’t be edited
        here.
      </p>
      {page?.watch && (
        <a className="secondary wide button" target="_blank" rel="noopener noreferrer" href={page.watch}>
          Open video on YouTube <ExternalLink />
        </a>
      )}
      <a
        className="secondary wide button"
        target="_blank"
        rel="noopener noreferrer"
        href="https://www.youtube.com/feed/downloads"
      >
        Premium downloads <ExternalLink />
      </a>
      <h3>Edit your own uploads</h3>
      <p>
        In YouTube Studio, open Content and choose More, then Download beside your video. Select the exported
        MP4 here.
      </p>
      <a
        className="secondary wide button"
        target="_blank"
        rel="noopener noreferrer"
        href="https://studio.youtube.com/"
      >
        YouTube Studio <ExternalLink />
      </a>
      <button className="primary wide" onClick={pick}>
        <FileUp />
        Import exported video
      </button>
    </section>
  )
}
