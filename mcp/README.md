# Hushscribe MCP server

Run Hushscribe tools as a local Node 24 process over standard input and output. The browser app runs independently. This package is under development and has not been published to npm.

| Tool | Input | Result |
| --- | --- | --- |
| `transcribe` | `{"file":"interview.wav"}` | JSON containing `segments` with text and estimated start and end times in seconds. |
| `export_srt` | `{"segments":[{"start":0,"end":2.5,"text":"Hello!"}]}` | SRT text using the editor's default wrapping rules. No file is written. |

## Setup

Run these commands from the repository root. The build uses the parent project's Vite installation.

```sh
npm ci
npm ci --prefix mcp
npm run build --prefix mcp
node mcp/dist/server.mjs --prepare-model
```

The last command downloads the quantized Moonshine base model from Hugging Face once (about 63 MB). Skip it for SRT-only use. Normal server operation disables remote model loading. The browser cache is separate. To reuse a Transformers.js cache or keep it across installs, set `HUSHSCRIBE_CACHE` to the same absolute directory for setup and execution. It should contain `onnx-community/moonshine-base-ONNX/`.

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

The first version accepts English mono or stereo PCM WAV files at 8–96 kHz, up to 64 MiB, one job at a time. It estimates timing by word length within short audio chunks. Review captions before publishing. Speaker detection and video rendering remain browser features.

## Verify

```sh
npm test --prefix mcp
npm test --prefix mcp -- --model
```

The first check launches the built server with an SDK client, exercises SRT export and rejects paths outside the media folder. The second also transcribes the repository's offline fixture using the prepared model and checks the resulting subtitles.
