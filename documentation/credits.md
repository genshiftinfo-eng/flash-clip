# Media and software credits

Lunar Orbit uses excerpts from [Tour of the Moon 4K Redux](https://svs.gsfc.nasa.gov/4619/), NASA's Scientific Visualization Studio, NASA Goddard Space Flight Center. See the source for the full team and LRO data credits. The video is an edited, grayscale, non-narrated excerpt with a newly synthesized instrumental score. NASA does not endorse Flash Clip. Consult [NASA media guidance](https://www.nasa.gov/nasa-brand-center/images-and-media/) before redistributing or reusing the footage.

Local tests also used the public [whisper.cpp JFK speech recording](https://github.com/ggml-org/whisper.cpp/tree/master/samples). That recording is excluded from the distribution.

Dependency versions are pinned in the workspace lockfile. Notices in the licenses directory include the React, Next.js, Lucide, Zod, idb, Mediabunny, Transformers.js and ONNX licenses, font licenses, and FFmpeg license texts.

- [Mediabunny](https://github.com/Vanilagy/mediabunny) and its AAC encoder are from release 1.66.8. The encoder includes LGPL components.
- [FFmpeg WASM](https://github.com/ffmpegwasm/ffmpeg.wasm) uses the unmodified single-threaded @ffmpeg/core 0.12.10 distribution under GPL-2.0-or-later. Upstream build configuration, source references and build scripts are available in the [upstream repository](https://github.com/ffmpegwasm/ffmpeg.wasm/tree/main/build). Review corresponding-source distribution requirements and codec licensing before public distribution.
- The fonts are Inter, JetBrains Mono, Playfair Display, Barlow Condensed, Noto Nastaliq Urdu, Noto Sans Devanagari and Noto Sans Bengali, obtained via Fontsource.
- Whisper weights are fetched on request from the selected model repository on Hugging Face. Model weights are not included in either application ZIP.

The web and extension download panels use client-zip 2.5.0 under the MIT license. See licenses/client-zip.txt. The showcase renditions use the same credited source and original score as Lunar Orbit. The source archive contains the build script in scripts/showcase.sh. Automated accessibility tests use axe-core as a development dependency only.
