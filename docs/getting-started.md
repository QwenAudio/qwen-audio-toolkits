# Getting Started

## Desktop installation

The public preview currently ships an Apple Silicon DMG for macOS 14.2+.
Download it from the latest
[GitHub Release](https://github.com/QwenAudio/qwen-audio-toolkits/releases), open the
DMG, and drag QwenAudio Toolkits into Applications. Model weights and runtime
packages are downloaded later from the project's
[ModelScope model repository](https://www.modelscope.cn/models/funaudio_public/QwenAudio-Toolkits).

The app requests microphone access only when recording begins. System-audio
capture uses the macOS Core Audio Process Tap API and may require additional
system permission. Current builds are not Apple-notarized; macOS may require
manual approval under **System Settings → Privacy & Security**.

The app checks the GitHub Release updater manifest in the background and
automatically downloads signed updates. You can restart from **Settings** to
install a downloaded update; installed models and application data are
preserved during an app update. On macOS, choose **QwenAudio Toolkits →
检查更新…** from the application menu at the upper-left of the screen to check
manually.

## Run from source

Prerequisites:

- Node.js 20.19 or later and npm 10 or later
- Rust 1.77.2 or later
- CMake and a C/C++ compiler
- [Tauri 2 platform prerequisites](https://v2.tauri.app/start/prerequisites/)
- Xcode Command Line Tools on macOS

```bash
git clone https://github.com/QwenAudio/qwen-audio-toolkits.git
cd qwen-audio-toolkits
npm ci
npm run desktop:dev
```

The Vite preview is useful for frontend work but does not expose native audio
or model runtimes:

```bash
npm run dev
```

To create a local production-style app and DMG without the maintainers' private
updater key, run:

```bash
npm run desktop:build
```

Signed updater artifacts are created separately by the GitHub release workflow.

## Start from a task

The **任务首页 / Home** offers transcription, synthesis, meeting notes, dubbing,
podcasts, and video tasks. Each card shows whether its model or Agent is ready.
Choose a model or install the suggested Agent when prompted. Installed models
appear under **我的工具 / My tools**; **最近运行 / Recent runs** opens a specific
run in its model workspace when that model remains available.

![Task homepage in a clean browser preview](assets/qwenaudio-toolkits-overview.png)

This screenshot uses a clean browser preview without personal models or history.
Native recording, installation, and inference require the desktop app. Change the
interface language under **设置 / Settings → 通用 / General**; changing language
preserves current input and playback. Model names and parameter values retain
their original identifiers.

## Install and run a local model

1. Open **模型商店 / Model Store** directly from the sidebar.
2. Select **离线 / Offline** and choose a model.
3. Select a precision variant when available, then install it.
4. Return to the model in the left sidebar.
5. Upload or drag in audio, record from the microphone, or enter text according
   to the model capability.

Weights are downloaded after step 3. Interrupted downloads can be paused,
resumed, or canceled. Recommended dependencies such as VAD or reference ASR
remain separate models and can be changed in model details.

## Configure a cloud model

QwenAudio Toolkits exposes Alibaba Cloud Model Studio and custom REST API
providers. Open **Settings → Provider** to configure Alibaba Cloud Bailian or
one or more custom providers. A custom provider stores its display name, API
Base URL, authentication, enabled capabilities, and capability-level protocol.
HTTPS is required for remote endpoints;
local `localhost`, `127.0.0.1`, and `[::1]` HTTP endpoints may omit the API key.

The default profile uses Chat Completions, multipart speech recognition, and
JSON-to-WAV speech synthesis. Authentication can use Bearer, Token, a custom
header, or no key for trusted local services. ASR paths, multipart field names,
JSON text pointers, Base64 audio JSON bodies, and custom request templates are
configurable. TTS supports standard JSON, voice-in-path JSON, nested voice
settings, model-in-path/query requests, or a custom JSON template, with raw
WAV/PCM16, JSON Hex/Base64, or streamed NDJSON/SSE Base64 responses. Paths and
headers may contain `{model}`, `{voice}`, `{speed}`, or `{uuid}` variables. Add
models separately from **Model Store → Add API Model**; each model stores only
its Provider, capability, display name, Model ID, and an optional default voice.
These settings do not require a desktop release.
Capabilities on one provider share the same Base URL and authentication. If a
service exposes LLM, ASR, or TTS on different hosts or keys, create separate
providers and enable only the matching capability on each one.

The key configures the provider only; voice, language, speed, and other model
parameters are selected in the model conversation.

Cloud execution sends the selected input to the configured provider. Local
models continue to run without reading cloud credentials.

## Local data

On macOS, application data is stored under:

```text
~/Library/Application Support/org.qwenaudio.toolkits/
```

This includes installed plugins and model assets, generated and processed
audio, recordings, run history, and provider configuration. Uninstalling the
application does not automatically remove this directory.

## Common commands

```bash
npm run lint
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo test --manifest-path src-tauri/Cargo.toml
npm test
```

`npm run models:smoke` requires a running desktop app and locally installed
test models.
