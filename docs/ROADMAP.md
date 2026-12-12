# Hushscribe feature roadmap

Review of the twelve feature suggestions, 12 December 2026. The commit hashes below identify implementations. Device and browser support varies.

| # | Feature | Status and evidence |
| --- | --- | --- |
| 1 | Open with and share sheet | Implemented in [the manifest](../public/manifest.webmanifest) and [launch handling](../src/lib/launch.ts) (34f71c9). Requires a compatible installed app. |
| 2 | Save directly to disk | [Save picker and download fallback](../src/lib/save.ts) implemented (9c6866b). Picking a directory for batch processing remains open. |
| 3 | Media controls | [Playback, seeking and transcript navigation](../src/lib/mediaSession.ts) implemented (8fbb45e). |
| 4 | Local subtitle translation | [Browser Translator and Opus-MT](../src/lib/translate.ts) preserve line times for supported language pairs (926244c). Coverage depends on available models. |
| 5 | Summary and chapters | [Summary, key points and chapters](../src/lib/summarize.ts) implemented (6c324ca). Dedicated action items remain open. |
| 6 | Edit recordings through text | [Word cuts and pause shortening](../src/lib/cuts.ts) implemented (5fd744b). Filler words still require manual selection. |
| 7 | Live transcription | [Microphone and shared tab audio](../src/lib/liveCapture.ts) implemented (fc86a13). |
| 8 | Flag uncertain words | [Token confidence](../src/lib/confidence.ts) and editor review implemented (7f3b35a). |
| 9 | Alternative speech model | [Instant](../src/lib/models.ts) uses Moonshine for English with estimated word times and Whisper fallback for other languages (16141ca). |
| 10 | Local MCP server | [Four tools](../mcp/README.md) implemented and packaged locally. Transcription, speaker detection and SRT export work offline. Optional FFmpeg enables video input and burned captions. Registry publication is pending. |
| 11 | Browser WebMCP | Exploratory. Separate from the local server. |
| 12 | Developer MCP integrations | Optional tooling for contributors. |
