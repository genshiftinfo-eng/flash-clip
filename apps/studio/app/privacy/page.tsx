import type { Metadata } from 'next'
import { SiteFooter, SiteHeader } from '../../src/components/SiteChrome'

export const metadata: Metadata = {
  title: 'Privacy · Qlipix',
  description:
    'How Qlipix keeps your footage, edits, and API keys on your own device with zero upload servers or ad trackers.',
}

export default function PrivacyPage() {
  return (
    <div className="ql-page-shell">
      <div className="ql-wave-top">
        <SiteHeader />

        <div className="ql-container">
          <header className="ql-subpage-head">
            <h1>Privacy</h1>
            <p>Your media never leaves your machine.</p>
          </header>
        </div>
      </div>

      <main className="ql-container">
        <article className="ql-editorial">
          <section>
            <h2>On-device storage</h2>
            <p>
              Videos, audio tracks, fonts, LUTs, and timeline edits are stored locally inside your
              browser using the Origin Private File System (OPFS) and IndexedDB. Qlipix does not
              operate a cloud media upload server. Clearing site data or deleting a project in
              Qlipix removes it permanently from your device.
            </p>
          </section>

          <section>
            <h2>Local rendering and export</h2>
            <p>
              Playback, waveform analysis, kinetic captions, color grading, and 4K 60fps encoding
              all execute inside your browser using WebCodecs, WebGL2, and Web Workers. Your
              exported MP4, WebM, M4A, or WAV files are written directly to your computer.
            </p>
          </section>

          <section>
            <h2>Bring your own AI keys (BYOK)</h2>
            <p>
              When you choose an external transcription or AI provider (such as OpenAI, Gemini, or
              Groq), your API key stays in your browser&apos;s local storage and requests travel
              directly from your browser to that provider. Qlipix never proxies, logs, or stores
              your keys or prompts. Local Whisper transcription runs entirely offline in your
              browser once downloaded.
            </p>
          </section>

          <section>
            <h2>Zero trackers and zero ads</h2>
            <p>
              Qlipix includes no third-party advertising scripts, behavioral analytics, session
              replays, or cross-site tracking pixels.
            </p>
          </section>
        </article>
      </main>

      <SiteFooter />
    </div>
  )
}
