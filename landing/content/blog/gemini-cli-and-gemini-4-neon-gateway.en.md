---
title: "How to Run Gemini CLI with Gemini 4 Neon, Claude, and DeepSeek via GOOGLE_GEMINI_BASE_URL"
description: "Point Gemini CLI at http://127.0.0.1:27483 without /v1 or /v1beta suffixes to route Gemini 4 Neon and cross-protocol backends locally."
date: "2026-09-16"
---

Google's **Gemini CLI** and the low-latency coding model **Gemini 4 Neon** (`gemini-4-neon`) are fast in terminal workflows, but Gemini CLI only speaks Google's native `/v1beta/models/{model}:generateContent` API. By pointing `GOOGLE_GEMINI_BASE_URL` at a local unified gateway (`http://127.0.0.1:27483`), you keep Gemini CLI's native UX while gaining multi-key failover, per-provider outbound proxies, and even access to DeepSeek or Claude through local `/v1beta` transcoding.

## What problem this solves

- **Avoid `/v1beta` URL mistakes**: Gemini CLI appends `/v1beta/models/...:generateContent` automatically. Adding `/v1` or `/v1beta` to `GOOGLE_GEMINI_BASE_URL` produces 404 errors. Pointing to the gateway root `http://127.0.0.1:27483` matches what Gemini CLI expects.
- **Route Gemini CLI to non-Google models**: Incoming `/v1beta` requests (`generateContent` and `streamGenerateContent`) are translated locally to OpenAI Chat, Responses, or Anthropic Messages whenever you pass another provider prefix.
- **Keep full local call history**: Inspect every tool call, latency figure, and upstream error in `call-logs.sqlite` or the Web console.

## Setup and runnable commands

### 1. Register Google Gemini with `gemini-4-neon`

Add the Google Gemini preset via CLI (or in the **Providers** tab of `clovapi serve`):

```bash
clovapi add \
  --name gemini \
  --api-style gemini \
  --base-url https://generativelanguage.googleapis.com/v1beta \
  --api-key YOUR_GEMINI_API_KEY \
  --model gemini-4-neon

clovapi proxy start
```

### 2. Configure Gemini CLI environment variables

Set `GOOGLE_GEMINI_BASE_URL` to the root address (**no `/v1` or `/v1beta`**) and use any non-empty placeholder for `GEMINI_API_KEY`:

```bash
# macOS / Linux (bash / zsh)
export GOOGLE_GEMINI_BASE_URL="http://127.0.0.1:27483"
export GEMINI_API_KEY="clovapi"

gemini -m gemini/gemini-4-neon
```

Windows PowerShell:

```powershell
$env:GOOGLE_GEMINI_BASE_URL = "http://127.0.0.1:27483"
$env:GEMINI_API_KEY = "clovapi"

gemini -m gemini/gemini-4-neon
```

### 3. Verify native and cross-protocol `/v1beta` calls

```bash
# Native Gemini 4 Neon via local gateway
curl "http://127.0.0.1:27483/v1beta/models/gemini/gemini-4-neon:generateContent" \
  -H "Content-Type: application/json" \
  -d '{
    "contents": [{"role": "user", "parts": [{"text": "Write a concise regex to match semantic versions."}]}]
  }'

# Cross-protocol call: Gemini CLI format routed to DeepSeek Chat
curl "http://127.0.0.1:27483/v1beta/models/deepseek/deepseek-chat:generateContent" \
  -H "Content-Type: application/json" \
  -d '{
    "contents": [{"role": "user", "parts": [{"text": "Summarize the difference between TCP and UDP."}]}]
  }'
```

## Caveats and boundaries

- **Prefixed vs. bare model names**: Both URL-escaped `gemini%2Fgemini-4-neon` and `gemini/gemini-4-neon` resolve cleanly to your `gemini` provider; passing a bare name like `gemini-4-neon` enables priority failover across every enabled provider offering that model.
- **HTTP allowed on loopback**: Gemini CLI requires HTTPS for remote endpoints but explicitly permits plain HTTP on `127.0.0.1`, `localhost`, and `[::1]`.
- **Per-provider proxy**: If you need a proxy to reach `generativelanguage.googleapis.com`, configure `outbound_proxy` on the `gemini` provider alone instead of routing every local or domestic model through it.
