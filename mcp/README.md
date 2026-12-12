# Hushscribe MCP server

Run Hushscribe tools as a local Node 24 process over standard input and output. The browser app runs independently. This package is under development and has not been published to npm.

| Tool | Input | Result |
| --- | --- | --- |
| `transcribe` | `{"file":"interview.wav"}` | JSON containing `segments` with text and estimated start and end times in seconds. |
| `find_speakers` | File and timed segments, optionally a speaker count (1–6) | Speaker count and segments labeled S1, S2, etc. SRT export preserves speaker changes. |
| `export_srt` | `{"segments":[{"start":0,"end":2.5,"text":"Hello!"}]}` | SRT text using the editor's default wrapping rules. No file is written. |
| `burn_captions` | Video file and timed segments | New captioned MP4 in the allowed folder. Requires FFmpeg. |

## Setup

Run these commands from the repository root. The build uses the parent project's Vite installation.

```sh
npm ci
npm ci --prefix mcp
npm run build --prefix mcp
node mcp/dist/server.mjs --prepare-model
```

The last command downloads the quantized Moonshine base model from Hugging Face once (about 63 MB). Skip it for SRT-only use. Normal server operation disables remote model loading. The browser cache is separate. To reuse a Transformers.js cache or keep it across installs, set `HUSHSCRIBE_CACHE` to the same absolute directory for setup and execution. It should contain `onnx-community/moonshine-base-ONNX/`.

For speaker labels, also run `node mcp/dist/server.mjs --prepare-speakers` once. This downloads pyannote segmentation 3.0 (MIT) and [WeSpeaker ResNet34-LM](https://huggingface.co/onnx-community/wespeaker-voxceleb-resnet34-LM) (CC BY 4.0), about 32 MB combined. Each line gets the most active voice over its time span.

## Connect a client

Replace both paths in this example with absolute paths. Use a dedicated folder containing only recordings you intend to share with the client. Omit the folder argument to expose only `export_srt`.

```json
{
  "mcpServers": {
    "hushscribe": {
      "command": "node",
      "args": ["/path/to/hushscribe/mcp/dist/server.mjs", "/path/to/media"]
    }
  }
}
```

Ask the client to transcribe `interview.wav` and pass the returned segments to `export_srt`. Audio processing runs locally on the CPU. **The client receives the transcript and subtitles** and may send them to its model provider. Use an offline client and local model for private material.

The first version accepts English mono or stereo PCM WAV files at 8–96 kHz, up to 64 MiB, one job at a time. It estimates timing by word length within short audio chunks. Review captions before publishing. For other media, set `HUSHSCRIBE_FFMPEG` in the client environment to the absolute path of a trusted FFmpeg executable. This enables MP3, M4A, AAC, FLAC, OGG, MP4, MOV, MKV and WebM input (64 MiB of decoded mono audio, about 35 minutes). It also exposes `burn_captions`, which needs libass, libx264 and AAC support. The tool renders the default caption style with local fonts and creates a new `captioned-<id>.mp4` in the allowed folder. Allow space for a temporary copy during encoding.

## Verify

```sh
npm test --prefix mcp
npm test --prefix mcp -- --model --speakers
HUSHSCRIBE_FFMPEG=/path/to/ffmpeg npm test --prefix mcp -- --model --speakers --media
```

The first check launches the built server with an SDK client, exercises SRT export and rejects paths outside the media folder. The second also transcribes the repository's offline fixture using the prepared model and checks the resulting subtitles and speaker label.

The media check creates a video, verifies the caption is visible only during the cue and transcribes the rendered audio.

## Local CLI package

After installing both sets of dependencies, run `cd mcp && npm pack`. Install the resulting archive in a separate Node project with `npm install /absolute/path/to/hushscribe-mcp-0.1.0.tgz`. Its local CLI supports `npx --no-install hushscribe-mcp --prepare-model` and `npx --no-install hushscribe-mcp /path/to/media`. The archive includes the compiled server and license. Models, FFmpeg and recordings stay out of the archive.

To exercise a local installation from the source checkout, set `HUSHSCRIBE_BIN` to its absolute executable path before running the checks.
