# Flash Clip 0.4.0 — specification audit

Release decision — suitable for private evaluation. Public production sign-off remains open.

The supplied shared chat contains the product brief, research notes, technical limitations, and directive sections 01 through 06. It ends with output validation. This audit covers that material. No later sections were visible.

## New in this build

- A live test of 11 pages found declared media on nine. All 10 public sample transfers matched their browser responses. Four transferred in the web app alone and six required the optional loopback helper with explicit hosts. Nine passed strict decoding. One source had a damaged frame. See real-sites.md for methods and limits.
- Page and feed discovery, subtitle file detection, readable inline frames, lazy sources, separate batch errors and a clear audio-only HLS path extend the downloader. “Tracks found” confirms container and track inspection. It cannot establish that every frame decodes.
- The style gallery has 72 choices including 12 original signature compositions, animated previews and local favorites. Inline WebVTT anchors, phrase length, group export, vertical dragging and transcript sync controls extend the editor.
- Clip cards have source thumbnails and range playback. Timeline marks, total sequence time and quiet-pause detection support faster review. Pause cuts use normalized waveform peaks, which can miss quiet speech or treat background noise as activity. Review the proposed cuts.

## Retained features

- The web Downloads workspace accepts one or more video, audio and clear HLS URLs. It deduplicates repeated links and offers track validation, on-device files, batch ZIP export and a video handoff to the editor. Direct MP4 and M4A downloads matched the inputs byte for byte. A clear master playlist produced the requested 360p rendition with sound.
- Explicit HLS selection supports same-origin variants with embedded audio. The automatic path handles playlists with separate audio when the media engine supports them. Interrupted web transfers can reconnect when the source supports byte ranges and provides a stable strong ETag. Range and version validation were tested with interrupted response fixtures. Links remain in the active panel only.
- Chrome discovery also reads direct media references in public Open Graph tags, JSON-LD, preloads and enclosures. The popup supports filtering, multiple-file selection, batch queuing and prioritizing waiting items. Permission denial, revoked handoff and the Premium navigation path passed the packaged browser harness with simulated Chrome APIs.
- Premium provides in-YouTube offline playback. Neither app attempts to turn YouTube playback into an editable file. Both lead users to Premium downloads and YouTube Studio for official exports of their own uploads.
- Concurrent project revisions are checked in IndexedDB. Conflicting edits can be exported as JSON before reloading. Known incoming file sizes are compared with browser quota estimates. Missing stored exports are marked on library startup. Recording writes to disk as chunks arrive when OPFS is available.
- Long transcript requests are split into sections and ranked together. A one-hour synthetic transcript was tested with provider responses substituted. Boundaries can split a thought and the number of requests affects provider fees. The local path remains available.
- The bundled server sets a content security policy and restricts the standalone ZIP server to loopback by default. Automated accessibility checks cover the main editor panels. See verification.md for scope.

## Tested in a browser with real media

- Web Studio opens independently and imports local files and eligible direct links. It can open local media even if the sample fails. Invalid items do not discard successful imports.
- The editor supports draggable cuts, numeric timecodes, playback, source timestamp stepping, split, undo and redo, saved ranges, renaming, reordering, updating a saved selection and batch export. Source frame stepping matched FFprobe on the test clip. On lookup errors it warns and uses measured frame rate.
- A second video layer supports source offset, in and out points, position, size and opacity. One primary track supplies sound. A decoded pixel check verified the rendered overlay. The same render engine supports titles, captions, cropping, automatic horizontal detail following, manual zoom, letterboxing and portrait output.
- Saved clips can become separate files or one ordered MP4 or WebM sequence. Both joined formats retained audio and ran within 0.05 seconds of a requested 4.5 seconds. An eight-second portrait MP4 rendered at 1080 × 1920. Custom heights are available within device and encoder constraints.
- Stream copy, H.264/AAC, VP9/Opus, AAC M4A and PCM WAV were independently inspected. Stream copy may include earlier keyframe content and excludes visual edits. A simple MP4 passed with the browser video encoder disabled and FFmpeg WASM enabled.
- Projects, exports and retry plans persist in browser storage. A tab reload interrupted an active export. Retrying after further edits reproduced the original selection and overlay. A deliberately failed first job did not block its sibling. Retrying it succeeded. Retry reprocesses the job from the start.
- Local Whisper tiny produced word timing from real English speech, including some recognition mistakes. Local highlight ranking uses audio energy, pauses and timed words. Local analysis does not require an API key. Remote model scoring is an estimate.
- Caption tools include transcript selection, manual timing, word corrections, SRT and VTT, 72 choices including 12 signature treatments, native Nastaliq and approximate Roman Urdu. English and Urdu rendering, timed subtitle interchange and preset uniqueness were exercised.
- A real MediaRecorder encoded changing test frames, released tracks and imported the recording. The operating-system screen picker was replaced in this test. A five-segment clear HLS recording imported. An encrypted playlist was rejected without requesting its key.
- The browser download suite checks SHA-256 against all five files, HTTP range requests and chunked transfer with pause and resume. The Save as writer uses a test file handle in browser storage. A user must choose the destination through their own browser.

## Tested with API boundaries substituted

- The bundled Manifest V3 popup and independent editor ran from a local test origin under the manifest content security policy. Tests used real DOM detection, deduplication, time selection, single-use handoff, import, HLS and rendering. The browser API calls were substituted for this harness.
- The background worker was tested for sender validation, queued starts, removal, retry, native event handling and ID-only persistent history. Native transfers belong to Chrome. Waiting URLs exist in session memory and clear on restart. Native pause and resume depend on browser and server behavior.
- Request tests covered ElevenLabs forced alignment, bounded timing, optional Gemini preview frames, insecure remote endpoint rejection and malformed model output. No live paid credentials were used.

## Scope and engineering choices

- No Flash Clip account, backend processing service, payment, telemetry, watermark, paid templates or usage credits. Browser limitations and external provider fees apply. Model downloads need network access on first use.
- The extension includes Studio. Editing a detected video opens a local extension project and can require a host permission. Web and extension origins have separate libraries. JSON edit lists are portable, media is separate, and an overlay may need to be selected again after migration.
- Media discovery covers visible-to-the-extension HTML media sources, links, open shadow roots and permitted frames. It reports source types, resolutions and durations where exposed. Protected content, direct YouTube media extraction, restricted frames, blob players, live streams and DASH are outside the supported path. Some pages hide streams or require authenticated requests. Direct audio downloads are available. Studio requires a decodable video track for editing.
- The two-track composition has one timed visual overlay. It does not include unlimited layers, a multitrack mixer, automatic speaker tracking or a general timeline for assembling unrelated projects. Automatic reframing uses visual detail. Short generation can use transcript prompts and optional Gemini frames. Very long individual words or prompts can still exceed provider context windows.
- Speech adapters include local Whisper, OpenAI, Groq, ElevenLabs, Deepgram, Google Cloud Speech, Azure Speech, AssemblyAI and compatible endpoints. Reasoning adapters cover OpenAI, Gemini, Anthropic, Groq, OpenRouter, Ollama and custom chat endpoints. Model IDs and endpoint access can change. A vendor-compatible protocol is required. Local inference uses WASM. No WebGPU performance claim is made.
- Eighteen spoken language choices plus Roman Urdu and automatic detection are exposed. Actual language and word timing support depend on the selected model. Roman Urdu is rule-based and needs proofreading. Native scripts also depend on browser shaping and available fallback fonts. The 60 classic combinations use five display modes. The 12 signature compositions have their own layout and motion rules.
- The pnpm workspace uses strict TypeScript, React, Next static export, esbuild for MV3, CSS tokens, IndexedDB via idb, OPFS, workers, OffscreenCanvas, WebCodecs, Mediabunny, FFmpeg, Transformers.js, ONNX Runtime and Zod. Tests use Playwright and the Node test runner. The private file page is separate from the local-first editor. Public hosting of Studio, a system-wide download service, remote sync and a store listing are outside this delivery. See benchmarks.md for product comparisons and research gaps.

## Open release gates

1. Exercise the exact shipped package in an authorized Chrome profile. This cloud machine blocks unpacked extensions by administrator policy. Verify toolbar invocation, optional site grant and denial, cross-origin frames, downloads, resume after browser restart, queue interaction, native screen chooser and cancellation. A fixture harness alone cannot establish those results.
2. Run each chosen live provider with scoped credentials, including browser CORS, timestamps, alignment, model availability, quotas, cancellation and error responses. Verify transcription and caption timing against representative recordings in each claimed language with native reviewers. Some providers may require a user-managed compatible endpoint.
3. Expand beyond the synthetic one-hour and variable-rate samples. Validate high-bitrate media, different codecs, damaged files, low disk space, permission revocation, browser eviction, concurrent edits, render performance, GPU variation and memory pressure on target operating systems. Capture and FFmpeg compatibility paths can use substantial memory. The supplied tests are functional checks on one environment.
4. Complete manual keyboard, zoom, screen-reader and RTL review. Resolve any issues found. The viewport and keyboard automation does not establish accessibility conformance.
5. Before external distribution, review the privacy notice, extension permissions, Chrome Web Store policies, model licenses, bundled FFmpeg and AAC corresponding-source obligations, third-party notices and codec licensing. Review deployment headers, storage isolation and operational monitoring appropriate to the chosen host. No public release or independent penetration test took place.

Universal downloads, instant processing, exact transcription and viral outcomes cannot be guaranteed.
