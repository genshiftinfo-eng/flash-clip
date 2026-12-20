# Flash Clip 0.4.0 privacy and permissions

Flash Clip does not create accounts, sell data, include advertisements or run analytics. This describes the supplied build. Your hosting provider, Chrome profile and chosen AI services have separate policies.

## What goes onto your device

Studio stores imported media and exports in origin-private browser storage or IndexedDB. It stores project information, the waveform, thumbnails, caption text, edits, unfinished render settings and export history in IndexedDB. The web version records the last project identifier in local storage. The extension and web app use different storage origins. A render retry uses the original edit snapshot. Completing or deleting all outstanding jobs in a batch removes that snapshot. Deleting a project does not delete related exports. Delete those separately. Clearing site data or removing the extension can erase your library. Save important files first.

The Downloads tool stores verified media and its display filename. It does not add the pasted links to the project database. Source filenames may still contain identifying information. Remove files in Downloads when finished. Optional playlist quality inspection makes a direct request to the selected host. YouTube actions open official pages, which are subject to Google’s policies. The browser file picker requests a destination for local ZIPs. Screen recordings use temporary browser storage when available.

Chrome manages native downloads and may store filenames, URLs and history in your profile. Flash Clip keeps Chrome download IDs locally for its queue. Waiting URLs and one-use editor tokens use session storage. Tokens expire after five minutes and are removed on consumption. Hide from list clears the local reference. It leaves the actual download and Chrome history intact.

## When data leaves the browser

- Opening the web version requests application files, fonts and the example video from its host. Opening the installed editor uses packaged files. No Flash Clip processing server receives your video.
- Pasting or opening a remote media URL connects directly to the media host. Imports omit credentials. Standard Chrome downloads follow browser rules and may use that site's credentials. Use authorized sources.
- Local Whisper downloads model data on first use from Hugging Face and its file hosts. The audio inference runs in the browser. Cache retention is controlled by the browser.
- External transcription sends audio to the chosen provider. ElevenLabs alignment sends selected audio and typed words. Highlight analysis sends transcript text, timing and the prompt. With the optional Gemini image setting, it also sends up to twelve timeline thumbnails. Custom endpoints and Ollama receive the selected request directly. These operations can incur costs and are subject to the provider's policies. Cancellation cannot retract submitted data.
- Keys are kept in component memory, excluded from project files, and cleared when switching tools. Use limited keys. Verify the endpoint before sending any content.
- Screen recording uses the browser chooser. Sharing ends when recording stops. Save only content you may record.

## Chrome permission purposes

|Permission|Use|
|---|---|
|activeTab and scripting|Inspect the active page after the user invokes Flash Clip. Find accessible video and audio sources in permitted frames and open shadow roots.|
|downloads|Start authorized downloads and show progress, errors, pause, resume, cancel and folder controls for the extension's transfers.|
|storage|Store download IDs and short-lived queue and editor handoff data.|
|Optional HTTP and HTTPS host permissions|Request the chosen host on demand for direct media imports. Chrome can retain a grant until it is revoked in extension settings.|

Remove site permissions in Chrome's extension details. Clear the web origin's data in browser site settings to reset the web library. Delete provider-side data through the provider.

## Optional features in 0.4.0

- Starred style numbers are kept in local storage. The gallery uses the project's own thumbnails.
- Scan page or feed fetches the requested address without cookies or a referrer. It parses a detached HTML template or an XML feed. Page scripts do not run. Pick the media links to use before starting a transfer. The extension can also list declared subtitle files.
- The standalone Node launcher can be started with an explicit list of trusted media hosts. This mode binds to 127.0.0.1 and adds a local retry action to Downloads. A retry sends the full HTTPS URL, including its query, to that local Node process and then to the selected host. It omits credentials, refuses redirects and accepts only the hosts you listed. Use trusted public media sources and close the process when finished. No helper is enabled on the private preview or download site. A system network proxy, if configured, can observe requests according to its own policy.
