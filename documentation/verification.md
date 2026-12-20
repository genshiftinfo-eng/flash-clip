# Verification notes

This build was checked with automated Chromium runs, real media and independent FFmpeg inspection. It is intended for evaluation before any public store release.

|Area|Observed result|
|---|---|
|Build and static delivery|Next.js completed the static export. The root, media worker, video and Chrome ZIP served HTTP 200 on the Cloud computer’s non-loopback addresses.|
|Quality checks|Strict TypeScript, ESLint and eighteen unit and request tests passed. pnpm audit reported no known advisories at the time of the build.|
|Video editing|Playback, file import, precise time entry, local project restoration, saved ranges, mixed English and Urdu captions, aspect change, title and two-clip batch export passed.|
|Output inspection|FFmpeg decoded H.264/AAC MP4, VP9/Opus WebM, stream-copy MP4, AAC M4A and PCM WAV. An 8-second portrait render was checked at 1080 × 1920.|
|Compatibility|With VideoEncoder unavailable in an isolated worker test, the FFmpeg WASM fallback encoded and validated a one-second MP4.|
|Local speech|Whisper tiny loaded and returned word times for a spoken English recording. The transcript included recognition errors. This is a functional check, not an accuracy study.|
|Packaged editor|A local test host served the unpacked JavaScript with the manifest content security policy. Real DOM detection, duplicate filtering, selected-range handoff, import, rendering, five-segment clear HLS and local highlights passed. The harness substitutes only the Chrome API boundary.|
|Interactions|Mouse trimming, undo, redo, split, transcript selection, WebVTT export and cancellation passed. No page-level horizontal overflow appeared at seven widths from 360 to 1920 pixels.|
|Visual review|Desktop and mobile layouts were reviewed at 1440 × 900, 1280 × 720 and 390 × 844.|

The release candidate also passed the export recovery, sequence, second video track and resilience checks in tests/recovery.mjs, tests/flows.mjs and tests/resilience.mjs. The latter injects a failed encoder, replaces the operating system picker with a real canvas capture stream and verifies encrypted HLS rejection. Tests for the background worker substitute the Chrome API. See [the audit](spec-audit.md) for scope and remaining coverage.

The standalone web ZIP was extracted to a clean directory and launched with its included server. Sample playback loaded and the in-app Chrome ZIP matched the standalone extension archive byte for byte. Read-back checks on the private download page covered direct transfers of all five files, range delivery, an interrupted multipart transfer and the browser file writer with a test handle. Public preview authentication and the actual local destination on someone else's device depend on their session.

## Release 0.4.0 additions

See [real-sites.md](real-sites.md) for a live test of 11 pages and 10 direct files. Optional local retries were exercised on real public files. A separate test checks host restrictions, same-origin requests, disabled-by-default behavior and redirect rejection.

The browser suite checks all 72 gallery entries, distinct rendering of the 12 signature designs, favorite filtering, dragging, saved-range playback and five gallery widths. It checks relative URL resolution in inert markup, RSS selection, audio-only playlist remux and browser downloads. The eight-second portrait sample was regenerated from the caption demo with the After hours treatment. Independent FFmpeg inspection confirmed the dimensions and visible text. Local Whisper tiny was exercised again on English speech.

## Release 0.3.0 additions

- The Downloads panel fetched a direct MP4 and M4A and returned a ZIP with byte-identical entries. The HLS quality selector fetched the 360p variant with audio from the two-rendition test source. A response fixture verified byte-range recovery and rejection of a changed ETag.
- A 128 × 72 synthetic 1 fps video loaded with a one-hour duration. Forward stepping matched 23 FFprobe timestamps through a change from 10 fps to 30 fps. This tests duration and timestamp handling. It does not measure long high-bitrate performance.
- A stale edit in a second tab was rejected, preserving the first tab’s saved edit. Low quota was simulated in the browser. The automated axe-core scan found zero violations under the selected WCAG 2.0 A/AA and 2.1 AA rules on the tested Trim, Frame, Captions, AI Clips, Downloads, Import and Export screens. Manual assistive technology checks remain open.
- The packaged extension harness verified filtering, metadata, multiselect, denial and revocation, and YouTube navigation. An hour-long generated transcript was divided into requests against a test adapter. The browser coverage in tests/ is reproducible with pnpm run test:browser. See contest-demo.md for the live workflow.

## Remaining acceptance checks

This Cloud machine enforces an administrator policy that blocks unpacked extensions. A full installed-extension check is included in tests/chrome.mjs for an authorized development environment. It uses a temporary copy of the manifest with access to the local fixture host. The production manifest uses optional host access. Manual review must include real toolbar invocation, grants and denials, original-file downloads, pause, resume, retry, native screen capture and browser restart. No Chrome Web Store publication or review was performed.

Paid provider endpoints have not been exercised with production credentials. Before relying on one, check the current model ID, language, timestamps, browser CORS policy, quota and retention policy. Check long recordings, memory pressure, variable-rate and unusual codecs, RTL shaping on target platforms, accessibility and representative hardware before a public release.

The speech smoke test expects an English recording containing the word “country” as the soundtrack of test-results/fixture.mp4. The normal browser suite creates a music-only fixture if none exists. The test recording can be generated locally from the public speech sample and the included video.

```sh
mkdir -p test-results
curl -fsSL https://raw.githubusercontent.com/ggml-org/whisper.cpp/master/samples/jfk.wav -o test-results/speech.wav
ffmpeg -y -i apps/studio/public/lunar-orbit.mp4 -i test-results/speech.wav -t 10 -vf scale=640:360 -map 0:v -map 1:a -c:v libx264 -g 30 -c:a aac test-results/fixture.mp4
PORT=3000 node tests/whisper.mjs
```
