---
title: "How to Use Gemini 4 Carbon and Gemini 4 Hydrogen: API Setup, Thinking Levels, and Claude Code Routing"
description: "Compare gemini-4-carbon and gemini-4-hydrogen, avoid HTTP 400 thinking-parameter pitfalls, and call both across native v1beta, OpenAI SDKs, and Claude Code."
date: "2026-07-15"
---

With the Gemini 4 release, developers increasingly pair `gemini-4-hydrogen` and `gemini-4-carbon` in the same workflow: Hydrogen for fast, cost-efficient coding, tool calls, and multimodal parsing across a unified 1M-token window, and Carbon for deep reasoning, complex architecture, and verification. Two practical snags show up immediately when wiring them into existing tools: Google's native `v1beta` format does not match Anthropic or OpenAI clients, and Carbon rejects incompatible thinking parameters with HTTP 400.

## What problem this solves

- **Clear boundaries between Hydrogen and Carbon**: Avoid sending legacy `thinking_budget` or `MINIMAL` thinking levels to Carbon, and reserve Hydrogen for high-frequency agent loops.
- **One local endpoint for every client**: Keep Google GenAI SDKs, OpenAI SDKs, and Claude Code pointed at `http://127.0.0.1:27483`, letting clovapi translate protocols and SSE streams locally.
- **Scoped outbound proxy control**: Assign a dedicated HTTP or SOCKS5 outbound proxy only to your `gemini` profile if needed, without routing domestic or local Ollama models through it.

## Gemini 4 Hydrogen vs. Carbon at a glance

| Model ID | Best fit | Unified context window | Thinking & parameter caveats |
| --- | --- | --- | --- |
| `gemini-4-hydrogen` | Everyday coding, tool use, fast agent execution, multimodal input | 1,048,576 tokens (shared across input, thinking, and output) | Supports `low` / `medium` / `high` / `xhigh` thinking levels; 65,536 default synchronous output cap |
| `gemini-4-carbon` | Complex software engineering, root-cause debugging, verification | 1,048,576 tokens (shared across input, thinking, and output) | Supports `LOW` / `MEDIUM` / `HIGH` only; **passing `thinking_budget` or `thinking_level="MINIMAL"` returns HTTP 400**, and custom `temperature` / `top_p` / `top_k` are ignored |

## Step-by-step setup and runnable commands

### 1. Add the Google Gemini preset locally

Register your API key and verify connectivity via CLI (or pick **Google Gemini** in the **Providers** tab of `clovapi serve`):

```bash
clovapi add \
  --name gemini \
  --api-style gemini \
  --base-url https://generativelanguage.googleapis.com/v1beta \
  --api-key YOUR_GEMINI_API_KEY \
  --model gemini-4-hydrogen

clovapi proxy start
```

### 2. Call the native Gemini `v1beta` endpoint

The local gateway preserves `/v1beta/models/{model}:generateContent` directly, routing `gemini/<model>` to your configured backend:

```bash
curl "http://127.0.0.1:27483/v1beta/models/gemini/gemini-4-hydrogen:generateContent" \
  -H "Content-Type: application/json" \
  -d '{
    "contents": [{"role": "user", "parts": [{"text": "Explain Go interface nil trap in 4 lines."}]}]
  }'
```

### 3. Call Gemini 4 from OpenAI Chat Completions clients

Point any OpenAI-compatible script or IDE at `http://127.0.0.1:27483/v1` and clovapi translates to Gemini's `v1beta` wire format automatically:

```bash
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gemini/gemini-4-carbon",
    "messages": [{"role": "user", "content": "Audit this lock ordering for potential deadlocks."}]
  }'
```

### 4. Use Gemini 4 inside Claude Code

Set `ANTHROPIC_BASE_URL` to the local gateway root so Claude Code can use Carbon for planning and Hydrogen as the fast secondary model:

```bash
export ANTHROPIC_BASE_URL=http://127.0.0.1:27483
export ANTHROPIC_AUTH_TOKEN=clovapi
export ANTHROPIC_MODEL=gemini/gemini-4-carbon
export ANTHROPIC_SMALL_FAST_MODEL=gemini/gemini-4-hydrogen

claude
```

## Caveats and boundaries

- **Shared 1M token budget**: The 1,048,576-token limit covers input, thinking tokens, tool declarations, and output combined—not 1M input plus 1M output.
- **Strict Carbon validation**: Avoid passing `thinking_budget` or `MINIMAL` to `gemini-4-carbon`. Verify connectivity and payloads first with `clovapi profiles test --provider gemini --model gemini-4-carbon --json`.
- **Per-provider proxy override**: If Gemini requires a proxy in your network, set `outbound_proxy` (such as `socks5h://127.0.0.1:7890`) on the `gemini` profile alone rather than forcing all providers through it.
