# Design and capability review

Pre-implementation review of public feature pages and manuals. These are design inputs, not performance measurements or claims about installed builds. Most vendors publish rolling pages without a build number. No vendor assets are used in the app.

|Reference|Capability or interaction studied|Decision for Flash Clip|
|---|---|---|
|[IDM](https://www.internetdownloadmanager.com/features.html), [Neat](https://www.neatdownloadmanager.com/index.php/en/), [FDM](https://www.freedownloadmanager.org/features.htm)|Browser integration, paused downloads, recovery and organization|Use Chrome's download manager, show real progress, expose resume when available.|
|[Video DownloadHelper](https://www.downloadhelper.net/) v10.7, [Downie](https://software.charliemonroe.net/downie/), [Ant](https://www.videohelp.com/software/Ant-Download-Manager) 2.18.3 (third-party listing)|Discovery, format choice, extraction and short path to save|Show source identity, avoid collecting cross-site history, offer direct saves separately from conversions.|
|[JDownloader](https://jdownloader.org/)|Queued source management|Keep source and job identity independent.|
|[LosslessCut](https://mifi.no/losslesscut/), [FFmpeg](https://ffmpeg.org/ffmpeg.html), [Avidemux](https://avidemux.sourceforge.net/)|Keyframes, stream copy, batch tasks, filter graphs|Explain keyframe limits, provide precise cut and stream copy modes, validate results.|
|[Shutter Encoder](https://www.shutterencoder.com/), [HandBrake](https://handbrake.fr/features.php)|Encoding controls, range selection, format presets|Offer format, aspect, quality, multi-range export without imposing a resolution ceiling.|
|[Resolve](https://www.blackmagicdesign.com/products/davinciresolve/edit), [Premiere](https://www.adobe.com/products/premiere.html), [Final Cut](https://www.apple.com/final-cut-pro/)|Track hierarchy, direct manipulation, keyboard editing, transcript interaction|Ruler and real filmstrip plus waveform, I/O and frame stepping, text-to-range controls.|
|[OpusClip](https://www.opus.pro/), [Vizard](https://vizard.ai/), [Klap](https://klap.app/)|Prompt-based highlights, reframe and short layouts|Select transcript spans by real word index. Keep results editable and avoid guarantees.|
|[Munch](https://www.getmunch.com/), [Quso](https://quso.ai/), [Captions](https://www.captions.ai/)|Reviewed social content, short generation, reuse of styles|Explicit review before export and reusable caption controls.|
|[Riverside](https://riverside.fm/), [Descript](https://www.descript.com/)|Capture, text-based editing, transcript-driven selection|Treat transcript words as navigation targets.|
|[Submagic](https://www.submagic.co/), [CapCut](https://www.capcut.com/tools/auto-caption-generator), [VEED](https://www.veed.io/tools/auto-subtitle-generator-online), [Zubtitle](https://zubtitle.com/)|Animated subtitles, template styling, text editing, placement|Use the same text renderer during preview and export. Provide editable subtitle interchange.|
|[Linear](https://linear.app/), [Things](https://culturedcode.com/things/), [Raycast](https://www.raycast.com/)|Visual priority, restrained chrome, keyboard-first workflows|Monochrome surfaces, focused tools and a shortcut sheet.|
|[Arc](https://arc.net/), [Teenage Engineering](https://teenage.engineering/products/op-1)|Spatial organization, instrument-like information density|Stable tool locations and tabular time displays.|

AutoCap and Figma product pages were unavailable in this environment. Ant's own site blocked automated retrieval. These observations are not a hands-on comparison. Arc's site currently describes a shutdown.

## Implementation references

[Mediabunny conversion](https://mediabunny.dev/guide/converting-media-files), [codecs](https://mediabunny.dev/guide/supported-formats-and-codecs), [Chrome downloads](https://developer.chrome.com/docs/extensions/reference/api/downloads), [Next static export](https://nextjs.org/docs/app/guides/static-exports), [Transformers.js](https://huggingface.co/docs/transformers.js/index).

## Caption studio and clipping review for 0.4.0

I revisited the public feature pages for [Submagic](https://www.submagic.co/), [VEED](https://www.veed.io/tools/auto-subtitle-generator-online), [CapCut](https://www.capcut.com/tools/auto-caption-generator) and [OpusClip](https://www.opus.pro/). The product pages describe template selection and editing, word emphasis, animated subtitles, multilingual captions and reframing. This review did not involve a paid account or proprietary project files. The detailed Submagic and Descript caption URLs attempted during this pass were unavailable.

| Interaction studied | Flash Clip implementation |
|---|---|
| Compare a style before rendering | The gallery paints sample words over source thumbnails with the export renderer. Hover or focus to animate. Reduced-motion preferences disable gallery autoplay. |
| Emphasize the current word | Twelve original compositions use active-word contrast, line changes, movement, underlines and weight. The existing 60 combinations remain available. |
| Keep wording and timing editable | Shift the transcript in milliseconds, import inline WebVTT anchors, change phrase length and export individual words or phrases. |
| Review short clips quickly | Watch a saved range from its card, see its place on the timeline and compare the combined duration. Adjustable quiet cuts leave the source intact. |

All treatments were authored for Flash Clip using the existing monochrome palette and locally packaged fonts.
