---
title: "How to Use Claude, DeepSeek, and Gemini 4 in Codex CLI via Local Responses Bridging"
description: "Configure ~/.codex/config.toml and /v1/responses against http://127.0.0.1:27483/v1 to route across subscriptions and API providers."
date: "2026-08-05"
---

Codex CLI and OpenAI Responses API (`/v1/responses`) clients typically point at a single upstream endpoint. When you want ordered failover across multiple Codex subscriptions, want Responses clients to reach Chat Completions or Anthropic backends, or need unified SQLite request logs, point `model_provider` at clovapi's local gateway.

## What problem this solves

- **One provider block for every model**: Keep a single `[model_providers.clovapi]` entry in `config.toml` and switch models or accounts without rotating environment variables.
- **Cross-protocol Responses bridging**: Inbound `/v1/responses` payloads (`input`, `instructions`, `function_call`) are translated locally to Chat Completions or Anthropic Messages whenever the selected backend uses another API style.
- **Per-account proxy & header handling**: Multiple Codex OAuth accounts, token refresh, `chatgpt-account-id`, and per-account outbound proxies are managed centrally inside clovapi.

## Configuration: `~/.codex/config.toml` and `/v1/responses`

You can copy this snippet directly from the **Quick start** tab in `clovapi serve`. Add the following to `~/.codex/config.toml` (`%USERPROFILE%\.codex\config.toml` on Windows):

```toml
model_provider = "clovapi"
model = "codex/gpt-5.4"

[model_providers.clovapi]
name = "clovapi"
base_url = "http://127.0.0.1:27483/v1"
wire_api = "responses"
```

If you want bare-model priority scheduling across multiple backends or accounts, set `model = "gpt-5.4"` without the provider prefix.

Verify the gateway and subscription status:

```bash
clovapi proxy start
clovapi auth status
```

Direct `curl` calls against `/v1/responses` work with both Codex subscriptions and cross-protocol API backends:

```bash
# 1) Route to Codex OAuth subscription
curl http://127.0.0.1:27483/v1/responses \
  -H "Content-Type: application/json" \
  -d '{
    "model": "codex/gpt-5.4",
    "input": "List three common causes of Go goroutine leaks."
  }'

# 2) Use the same /v1/responses endpoint to call DeepSeek Chat
curl http://127.0.0.1:27483/v1/responses \
  -H "Content-Type: application/json" \
  -d '{
    "model": "deepseek/deepseek-chat",
    "input": "Write a minimal Go HTTP health handler."
  }'
```

## Header normalization and streaming behavior

- When routing to `subscription:codex`, clovapi attaches `Authorization: Bearer ...`, `chatgpt-account-id`, `Originator: codex_cli_rs`, `User-Agent: codex_cli_rs/0.104.0`, and `Accept: text/event-stream` against `/codex/responses`. If the client requested non-streaming JSON, the gateway buffers the upstream SSE stream and returns a single Responses JSON payload.
- When routing to standard OpenAI Responses APIs, clovapi sets `OpenAI-Beta: responses=experimental` and safely passes through non-sensitive headers such as `X-Request-Id`.

## Caveats and boundaries

- **Loopback discovery guard**: When clovapi scans `~/.codex/config.toml`, any `base_url` pointing to its own proxy port (`27483`) is skipped as an API import while native OAuth tokens in `~/.codex/auth.json` continue to be referenced cleanly.
- **Placeholder API key**: Clients talking to localhost only need a non-empty placeholder key (such as `OPENAI_API_KEY=clovapi`); real upstream secrets are injected locally.
- **Inspecting transcoding**: Use `clovapi proxy logs list --limit 10` and `clovapi proxy logs read <CALL_ID>` to inspect inbound vs. upstream JSON payloads.
