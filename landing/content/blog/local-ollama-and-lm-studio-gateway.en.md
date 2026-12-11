---
title: "How to Connect Local Ollama and LM Studio Models to Claude Code and Codex"
description: "Auto-discover Ollama (11434) and LM Studio (1234) models, bypass outbound proxies on loopback, and mix local and cloud models behind one endpoint."
date: "2026-08-19"
---

Local runtimes like Ollama and LM Studio are ideal for sensitive code, offline work, or high-volume tasks, while complex reasoning still benefits from cloud APIs. Switching base URLs back and forth inside editors breaks your flow. clovapi probes Ollama and LM Studio automatically and exposes their models right next to your cloud providers under `/v1/models`.

## What problem this solves

- **No manual model entry**: Local discovery queries running Ollama (`11434`) and LM Studio (`1234`) instances and imports their available models automatically.
- **No loopback proxy traps**: Even if you run a global system proxy (for instance `127.0.0.1:7890`), `internal/netproxy` automatically bypasses proxies for `localhost`, `127.0.0.1`, and `::1` so local model traffic never bounces through an external tunnel.
- **Protocol freedom for local models**: Call `ollama/<model>` or `lm-studio/<model>` from Anthropic `/v1/messages` or OpenAI `/v1/responses` clients with automatic local transcoding.

## Discovery endpoints and profile mapping

1. **Ollama (default `http://127.0.0.1:11434/v1`)**
   - Probe URL: `GET http://127.0.0.1:11434/api/tags` (800ms timeout).
   - Stored with `kind: "local"`, `local_provider: "ollama"`, `model_adapter: "ollama"`, `api_style: "chat"`.
   - Unified prefix: `ollama/<model_name>` (for example, `ollama/qwen2.5-coder:14b`).
2. **LM Studio (default `http://127.0.0.1:1234/v1`)**
   - Probe URL: `GET http://127.0.0.1:1234/v1/models` (800ms timeout).
   - Stored as provider `LM Studio` (slug `lm-studio`, `api_style: "chat"`).
   - Unified prefix: `lm-studio/<model_id>`.

## Runnable setup and mixed routing

With Ollama or LM Studio running locally, scan and import your local models:

```bash
# Inspect discovered local sources
clovapi profiles scan

# Import new local runtimes and models
clovapi profiles import

# Verify unified model IDs
clovapi profiles models
```

Start the gateway and call local models through the unified surface:

```bash
clovapi proxy start

# Confirm ollama/... or lm-studio/... appear in /v1/models
curl http://127.0.0.1:27483/v1/models

# Call local Ollama via OpenAI Chat Completions
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"ollama/qwen2.5-coder:14b","messages":[{"role":"user","content":"Write a Makefile target for Go tests"}]}'

# Call local LM Studio from an Anthropic Messages client
curl http://127.0.0.1:27483/v1/messages \
  -H "Content-Type: application/json" \
  -H "x-api-key: clovapi" \
  -H "anthropic-version: 2023-06-01" \
  -d '{"model":"lm-studio/qwen2.5-coder-7b-instruct","max_tokens":256,"messages":[{"role":"user","content":"Explain TCP TIME_WAIT"}]}'
```

## Caveats and boundaries

- **Silent skip when offline**: If port `11434` or `1234` is closed or has zero models loaded, discovery skips it silently without delaying startup.
- **LAN-hosted Ollama or vLLM**: For a GPU box on your LAN (non-loopback IP), add it as an API or Custom API provider and set its outbound proxy to `direct` if a global proxy is configured.
- **Refreshing newly pulled models**: After running `ollama pull <model>`, re-run `clovapi profiles import --id local:ollama` or refresh in the Web UI to merge the new tags.
