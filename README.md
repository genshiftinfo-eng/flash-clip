# Flash Clip

A local-first video editor for the web and Chrome. Version 0.4.0 is a private release candidate with a primary timeline and an optional second video layer. See the [specification audit](documentation/spec-audit.md) and [privacy notice](documentation/privacy.md). It requires no Flash Clip account or paid plan.

## Try the downloader

See the [contest walkthrough](documentation/contest-demo.md). Open the web server and visit [the local media showcase](http://127.0.0.1:3000/showcase.html). In Downloads, paste one eligible direct media link per line or choose Try sample batch. Fetch media checks tracks and keeps results in the browser. Save ZIP combines completed downloads. The file picker can stream the ZIP directly to disk. Browsers without a file picker assemble a Blob, which takes more memory. Edit video creates a separate project copy. Remove unused files to reclaim disk space.

For a clear HLS master ending in .m3u8, use Check available qualities for same-origin, muxed alternatives. Automatic mode is available for other supported streams. A CORS-enabled origin is necessary for browser fetches. The extension can request the chosen host. Chrome original-file transfers use the browser's native download manager.

For YouTube, open Import and choose YouTube. YouTube Premium offline files remain in YouTube. For your own uploads, choose YouTube Studio, then Content, More and Download. Import the exported MP4. See Google's [Premium help](https://support.google.com/youtube/answer/11977233) and [creator download instructions](https://support.google.com/youtube/answer/56100).

## Use the new tools

- **Scan page or feed** reads a single CORS-accessible static HTML, RSS or Atom source. Select the files you want and choose Fetch media. For dynamic players, open the tab and use the extension. It can also save direct VTT and SRT tracks. Load those in Captions. A compatible clear audio-only HLS source can be saved as M4A in Downloads.
- **Retry with local helper** is optional. If a public host blocks browser reads of authorized files, launch the standalone copy with exact trusted hosts. For the tested examples, run `node scripts/serve.mjs --allow-media=www.w3schools.com,media.w3.org`. Open http://127.0.0.1:3000/#downloads, try Fetch media, then retry failed links. Use final HTTPS file URLs. This mode binds to loopback and refuses redirects, credentials and nonstandard ports. Avoid untrusted hosts. See the [real website report](documentation/real-sites.md).
- **Try caption styles** at http://127.0.0.1:3000/#captions opens an editable eight-second lunar selection with original timed text. Click a tile, press Space and drag the text vertically. This sample has music and illustrative copy. No speech recognition is needed.

## Open Studio

Open the private preview or extract the built web ZIP. For the ZIP, install Node.js 22.14 or newer and run `node scripts/serve.mjs` from its root. Visit [localhost on port 3000](http://localhost:3000). The standalone web ZIP server listens on the local loopback interface by default. A release workspace with dist/delivery serves the download page on all interfaces. Set BIND explicitly for other deployments. Video processing runs in the browser.

Use a current desktop Chrome or Chromium release. Localhost or HTTPS is required for secure browser APIs. You can also host the contents of `apps/studio/out` at the root of a static site. Serve JavaScript modules and WASM with the correct MIME types and support byte ranges for video. Opening the HTML from disk does not provide an application origin.

## Install the Chrome extension

1. Extract `flash-clip-chrome.zip` to a folder you can keep on disk.
2. Open `chrome://extensions` in a Chrome profile that permits local extensions.
3. Enable **Developer mode**, click **Load unpacked**, and select the folder containing `manifest.json`.
4. Pin Flash Clip. Open a page with media you are authorized to save and click the extension. If the page creates its player after interaction, start playback and rescan.
5. Choose **Download** for the original file. Choose **Trim in Studio** to edit locally. **Choose start & end** transfers a specific time range. Grant access to the selected media host when prompted.

The extension includes its own copy of Studio and works without the hosted website. The source URL and optional time range pass through Chrome session storage using a single-use random ID. The web and extension libraries live in separate browser origins. To move edits between them, save the edit list and load it with the same video in the destination.

The extension can inspect accessible media elements, source tags, open shadow roots and direct media links in permitted frames. The background worker queues original files and starts two at a time. Chrome manages active downloads. Search by file name, quality or format, filter the media type and queue a selection. Use Move to front for waiting transfers. Links waiting to start clear on browser exit. Pause, resume and retry depend on the transfer state and server. Flash Clip skips encrypted or DRM-protected sources, YouTube, browser-managed blob streams, and unsupported pages. Clear, same-origin, on-demand HLS is supported for compatible tracks. Live HLS and DASH are outside this build. Signed links may expire and some sites require credentials or prohibit cross-origin fetches.

## Edit and export

- **Import** files, paste an accessible media link, or choose a supported screen capture source. The browser controls sharing and audio permissions. The lunar sample is a real editable video. It resets on reload.
- **Trim** using the two handles or type timestamps. Drag the top edge of the selection to move it. Use Space for playback, I and O for boundaries, arrows for adjacent source frames, Shift and arrows for five seconds, L for looping, A to save a range, and S to save both sides of a cut. Reorder clips with the arrows. To revise a saved cut select it, change the trim and choose Update. Select a numbered card or its timeline marker to review a cut. The play button on the card previews that range. Cut quiet pauses creates new clips from the waveform. Change the peak threshold and minimum pause, then review each cut before exporting. The keyboard icon lists shortcuts.
- **Captions** can transcribe speech, load SRT or VTT, or time typed text within the selection. Select a word to edit its spelling or time, or use the transcript to select a range. Subtitle imports without individual timestamps use evenly spaced estimates. WebVTT inline times are preserved. Shift timing adjusts all words by a signed number of milliseconds within the source. SRT and VTT exports offer word or phrase timing relative to the current trim. The sample has music only. For speech recognition, import a spoken video.
- **Style** includes 12 signature designs and 60 classic combinations. Search, filter, star favorites, adjust phrase length and drag captions vertically in the viewer. Script shaping happens in the browser with bundled Noto Nastaliq Urdu, Bengali and Devanagari fonts and system fallbacks. Roman Urdu uses a small dictionary and phonetic rules. Review spelling and timing.
- **AI Clips** offers on-device ranking by audio energy, speech density and pauses. The AI provider tab uses transcript analysis and accepts a selection prompt. Gemini can optionally receive up to 12 timeline images. Suggested cuts and any scores remain editable or removable. Model scores are subjective.
- **Frame** adjusts aspect ratio, zoom, title and crop. Auto follows the horizontal distribution of visual detail. Use Fill for manual placement or Fit for letterboxing. For a second video layer import both videos, open the main one and choose Frame → Video overlay. Set position, opacity, size, source offset and time range. The main video supplies audio. Automatic cropping does not track speakers.
- **Export** can render a range, the full video, all saved clips as separate files, or an ordered sequence using Joined clips with MP4 or WebM. Caption and frame settings apply across the saved ranges. Opening titles restart at each joined cut. Under **Exports**, download the validated result and remove unneeded files. Normal MP4 and WebM exports render edits. Fast MP4 copy can include extra frames at keyframes and does not burn text or crops. Use normal rendering for exact or privacy-sensitive edits. A requested 1080p sets the pixel height, including for portrait projects. For a vertical 1080 × 1920 result choose 9:16 and 1920p. Custom height is available. Native crop keeps available source detail.
- **Audio** mutes previews and video exports or extracts M4A and WAV. Audio-only exports read the original audio. Split and batch operations keep the source intact.

## Privacy and AI

Media and edit data stay in the browser by default. Video sources and results use OPFS where available, with IndexedDB as a fallback. Site data can be cleared or evicted. Keep originals and external copies of finished work. The project menu can save a JSON edit list without the media or API keys.

Local Whisper runs in a worker with Transformers.js and ONNX Runtime WASM. The first use downloads model files from Hugging Face. A warm browser cache can reuse them. Capture and model downloads may take time. A blocked connection, model change or insufficient device memory can prevent transcription.

External transcription sends audio to the explicitly selected provider. For ElevenLabs alignment, paste the spoken text in Manual captions after selecting ElevenLabs, then use Send & align selection. That sends the selected audio and typed text. External highlight analysis sends the prompt, transcript and word timing, plus preview frames only if enabled for Gemini. Keys are held only in the current tool's memory, so switching tools clears them. Use restricted keys and trusted endpoints. A provider may bill for requests, retain data, impose quotas or reject browser clients. Cancellation stops local processing but cannot undo a provider request already received. No telemetry or Flash Clip upload service is included.

Speech adapters are available for OpenAI, Groq, ElevenLabs, Deepgram, Google Speech, Azure Speech, AssemblyAI and compatible speech endpoints. Word timestamps are required. Analysis adapters cover OpenAI, Gemini, Anthropic, Groq, OpenRouter, Ollama and compatible chat endpoints. A custom base URL should include the API version, for example `https://your-host.example/v1`. The endpoint must allow the browser origin and support the selected request format. Model IDs are editable as availability changes.

## Build from source

The source package uses pnpm 11.25.0, Node.js 22.14 or newer, and the system zip command. This build was exercised with Node 24 and Linux. From the project root run the following.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm preview
```

For development use `pnpm dev`. Rebuild worker scripts with `pnpm prepareAssets` after changes to the worker packages. Rebuild the extension with `node scripts/extension.mjs`. The web output is in `apps/studio/out`, the unpacked Chrome folder in `dist/chrome` and its ZIP in `dist`.

## Quality checks

```sh
pnpm check
pnpm lint
pnpm test
pnpm audit
```

For browser checks, start the built server and run `PORT=3000 pnpm run test:browser` in a second shell. Chromium, FFmpeg and ffprobe must be available. Set CHROME to the Chromium executable if it differs from /usr/bin/chromium. The suite includes the fallback path. Run `node tests/portrait.mjs` to export the lunar portrait. See [verification notes](documentation/verification.md), [benchmark review](documentation/benchmarks.md) and [credits](documentation/credits.md).

## Scope

Validated formats and available resolutions depend on the browser, hardware, codecs and source. No artificial duration or file-count limit is imposed. Storage, memory and provider limits still apply. Frame lookup uses decoded presentation timestamps with a warning and an average-frame-rate fallback if lookup fails. Long media take time to scan. FFmpeg fallback operates in memory for simple conversions and cannot replace missing WebCodecs support for every captioned or reframed export. Imported media must have a browser-decodable video track. Interrupted renders can be retried in Exports with the saved edits and original media. Retry starts the encoder again. A removed project or overlay can prevent retry. Imported JSON may require reselecting the overlay source on a different device.

## Packaging

Run `node tests/portrait.mjs` against a running build for the optional example video. Run `pnpm release` to build the applications, check the ZIP archives and generate the download page in `dist/delivery`. Run `node tests/downloads.mjs` against that server to check the complete package and individual files. `SHA256SUMS.txt` contains the release digests.
