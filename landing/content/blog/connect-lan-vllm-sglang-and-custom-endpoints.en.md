---
title: "How to Manage LAN vLLM, SGLang, and Multiple Custom Endpoints Under One Local Gateway"
description: "Use Custom API per-model base_url, api_key, and api_style overrides to unify internal GPU servers, staging relays, and clean model aliases behind one endpoint."
date: "2026-10-28"
---

Teams running self-hosted **vLLM** or **SGLang** on a LAN GPU box—alongside internal staging relays or specialized one-off endpoints—often end up with scattered URLs, tokens, and wire formats. Creating a separate top-level provider card for each single-model endpoint quickly clutters your setup. clovapi's `Custom API` container lets you bundle heterogeneous endpoints under one group while preserving per-model isolation.

## What problem this solves

- **No single-model card sprawl**: Group internal GPU servers and one-off endpoints cleanly under `Custom API` (`custom/<id>`).
- **Per-model URL, key, and protocol**: One entry inside `Custom API` can hit `http://192.168.10.20:8000/v1` over OpenAI Chat while the next entry hits `https://ai-staging.corp.internal` over Anthropic Messages.
- **Clean local aliases**: Map clunky upstream paths like `/data/models/Qwen3-32B-AWQ` to a clean client ID like `custom/qwen3-local`.

## Configuration structure

Add **Custom API** from the **Providers** tab in `clovapi serve` (`http://127.0.0.1:27484`), or structure it directly in `profiles.json`:

```json
{
  "name": "Custom API",
  "kind": "api",
  "model_adapter": "openai-compatible",
  "api_style": "chat",
  "outbound_proxy": "direct",
  "models": [
    {
      "id": "qwen3-local",
      "label": "GPU Box vLLM Qwen3-32B",
      "model": "/data/models/Qwen3-32B-AWQ",
      "api_style": "chat",
      "base_url": "http://192.168.10.20:8000/v1",
      "api_key": "vllm-internal-token"
    },
    {
      "id": "sglang-deepseek",
      "label": "GPU Box SGLang DeepSeek",
      "model": "deepseek-ai/DeepSeek-R1-Distill-Qwen-32B",
      "api_style": "chat",
      "base_url": "http://192.168.10.21:30000/v1",
      "api_key": "sglang-token"
    },
    {
      "id": "internal-claude",
      "label": "Internal Anthropic Gateway",
      "model": "claude-sonnet-4-5",
      "api_style": "message",
      "base_url": "https://ai-staging.corp.internal",
      "api_key": "sk-corp-staging"
    }
  ]
}
```

> Tip: Setting `"outbound_proxy": "direct"` is critical when your workstation runs a global proxy—private LAN ranges such as `192.168.x.x` or `10.x.x.x` are not loopback addresses, so `"direct"` guarantees LAN traffic stays on your local network.

## Runnable test and request examples

```bash
# List Custom API models registered in the gateway
clovapi profiles models | grep "^custom"

# Probe one model entry independently (inline status in Web UI, no toast popups)
clovapi profiles test --provider custom --model qwen3-local --json

# Call LAN vLLM via unified OpenAI endpoint
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"custom/qwen3-local","messages":[{"role":"user","content":"Review this Dockerfile"}]}'

# Drive LAN SGLang from Claude Code via local /v1/messages transcoding
ANTHROPIC_BASE_URL=http://127.0.0.1:27483 \
ANTHROPIC_AUTH_TOKEN=clovapi \
ANTHROPIC_MODEL=custom/sglang-deepseek \
claude
```

## Caveats and boundaries

- **Dedicated prefix for large clusters**: Entries inside `Custom API` share the `custom/` prefix. If a single GPU cluster serves dozens of models and you want a dedicated slug (such as `corp-vllm/<model>`), create a named API provider instead.
- **Unauthenticated local servers**: If vLLM or SGLang has no `--api-key` configured, set any non-empty placeholder like `"local"` in `api_key`.
- **Discovery deduplication**: Local scanning inspects model-level `base_url` + `api_key` pairs inside `Custom API` so previously configured endpoints are not re-imported as duplicates.
