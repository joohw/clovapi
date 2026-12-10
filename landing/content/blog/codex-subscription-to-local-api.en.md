---
title: "Use Codex and Claude subscriptions behind one local API"
description: "Expose OAuth subscriptions through http://127.0.0.1:27483/v1 with local protocol transcoding and priority failover."
date: "2026-07-08"
---

Official Codex and Claude OAuth subscriptions are great for interactive sessions, while editors, scripts, and coding agents usually expect a stable local API endpoint. clovapi keeps the entire bridge on your machine: sign in once and call them through the unified local gateway.

## Basic flow

```bash
npm i -g @clovapi/cli
clovapi auth login --provider codex
clovapi auth login --provider claude-code
clovapi proxy start
```

Once the gateway is listening, point OpenAI-compatible clients at:

```text
http://127.0.0.1:27483/v1
```

Use a `provider/model` identifier to target a subscription backend directly:

```bash
curl http://127.0.0.1:27483/v1/responses \
  -H "Content-Type: application/json" \
  -d '{"model":"codex/gpt-5.4","input":"Summarize the staged diff"}'
```

OAuth session credentials remain locally in `~/.config/clovapi/profiles.json` (`%APPDATA%\clovapi\profiles.json` on Windows), and the gateway refreshes and attaches auth headers automatically.

## Why route through the unified gateway

- **One stable endpoint**: Every tool uses `http://127.0.0.1:27483/v1` (or `http://127.0.0.1:27483` for Anthropic and Gemini SDKs).
- **Bidirectional transcoding**: Even if a client only speaks OpenAI Chat Completions or Anthropic Messages, clovapi translates SSE streaming, tool calls, and reasoning locally.
- **Priority failover**: Pass a bare model ID to fall back automatically across API keys and subscriptions in your priority order.
- **Scoped compatibility**: Provider-scoped paths such as `http://127.0.0.1:27483/codex/v1/responses` remain available when isolation is needed.

## Debugging tips

If a request fails, launch the embedded four-tab Web UI (`clovapi serve` → `http://127.0.0.1:27484`) or inspect from the CLI:

```bash
clovapi proxy status --json
clovapi auth status
clovapi proxy logs list --limit 10
```

The Call Logs view shows inbound protocol, upstream status, response chunks, and error details side by side.
