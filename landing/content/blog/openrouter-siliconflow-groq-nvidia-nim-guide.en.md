---
title: "How to Combine OpenRouter, SiliconFlow, Groq, and NVIDIA NIM Behind One Local Endpoint"
description: "Configure OpenRouter, SiliconFlow, Groq, Together AI, Fireworks, NVIDIA NIM, and ModelScope presets behind one local gateway without breaking nested model slashes."
date: "2026-11-04"
---

Most developers keep accounts across multiple aggregators at once: **OpenRouter** for broad flagship coverage, **Groq** or **Fireworks** for ultra-low-latency inference, **Together AI** or **NVIDIA NIM** for open-weights quotas, and **SiliconFlow** or **ModelScope** for regional latency and free tiers. Because every aggregator uses a different base URL and nested slash model naming (such as `accounts/fireworks/models/deepseek-v3`), switching between them inside IDEs or scripts is brittle.

## What problem this solves

- **Nested slashes preserved intact**: Aggregators rely on multi-segment IDs (`anthropic/claude-sonnet-4`, `meta-llama/Llama-3.3-70B-Instruct-Turbo`, `accounts/fireworks/models/deepseek-v3`). clovapi strips only the first provider prefix (`openrouter/`, `fireworks/`) and passes the rest untouched.
- **Mix speed, price, and quotas from one URL**: Point every editor and script at `http://127.0.0.1:27483/v1` and pick the right backend per call.
- **Automatic cross-aggregator failover**: Use a bare model ID when you want requests to roll over across aggregators and direct vendor keys on 429s or empty balances.

## Built-in aggregator presets

All seven presets are available under **Providers → Aggregators** in `clovapi serve`:

| Preset ID | Name | Base URL | Default model example | Silent balance polling |
| --- | --- | --- | --- | --- |
| `openrouter` | OpenRouter | `https://openrouter.ai/api/v1` | `anthropic/claude-sonnet-4` | Yes (`/api/v1/credits`) |
| `siliconflow` | SiliconFlow | `https://api.siliconflow.cn/v1` | `deepseek-ai/DeepSeek-V3` | Yes (`.cn` and `.com`) |
| `groq` | Groq | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` | — |
| `together` | Together AI | `https://api.together.xyz/v1` | `meta-llama/Llama-3.3-70B-Instruct-Turbo` | — |
| `fireworks` | Fireworks | `https://api.fireworks.ai/inference/v1` | `accounts/fireworks/models/deepseek-v3` | — |
| `nvidia` | NVIDIA NIM | `https://integrate.api.nvidia.com/v1` | `deepseek-ai/deepseek-v3` | — |
| `modelscope` | ModelScope | `https://api-inference.modelscope.cn/v1` | `Qwen/Qwen2.5-Coder-32B-Instruct` | — |

## Runnable setup and request examples

If your shell already defines `OPENROUTER_API_KEY`, `SILICONFLOW_API_KEY`, `GROQ_API_KEY`, `TOGETHER_API_KEY`, `FIREWORKS_API_KEY`, or `NVIDIA_API_KEY`, import them immediately:

```bash
clovapi profiles scan
clovapi profiles import
```

Or add presets explicitly via CLI (each `add` verifies connectivity before saving):

```bash
clovapi add \
  --name openrouter \
  --api-style chat \
  --base-url https://openrouter.ai/api/v1 \
  --api-key YOUR_OPENROUTER_KEY \
  --model anthropic/claude-sonnet-4

clovapi add \
  --name fireworks \
  --api-style chat \
  --base-url https://api.fireworks.ai/inference/v1 \
  --api-key YOUR_FIREWORKS_KEY \
  --model accounts/fireworks/models/deepseek-v3

clovapi proxy start
```

Call nested-slash aggregator models through the single local endpoint:

```bash
# OpenRouter (upstream receives model: "anthropic/claude-sonnet-4")
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"openrouter/anthropic/claude-sonnet-4","messages":[{"role":"user","content":"Review this PR diff"}]}'

# Fireworks (upstream receives model: "accounts/fireworks/models/deepseek-v3")
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"fireworks/accounts/fireworks/models/deepseek-v3","messages":[{"role":"user","content":"Generate unit tests"}]}'
```

## Caveats and boundaries

- **OpenRouter attribution headers**: Non-sensitive headers such as `HTTP-Referer` and `X-Title` are passed through safely on standard API requests so OpenRouter app analytics keep working.
- **SiliconFlow global endpoint**: Use `https://api.siliconflow.com/v1` if you hold an international USD account; balance polling detects `.com` automatically.
- **Exact model ID casing**: Aggregators like Together AI and ModelScope are case-sensitive. Check exact strings via `GET http://127.0.0.1:27483/v1/models` before pinning them in scripts.
