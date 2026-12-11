---
title: "Handling 429 Rate Limits and Exhausted Quotas: Exact Prefix Routing and Bare-Model Failover"
description: "How first-slash splitting preserves nested model IDs and bare-model priority failover switches across providers and protocols."
date: "2026-09-02"
---

When you run direct vendor keys, aggregators, and OAuth subscriptions side by side on your machine, you need two distinct routing modes: deterministic targeting when debugging or pinning a specific vendor, and automatic failover when a primary backend hits rate limits (HTTP 429), upstream errors, or quota exhaustion. clovapi implements both behind a single local endpoint (`http://127.0.0.1:27483`).

## What problem this solves

- **Nested slashes getting mangled**: Model IDs on aggregators such as `anthropic/claude-sonnet-4` (OpenRouter) or `meta-llama/Llama-3.3-70B-Instruct-Turbo` (Together AI) contain slashes of their own. Naive path splitting corrupts the upstream model field.
- **Manual config edits on 429s**: Instead of editing `base_url` and `model` across editors and scripts when one provider throttles, failover happens inside the local gateway.
- **Blind retries against exhausted quotas**: Combined with silent local usage polling, high-utilization or depleted accounts are deprioritized or skipped automatically.

## How it works: first-slash split and `route_backends`

clovapi evaluates the incoming `model` string with first-slash splitting (`strings.Cut(requested, "/")`):

1. **Exact `provider/model` routing**: If the prefix before the first `/` matches a configured provider slug (`deepseek`, `openrouter`, `codex`, `claude-code`, `opencode-go`, etc.), the gateway strips only that prefix and forwards the remainder intact. Requesting `openrouter/anthropic/claude-sonnet-4` routes to `openrouter` with `"model": "anthropic/claude-sonnet-4"`.
2. **Bare-model priority failover**: When no configured provider prefix is present, clovapi collects every enabled matching backend across API profiles, custom models, and OAuth subscriptions, ordered by `route_backends` (`priority`, `weight`, `enabled`) in `profiles.json` and current quota health. If the primary backend fails or returns a throttle error, the gateway tries the next candidate—even across different upstream protocols (for example, OpenAI Chat to Anthropic Messages).
3. **Scoped compatibility routes**: Legacy tools that expect a per-provider URL can still target `http://127.0.0.1:27483/{providerId}/v1/...`.

## Runnable commands and verification

Start the gateway and inspect the aggregated model list:

```bash
clovapi proxy start
curl http://127.0.0.1:27483/v1/models
```

Inspect derived routing candidates and priority order (`__debug/routes` accepts `provider_id` and `model_id` filters):

```bash
curl "http://127.0.0.1:27483/__debug/routes?model_id=claude-sonnet-4"
```

Preview route resolution without sending an upstream inference call:

```bash
# Exact route to OpenRouter (nested slash preserved)
curl "http://127.0.0.1:27483/__debug/resolve-route?model_id=openrouter/anthropic/claude-sonnet-4&ingress_style=chat"

# Bare model resolution (shows candidate count and primary backend)
curl "http://127.0.0.1:27483/__debug/resolve-route?model_id=claude-sonnet-4&ingress_style=chat"
```

Send requests in both modes:

```bash
# 1) Deterministic route to DeepSeek
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"deepseek/deepseek-chat","messages":[{"role":"user","content":"Review this SQL query"}]}'

# 2) Bare model name with automatic priority failover
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"claude-sonnet-4","messages":[{"role":"user","content":"Summarize changes"}]}'
```

## Caveats and boundaries

- **Provider-matched prefix rule**: First-slash stripping only activates when the prefix matches a configured provider ID; otherwise the whole string is treated as a bare model ID.
- **Usage-aware ordering**: Accounts above the high-utilization threshold (90% by default) are ordered behind healthier accounts. If every candidate is exhausted, the gateway returns HTTP 503 (`all route backends are unavailable: usage exhausted`).
- **No mid-stream failover**: Once SSE chunks have started streaming to the client, the gateway will not splice a different backend mid-response.
