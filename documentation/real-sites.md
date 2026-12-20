# Flash Clip 0.4.0 | Live website test report

Studio saved all ten public sample files. Four transferred directly in the web app. Six required the optional local helper. All ten matched the bytes received by Chromium. Nine passed a complete strict FFmpeg decode. One MP4 had a damaged frame in the source.

## How the test worked

The script opened public pages in fresh Chromium sessions. It ran the extension’s actual detection function in the page and accessible same-origin frames, with test adapters for tab lookup and script injection. It counted declared links without downloading those whole catalogs. This computer’s Chrome policy blocks loading unpacked extensions. The native toolbar, permissions dialogs and Chrome download manager still need testing on the contest device.

For transfers, Playwright entered direct sample URLs into the built web app, used Fetch media and saved actual browser downloads. It retried eligible failures with the explicitly enabled local helper. It compared each saved file to the browser response using SHA-256, inspected streams with FFprobe and decoded the file with FFmpeg. The test checks file integrity across Studio. It cannot attest to the original publisher's master file. Results can change with the website, browser, network and region.

## Page discovery

| Public page | Results in this run |
|---|---|
| https://www.w3.org/2010/05/video/mediaevents.html | 3 video sources |
| https://www.w3schools.com/html/html5_video.asp | 2 video sources |
| https://www.w3schools.com/html/html5_audio.asp | 2 audio sources |
| https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/video | No accessible media in the rendered documentation page |
| https://svs.gsfc.nasa.gov/4619/ | 26 sources including 2 subtitle files |
| https://peach.blender.org/download/ | HTTP 403. No further access attempted |
| https://www.soundhelix.com/audio-examples | 17 MP3 files |
| https://mediaelementjs.com/ | 1 audio file and 1 WebVTT track |
| https://www.samplelib.com/sample-mp4.html | 36 sources |
| https://interactive-examples.mdn.mozilla.net/pages/tabbed/video.html | 2 sources in the inline example frame |
| https://commons.wikimedia.org/wiki/File:Big_Buck_Bunny_Trailer_400p.ogg | 1 direct file. Transcodes can also appear after the player loads |

The first scan included links to HTML file description pages and missed a readable embedded player. The update excludes common GitHub and Wikimedia page links, checks accessible inline frames, and keeps independent file links visible when a page uses a browser-managed player. A declared link can still expire, redirect or require permission.

## Saved media

| Source | Bytes | Route | Strict decode |
|---|---:|---|---|
| Mozilla flower.mp4 | 1,128,375 | Web | Passed |
| Mozilla flower.webm | 554,058 | Web | Passed |
| Mozilla t-rex-roar.mp3 | 39,868 | Web | Passed |
| Samplelib sample-5s.mp4 | 2,848,208 | Web | Passed |
| W3Schools mov_bbb.mp4 | 788,493 | Local helper | Passed |
| W3Schools horse.mp3 | 28,915 | Local helper | Passed |
| W3Schools horse.ogg | 13,889 | Local helper | Passed |
| W3C Sintel trailer.mp4 | 4,372,373 | Local helper | Passed |
| W3C Sintel trailer.webm | 3,091,780 | Local helper | Passed |
| W3C Bunny trailer.mp4 | 11,053,871 | Local helper | Damaged frame |

A separate download of https://media.w3.org/2010/05/bunny/trailer.mp4 reproduced the H.264 decoder error. Studio preserves the original. “Tracks found” means a media container and timed tracks were detected. For a live presentation use Mozilla’s flower.mp4 or the included lunar sample.

## Reproduce from the source package

With Node.js, pnpm, Chromium, FFmpeg and FFprobe installed, run these commands from the project root. The test contacts public websites. Review tests/real-sites.mjs for the exact URLs.

```sh
pnpm install --frozen-lockfile
pnpm build
node scripts/serve.mjs --allow-media=www.w3schools.com,media.w3.org
```

In a second terminal run `pnpm test:live`. Set CHROMIUM to the browser executable path if needed. The local helper is optional and restricted to the names supplied on startup. If your network requires its configured system proxy, use a Node version with the built-in --use-env-proxy option. The cloud test used Node 24 with that option. Do not enable the helper on a shared server.

The separate browser suite covers static page and podcast discovery, audio-only HLS, video HLS, encryption rejection, batch ZIPs and interrupted transfers using controlled fixtures. No third-party test downloads are included in the release.
