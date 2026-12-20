# Flash Clip — live demo

Show the audience one task from discovery to an actual saved clip. Keep the web ZIP and Chrome folder extracted on the laptop. A local demo needs no cloud account, provider key or outside media server.

## Quick opening

Choose Try caption styles on the local showcase, or visit http://127.0.0.1:3000/#captions. Press Space. Switch from After hours to Cutout, then Spotlight. Drag the words up on the video, change the phrase length, and star a favorite. The music-only example uses hand-authored captions. Choose Frame and 9:16 for a short vertical edit. The included MP4 shows a finished portrait export.

## Before going on stage

1. Use current desktop Chrome and Node.js 22.14 or newer. From the extracted web folder, run `node scripts/serve.mjs`. Keep the terminal open. Visit http://127.0.0.1:3000/showcase.html.
2. If the contest permits unpacked extensions, load the Chrome folder from chrome://extensions in a development profile and pin Flash Clip. An administrator may restrict this. Rehearse with the exact device before judging.
3. Use the local sample, which has instrumental music and no speech. Keep one of your own clear spoken videos for a transcription demo. Download the chosen local Whisper model in that browser ahead of time and check its cache. The web and extension copies use separate libraries.
4. Keep the included vertical MP4 ready as an example output. Describe it as a previous render if you play it.

## A 90-second walkthrough

- **Find the source.** Play Lunar Orbit. Open the extension and point out the original player, smaller MP4 files, the separate soundtrack and the HLS playlist. Filter to audio or video. Select two direct files and queue them. Chrome manages those transfers.
- **Show the standalone path.** Use Open downloader on the demo page. Choose Try sample batch, then Fetch media. Choose Save ZIP to save the MP4 and M4A together. This works without installing an extension.
- **Pick a rendition.** Choose Try HLS and Check available qualities. Select the 360p or 720p stream. Fetch media, then Edit video. The playlist is a local, clear on-demand stream.
- **Make the cut.** Set start to 1.5 seconds and end to 6.5 seconds. Open Frame, choose 9:16 and add a two-second title. Open Captions and type your own caption using Set selection text. Manual text uses estimated timing.
- **Prove the export.** Select MP4 and native crop for a fast live demo, or 1920p for a 1080 × 1920 portrait on a capable laptop. Start export, download and play the file. Rendering time varies.

For an additional demonstration, use Cut quiet pauses on a spoken recording. Preview saved clips, reorder them and select Joined clips. For a public web example try https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4 in Downloads. Keep the local sample available in case the venue network fails. Or use a spoken video for local transcription, select words and generate highlights.

## Describe it accurately

Flash Clip combines authorized media discovery, transfer, editing and rendering locally. It has no mandatory account, watermark or processing credits. Some hosts restrict access. YouTube Premium offline videos remain inside YouTube. Your own downloaded uploads can be imported. Cloud AI is optional and external fees can apply. Do not claim universal coverage, guaranteed virality or perfect captions.
