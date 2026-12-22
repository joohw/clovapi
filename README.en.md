# clovapi

A minimalist, lightweight, high-speed local unified AI API gateway and multi-provider manager.

Aggregate OpenAI, Anthropic, DeepSeek, Kimi, GLM, Ark, Qwen, OpenRouter, SiliconFlow, Groq, xAI, Claude/Codex OAuth subscriptions, and local Ollama into **one local gateway endpoint**.

- **Unified OpenAI Base URL**: `http://127.0.0.1:27483/v1` (`/v1/models`, `/v1/chat/completions`, `/v1/responses`)
- **Unified Anthropic / Gemini Root**: `http://127.0.0.1:27483` (`/v1/messages`, `/v1beta/models/{model}:generateContent`)
- **Cross-Protocol Transcoding**: Call with OpenAI Chat, OpenAI Responses, Anthropic Messages, or Gemini format regardless of upstream protocol (including streaming SSE, tool calls, reasoning, and token usage).
- **Exact Routing & Failover**: Pass `provider/model` (e.g. `deepseek/deepseek-chat`, `openrouter/anthropic/claude-sonnet-4`) for deterministic routing, or a bare model name for priority-ordered failover across providers.

## Quick Start

### 1. Build & Launch Web Console

```bash
npm ci --prefix web
npm run build
./core/clovapi serve   # Windows: .\core\clovapi.exe serve
```

Open `http://127.0.0.1:27484`, add a provider from built-in presets, paste your API key to sync models, and copy the unified Base URL + model IDs into any client.

To add a **Gemini personal plan (Google One)**, install [Antigravity CLI](https://antigravity.google/docs/getting-started/?tab=cli), open Providers → Add provider and sign in with your personal Google account. Refresh the card to sync Gemini models and quota. Copy an `agy/model-id` or add it to a routing group. Local clients can submit text tasks via `/v1/chat/completions`, `/v1/responses` or `/v1/messages`, including streaming over SSE.

Each request runs a separate [official headless agy session](https://antigravity.google/docs/cli/headless/) in a temporary working directory. The CLI manages credentials. The gateway caches model names and the reset time for exhausted quota. Connect via loopback only. Client tools, attachments, sampling controls and resuming a prior session are unsupported. See [Google's rules for third-party tools](https://antigravity.google/docs/faq/).

### 2. CLI Usage

```bash
clovapi add --name DeepSeek --api-style chat --base-url https://api.deepseek.com/v1 --api-key sk-... --model deepseek-chat
clovapi proxy start

curl http://127.0.0.1:27483/v1/models
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"deepseek/deepseek-chat","messages":[{"role":"user","content":"Hello"}]}'
```

## Layout

| Directory | Role |
| --- | --- |
| `core/` | Go unified API gateway, CLI, protocol bridge, and embedded web admin server |
| `npm/` | npm launcher package (`@clovapi/cli`) |
| `web/` | Minimalist React + Vite browser management UI |

## Development

```bash
npm run dev          # Vite HMR + Go watcher (http://127.0.0.1:31873)
npm run check:web    # Web typecheck + tests
npm run check:core   # Go unit tests (go -C core test ./...)
npm run build        # Build web assets + embed into core binary
```
