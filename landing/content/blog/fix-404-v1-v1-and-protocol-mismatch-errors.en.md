---
title: "Fixing 404 (/v1/v1) and 400 Protocol Mismatch Errors Across OpenAI, Responses, Claude, and Gemini"
description: "Diagnose the most common coding-agent API errors—duplicate /v1/v1 paths, Responses vs. Chat mismatches, and missing model prefixes—using one local bridge."
date: "2026-10-07"
---

When wiring DeepSeek, Gemini, or custom APIs into Claude Code, Codex CLI, OpenCode, or IDE extensions, most first-run errors come down to three mundane mismatches rather than broken API keys: duplicate `/v1/v1/messages` paths returning 404, a Responses-only client hitting a Chat Completions endpoint with 400/404, or a missing provider prefix in the model ID.

## What problem this solves

- **End `/v1` guesswork**: Clarifies which tools expect `/v1` and which expect the bare host root—while automatically collapsing accidental `/v1/v1/` path duplication at the gateway.
- **Stop client-to-upstream 400 mismatches**: Codex CLI only speaks `/v1/responses`, Claude Code only speaks `/v1/messages`, and many providers only expose `/v1/chat/completions`. Local bidirectional transcoding handles the gap transparently.
- **Separate client misconfiguration from upstream failures**: Local call logs show the exact inbound path and translated payload on every request.

## Common error patterns and fixes

| Error / Status | Root cause | Fix / Gateway behavior |
| --- | --- | --- |
| **404** (`/v1/v1/messages` in logs) | Added `/v1` to `ANTHROPIC_BASE_URL` for Claude Code or Anthropic SDKs | Set `ANTHROPIC_BASE_URL=http://127.0.0.1:27483` without `/v1`; clovapi also collapses accidental `/v1/v1/` prefixes automatically |
| **404** (OpenAI SDK / Cline / Roo Code) | Omitted `/v1` on a client that appends `/chat/completions` directly | Use `http://127.0.0.1:27483/v1` (except tools like Cherry Studio that append `/v1` themselves) |
| **400 / 404** (Codex CLI) | Pointed Codex (`wire_api = "responses"`) at a Chat-Completions-only endpoint | Keep `base_url = "http://127.0.0.1:27483/v1"` and `wire_api = "responses"`; clovapi translates locally to any target protocol |
| **400** (`model ... not resolved`) | Disabled backend or wrong `provider/model` slug | Run `curl http://127.0.0.1:27483/v1/models` to copy the exact registered ID |

## 30-second CLI troubleshooting workflow

```bash
# 1. Inspect the exact inbound URL and HTTP status recorded by the gateway
clovapi proxy logs list --limit 10

# 2. Read full request/upstream details for a failed call
clovapi proxy logs read <CALL_ID>

# 3. Probe the upstream provider independently of your editor/CLI
clovapi profiles test --provider deepseek --model deepseek-chat --json
```

To dry-run how an inbound Anthropic `/v1/messages` request translates into an OpenAI Chat payload without spending tokens:

```bash
curl -X POST http://127.0.0.1:27483/__debug/transform-request \
  -H "Content-Type: application/json" \
  -d '{
    "ingress_style": "claude",
    "egress_style": "chat",
    "upstream": { "model": "deepseek-chat" },
    "ingress_body": {
      "model": "deepseek/deepseek-chat",
      "max_tokens": 256,
      "messages": [{ "role": "user", "content": "Hello" }]
    }
  }'
```

## Caveats and boundaries

- **JSON Content-Type required**: POST calls carrying a non-JSON `Content-Type` header return HTTP 415.
- **No log entry means client traffic missed the gateway**: If a failing call does not appear in `clovapi proxy logs list`, check your client's base URL env vars or local proxy bypass rules (`127.0.0.1`).
- **Scoped fallback routes**: If an older client requires per-provider isolation, `http://127.0.0.1:27483/{providerId}/v1` remains supported.
